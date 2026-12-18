import { enrichModelMetadata, extractRemoteModelFields } from "./catalog.ts";
import { t } from "./i18n.ts";
import { MASK, findOrigHeaderValue, resolveConfigValue, resolveConfigValueAsync } from "./store.ts";
import type {
	ApiProtocol,
	CatalogEntry,
	CompatConfig,
	DiscoverResult,
	EnrichedModelResult,
	ModelConfigJson,
	ProbeReport,
	ProbeStep,
	ProviderConfigJson,
	ResolvedValueResult,
} from "./types.ts";

export interface ProbeTargetInput {
	providerId?: string;
	baseUrl?: string;
	api?: ApiProtocol;
	apiKey?: string;
	clearApiKey?: boolean;
	headers?: Record<string, string>;
	authHeader?: boolean;
	compat?: CompatConfig;
	storedProvider?: ProviderConfigJson;
}

export interface DeepProbeOptions {
	modelId?: string;
	testTools?: boolean;
	timeoutMs?: number;
	env?: NodeJS.ProcessEnv;
}

export interface EffectiveCredentialsResult {
	ok: boolean;
	baseUrl: string;
	api: ApiProtocol;
	resolvedKey: string;
	resolvedHeaders: Record<string, string>;
	authHeader: boolean;
	detail: string;
	detailKey?: string;
	detailParams?: Record<string, string | number>;
	error?: string;
}

function cleanUrl(baseUrl: string): string {
	return baseUrl.trim().replace(/\/+$/, "");
}

function isOllamaUrl(baseUrl: string): boolean {
	return baseUrl.includes(":11434") || /\bollama\b/i.test(baseUrl);
}

function isGoogleApi(api: string, baseUrl: string): boolean {
	return api === "google-generative-ai" || baseUrl.includes("googleapis.com");
}

function hasVersionSegment(baseUrl: string): boolean {
	return /\/v\d+(?:beta\d*)?$/i.test(baseUrl);
}

export function formatFetchError(err: unknown): string {
	if (!(err instanceof Error)) return String(err);
	const parts: string[] = [];
	let cur: unknown = err;
	const seen = new Set<unknown>();
	while (cur instanceof Error && !seen.has(cur)) {
		seen.add(cur);
		const rec = cur as Error & { code?: string; errors?: unknown[] };
		const prefix = rec.code ? `[${rec.code}] ` : "";
		const msg = `${prefix}${cur.message}`;
		if (msg && !parts.includes(msg)) parts.push(msg);
		if (Array.isArray(rec.errors) && rec.errors.length > 0) {
			for (const sub of rec.errors.slice(0, 2)) {
				const subStr = formatFetchError(sub);
				if (subStr && !parts.includes(subStr)) parts.push(subStr);
			}
		}
		cur = (cur as Error & { cause?: unknown }).cause;
	}
	const specific = parts.filter((p) => p !== "fetch failed");
	return (specific.length > 0 ? specific : parts).join(" — ") || "Unknown network error";
}

export function buildModelsUrls(baseUrl: string, api: ApiProtocol = "openai-completions"): string[] {
	const clean = cleanUrl(baseUrl);
	if (!clean) return [];
	if (isOllamaUrl(clean)) {
		const root = clean.replace(/\/v1$/i, "");
		return Array.from(new Set([`${root}/api/tags`, `${root}/v1/models`, `${root}/models`]));
	}
	if (isGoogleApi(api, clean)) {
		return hasVersionSegment(clean)
			? [`${clean}/models`]
			: Array.from(new Set([`${clean}/v1beta/models`, `${clean}/models`]));
	}
	if (hasVersionSegment(clean)) {
		return [`${clean}/models`];
	}
	return [`${clean}/v1/models`, `${clean}/models`];
}

export function buildEndpointUrl(
	baseUrl: string,
	api: ApiProtocol,
	suffix: "chat/completions" | "responses" | "messages",
): string {
	const clean = cleanUrl(baseUrl);
	if (api === "azure-openai-responses") {
		try {
			const u = new URL(clean);
			const path = u.pathname.replace(/\/+$/, "");
			if (!/\/responses$/i.test(path)) {
				u.pathname = `${path}/responses`;
			}
			if (!u.searchParams.has("api-version") && !/\/v\d+/i.test(path)) {
				u.searchParams.set("api-version", "2025-03-01-preview");
			}
			return u.toString();
		} catch {
			// fall through
		}
	}
	if (api === "anthropic-messages") {
		return hasVersionSegment(clean) ? `${clean}/${suffix}` : `${clean}/v1/${suffix}`;
	}
	return hasVersionSegment(clean) ? `${clean}/${suffix}` : `${clean}/v1/${suffix}`;
}

function prepareCredentialInputs(input: ProbeTargetInput): {
	baseUrl: string;
	api: ApiProtocol;
	authHeader: boolean;
	rawKey: string;
	mergedHeaders: Record<string, string>;
} {
	const stored = input.storedProvider;
	const baseUrl = cleanUrl(input.baseUrl ?? stored?.baseUrl ?? "");
	const api = input.api ?? stored?.api ?? "openai-completions";
	const authHeader = input.authHeader ?? Boolean(stored?.authHeader);

	let rawKey = "";
	if (input.clearApiKey) {
		rawKey = "";
	} else if (input.apiKey === undefined || input.apiKey === MASK) {
		rawKey = stored?.apiKey || "";
	} else {
		rawKey = input.apiKey;
	}

	const mergedHeaders: Record<string, string> = {};
	if (input.headers !== undefined) {
		for (const [k, v] of Object.entries(input.headers)) {
			if (v === MASK) {
				const orig = findOrigHeaderValue(stored?.headers, k);
				if (orig !== undefined && orig !== "") mergedHeaders[k] = orig;
			} else if (v !== "") {
				mergedHeaders[k] = v;
			}
		}
	} else {
		for (const [k, v] of Object.entries(stored?.headers || {})) {
			if (v !== "") mergedHeaders[k] = v;
		}
	}

	return { baseUrl, api, authHeader, rawKey, mergedHeaders };
}

function finalizeCredentialsResult(
	baseUrl: string,
	api: ApiProtocol,
	authHeader: boolean,
	rawKey: string,
	keyRes: ResolvedValueResult,
	resolvedHeaders: Record<string, string>,
	failedHeader?: { key: string; error: string },
): EffectiveCredentialsResult {
	if (!keyRes.ok) {
		const msg = keyRes.error || t("probe.auth.failed");
		return {
			ok: false,
			baseUrl,
			api,
			resolvedKey: "",
			resolvedHeaders: {},
			authHeader,
			detail: msg,
			error: msg,
		};
	}

	if (failedHeader) {
		const msg = t("probe.auth.headerFailed", { key: failedHeader.key, error: failedHeader.error });
		return {
			ok: false,
			baseUrl,
			api,
			resolvedKey: "",
			resolvedHeaders: {},
			authHeader,
			detail: msg,
			detailKey: "probe.auth.headerFailed",
			detailParams: { key: failedHeader.key, error: failedHeader.error },
			error: failedHeader.error,
		};
	}

	let detailKey: string;
	let detailParams: Record<string, string | number> | undefined;
	if (keyRes.kind === "empty") {
		detailKey = "probe.auth.empty";
	} else if (keyRes.kind === "env") {
		detailKey = "probe.auth.env";
		detailParams = { raw: rawKey.trim() };
	} else if (keyRes.kind === "command") {
		detailKey = "probe.auth.cmd";
		detailParams = { raw: rawKey.trim() };
	} else {
		detailKey = "probe.auth.literal";
	}

	return {
		ok: true,
		baseUrl,
		api,
		resolvedKey: keyRes.value,
		resolvedHeaders,
		authHeader,
		detail: t(detailKey as Parameters<typeof t>[0], detailParams),
		detailKey,
		detailParams,
	};
}

export function resolveEffectiveCredentials(
	input: ProbeTargetInput,
	env: NodeJS.ProcessEnv = process.env,
): EffectiveCredentialsResult {
	const { baseUrl, api, authHeader, rawKey, mergedHeaders } = prepareCredentialInputs(input);
	const keyRes = resolveConfigValue(rawKey, env);
	if (!keyRes.ok) {
		return finalizeCredentialsResult(baseUrl, api, authHeader, rawKey, keyRes, {});
	}

	const resolvedHeaders: Record<string, string> = {};
	for (const [k, v] of Object.entries(mergedHeaders)) {
		const r = resolveConfigValue(v, env);
		if (!r.ok) {
			return finalizeCredentialsResult(baseUrl, api, authHeader, rawKey, keyRes, {}, {
				key: k,
				error: r.error || t("probe.auth.failed"),
			});
		}
		resolvedHeaders[k] = r.value;
	}

	return finalizeCredentialsResult(baseUrl, api, authHeader, rawKey, keyRes, resolvedHeaders);
}

export async function resolveEffectiveCredentialsAsync(
	input: ProbeTargetInput,
	env: NodeJS.ProcessEnv = process.env,
): Promise<EffectiveCredentialsResult> {
	const { baseUrl, api, authHeader, rawKey, mergedHeaders } = prepareCredentialInputs(input);
	const keyRes = await resolveConfigValueAsync(rawKey, env);
	if (!keyRes.ok) {
		return finalizeCredentialsResult(baseUrl, api, authHeader, rawKey, keyRes, {});
	}

	const resolvedHeaders: Record<string, string> = {};
	for (const [k, v] of Object.entries(mergedHeaders)) {
		const r = await resolveConfigValueAsync(v, env);
		if (!r.ok) {
			return finalizeCredentialsResult(baseUrl, api, authHeader, rawKey, keyRes, {}, {
				key: k,
				error: r.error || t("probe.auth.failed"),
			});
		}
		resolvedHeaders[k] = r.value;
	}

	return finalizeCredentialsResult(baseUrl, api, authHeader, rawKey, keyRes, resolvedHeaders);
}

export function buildAuthHeaders(
	api: ApiProtocol,
	baseUrl: string,
	resolvedKey: string,
	customHeaders: Record<string, string>,
	authHeader = false,
): Record<string, string> {
	const headers: Record<string, string> = { ...customHeaders };
	if (resolvedKey) {
		if (api === "anthropic-messages" && !authHeader) {
			if (!headers["x-api-key"]) headers["x-api-key"] = resolvedKey;
			if (!headers["anthropic-version"]) headers["anthropic-version"] = "2023-06-01";
		} else if (isGoogleApi(api, baseUrl)) {
			if (!headers["x-goog-api-key"]) headers["x-goog-api-key"] = resolvedKey;
		} else if (api === "azure-openai-responses" && !authHeader) {
			if (!headers["api-key"]) headers["api-key"] = resolvedKey;
		} else if (!headers["Authorization"] && !headers["authorization"]) {
			headers["Authorization"] = `Bearer ${resolvedKey}`;
		}
	}
	return headers;
}

async function enrichOllamaShow(
	baseUrl: string,
	models: Record<string, unknown>[],
	headers: Record<string, string>,
	fetchImpl: typeof fetch,
	timeoutMs: number,
): Promise<Record<string, unknown>[]> {
	const root = cleanUrl(baseUrl).replace(/\/v1$/i, "");
	const limit = 4;
	const out: Record<string, unknown>[] = [...models];

	for (let i = 0; i < out.length; i += limit) {
		const chunk = out.slice(i, i + limit);
		await Promise.all(
			chunk.map(async (item, offset) => {
				const modelName =
					typeof item.name === "string"
						? item.name
						: typeof item.model === "string"
							? item.model
							: typeof item.id === "string"
								? item.id
								: "";
				if (!modelName) return;
				try {
					const res = await fetchImpl(`${root}/api/show`, {
						method: "POST",
						headers: { ...headers, "Content-Type": "application/json" },
						body: JSON.stringify({ model: modelName }),
						signal: AbortSignal.timeout(Math.min(timeoutMs, 4000)),
					});
					if (!res.ok) return;
					const info = (await res.json()) as Record<string, unknown>;
					const caps = Array.isArray(info.capabilities) ? info.capabilities : [];

					let modelInfoCtx: number | undefined;
					if (info.model_info && typeof info.model_info === "object") {
						for (const [k, v] of Object.entries(info.model_info as Record<string, unknown>)) {
							if (k.endsWith(".context_length") && typeof v === "number" && v > 0) {
								modelInfoCtx = v;
								break;
							}
						}
					}

					let numCtx: number | undefined;
					if (typeof info.parameters === "string") {
						const m = info.parameters.match(/\b(?:PARAMETER\s+)?num_ctx\s+(\d+)/im);
						if (m) {
							const parsedNum = Number.parseInt(m[1], 10);
							if (Number.isFinite(parsedNum) && parsedNum > 0) numCtx = parsedNum;
						}
					}

					const contextWindow = numCtx ?? modelInfoCtx;

					out[i + offset] = {
						...item,
						id: modelName,
						capabilities: caps,
						...(contextWindow ? { context_length: contextWindow } : {}),
					};
				} catch {
					// best-effort enrichment
				}
			}),
		);
	}
	return out;
}

function isHtmlPayload(ctype: string, raw: string): boolean {
	if (ctype.includes("text/html")) return true;
	const head = raw.trimStart().slice(0, 256).toLowerCase();
	return head.startsWith("<!doctype html") || head.startsWith("<html");
}

function extractJsonErrorEnvelope(json: Record<string, unknown>): string | undefined {
	if (json.error !== undefined && json.error !== null && json.error !== false) {
		if (typeof json.error === "string") return json.error;
		if (typeof json.error === "object") {
			const e = json.error as Record<string, unknown>;
			if (typeof e.message === "string" && e.message) return e.message;
			return JSON.stringify(e).slice(0, 180);
		}
		return String(json.error);
	}
	if (typeof json.code === "number" && json.code >= 400) {
		const msg =
			(typeof json.message === "string" && json.message) ||
			(typeof json.msg === "string" && json.msg) ||
			`code ${json.code}`;
		return msg;
	}
	return undefined;
}

export async function discoverRemoteModels(
	input: ProbeTargetInput,
	catalog: ReadonlyArray<CatalogEntry>,
	fetchImpl: typeof fetch = fetch,
	options: { timeoutMs?: number; env?: NodeJS.ProcessEnv } = {},
): Promise<DiscoverResult> {
	const timeoutMs = options.timeoutMs ?? 12000;
	const creds = await resolveEffectiveCredentialsAsync(input, options.env);
	if (!creds.ok) {
		return { ok: false, models: [], attempts: [], error: creds.error };
	}
	if (!creds.baseUrl) {
		return { ok: false, models: [], attempts: [], error: t("probe.err.noBaseUrl") };
	}

	const urls = buildModelsUrls(creds.baseUrl, creds.api);
	const headers = buildAuthHeaders(creds.api, creds.baseUrl, creds.resolvedKey, creds.resolvedHeaders, creds.authHeader);
	const attempts: string[] = [];
	let lastError = "";
	let allNotFound = true;

	for (const url of urls) {
		try {
			const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
			if (res.status === 404 || res.status === 405 || res.status === 501) {
				attempts.push(`GET ${url} -> ${res.status}`);
				lastError = `HTTP ${res.status}`;
				continue;
			}
			allNotFound = false;
			const ctype = (res.headers.get("content-type") || "").toLowerCase();
			if (!res.ok) {
				const rawErr = await res.text().catch(() => "");
				if (isHtmlPayload(ctype, rawErr)) {
					const htmlMsg = t("probe.err.htmlWall", { status: res.status });
					attempts.push(`GET ${url} -> ${res.status} (HTML)`);
					lastError = htmlMsg;
					continue;
				}
				const errText = rawErr.slice(0, 240);
				attempts.push(`GET ${url} -> ${res.status}`);
				lastError = `HTTP ${res.status}${errText ? `: ${errText}` : ""}`;
				continue;
			}

			const rawBody = await res.text();
			if (isHtmlPayload(ctype, rawBody)) {
				const htmlMsg = t("probe.err.htmlWall", { status: res.status });
				attempts.push(`GET ${url} -> ${res.status} (HTML)`);
				lastError = htmlMsg;
				continue;
			}

			const json = JSON.parse(rawBody) as Record<string, unknown> | unknown[];
			if (!Array.isArray(json) && json && typeof json === "object") {
				const jsonErr = extractJsonErrorEnvelope(json);
				if (jsonErr && !Array.isArray(json.data) && !Array.isArray(json.models) && !Array.isArray(json.result)) {
					const msg = t("probe.err.jsonError200", { msg: jsonErr });
					attempts.push(`GET ${url} -> 200 error`);
					lastError = msg;
					continue;
				}
			}

			let rawList: unknown[] = Array.isArray(json)
				? json
				: Array.isArray((json as Record<string, unknown>).data)
					? ((json as Record<string, unknown>).data as unknown[])
					: Array.isArray((json as Record<string, unknown>).models)
						? ((json as Record<string, unknown>).models as unknown[])
						: Array.isArray((json as Record<string, unknown>).result)
							? ((json as Record<string, unknown>).result as unknown[])
							: [];

			if ((url.endsWith("/api/tags") || isOllamaUrl(creds.baseUrl)) && rawList.length > 0) {
				rawList = await enrichOllamaShow(
					creds.baseUrl,
					rawList.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object")),
					headers,
					fetchImpl,
					timeoutMs,
				);
			}

			const seen = new Set<string>();
			const enriched: EnrichedModelResult[] = [];
			for (const item of rawList) {
				const extracted = extractRemoteModelFields(item);
				if (!extracted || seen.has(extracted.id)) continue;
				seen.add(extracted.id);
				enriched.push(enrichModelMetadata(extracted, catalog));
			}

			attempts.push(`GET ${url} -> ${res.status} (${enriched.length} models)`);
			return { ok: true, models: enriched, attempts };
		} catch (err) {
			allNotFound = false;
			const msg = formatFetchError(err);
			attempts.push(`GET ${url} -> ERROR: ${msg}`);
			lastError = msg;
		}
	}

	if (allNotFound && attempts.length > 0) {
		return {
			ok: false,
			models: [],
			attempts,
			endpointUnsupported: true,
			error: t("probe.err.noModelsEndpoint"),
		};
	}

	return {
		ok: false,
		models: [],
		attempts,
		error: lastError || t("probe.err.discoverFailed"),
	};
}

interface ParsedStreamOutcome {
	text: string;
	reasoningText: string;
	hasUsage: boolean;
	hasToolCall: boolean;
	toolCallName?: string;
	eventsCount: number;
	hasRealData: boolean;
	htmlWall?: boolean;
	jsonError?: string;
}

function parseStreamOrJsonPayload(raw: string, ctype: string, api: ApiProtocol): ParsedStreamOutcome {
	const outcome: ParsedStreamOutcome = {
		text: "",
		reasoningText: "",
		hasUsage: false,
		hasToolCall: false,
		eventsCount: 0,
		hasRealData: false,
	};

	if (isHtmlPayload(ctype, raw)) {
		outcome.htmlWall = true;
		return outcome;
	}

	const trimmedRaw = raw.trim();
	const looksLikeJsonObject = trimmedRaw.startsWith("{") && !trimmedRaw.includes("\ndata:");
	if ((ctype.includes("application/json") || looksLikeJsonObject) && !raw.includes("data:")) {
		try {
			const json = JSON.parse(raw) as Record<string, unknown>;
			const errMsg = extractJsonErrorEnvelope(json);
			if (errMsg) {
				outcome.jsonError = errMsg;
				return outcome;
			}
			if (json.usage) {
				outcome.hasUsage = true;
				outcome.hasRealData = true;
			}
			if (api === "anthropic-messages" && Array.isArray(json.content)) {
				outcome.hasRealData = true;
				for (const blk of json.content as Record<string, unknown>[]) {
					if (blk.type === "text" && typeof blk.text === "string") outcome.text += blk.text;
					if (blk.type === "thinking" && typeof blk.thinking === "string") outcome.reasoningText += blk.thinking;
				}
			} else if (Array.isArray(json.choices) && json.choices[0]) {
				outcome.hasRealData = true;
				const ch = json.choices[0] as Record<string, unknown>;
				const msg = (ch.message || ch.delta) as Record<string, unknown> | undefined;
				if (msg) {
					if (typeof msg.content === "string") outcome.text += msg.content;
					if (typeof msg.reasoning_content === "string") outcome.reasoningText += msg.reasoning_content;
					if (typeof msg.reasoning === "string") outcome.reasoningText += msg.reasoning;
					if (Array.isArray(msg.tool_calls) && msg.tool_calls[0]) {
						outcome.hasToolCall = true;
						const fn = (msg.tool_calls[0] as Record<string, unknown>).function as Record<string, unknown> | undefined;
						if (typeof fn?.name === "string") outcome.toolCallName = fn.name;
					}
				}
			} else if (typeof json.output_text === "string") {
				outcome.text = json.output_text;
				if (json.output_text) outcome.hasRealData = true;
			} else if (Array.isArray(json.candidates)) {
				outcome.hasRealData = true;
				const cand = json.candidates[0] as Record<string, unknown> | undefined;
				const content = cand?.content as Record<string, unknown> | undefined;
				const parts = Array.isArray(content?.parts) ? (content.parts as Record<string, unknown>[]) : [];
				for (const p of parts) {
					if (typeof p.text === "string") {
						if (p.thought === true) outcome.reasoningText += p.text;
						else outcome.text += p.text;
					}
				}
				if (json.usageMetadata) outcome.hasUsage = true;
			}
			if (outcome.hasRealData) outcome.eventsCount = 1;
		} catch {
			// leave empty
		}
		return outcome;
	}

	const isResponsesApi = api === "openai-responses" || api === "azure-openai-responses";

	for (const line of raw.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed.startsWith("data:")) continue;
		const payload = trimmed.slice(5).trim();
		if (!payload || payload === "[DONE]") continue;
		try {
			const evt = JSON.parse(payload) as Record<string, unknown>;
			const evtErr = extractJsonErrorEnvelope(evt);
			if (evtErr && !outcome.hasRealData) {
				outcome.jsonError = evtErr;
				continue;
			}
			outcome.eventsCount += 1;
			if (evt.usage) {
				outcome.hasUsage = true;
				outcome.hasRealData = true;
			}

			if (api === "anthropic-messages") {
				const delta = evt.delta as Record<string, unknown> | undefined;
				if (delta?.type === "text_delta" && typeof delta.text === "string") {
					outcome.text += delta.text;
					outcome.hasRealData = true;
				}
				if (delta?.type === "thinking_delta" && typeof delta.thinking === "string") {
					outcome.reasoningText += delta.thinking;
					outcome.hasRealData = true;
				}
				if (evt.message && (evt.message as Record<string, unknown>).usage) {
					outcome.hasUsage = true;
					outcome.hasRealData = true;
				}
				continue;
			}

			if (isResponsesApi) {
				if (evt.type === "response.output_text.delta" && typeof evt.delta === "string") {
					outcome.text += evt.delta;
					outcome.hasRealData = true;
				}
				if (evt.type === "response.reasoning_summary_text.delta" && typeof evt.delta === "string") {
					outcome.reasoningText += evt.delta;
					outcome.hasRealData = true;
				}
				if (evt.response && (evt.response as Record<string, unknown>).usage) {
					outcome.hasUsage = true;
					outcome.hasRealData = true;
				}
				if (evt.type === "response.completed") {
					outcome.hasRealData = true;
				}
				continue;
			}

			if (Array.isArray(evt.choices) && evt.choices[0]) {
				outcome.hasRealData = true;
				const ch = evt.choices[0] as Record<string, unknown>;
				const delta = (ch.delta || ch.message) as Record<string, unknown> | undefined;
				if (delta) {
					if (typeof delta.content === "string") outcome.text += delta.content;
					if (typeof delta.reasoning_content === "string") outcome.reasoningText += delta.reasoning_content;
					if (typeof delta.reasoning === "string") outcome.reasoningText += delta.reasoning;
					if (Array.isArray(delta.tool_calls) && delta.tool_calls[0]) {
						outcome.hasToolCall = true;
						const fn = (delta.tool_calls[0] as Record<string, unknown>).function as Record<string, unknown> | undefined;
						if (typeof fn?.name === "string") outcome.toolCallName = fn.name;
					}
				}
			}
		} catch {
			// skip partial JSON chunk
		}
	}

	return outcome;
}

async function readStreamOrJsonResponse(res: Response, api: ApiProtocol): Promise<ParsedStreamOutcome> {
	const ctype = (res.headers.get("content-type") || "").toLowerCase();
	const raw = await res.text();
	return parseStreamOrJsonPayload(raw, ctype, api);
}

function inferThinkingFormat(modelId: string): CompatConfig["thinkingFormat"] {
	if (/qwen|qwq|qvq/i.test(modelId)) return "qwen";
	if (/glm|zai/i.test(modelId)) return "zai";
	if (/deepseek/i.test(modelId)) return "deepseek";
	return "deepseek";
}

function validateNonEmptyOutcome(
	parsed: ParsedStreamOutcome,
	status: number,
	durationMs: number,
): ProbeStep | undefined {
	if (parsed.htmlWall) {
		return {
			id: "chat",
			label: t("probe.step.chat"),
			status: "fail",
			durationMs,
			detailKey: "probe.err.htmlWall",
			detailParams: { status },
			detail: t("probe.err.htmlWall", { status }),
		};
	}
	if (parsed.jsonError) {
		return {
			id: "chat",
			label: t("probe.step.chat"),
			status: "fail",
			durationMs,
			detailKey: "probe.err.jsonError200",
			detailParams: { msg: parsed.jsonError },
			detail: t("probe.err.jsonError200", { msg: parsed.jsonError }),
		};
	}
	const hasContent =
		parsed.text.trim().length > 0 ||
		parsed.reasoningText.trim().length > 0 ||
		parsed.hasToolCall ||
		(parsed.eventsCount > 0 && parsed.hasRealData);
	if (!hasContent) {
		return {
			id: "chat",
			label: t("probe.step.chat"),
			status: "fail",
			durationMs,
			detailKey: "probe.err.emptyStream",
			detail: t("probe.err.emptyStream"),
		};
	}
	return undefined;
}

/**
 * Runs an active multi-step probe:
 * 1) credential resolution (`$ENV`, `!cmd`, literal)
 * 2) `/models` discovery (non-fatal when endpoint omits `/models` and a modelId is supplied)
 * 3) live streaming chat completion + compatibility issue auto-detection
 * 4) developer role check (for OpenAI completions when unconfigured)
 * 5) optional minimal tool-calling check
 */
export async function deepProbeProvider(
	input: ProbeTargetInput,
	options: DeepProbeOptions = {},
	fetchImpl: typeof fetch = fetch,
): Promise<ProbeReport> {
	const timeoutMs = options.timeoutMs ?? 20000;
	const steps: ProbeStep[] = [];
	const suggestedCompat: CompatConfig = {};
	const suggestedModelPatch: Partial<ModelConfigJson> = {};

	const creds = await resolveEffectiveCredentialsAsync(input, options.env);
	if (!creds.ok) {
		steps.push({
			id: "auth",
			label: t("probe.step.auth"),
			status: "fail",
			detail: creds.error || creds.detail,
			detailKey: creds.detailKey,
			detailParams: creds.detailParams,
		});
		return { ok: false, providerId: input.providerId, steps, timestamp: Date.now() };
	}
	if (!creds.baseUrl) {
		const msg = t("probe.err.noBaseUrl");
		steps.push({
			id: "auth",
			label: t("probe.step.auth"),
			status: "fail",
			detail: msg,
			detailKey: "probe.err.noBaseUrl",
		});
		return { ok: false, providerId: input.providerId, steps, timestamp: Date.now() };
	}
	steps.push({
		id: "auth",
		label: t("probe.step.auth"),
		status: "pass",
		detail: creds.detail,
		detailKey: creds.detailKey,
		detailParams: creds.detailParams,
	});

	let testModelId = options.modelId?.trim() || input.storedProvider?.models?.[0]?.id || "";
	const tModels0 = Date.now();
	const discovery = await discoverRemoteModels(input, [], fetchImpl, { timeoutMs, env: options.env });
	const tModelsMs = Date.now() - tModels0;

	if (discovery.ok) {
		if (!testModelId && discovery.models.length > 0) {
			testModelId = discovery.models[0].model.id;
		}
		steps.push({
			id: "models",
			label: t("probe.step.models"),
			status: "pass",
			durationMs: tModelsMs,
			detailKey: "probe.models.ok",
			detailParams: { count: discovery.models.length },
			detail: t("probe.models.ok", { count: discovery.models.length }),
		});
	} else if (discovery.endpointUnsupported && testModelId) {
		steps.push({
			id: "models",
			label: t("probe.step.models"),
			status: "warn",
			durationMs: tModelsMs,
			detailKey: "probe.models.unsupportedSkip",
			detailParams: { model: testModelId },
			detail: t("probe.models.unsupportedSkip", { model: testModelId }),
		});
	} else if (testModelId) {
		const errText = discovery.error || t("probe.err.discoverFailed");
		steps.push({
			id: "models",
			label: t("probe.step.models"),
			status: "warn",
			durationMs: tModelsMs,
			detailKey: "probe.models.warnContinue",
			detailParams: { err: errText, model: testModelId },
			detail: t("probe.models.warnContinue", { err: errText, model: testModelId }),
		});
	} else {
		steps.push({
			id: "models",
			label: t("probe.step.models"),
			status: "fail",
			durationMs: tModelsMs,
			detailKey: discovery.error ? undefined : "probe.err.noModelsAndNoTarget",
			detail: discovery.error || t("probe.err.noModelsAndNoTarget"),
		});
		return { ok: false, providerId: input.providerId, steps, timestamp: Date.now() };
	}

	const headers = buildAuthHeaders(creds.api, creds.baseUrl, creds.resolvedKey, creds.resolvedHeaders, creds.authHeader);
	const storedModel = input.storedProvider?.models?.find((m) => m.id === testModelId);
	const mergedCompat: CompatConfig = {
		...(input.storedProvider?.compat || {}),
		...(storedModel?.compat || {}),
		...(input.compat || {}),
	};

	const chatResult = await runChatProbe(
		creds.baseUrl,
		creds.api,
		testModelId,
		headers,
		mergedCompat,
		fetchImpl,
		timeoutMs,
		suggestedCompat,
	);
	steps.push(chatResult.step);

	if (chatResult.detectedReasoning) {
		if (storedModel?.reasoning !== true) {
			suggestedModelPatch.reasoning = true;
		}
		if (!mergedCompat.thinkingFormat && !suggestedCompat.thinkingFormat && creds.api === "openai-completions") {
			const inferred = inferThinkingFormat(testModelId);
			if (inferred) suggestedCompat.thinkingFormat = inferred;
		}
	}

	const ok = chatResult.step.status === "pass" || chatResult.step.status === "warn";

	if (ok) {
		if (creds.api === "openai-completions" && mergedCompat.supportsDeveloperRole === undefined) {
			const devStep = await runDeveloperProbe(
				creds.baseUrl,
				testModelId,
				headers,
				{ ...mergedCompat, ...suggestedCompat },
				fetchImpl,
				timeoutMs,
				suggestedCompat,
			);
			steps.push(devStep);
		} else {
			steps.push({
				id: "developer",
				label: t("probe.step.developer"),
				status: "skip",
				detailKey: "probe.dev.skip",
				detail: t("probe.dev.skip"),
			});
		}
	}

	if (ok && options.testTools) {
		if (creds.api === "openai-completions") {
			const toolStep = await runToolProbe(
				creds.baseUrl,
				testModelId,
				headers,
				{ ...mergedCompat, ...suggestedCompat },
				fetchImpl,
				timeoutMs,
			);
			steps.push(toolStep);
		} else {
			steps.push({
				id: "tools",
				label: t("probe.step.tools"),
				status: "skip",
				detailKey: "probe.tools.skip",
				detailParams: { api: creds.api },
				detail: t("probe.tools.skip", { api: creds.api }),
			});
		}
	}

	const filteredCompat: CompatConfig = {};
	for (const [k, v] of Object.entries(suggestedCompat)) {
		if (v !== undefined && mergedCompat[k] !== v) {
			filteredCompat[k] = v;
		}
	}

	return {
		ok,
		providerId: input.providerId,
		modelId: testModelId,
		endpointUsed: chatResult.endpointUsed,
		latencyMs: chatResult.step.durationMs,
		steps,
		sampleReply: chatResult.sampleReply,
		detectedReasoning: chatResult.detectedReasoning,
		detectedUsage: chatResult.detectedUsage,
		suggestedCompat: Object.keys(filteredCompat).length > 0 ? filteredCompat : undefined,
		suggestedModelPatch: Object.keys(suggestedModelPatch).length > 0 ? suggestedModelPatch : undefined,
		timestamp: Date.now(),
	};
}

function formatChatPassDetail(
	durationMs: number,
	detectedReasoning: boolean,
	reply: string,
	compatHints: string[],
): string {
	const parts = [t("probe.chat.ok", { ms: durationMs })];
	if (detectedReasoning) parts.push(t("probe.chat.reasoning"));
	if (reply) parts.push(t("probe.chat.reply", { reply }));
	if (compatHints.length > 0) parts.push(t("probe.chat.compatHints", { keys: compatHints.join(", ") }));
	return parts.join(" · ");
}

async function runHttpErrorStep(res: Response, durationMs: number): Promise<ProbeStep> {
	const ctype = (res.headers.get("content-type") || "").toLowerCase();
	const raw = await res.text().catch(() => "");
	if (isHtmlPayload(ctype, raw)) {
		return {
			id: "chat",
			label: t("probe.step.chat"),
			status: "fail",
			durationMs,
			detailKey: "probe.err.htmlWall",
			detailParams: { status: res.status },
			detail: t("probe.err.htmlWall", { status: res.status }),
		};
	}
	return {
		id: "chat",
		label: t("probe.step.chat"),
		status: "fail",
		durationMs,
		detail: `HTTP ${res.status}: ${raw.slice(0, 260)}`,
	};
}

async function runChatProbe(
	baseUrl: string,
	api: ApiProtocol,
	modelId: string,
	headers: Record<string, string>,
	compat: CompatConfig,
	fetchImpl: typeof fetch,
	timeoutMs: number,
	suggestedCompat: CompatConfig,
): Promise<{
	step: ProbeStep;
	endpointUsed: string;
	sampleReply?: string;
	detectedReasoning?: boolean;
	detectedUsage?: boolean;
}> {
	const t0 = Date.now();
	let endpointUsed = "";

	if (api === "google-generative-ai") {
		const clean = cleanUrl(baseUrl);
		const root = hasVersionSegment(clean) ? clean : `${clean}/v1beta`;
		endpointUsed = `${root}/models/${encodeURIComponent(modelId)}:generateContent`;
		try {
			const res = await fetchImpl(endpointUsed, {
				method: "POST",
				headers: { ...headers, "Content-Type": "application/json" },
				body: JSON.stringify({
					contents: [{ role: "user", parts: [{ text: "Reply with OK" }] }],
					generationConfig: { maxOutputTokens: 128 },
				}),
				signal: AbortSignal.timeout(timeoutMs),
			});
			const durationMs = Date.now() - t0;
			if (!res.ok) {
				return { endpointUsed, step: await runHttpErrorStep(res, durationMs) };
			}
			const parsed = await readStreamOrJsonResponse(res, api);
			const invalidStep = validateNonEmptyOutcome(parsed, res.status, durationMs);
			if (invalidStep) return { endpointUsed, step: invalidStep };
			const reply = parsed.text.trim().slice(0, 120);
			const detectedReasoning = parsed.reasoningText.length > 0;
			return {
				endpointUsed,
				sampleReply: reply,
				detectedReasoning,
				detectedUsage: parsed.hasUsage,
				step: {
					id: "chat",
					label: t("probe.step.chat"),
					status: "pass",
					durationMs,
					...( !detectedReasoning && !reply ? { detailKey: "probe.chat.ok", detailParams: { ms: durationMs } } : {} ),
					detail: formatChatPassDetail(durationMs, detectedReasoning, reply, []),
				},
			};
		} catch (err) {
			return {
				endpointUsed,
				step: {
					id: "chat",
					label: t("probe.step.chat"),
					status: "fail",
					durationMs: Date.now() - t0,
					detail: formatFetchError(err),
				},
			};
		}
	}

	if (api === "anthropic-messages") {
		endpointUsed = buildEndpointUrl(baseUrl, api, "messages");
		try {
			const res = await fetchImpl(endpointUsed, {
				method: "POST",
				headers: { ...headers, "Content-Type": "application/json" },
				body: JSON.stringify({
					model: modelId,
					max_tokens: 128,
					stream: true,
					messages: [{ role: "user", content: "Reply with OK" }],
				}),
				signal: AbortSignal.timeout(timeoutMs),
			});
			const durationMs = Date.now() - t0;
			if (!res.ok) {
				return { endpointUsed, step: await runHttpErrorStep(res, durationMs) };
			}
			const parsed = await readStreamOrJsonResponse(res, api);
			const invalidStep = validateNonEmptyOutcome(parsed, res.status, durationMs);
			if (invalidStep) return { endpointUsed, step: invalidStep };
			const reply = parsed.text.trim().slice(0, 120);
			const detectedReasoning = parsed.reasoningText.length > 0;
			return {
				endpointUsed,
				sampleReply: reply,
				detectedReasoning,
				detectedUsage: parsed.hasUsage,
				step: {
					id: "chat",
					label: t("probe.step.chat"),
					status: "pass",
					durationMs,
					...( !detectedReasoning && !reply ? { detailKey: "probe.chat.ok", detailParams: { ms: durationMs } } : {} ),
					detail: formatChatPassDetail(durationMs, detectedReasoning, reply, []),
				},
			};
		} catch (err) {
			return {
				endpointUsed,
				step: {
					id: "chat",
					label: t("probe.step.chat"),
					status: "fail",
					durationMs: Date.now() - t0,
					detail: formatFetchError(err),
				},
			};
		}
	}

	if (api === "openai-responses" || api === "azure-openai-responses") {
		endpointUsed = buildEndpointUrl(baseUrl, api, "responses");
		try {
			const res = await fetchImpl(endpointUsed, {
				method: "POST",
				headers: { ...headers, "Content-Type": "application/json" },
				body: JSON.stringify({
					model: modelId,
					input: "Reply with OK",
					...(compat.supportsMaxOutputTokens !== false ? { max_output_tokens: 128 } : {}),
					stream: true,
				}),
				signal: AbortSignal.timeout(timeoutMs),
			});
			const durationMs = Date.now() - t0;
			if (!res.ok) {
				const ctype = (res.headers.get("content-type") || "").toLowerCase();
				const errText = (await res.text().catch(() => "")).slice(0, 260);
				if (isHtmlPayload(ctype, errText)) {
					return {
						endpointUsed,
						step: {
							id: "chat",
							label: t("probe.step.chat"),
							status: "fail",
							durationMs,
							detailKey: "probe.err.htmlWall",
							detailParams: { status: res.status },
							detail: t("probe.err.htmlWall", { status: res.status }),
						},
					};
				}
				if (/max_output_tokens/i.test(errText)) {
					suggestedCompat.supportsMaxOutputTokens = false;
				}
				return {
					endpointUsed,
					step: {
						id: "chat",
						label: t("probe.step.chat"),
						status: "fail",
						durationMs,
						detail: `HTTP ${res.status}: ${errText}`,
					},
				};
			}
			const parsed = await readStreamOrJsonResponse(res, api);
			const invalidStep = validateNonEmptyOutcome(parsed, res.status, durationMs);
			if (invalidStep) return { endpointUsed, step: invalidStep };
			const reply = parsed.text.trim().slice(0, 120);
			const detectedReasoning = parsed.reasoningText.length > 0;
			const compatHints = Object.keys(suggestedCompat);
			return {
				endpointUsed,
				sampleReply: reply,
				detectedReasoning,
				detectedUsage: parsed.hasUsage,
				step: {
					id: "chat",
					label: t("probe.step.chat"),
					status: compatHints.length > 0 ? "warn" : "pass",
					durationMs,
					...( !detectedReasoning && !reply && compatHints.length === 0 ? { detailKey: "probe.chat.ok", detailParams: { ms: durationMs } } : {} ),
					detail: formatChatPassDetail(durationMs, detectedReasoning, reply, compatHints),
				},
			};
		} catch (err) {
			return {
				endpointUsed,
				step: {
					id: "chat",
					label: t("probe.step.chat"),
					status: "fail",
					durationMs: Date.now() - t0,
					detail: formatFetchError(err),
				},
			};
		}
	}

	// Default: openai-completions with intelligent compatibility fallback retry
	endpointUsed = buildEndpointUrl(baseUrl, api, "chat/completions");
	let useMaxCompletionTokens = compat.maxTokensField === "max_completion_tokens";
	let includeUsage = compat.supportsUsageInStreaming !== false;

	for (let attempt = 0; attempt < 3; attempt++) {
		const body: Record<string, unknown> = {
			model: modelId,
			messages: [{ role: "user", content: "Reply with OK" }],
			stream: true,
			[useMaxCompletionTokens ? "max_completion_tokens" : "max_tokens"]: 128,
		};
		if (includeUsage) body.stream_options = { include_usage: true };

		try {
			const res = await fetchImpl(endpointUsed, {
				method: "POST",
				headers: { ...headers, "Content-Type": "application/json" },
				body: JSON.stringify(body),
				signal: AbortSignal.timeout(timeoutMs),
			});
			const durationMs = Date.now() - t0;

			if (!res.ok) {
				const ctype = (res.headers.get("content-type") || "").toLowerCase();
				const rawErr = await res.text().catch(() => "");
				if (isHtmlPayload(ctype, rawErr)) {
					return {
						endpointUsed,
						step: {
							id: "chat",
							label: t("probe.step.chat"),
							status: "fail",
							durationMs,
							detailKey: "probe.err.htmlWall",
							detailParams: { status: res.status },
							detail: t("probe.err.htmlWall", { status: res.status }),
						},
					};
				}
				const errText = rawErr.slice(0, 320);
				if (res.status === 400 || res.status === 422) {
					if (!useMaxCompletionTokens && /max_tokens.*unsupported|use.*max_completion_tokens/i.test(errText)) {
						useMaxCompletionTokens = true;
						suggestedCompat.maxTokensField = "max_completion_tokens";
						continue;
					}
					if (includeUsage && /stream_options|include_usage/i.test(errText)) {
						includeUsage = false;
						suggestedCompat.supportsUsageInStreaming = false;
						continue;
					}
				}
				return {
					endpointUsed,
					step: {
						id: "chat",
						label: t("probe.step.chat"),
						status: "fail",
						durationMs,
						detail: `HTTP ${res.status}: ${errText}`,
					},
				};
			}

			const parsed = await readStreamOrJsonResponse(res, api);
			const invalidStep = validateNonEmptyOutcome(parsed, res.status, durationMs);
			if (invalidStep) return { endpointUsed, step: invalidStep };

			const reply = parsed.text.trim().slice(0, 120);
			const hasThinkTag = /<think>/i.test(parsed.text);
			const detectedReasoning = parsed.reasoningText.length > 0 || hasThinkTag;
			if (hasThinkTag && !compat.requiresThinkingAsText) {
				suggestedCompat.requiresThinkingAsText = true;
			}
			const compatHints = Object.keys(suggestedCompat);
			return {
				endpointUsed,
				sampleReply: reply,
				detectedReasoning,
				detectedUsage: parsed.hasUsage,
				step: {
					id: "chat",
					label: t("probe.step.chat"),
					status: compatHints.length > 0 ? "warn" : "pass",
					durationMs,
					...( !detectedReasoning && !reply && compatHints.length === 0 ? { detailKey: "probe.chat.ok", detailParams: { ms: durationMs } } : {} ),
					detail: formatChatPassDetail(durationMs, detectedReasoning, reply, compatHints),
				},
			};
		} catch (err) {
			return {
				endpointUsed,
				step: {
					id: "chat",
					label: t("probe.step.chat"),
					status: "fail",
					durationMs: Date.now() - t0,
					detail: formatFetchError(err),
				},
			};
		}
	}

	return {
		endpointUsed,
		step: {
			id: "chat",
			label: t("probe.step.chat"),
			status: "fail",
			durationMs: Date.now() - t0,
			detailKey: "probe.err.retryExhausted",
			detail: t("probe.err.retryExhausted"),
		},
	};
}

async function runDeveloperProbe(
	baseUrl: string,
	modelId: string,
	headers: Record<string, string>,
	compat: CompatConfig,
	fetchImpl: typeof fetch,
	timeoutMs: number,
	suggestedCompat: CompatConfig,
): Promise<ProbeStep> {
	const t0 = Date.now();
	const endpoint = buildEndpointUrl(baseUrl, "openai-completions", "chat/completions");
	const maxField = compat.maxTokensField === "max_completion_tokens" ? "max_completion_tokens" : "max_tokens";
	try {
		const res = await fetchImpl(endpoint, {
			method: "POST",
			headers: { ...headers, "Content-Type": "application/json" },
			body: JSON.stringify({
				model: modelId,
				messages: [{ role: "developer", content: "hi" }],
				[maxField]: 8,
				stream: false,
			}),
			signal: AbortSignal.timeout(timeoutMs),
		});
		const durationMs = Date.now() - t0;
		if (res.status === 400 || res.status === 422) {
			suggestedCompat.supportsDeveloperRole = false;
			return {
				id: "developer",
				label: t("probe.step.developer"),
				status: "warn",
				durationMs,
				detailKey: "probe.dev.warnFalse",
				detailParams: { status: res.status },
				detail: t("probe.dev.warnFalse", { status: res.status }),
			};
		}
		if (!res.ok) {
			const errText = (await res.text().catch(() => "")).slice(0, 200);
			return {
				id: "developer",
				label: t("probe.step.developer"),
				status: "warn",
				durationMs,
				detail: `HTTP ${res.status}: ${errText}`,
			};
		}
		return {
			id: "developer",
			label: t("probe.step.developer"),
			status: "pass",
			durationMs,
			detailKey: "probe.dev.pass",
			detail: t("probe.dev.pass"),
		};
	} catch (err) {
		return {
			id: "developer",
			label: t("probe.step.developer"),
			status: "warn",
			durationMs: Date.now() - t0,
			detail: formatFetchError(err),
		};
	}
}

async function runToolProbe(
	baseUrl: string,
	modelId: string,
	headers: Record<string, string>,
	compat: CompatConfig,
	fetchImpl: typeof fetch,
	timeoutMs: number,
): Promise<ProbeStep> {
	const t0 = Date.now();
	const endpoint = buildEndpointUrl(baseUrl, "openai-completions", "chat/completions");
	const maxField = compat.maxTokensField === "max_completion_tokens" ? "max_completion_tokens" : "max_tokens";
	try {
		const res = await fetchImpl(endpoint, {
			method: "POST",
			headers: { ...headers, "Content-Type": "application/json" },
			body: JSON.stringify({
				model: modelId,
				messages: [{ role: "user", content: "Call get_status now." }],
				[maxField]: 64,
				stream: false,
				tools: [
					{
						type: "function",
						function: {
							name: "get_status",
							description: "Return status",
							parameters: { type: "object", properties: {} },
						},
					},
				],
				tool_choice: "auto",
			}),
			signal: AbortSignal.timeout(timeoutMs),
		});
		const durationMs = Date.now() - t0;
		if (!res.ok) {
			const errText = (await res.text().catch(() => "")).slice(0, 200);
			return {
				id: "tools",
				label: t("probe.step.tools"),
				status: "fail",
				durationMs,
				detail: `HTTP ${res.status}: ${errText}`,
			};
		}
		const parsed = await readStreamOrJsonResponse(res, "openai-completions");
		if (parsed.hasToolCall) {
			const name = parsed.toolCallName || "get_status";
			return {
				id: "tools",
				label: t("probe.step.tools"),
				status: "pass",
				durationMs,
				detailKey: "probe.tools.pass",
				detailParams: { name },
				detail: t("probe.tools.pass", { name }),
			};
		}
		return {
			id: "tools",
			label: t("probe.step.tools"),
			status: "warn",
			durationMs,
			detailKey: "probe.tools.warnText",
			detail: t("probe.tools.warnText"),
		};
	} catch (err) {
		return {
			id: "tools",
			label: t("probe.step.tools"),
			status: "fail",
			durationMs: Date.now() - t0,
			detail: formatFetchError(err),
		};
	}
}

import { enrichModelMetadata, extractRemoteModelFields } from "./catalog.ts";
import { t } from "./i18n.ts";
import type {
	ApiProtocol,
	CatalogEntry,
	CompatConfig,
	CostConfig,
	EnrichedModelResult,
	Lang,
	ModelConfigJson,
	ModelOverrideJson,
	ProviderConfigJson,
	ProviderPreset,
	SmartImportProviderEntry,
	SmartImportResult,
	ThinkingLevelMap,
} from "./types.ts";

export function getLocalizedPresets(lang?: Lang): ProviderPreset[] {
	return [
		{
			id: "openai-compat",
			label: t("preset.openai-compat.label", undefined, lang),
			description: t("preset.openai-compat.desc", undefined, lang),
			defaultProviderId: "custom-openai",
			api: "openai-completions",
			defaultBaseUrl: "https://api.example.com/v1",
			defaultApiKey: "$OPENAI_API_KEY",
			hints: [t("preset.openai-compat.h1", undefined, lang), t("preset.openai-compat.h2", undefined, lang)],
		},
		{
			id: "vllm",
			label: t("preset.vllm.label", undefined, lang),
			description: t("preset.vllm.desc", undefined, lang),
			defaultProviderId: "vllm",
			api: "openai-completions",
			defaultBaseUrl: "http://127.0.0.1:8000/v1",
			defaultApiKey: "EMPTY",
			compat: {
				supportsStore: false,
				supportsDeveloperRole: false,
				maxTokensField: "max_tokens",
				thinkingTokenBudgetField: "thinking_token_budget",
			},
			hints: [t("preset.vllm.h1", undefined, lang), t("preset.vllm.h2", undefined, lang)],
		},
		{
			id: "sglang",
			label: t("preset.sglang.label", undefined, lang),
			description: t("preset.sglang.desc", undefined, lang),
			defaultProviderId: "sglang",
			api: "openai-completions",
			defaultBaseUrl: "http://127.0.0.1:30000/v1",
			defaultApiKey: "EMPTY",
			compat: {
				supportsStore: false,
				supportsDeveloperRole: false,
				maxTokensField: "max_tokens",
				thinkingTokenBudgetField: "thinking_budget",
			},
			hints: [t("preset.sglang.h1", undefined, lang)],
		},
		{
			id: "deepseek",
			label: t("preset.deepseek.label", undefined, lang),
			description: t("preset.deepseek.desc", undefined, lang),
			defaultProviderId: "deepseek-custom",
			api: "openai-completions",
			defaultBaseUrl: "https://api.deepseek.com/v1",
			defaultApiKey: "$DEEPSEEK_API_KEY",
			compat: {
				supportsStore: false,
				supportsDeveloperRole: false,
				maxTokensField: "max_tokens",
				thinkingFormat: "deepseek",
				requiresReasoningContentOnAssistantMessages: true,
			},
			sampleModels: [
				{
					id: "deepseek-chat",
					name: "DeepSeek Chat",
					reasoning: false,
					input: ["text"],
					contextWindow: 128000,
					maxTokens: 65536,
				},
				{
					id: "deepseek-reasoner",
					name: "DeepSeek Reasoner",
					reasoning: true,
					input: ["text"],
					contextWindow: 128000,
					maxTokens: 65536,
				},
			],
			hints: [t("preset.deepseek.h1", undefined, lang)],
		},
		{
			id: "glm",
			label: t("preset.glm.label", undefined, lang),
			description: t("preset.glm.desc", undefined, lang),
			defaultProviderId: "glm-custom",
			api: "openai-completions",
			defaultBaseUrl: "https://open.bigmodel.cn/api/paas/v4",
			defaultApiKey: "$ZAI_API_KEY",
			compat: {
				supportsStore: false,
				supportsDeveloperRole: false,
				thinkingFormat: "zai",
			},
			hints: [t("preset.glm.h1", undefined, lang)],
		},
		{
			id: "ark",
			label: t("preset.ark.label", undefined, lang),
			description: t("preset.ark.desc", undefined, lang),
			defaultProviderId: "volces-ark",
			api: "openai-completions",
			defaultBaseUrl: "https://ark.cn-beijing.volces.com/api/v3",
			defaultApiKey: "$ARK_API_KEY",
			compat: {
				supportsStore: false,
				supportsDeveloperRole: false,
			},
			hints: [t("preset.ark.h1", undefined, lang)],
		},
		{
			id: "anthropic-compat",
			label: t("preset.anthropic-compat.label", undefined, lang),
			description: t("preset.anthropic-compat.desc", undefined, lang),
			defaultProviderId: "anthropic-proxy",
			api: "anthropic-messages",
			defaultBaseUrl: "https://api.anthropic.com",
			defaultApiKey: "$ANTHROPIC_API_KEY",
			hints: [t("preset.anthropic-compat.h1", undefined, lang)],
		},
		{
			id: "ollama",
			label: t("preset.ollama.label", undefined, lang),
			description: t("preset.ollama.desc", undefined, lang),
			defaultProviderId: "ollama",
			api: "openai-completions",
			defaultBaseUrl: "http://127.0.0.1:11434/v1",
			defaultApiKey: "ollama",
			compat: {
				supportsStore: false,
				supportsDeveloperRole: false,
			},
			hints: [t("preset.ollama.h1", undefined, lang)],
		},
		{
			id: "builtin-override",
			label: t("preset.builtin-override.label", undefined, lang),
			description: t("preset.builtin-override.desc", undefined, lang),
			defaultProviderId: "anthropic",
			api: "anthropic-messages",
			defaultBaseUrl: "https://proxy.example.com",
			defaultApiKey: "",
			isBuiltinOverride: true,
			hints: [t("preset.builtin-override.h1", undefined, lang)],
		},
	];
}

export const PROVIDER_PRESETS: ProviderPreset[] = getLocalizedPresets("zh");

export function getPresetById(id: string, lang?: Lang): ProviderPreset | undefined {
	return getLocalizedPresets(lang).find((p) => p.id === id);
}

/**
 * Normalizes a raw chat/responses/messages endpoint URL down to its API base URL.
 */
export function normalizeBaseUrl(rawUrl: string): { baseUrl: string; detectedApi?: ApiProtocol } {
	let url = rawUrl.trim().replace(/\/+$/, "");
	let detectedApi: ApiProtocol | undefined;

	if (/\/chat\/completions$/i.test(url)) {
		url = url.replace(/\/chat\/completions$/i, "");
		detectedApi = "openai-completions";
	} else if (/\/responses$/i.test(url)) {
		url = url.replace(/\/responses$/i, "");
		detectedApi = "openai-responses";
	} else if (/\/messages$/i.test(url)) {
		url = url.replace(/\/messages$/i, "");
		detectedApi = "anthropic-messages";
	} else if (/\/models$/i.test(url)) {
		url = url.replace(/\/models$/i, "");
	} else if (/\/completions$/i.test(url)) {
		url = url.replace(/\/completions$/i, "");
		detectedApi = "openai-completions";
	}

	return { baseUrl: url, detectedApi };
}

export function suggestProviderId(baseUrl?: string, fallback = "custom-provider"): string {
	if (!baseUrl) return fallback;
	try {
		const u = new URL(baseUrl);
		const host = u.hostname.toLowerCase();
		if (host === "open.bigmodel.cn") return "zhipu-glm";
		if (host === "generativelanguage.googleapis.com") return "google-gemini";
		if (host === "127.0.0.1" || host === "localhost") {
			if (u.port === "11434") return "ollama";
			if (u.port === "8000") return "vllm";
			if (u.port === "30000") return "sglang";
			return u.port ? `local-${u.port}` : "local";
		}
		if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
			if (u.port === "11434") return "ollama";
			if (u.port === "8000") return "vllm";
			if (u.port === "30000") return "sglang";
			return u.port ? `selfhosted-${u.port}` : `selfhosted-${host.split(".").slice(-2).join("-")}`;
		}
		const parts = host
			.split(".")
			.filter((p) => !["api", "www", "gateway", "cn-beijing", "com", "cn", "ai", "io", "net", "org", "dev"].includes(p));
		const slug = (parts[0] || host.split(".")[0] || fallback).replace(/[^a-z0-9-_]/g, "-");
		return slug || fallback;
	} catch {
		return fallback;
	}
}

function unquote(val: string): string {
	let t = val.trim();
	// Strip trailing SDK punctuation outside quotes
	while (t && !t.startsWith('"') && !t.startsWith("'") && /[,;)]$/.test(t)) {
		t = t.slice(0, -1).trim();
	}
	if (t.endsWith(",") || t.endsWith(";")) {
		const body = t.slice(0, -1).trim();
		if ((body.startsWith('"') && body.endsWith('"')) || (body.startsWith("'") && body.endsWith("'"))) {
			t = body;
		}
	}
	if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
		return t.slice(1, -1);
	}
	// Strip trailing paren if e.g. `api_key="sk-123")`
	const m = t.match(/^(["'])(.*)\1[\s,;)]*$/);
	if (m) return m[2];
	return t;
}

function decodeAnsiCChar(ch: string): string {
	switch (ch) {
		case "n":
			return "\n";
		case "r":
			return "\r";
		case "t":
			return "\t";
		case "\\":
			return "\\";
		case "'":
			return "'";
		case '"':
			return '"';
		default:
			return ch;
	}
}

function tokenizeShellArgs(raw: string): string[] {
	const joined = raw.replace(/\\\r?\n/g, " ").replace(/\^\r?\n/g, " ");
	const tokens: string[] = [];
	let current = "";
	let quote: "'" | '"' | "$'" | null = null;

	for (let i = 0; i < joined.length; i++) {
		const ch = joined[i];
		if (quote) {
			if (quote === "$'") {
				if (ch === "\\" && i + 1 < joined.length) {
					current += decodeAnsiCChar(joined[i + 1]);
					i += 1;
					continue;
				}
				if (ch === "'") {
					quote = null;
					continue;
				}
				current += ch;
				continue;
			}
			if (ch === "\\" && quote === '"' && i + 1 < joined.length) {
				current += joined[i + 1];
				i += 1;
				continue;
			}
			if (ch === quote) {
				quote = null;
				continue;
			}
			current += ch;
		} else if (ch === "$" && joined[i + 1] === "'") {
			quote = "$'";
			i += 1;
		} else if (ch === "'" || ch === '"') {
			quote = ch;
		} else if (/\s/.test(ch)) {
			if (current) {
				tokens.push(current);
				current = "";
			}
		} else {
			current += ch;
		}
	}
	if (current) tokens.push(current);
	return tokens;
}

function applySmartCompatSuggestion(
	config: ProviderConfigJson,
	enrichedModels: EnrichedModelResult[],
): ProviderConfigJson {
	const candidates = enrichedModels.map((m) => m.suggestedCompat).filter((c): c is CompatConfig => Boolean(c));
	if (candidates.length === 0) return config;

	let autoCompat: CompatConfig | undefined;
	if (enrichedModels.length === 1) {
		autoCompat = { ...candidates[0] };
	} else {
		// Only promote keys that all compat-bearing models agree on
		const shared: CompatConfig = {};
		const first = candidates[0];
		for (const [k, v] of Object.entries(first)) {
			if (v === undefined) continue;
			if (candidates.every((c) => JSON.stringify(c[k]) === JSON.stringify(v))) {
				shared[k] = v;
			}
		}
		if (Object.keys(shared).length > 0) autoCompat = shared;
	}

	if (!autoCompat) return config;
	return {
		...config,
		compat: {
			...autoCompat,
			...(config.compat || {}),
		},
	};
}

const CURL_NON_ENDPOINT_URL_FLAGS = new Set([
	"-x",
	"--proxy",
	"-e",
	"--referer",
	"--interface",
	"--resolve",
	"--connect-to",
	"--unix-socket",
	"--preproxy",
	"--noproxy",
]);

function parseCurlImport(raw: string, catalog: ReadonlyArray<CatalogEntry>, lang?: Lang): SmartImportResult {
	const tokens = tokenizeShellArgs(raw);
	let rawUrl = "";
	let bodyStr = "";
	const headers: Record<string, string> = {};
	let apiKey = "";
	let usedBearer = false;
	let detectedApi: ApiProtocol | undefined;
	const warnings: string[] = [];

	const processHeader = (hdr: string): void => {
		const idx = hdr.indexOf(":");
		if (idx <= 0) return;
		const key = hdr.slice(0, idx).trim();
		const val = hdr.slice(idx + 1).trim();
		const lower = key.toLowerCase();
		if (lower === "authorization" && /^bearer\s+/i.test(val)) {
			apiKey = val.replace(/^bearer\s+/i, "").trim();
			usedBearer = true;
		} else if (lower === "x-api-key") {
			apiKey = val;
			detectedApi = "anthropic-messages";
		} else if (lower === "x-goog-api-key") {
			apiKey = val;
			detectedApi = "google-generative-ai";
		} else if (lower === "api-key") {
			apiKey = val;
			detectedApi = "azure-openai-responses";
		} else if (lower !== "content-type" && lower !== "accept") {
			headers[key] = val;
		}
	};

	for (let i = 0; i < tokens.length; i++) {
		const tok = tokens[i];
		if (tok === "curl") continue;
		if (CURL_NON_ENDPOINT_URL_FLAGS.has(tok)) {
			i += 1;
			continue;
		}
		if (tok === "-H" || tok === "--header") {
			processHeader(tokens[++i] || "");
			continue;
		}
		if (tok.startsWith("-H") && tok.length > 2) {
			processHeader(tok.slice(2));
			continue;
		}
		if (tok.startsWith("--header=")) {
			processHeader(tok.slice(9));
			continue;
		}
		if (tok === "-d" || tok === "--data" || tok === "--data-raw" || tok === "--data-binary" || tok === "--json") {
			bodyStr = tokens[++i] || "";
			continue;
		}
		if (tok.startsWith("-d") && tok.length > 2) {
			bodyStr = tok.slice(2);
			continue;
		}
		for (const prefix of ["--data=", "--data-raw=", "--data-binary=", "--json="]) {
			if (tok.startsWith(prefix)) {
				bodyStr = tok.slice(prefix.length);
				break;
			}
		}
		if (tok.startsWith("--url=")) {
			if (!rawUrl) rawUrl = tok.slice(6);
			continue;
		}
		if (tok === "--url") {
			const next = tokens[++i] || "";
			if (!rawUrl && next) rawUrl = next;
			continue;
		}
		if (!rawUrl && /^https?:\/\//i.test(tok)) {
			rawUrl = tok;
		}
	}

	if (!rawUrl) {
		return { ok: false, format: "curl", providers: [], warnings, error: t("import.err.noCurlUrl", undefined, lang) };
	}

	const norm = normalizeBaseUrl(rawUrl);
	const api = norm.detectedApi || detectedApi || "openai-completions";
	let models: ModelConfigJson[] = [];
	if (bodyStr) {
		try {
			const body = JSON.parse(bodyStr) as Record<string, unknown>;
			if (typeof body.model === "string" && body.model.trim()) {
				models = [{ id: body.model.trim() }];
			}
		} catch {
			warnings.push(t("import.warn.badCurlJson", undefined, lang));
		}
	}

	const enrichedModels = models.map((m) => enrichModelMetadata(m, catalog));
	const id = suggestProviderId(norm.baseUrl);
	let config: ProviderConfigJson = {
		baseUrl: norm.baseUrl,
		api,
		...(apiKey ? { apiKey } : {}),
		...(api === "anthropic-messages" && usedBearer ? { authHeader: true } : {}),
		...(Object.keys(headers).length > 0 ? { headers } : {}),
		...(enrichedModels.length > 0 ? { models: enrichedModels.map((e) => e.model) } : {}),
	};
	config = applySmartCompatSuggestion(config, enrichedModels);

	return {
		ok: true,
		format: "curl",
		providers: [{ id, config, enrichedModels }],
		warnings,
	};
}

function enrichAndPreserveModel(item: unknown, catalog: ReadonlyArray<CatalogEntry>): EnrichedModelResult | null {
	const extracted = extractRemoteModelFields(item);
	if (!extracted) return null;
	const enriched = enrichModelMetadata(extracted, catalog);

	if (item && typeof item === "object" && !Array.isArray(item)) {
		const raw = item as Record<string, unknown>;
		const m: ModelConfigJson = { ...enriched.model };
		const sources = { ...enriched.sources };

		if (typeof raw.name === "string" && raw.name.trim()) {
			m.name = raw.name.trim();
			sources.name = "manual";
		}
		if (typeof raw.api === "string" && raw.api.trim()) m.api = raw.api.trim();
		if (typeof raw.baseUrl === "string" && raw.baseUrl.trim()) m.baseUrl = raw.baseUrl.trim();
		if (typeof raw.reasoning === "boolean") {
			m.reasoning = raw.reasoning;
			sources.reasoning = "manual";
		}
		if (raw.thinkingLevelMap && typeof raw.thinkingLevelMap === "object") {
			m.thinkingLevelMap = raw.thinkingLevelMap as ThinkingLevelMap;
			sources.thinkingLevelMap = "manual";
		}
		if (Array.isArray(raw.input)) {
			const valid = raw.input.filter((x): x is "text" | "image" => x === "text" || x === "image");
			if (valid.length > 0) {
				m.input = valid;
				sources.input = "manual";
			}
		}
		if (raw.inputLimits && typeof raw.inputLimits === "object") {
			m.inputLimits = raw.inputLimits as Record<string, unknown>;
		}
		if (raw.cost && typeof raw.cost === "object") {
			m.cost = raw.cost as CostConfig;
			sources.cost = "manual";
		}
		if (raw.promptCache && typeof raw.promptCache === "object") {
			m.promptCache = raw.promptCache as { short?: number; long?: number };
		}
		if (typeof raw.contextWindow === "number" && raw.contextWindow > 0) {
			m.contextWindow = raw.contextWindow;
			sources.contextWindow = "manual";
		}
		if (typeof raw.maxTokens === "number" && raw.maxTokens > 0) {
			m.maxTokens = raw.maxTokens;
			sources.maxTokens = "manual";
		}
		if (raw.samplingParams && typeof raw.samplingParams === "object") {
			m.samplingParams = raw.samplingParams as Record<string, unknown>;
		}
		if (raw.samplingParamsByThinkingLevel && typeof raw.samplingParamsByThinkingLevel === "object") {
			m.samplingParamsByThinkingLevel = raw.samplingParamsByThinkingLevel as Record<string, Record<string, unknown>>;
		}
		if (raw.headers && typeof raw.headers === "object") {
			m.headers = raw.headers as Record<string, string>;
		}
		if (raw.compat && typeof raw.compat === "object") {
			m.compat = raw.compat as CompatConfig;
		}
		return { ...enriched, model: m, sources };
	}

	return enriched;
}

function parseRawModelsListField(raw: Record<string, unknown>): unknown[] {
	if (Array.isArray(raw.models)) return raw.models;
	if (typeof raw.models === "string" && raw.models.trim()) {
		return raw.models.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
	}
	if (Array.isArray(raw.modelList)) return raw.modelList;
	if (typeof raw.modelList === "string" && raw.modelList.trim()) {
		return raw.modelList.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
	}
	if (typeof raw.model === "string" && raw.model.trim()) return [raw.model.trim()];
	return [];
}

function hasProviderSignals(raw: Record<string, unknown>): boolean {
	return Boolean(
		typeof raw.baseUrl === "string" ||
			typeof raw.base_url === "string" ||
			typeof raw.apiHost === "string" ||
			typeof raw.api_host === "string" ||
			typeof raw.apiBase === "string" ||
			typeof raw.api_base === "string" ||
			typeof raw.openaiBaseUrl === "string" ||
			typeof raw.openai_base_url === "string" ||
			typeof raw.url === "string" ||
			typeof raw.endpoint === "string" ||
			typeof raw.apiKey === "string" ||
			typeof raw.api_key === "string" ||
			typeof raw.key === "string" ||
			typeof raw.token === "string" ||
			typeof raw.api === "string" ||
			typeof raw.oauth === "string" ||
			raw.models !== undefined ||
			raw.modelList !== undefined ||
			typeof raw.model === "string" ||
			(raw.headers && typeof raw.headers === "object") ||
			(raw.compat && typeof raw.compat === "object") ||
			(raw.modelOverrides && typeof raw.modelOverrides === "object"),
	);
}

function isSingleModelConfig(raw: Record<string, unknown>): boolean {
	if (typeof raw.id !== "string" || !raw.id.trim()) return false;
	return Boolean(
		typeof raw.contextWindow === "number" ||
			typeof raw.maxTokens === "number" ||
			typeof raw.reasoning === "boolean" ||
			Array.isArray(raw.input) ||
			(raw.cost && typeof raw.cost === "object") ||
			(raw.compat && typeof raw.compat === "object") ||
			(raw.thinkingLevelMap && typeof raw.thinkingLevelMap === "object") ||
			(raw.samplingParams && typeof raw.samplingParams === "object") ||
			(raw.inputLimits && typeof raw.inputLimits === "object") ||
			(raw.promptCache && typeof raw.promptCache === "object"),
	);
}

function normalizeProviderObject(
	raw: Record<string, unknown>,
	catalog: ReadonlyArray<CatalogEntry>,
): { config: ProviderConfigJson; enrichedModels: EnrichedModelResult[] } {
	const rawUrl =
		(typeof raw.baseUrl === "string" && raw.baseUrl) ||
		(typeof raw.base_url === "string" && raw.base_url) ||
		(typeof raw.apiHost === "string" && raw.apiHost) ||
		(typeof raw.api_host === "string" && raw.api_host) ||
		(typeof raw.apiBase === "string" && raw.apiBase) ||
		(typeof raw.api_base === "string" && raw.api_base) ||
		(typeof raw.openaiBaseUrl === "string" && raw.openaiBaseUrl) ||
		(typeof raw.openai_base_url === "string" && raw.openai_base_url) ||
		(typeof raw.url === "string" && raw.url) ||
		(typeof raw.endpoint === "string" && raw.endpoint) ||
		"";
	const norm = rawUrl ? normalizeBaseUrl(rawUrl) : { baseUrl: "", detectedApi: undefined };

	const rawKey =
		(typeof raw.apiKey === "string" && raw.apiKey) ||
		(typeof raw.api_key === "string" && raw.api_key) ||
		(typeof raw.key === "string" && raw.key) ||
		(typeof raw.token === "string" && raw.token) ||
		"";

	const rawApi = typeof raw.api === "string" ? raw.api : norm.detectedApi || "openai-completions";
	const rawModelsList = parseRawModelsListField(raw);

	const enrichedModels: EnrichedModelResult[] = [];
	for (const item of rawModelsList) {
		const enriched = enrichAndPreserveModel(item, catalog);
		if (enriched) enrichedModels.push(enriched);
	}

	let config: ProviderConfigJson = {
		...(typeof raw.name === "string" && raw.name ? { name: raw.name } : {}),
		...(norm.baseUrl ? { baseUrl: norm.baseUrl } : {}),
		api: rawApi,
		...(rawKey ? { apiKey: rawKey } : {}),
		...(typeof raw.oauth === "string" && raw.oauth ? { oauth: raw.oauth } : {}),
		...(raw.headers && typeof raw.headers === "object" ? { headers: raw.headers as Record<string, string> } : {}),
		...(raw.compat && typeof raw.compat === "object" ? { compat: raw.compat as CompatConfig } : {}),
		...(raw.authHeader === true ? { authHeader: true } : {}),
		...(raw.modelOverrides && typeof raw.modelOverrides === "object"
			? { modelOverrides: raw.modelOverrides as Record<string, ModelOverrideJson> }
			: {}),
		...(enrichedModels.length > 0 ? { models: enrichedModels.map((e) => e.model) } : {}),
	};
	config = applySmartCompatSuggestion(config, enrichedModels);

	return { config, enrichedModels };
}

function parseJsonImport(raw: string, catalog: ReadonlyArray<CatalogEntry>, lang?: Lang): SmartImportResult {
	const warnings: string[] = [];
	try {
		const parsed = JSON.parse(raw) as unknown;
		if (!parsed || typeof parsed !== "object") {
			return { ok: false, format: "json", providers: [], warnings, error: t("import.err.jsonType", undefined, lang) };
		}

		const providers: SmartImportProviderEntry[] = [];
		const obj = parsed as Record<string, unknown>;

		if (Array.isArray(parsed)) {
			const enrichedModels = parsed
				.map((m) => enrichAndPreserveModel(m, catalog))
				.filter((m): m is EnrichedModelResult => m !== null);
			if (enrichedModels.length === 0) {
				return {
					ok: false,
					format: "json",
					providers: [],
					warnings,
					error: t("import.err.noArrayModels", undefined, lang),
				};
			}
			const config = applySmartCompatSuggestion(
				{ api: "openai-completions", models: enrichedModels.map((e) => e.model) },
				enrichedModels,
			);
			providers.push({ id: "imported-models", config, enrichedModels });
			warnings.push(t("import.warn.missingBaseUrl", undefined, lang));
			return { ok: true, format: "json", providers, warnings };
		}

		// Standard Pi models.json: { providers: { ... } }
		if (obj.providers && typeof obj.providers === "object" && !Array.isArray(obj.providers)) {
			for (const [id, p] of Object.entries(obj.providers as Record<string, unknown>)) {
				if (!p || typeof p !== "object" || Array.isArray(p)) continue;
				const normalized = normalizeProviderObject(p as Record<string, unknown>, catalog);
				providers.push({ id, ...normalized });
			}
			if (providers.length === 0) {
				return { ok: false, format: "json", providers: [], warnings, error: t("import.err.noProviders", undefined, lang) };
			}
			return { ok: true, format: "json", providers, warnings };
		}

		// Raw /v1/models response: { data: [...] } (or { models: [...] } without provider baseUrl/apiKey)
		if (!hasProviderSignals(obj) && Array.isArray(obj.data)) {
			const enrichedModels = obj.data
				.map((m) => enrichAndPreserveModel(m, catalog))
				.filter((m): m is EnrichedModelResult => m !== null);
			if (enrichedModels.length === 0) {
				return {
					ok: false,
					format: "json",
					providers: [],
					warnings,
					error: t("import.err.noArrayModels", undefined, lang),
				};
			}
			const config = applySmartCompatSuggestion(
				{ api: "openai-completions", models: enrichedModels.map((e) => e.model) },
				enrichedModels,
			);
			providers.push({ id: "imported-models", config, enrichedModels });
			warnings.push(t("import.warn.missingBaseUrl", undefined, lang));
			return { ok: true, format: "json", providers, warnings };
		}

		// Single Pi ModelConfigJson object
		if (!hasProviderSignals(obj) && isSingleModelConfig(obj)) {
			const enriched = enrichAndPreserveModel(obj, catalog);
			if (enriched) {
				const config = applySmartCompatSuggestion(
					{ api: enriched.model.api || "openai-completions", models: [enriched.model] },
					[enriched],
				);
				providers.push({ id: "imported-models", config, enrichedModels: [enriched] });
				warnings.push(t("import.warn.missingBaseUrl", undefined, lang));
				return { ok: true, format: "json", providers, warnings };
			}
		}

		// Bare provider map: { providerA: { baseUrl, ... }, providerB: { ... } }
		if (!hasProviderSignals(obj)) {
			for (const [id, val] of Object.entries(obj)) {
				if (!val || typeof val !== "object" || Array.isArray(val)) continue;
				const rec = val as Record<string, unknown>;
				if (!hasProviderSignals(rec)) continue;
				const normalized = normalizeProviderObject(rec, catalog);
				providers.push({ id, ...normalized });
			}
			if (providers.length > 0) {
				return { ok: true, format: "json", providers, warnings };
			}
			return {
				ok: false,
				format: "json",
				providers: [],
				warnings,
				error: t("import.err.unrecognizedJson", undefined, lang),
			};
		}

		const normalized = normalizeProviderObject(obj, catalog);
		const id =
			(typeof obj.id === "string" && obj.id.trim()) ||
			(typeof obj.provider === "string" && obj.provider.trim()) ||
			suggestProviderId(normalized.config.baseUrl);
		providers.push({ id, ...normalized });
		if (!normalized.config.baseUrl) {
			warnings.push(t("import.warn.missingBaseUrl", undefined, lang));
		}
		return { ok: true, format: "json", providers, warnings };
	} catch (err) {
		return {
			ok: false,
			format: "json",
			providers: [],
			warnings,
			error: t("import.err.jsonParse", { msg: err instanceof Error ? err.message : String(err) }, lang),
		};
	}
}

function normalizeSdkEnvExpr(val: string): string {
	const procMatch = val.match(/^process\.env\.([A-Za-z_][A-Za-z0-9_]*)$/);
	if (procMatch) return `$${procMatch[1]}`;
	const pyEnvMatch = val.match(/^os\.(?:environ(?:\.get)?|getenv)\(\s*["']([A-Za-z_][A-Za-z0-9_]*)["']/) ||
		val.match(/^os\.environ\[\s*["']([A-Za-z_][A-Za-z0-9_]*)["']\s*\]/);
	if (pyEnvMatch) return `$${pyEnvMatch[1]}`;
	return val;
}

function parseEnvOrTextImport(raw: string, catalog: ReadonlyArray<CatalogEntry>, lang?: Lang): SmartImportResult {
	const warnings: string[] = [];
	const lines = raw
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter((l) => l && !l.startsWith("#") && !l.startsWith("//"));

	let baseUrl = "";
	let apiKey = "";
	let api: ApiProtocol | undefined;
	const modelIds: string[] = [];
	let looksLikeEnv = false;

	const assignField = (rawKey: string, rawVal: string): boolean => {
		const k = rawKey.trim().toUpperCase();
		let v = unquote(rawVal);
		v = normalizeSdkEnvExpr(v);
		if (!v) return false;

		if (/BASE_?URL|ENDPOINT|API_?BASE|API_?URL|HOST/.test(k)) {
			baseUrl = v;
			if (k.includes("ANTHROPIC")) api = "anthropic-messages";
			return true;
		}
		if (/API_?KEY|AUTH_?TOKEN|ACCESS_?TOKEN|SECRET_?KEY|KEY$|TOKEN$/.test(k)) {
			apiKey = v;
			if (k.includes("ANTHROPIC")) api = "anthropic-messages";
			return true;
		}
		if (/^MODELS?$|MODEL_?ID/.test(k)) {
			for (const m of v.split(/[\s,]+/)) {
				if (m.trim()) modelIds.push(m.trim());
			}
			return true;
		}
		return false;
	};

	for (const line of lines) {
		const cleaned = line.replace(/^export\s+/, "");

		// 1) Standard .env KEY=VAL (skip function calls like `resp = client.create(model="...")`)
		const kvMatch = cleaned.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/);
		if (kvMatch && !kvMatch[2].includes("(")) {
			if (assignField(kvMatch[1], kvMatch[2])) {
				looksLikeEnv = true;
				continue;
			}
		}

		// 2) Colon key-value notes: "Base URL: https://...", "API Key: sk-..."
		const colonNote = cleaned.match(
			/^(Base\s*URL|Endpoint|API\s*Base|API\s*Key|Auth\s*Token|Access\s*Token|Models?|Model\s*ID)\s*:\s*(.+)$/i,
		);
		if (colonNote) {
			assignField(colonNote[1].replace(/\s+/g, "_"), colonNote[2]);
			continue;
		}

		// 3) Python / JS OpenAI SDK inline assignments (e.g. base_url="...", apiKey: '...', model="...")
		const sdkMatches = cleaned.matchAll(
			/\b(base_url|baseURL|api_key|apiKey|model)\s*[:=]\s*("[^"]*"|'[^']*'|process\.env\.[A-Za-z0-9_]+|os\.environ(?:\.get)?\([^)]*\)|os\.environ\[[^\]]+\]|os\.getenv\([^)]*\)|[^\s,;)}]+)/g,
		);
		let matchedSdk = false;
		for (const m of sdkMatches) {
			matchedSdk = true;
			assignField(m[1], m[2]);
		}
		if (matchedSdk) continue;

		// 4) Freeform URL / Bearer / sk- token extraction
		const urlMatch = line.match(/https?:\/\/[^\s"'`),;]+/i);
		if (urlMatch && !baseUrl) {
			baseUrl = urlMatch[0];
		}
		const bearerMatch = line.match(/(?:Bearer|x-api-key:?|api[_-]?key:?)\s*([^\s"'`),;]+)/i);
		if (bearerMatch && !apiKey) {
			apiKey = bearerMatch[1];
		} else if (!apiKey && /\bsk-[A-Za-z0-9._-]{8,}\b/.test(line)) {
			const sk = line.match(/\bsk-[A-Za-z0-9._-]{8,}\b/);
			if (sk) apiKey = sk[0];
		}
	}

	if (!baseUrl && !apiKey && modelIds.length === 0) {
		return {
			ok: false,
			format: "unknown",
			providers: [],
			warnings,
			error: t("import.err.unrecognized", undefined, lang),
		};
	}

	const norm = baseUrl ? normalizeBaseUrl(baseUrl) : { baseUrl: "", detectedApi: undefined };
	const finalApi = norm.detectedApi || api || "openai-completions";
	const enrichedModels = Array.from(new Set(modelIds)).map((id) => enrichModelMetadata({ id }, catalog));
	const id = suggestProviderId(norm.baseUrl);
	let config: ProviderConfigJson = {
		...(norm.baseUrl ? { baseUrl: norm.baseUrl } : {}),
		api: finalApi,
		...(apiKey ? { apiKey } : {}),
		...(enrichedModels.length > 0 ? { models: enrichedModels.map((e) => e.model) } : {}),
	};
	config = applySmartCompatSuggestion(config, enrichedModels);

	if (!norm.baseUrl) warnings.push(t("import.warn.missingBaseUrl", undefined, lang));

	return {
		ok: true,
		format: looksLikeEnv ? "env" : "text",
		providers: [{ id, config, enrichedModels }],
		warnings,
	};
}

/**
 * Parses pasted cURL commands, JSON fragments (`models.json`, `/v1/models`, or single provider),
 * `.env` lines, Python/JS SDK snippets, or freeform URL + API key snippets into normalized provider drafts.
 */
export function parseSmartImport(
	rawText: string,
	catalog: ReadonlyArray<CatalogEntry>,
	lang?: Lang,
): SmartImportResult {
	const trimmed = rawText.trim();
	if (!trimmed) {
		return { ok: false, format: "unknown", providers: [], warnings: [], error: t("import.err.empty", undefined, lang) };
	}

	// Strip leading `#` comment lines and `export VAR=...` lines before checking for `curl`
	const nonCommentLines = trimmed.split(/\r?\n/).filter((l) => !/^\s*#/.test(l));
	const curlCheckLines = [...nonCommentLines];
	while (curlCheckLines.length > 0 && /^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=/.test(curlCheckLines[0])) {
		curlCheckLines.shift();
	}
	const curlCandidate = curlCheckLines.join("\n").trim();
	if (/^\s*curl\b/i.test(curlCandidate)) {
		return parseCurlImport(curlCandidate, catalog, lang);
	}

	if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
		return parseJsonImport(trimmed, catalog, lang);
	}
	return parseEnvOrTextImport(trimmed, catalog, lang);
}

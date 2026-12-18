import { readJsonSafe } from "./store.ts";
import type {
	CatalogEntry,
	CompatConfig,
	CostConfig,
	EnrichedModelResult,
	ModelConfigJson,
	ModelFieldSources,
	ThinkingLevelMap,
} from "./types.ts";

interface FamilyProfile {
	pattern: RegExp;
	reasoning?: boolean;
	vision?: boolean;
	contextWindow?: number;
	maxTokens?: number;
	thinkingLevelMap?: ThinkingLevelMap;
	suggestedCompat?: CompatConfig;
}

const VARIANT_SUFFIX_RE =
	/(?::[a-z0-9._-]+|-(?:nvfp4|fp8|fp4|bf16|fp16|int4|int8|w4a16|mxfp4|awq|gptq|gguf|instruct|chat|preview|latest|exp|ga|beta|free|\d{4}|\d{6,8}))+$/gi;

/**
 * Fallback inference rules for modern 2025-2026 models when neither the remote
 * endpoint nor Pi's catalog has an exact entry.
 */
const FAMILY_PROFILES: FamilyProfile[] = [
	{
		pattern: /deepseek[-_.]?v4(?:\.\d+)?[-_.]?flash|deepseek[-_.]?flash/i,
		reasoning: true,
		vision: true,
		contextWindow: 1000000,
		maxTokens: 384000,
		thinkingLevelMap: { off: "off", low: "low", medium: "medium", high: "high" },
		suggestedCompat: { thinkingFormat: "deepseek", requiresReasoningContentOnAssistantMessages: true },
	},
	{
		pattern: /deepseek[-_.]?v4/i,
		reasoning: true,
		vision: false,
		contextWindow: 1000000,
		maxTokens: 128000,
		thinkingLevelMap: { off: "off", low: "low", medium: "medium", high: "high" },
		suggestedCompat: { thinkingFormat: "deepseek", requiresReasoningContentOnAssistantMessages: true },
	},
	{
		pattern: /deepseek[-_.]?r1|deepseek[-_.]?reasoner|deepseek[-_.]?v3\.2/i,
		reasoning: true,
		vision: false,
		contextWindow: 128000,
		maxTokens: 65536,
		thinkingLevelMap: { off: null, low: "low", medium: "medium", high: "high" },
		suggestedCompat: { thinkingFormat: "deepseek", requiresReasoningContentOnAssistantMessages: true },
	},
	{
		pattern: /deepseek[-_.]?(?:v3|chat|coder)/i,
		reasoning: false,
		vision: false,
		contextWindow: 128000,
		maxTokens: 65536,
	},
	{
		pattern: /glm[-_.]?5(?:\.\d+)?(?:[-_.]?(?:flash|air|plus|pro))?/i,
		reasoning: true,
		vision: true,
		contextWindow: 1048576,
		maxTokens: 128000,
		thinkingLevelMap: { off: "off", low: "low", medium: "medium", high: "high" },
		suggestedCompat: { thinkingFormat: "zai" },
	},
	{
		pattern: /glm[-_.]?4\.5v|glm[-_.]?4v/i,
		reasoning: true,
		vision: true,
		contextWindow: 128000,
		maxTokens: 32768,
		thinkingLevelMap: { off: "off", low: "low", medium: "medium", high: "high" },
		suggestedCompat: { thinkingFormat: "zai" },
	},
	{
		pattern: /glm[-_.]?4\.[5-9]/i,
		reasoning: true,
		vision: false,
		contextWindow: 128000,
		maxTokens: 65536,
		thinkingLevelMap: { off: "off", low: "low", medium: "medium", high: "high" },
		suggestedCompat: { thinkingFormat: "zai" },
	},
	{
		pattern: /kimi[-_.]?k3|kimi[-_.]?k2\.[5-9]/i,
		reasoning: true,
		vision: true,
		contextWindow: 262144,
		maxTokens: 128000,
		thinkingLevelMap: { off: "off", low: "low", medium: "medium", high: "high" },
	},
	{
		pattern: /kimi[-_.]?k2/i,
		reasoning: false,
		vision: false,
		contextWindow: 262144,
		maxTokens: 65536,
	},
	{
		pattern: /doubao[-_.]?seed[-_.]?evolving/i,
		reasoning: true,
		vision: true,
		contextWindow: 1048576,
		maxTokens: 256000,
		thinkingLevelMap: { off: "off", low: "low", medium: "medium", high: "high" },
	},
	{
		pattern: /doubao[-_.]?seed/i,
		reasoning: true,
		vision: true,
		contextWindow: 262144,
		maxTokens: 128000,
		thinkingLevelMap: { off: "off", low: "low", medium: "medium", high: "high" },
	},
	{
		pattern: /minimax[-_.]?m[23]/i,
		reasoning: true,
		vision: true,
		contextWindow: 1000000,
		maxTokens: 128000,
		thinkingLevelMap: { off: "off", low: "low", medium: "medium", high: "high" },
	},
	{
		pattern: /qwen3(?:\.\d+)?.*vl|qwen.*vl|qvq/i,
		reasoning: true,
		vision: true,
		contextWindow: 262144,
		maxTokens: 65536,
		thinkingLevelMap: { off: "off", low: "low", medium: "medium", high: "high" },
		suggestedCompat: { thinkingFormat: "qwen" },
	},
	{
		pattern: /qwen3|qwq/i,
		reasoning: true,
		vision: false,
		contextWindow: 262144,
		maxTokens: 65536,
		thinkingLevelMap: { off: "off", low: "low", medium: "medium", high: "high" },
		suggestedCompat: { thinkingFormat: "qwen" },
	},
	{
		pattern: /claude[-_.]?(?:(?:opus|sonnet|haiku)[-_.]?)?3[-_.]?5(?:[-_.]?(?:opus|sonnet|haiku))?/i,
		reasoning: false,
		vision: true,
		contextWindow: 200000,
		maxTokens: 8192,
	},
	{
		pattern: /claude[-_.]?(?:(?:opus|sonnet|haiku)[-_.]?)?(?:4(?:[-_.]\d+)?|3[-_.]?7)(?:[-_.]?(?:opus|sonnet|haiku))?/i,
		reasoning: true,
		vision: true,
		contextWindow: 200000,
		maxTokens: 64000,
		thinkingLevelMap: { off: "off", low: "low", medium: "medium", high: "high" },
	},
	{
		pattern: /gpt[-_.]?[56]|o[134](?:[-_.]|$)/i,
		reasoning: true,
		vision: true,
		contextWindow: 400000,
		maxTokens: 128000,
		thinkingLevelMap: { low: "low", medium: "medium", high: "high", xhigh: "xhigh" },
	},
	{
		pattern: /gpt[-_.]?4o|gpt[-_.]?4\.1|omni/i,
		reasoning: false,
		vision: true,
		contextWindow: 128000,
		maxTokens: 32768,
	},
	{
		pattern: /gemini[-_.]?(?:2\.5|3|4)/i,
		reasoning: true,
		vision: true,
		contextWindow: 1048576,
		maxTokens: 65536,
		thinkingLevelMap: { off: "off", low: "low", medium: "medium", high: "high" },
	},
	{
		pattern: /gemini[-_.]?2\.0|pixtral|llava|florence|vision/i,
		reasoning: false,
		vision: true,
		contextWindow: 128000,
		maxTokens: 16384,
	},
	{
		pattern: /\b(?:r1|reasoner|thinking|thought)\b/i,
		reasoning: true,
		vision: false,
		contextWindow: 128000,
		maxTokens: 65536,
	},
];

export function stripModelIdPrefix(rawId: string): string {
	let id = rawId.trim();
	if (id.startsWith("models/")) id = id.slice(7);
	return id;
}

function stripPathAndOrg(rawId: string): string {
	const cleaned = stripModelIdPrefix(rawId).replace(/\/+$/, "");
	const slashIdx = cleaned.lastIndexOf("/");
	return slashIdx >= 0 ? cleaned.slice(slashIdx + 1) : cleaned;
}

/**
 * Produces a canonical comparison key for fuzzy catalog matching across
 * paths, org prefixes, Ollama tags, quantizations, date stamps, and dot/dash formatting.
 */
export function normalizeModelKey(rawId: string): string {
	let key = stripPathAndOrg(rawId).toLowerCase();
	for (let i = 0; i < 6; i++) {
		const next = key.replace(VARIANT_SUFFIX_RE, "");
		if (next === key) break;
		key = next;
	}
	return key.replace(/[\s_.]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

function tokenizeKey(key: string): string[] {
	return key
		.toLowerCase()
		.split(/[^a-z0-9.]+/)
		.filter(Boolean);
}

function hasTierMismatch(targetRaw: string, entryRaw: string): boolean {
	const tWords = new Set(targetRaw.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
	const eWords = new Set(entryRaw.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));

	const anthropicTiers = ["haiku", "sonnet", "opus"];
	const tAnthropic = anthropicTiers.filter((x) => tWords.has(x));
	const eAnthropic = anthropicTiers.filter((x) => eWords.has(x));
	if (tAnthropic.length > 0 && eAnthropic.length > 0 && !tAnthropic.some((x) => eAnthropic.includes(x))) {
		return true;
	}

	const lightTiers = ["flash", "mini", "lite"];
	const heavyTiers = ["pro", "max", "ultra"];
	const tLight = lightTiers.some((x) => tWords.has(x));
	const tHeavy = heavyTiers.some((x) => tWords.has(x));
	const eLight = lightTiers.some((x) => eWords.has(x));
	const eHeavy = heavyTiers.some((x) => eWords.has(x));
	if ((tLight && !tHeavy && eHeavy && !eLight) || (tHeavy && !tLight && eLight && !eHeavy)) {
		return true;
	}

	return false;
}

function toCatalogEntry(raw: Record<string, unknown>, provider: string, source: "live" | "store"): CatalogEntry | null {
	const id = typeof raw.id === "string" ? raw.id.trim() : "";
	if (!id) return null;
	const input = Array.isArray(raw.input)
		? (raw.input.filter((x) => x === "text" || x === "image") as ("text" | "image")[])
		: undefined;
	return {
		id,
		provider: typeof raw.provider === "string" ? raw.provider : provider,
		name: typeof raw.name === "string" ? raw.name : undefined,
		api: typeof raw.api === "string" ? raw.api : undefined,
		reasoning: typeof raw.reasoning === "boolean" ? raw.reasoning : undefined,
		input: input && input.length > 0 ? input : undefined,
		contextWindow: typeof raw.contextWindow === "number" && raw.contextWindow > 0 ? raw.contextWindow : undefined,
		maxTokens: typeof raw.maxTokens === "number" && raw.maxTokens > 0 ? raw.maxTokens : undefined,
		cost: raw.cost && typeof raw.cost === "object" ? (raw.cost as CostConfig) : undefined,
		thinkingLevelMap:
			raw.thinkingLevelMap && typeof raw.thinkingLevelMap === "object"
				? (raw.thinkingLevelMap as ThinkingLevelMap)
				: undefined,
		promptCache:
			raw.promptCache && typeof raw.promptCache === "object"
				? (raw.promptCache as { short?: number; long?: number })
				: undefined,
		compat: raw.compat && typeof raw.compat === "object" ? (raw.compat as CompatConfig) : undefined,
		source,
	};
}

/**
 * Loads Pi's model catalog from live `ModelRegistry.getAll()` (if available) plus
 * on-disk `models-store.json` cache so metadata enrichment works offline too.
 */
export async function loadCatalogEntries(
	modelsStorePath: string,
	liveModels: ReadonlyArray<Record<string, unknown>> = [],
): Promise<CatalogEntry[]> {
	const byKey = new Map<string, CatalogEntry>();

	const storeJson = await readJsonSafe<Record<string, { models?: Record<string, unknown>[] }>>(modelsStorePath, {});
	for (const [provider, group] of Object.entries(storeJson)) {
		if (!group || !Array.isArray(group.models)) continue;
		for (const item of group.models) {
			const entry = toCatalogEntry(item, provider, "store");
			if (!entry) continue;
			byKey.set(`${entry.provider}/${entry.id}`, entry);
		}
	}

	for (const item of liveModels) {
		const provider = typeof item.provider === "string" ? item.provider : "unknown";
		const entry = toCatalogEntry(item, provider, "live");
		if (!entry) continue;
		byKey.set(`${entry.provider}/${entry.id}`, entry);
	}

	return Array.from(byKey.values());
}

export function matchCatalogEntry(
	rawModelId: string,
	catalog: ReadonlyArray<CatalogEntry>,
): { entry: CatalogEntry; score: number } | undefined {
	if (catalog.length === 0) return undefined;
	const clean = stripModelIdPrefix(rawModelId).toLowerCase();
	const strippedOrg = stripPathAndOrg(rawModelId).toLowerCase();
	const normTarget = normalizeModelKey(rawModelId);
	const targetTokens = tokenizeKey(normTarget);

	let best: { entry: CatalogEntry; score: number } | undefined;

	for (const entry of catalog) {
		if (hasTierMismatch(rawModelId, `${entry.id} ${entry.name || ""}`)) {
			continue;
		}
		const entryClean = entry.id.toLowerCase();
		const entryNorm = normalizeModelKey(entry.id);
		let score = 0;

		if (entryClean === clean || entryClean === strippedOrg) {
			score = 100;
		} else if (entryNorm === normTarget && normTarget.length >= 3) {
			score = 88;
		} else {
			// Handle version aliases like `deepseek-v4.1-flash-1214` <-> `deepseek-flash` (name: DeepSeek V4.1 Flash)
			const entryNameNorm = entry.name ? normalizeModelKey(entry.name) : "";
			if (entryNameNorm && entryNameNorm === normTarget) {
				score = 84;
			} else if (targetTokens.length >= 2) {
				const pool = new Set([
					...tokenizeKey(entryNorm),
					...(entry.name ? tokenizeKey(entry.name) : []),
				]);
				let overlap = 0;
				for (const tok of targetTokens) {
					if (pool.has(tok)) overlap += 1;
				}
				const coverage = overlap / Math.max(targetTokens.length, pool.size);
				if (overlap >= 2 && coverage >= 0.65) {
					score = Math.round(55 + coverage * 25);
				}
			}
		}

		// Prefer live entries and entries with richer metadata on ties
		if (score > 0) {
			const richness =
				(entry.source === "live" ? 1 : 0) +
				(entry.contextWindow ? 0.5 : 0) +
				(entry.maxTokens ? 0.3 : 0) +
				(entry.cost ? 0.2 : 0);
			const total = score + richness;
			if (!best || total > best.score) {
				best = { entry, score: Math.min(100, Math.round(total)) };
			}
		}
	}

	return best && best.score >= 65 ? best : undefined;
}

export function inferFamilyProfile(modelId: string): FamilyProfile | undefined {
	for (const profile of FAMILY_PROFILES) {
		if (profile.pattern.test(modelId)) return profile;
	}
	return undefined;
}

export interface RemoteRawModel {
	id: string;
	name?: string;
	reasoning?: boolean;
	input?: ("text" | "image")[];
	contextWindow?: number;
	maxTokens?: number;
	cost?: CostConfig;
}

/**
 * Normalizes raw remote `/models` payloads (OpenAI, OpenRouter, vLLM, Gemini, Ollama)
 * into partial remote model metadata without losing unknown or explicit numbers.
 */
export function extractRemoteModelFields(raw: unknown): RemoteRawModel | null {
	if (!raw) return null;
	if (typeof raw === "string") {
		const id = stripModelIdPrefix(raw);
		return id ? { id } : null;
	}
	if (typeof raw !== "object") return null;
	const obj = raw as Record<string, unknown>;
	const rawId = typeof obj.id === "string" ? obj.id : typeof obj.name === "string" ? obj.name : "";
	if (!rawId) return null;
	const id = stripModelIdPrefix(rawId);

	const rawName =
		(typeof obj.displayName === "string" && obj.displayName) ||
		(typeof obj.display_name === "string" && obj.display_name) ||
		(typeof obj.name === "string" && obj.name !== rawId ? obj.name : "");

	const capsArray = Array.isArray(obj.capabilities) ? obj.capabilities : undefined;
	const capsObj =
		obj.capabilities && typeof obj.capabilities === "object" && !Array.isArray(obj.capabilities)
			? (obj.capabilities as Record<string, unknown>)
			: undefined;

	let reasoning: boolean | undefined;
	if (typeof obj.reasoning === "boolean") {
		reasoning = obj.reasoning;
	} else if (capsArray && (capsArray.includes("thinking") || capsArray.includes("reasoning"))) {
		reasoning = true;
	} else if (capsObj) {
		if (typeof capsObj.reasoning === "boolean") reasoning = capsObj.reasoning;
		else if (typeof capsObj.thinking === "boolean") reasoning = capsObj.thinking;
	} else if (
		Array.isArray(obj.supported_parameters) &&
		(obj.supported_parameters.includes("reasoning") || obj.supported_parameters.includes("include_reasoning"))
	) {
		reasoning = true;
	}

	let input: ("text" | "image")[] | undefined;
	if (Array.isArray(obj.input)) {
		const valid = obj.input.filter((x): x is "text" | "image" => x === "text" || x === "image");
		if (valid.length > 0) input = valid;
	} else if (capsArray && capsArray.includes("vision")) {
		input = ["text", "image"];
	} else if (capsObj && typeof capsObj.vision === "boolean") {
		input = capsObj.vision ? ["text", "image"] : ["text"];
	} else if (
		obj.architecture &&
		typeof obj.architecture === "object" &&
		Array.isArray((obj.architecture as Record<string, unknown>).input_modalities)
	) {
		const mods = (obj.architecture as Record<string, unknown>).input_modalities as unknown[];
		const mapped = mods.filter((x): x is "text" | "image" => x === "text" || x === "image");
		if (mapped.length > 0) input = mapped;
	}

	const rawCtx = firstPositiveNumber(
		obj.contextWindow,
		obj.context_window,
		obj.context_length,
		obj.max_model_len,
		obj.inputTokenLimit,
		obj.max_input_tokens,
		obj.max_context_length,
		(obj.top_provider as Record<string, unknown> | undefined)?.context_length,
	);

	const rawMaxOut = firstPositiveNumber(
		obj.maxTokens,
		obj.max_tokens,
		obj.max_output_tokens,
		obj.outputTokenLimit,
		(obj.top_provider as Record<string, unknown> | undefined)?.max_completion_tokens,
	);

	let cost: CostConfig | undefined;
	if (obj.pricing && typeof obj.pricing === "object") {
		const p = obj.pricing as Record<string, unknown>;
		const promptUsd = parsePerMillion(p.prompt);
		const compUsd = parsePerMillion(p.completion);
		if (promptUsd !== undefined && compUsd !== undefined) {
			cost = {
				input: promptUsd,
				output: compUsd,
				cacheRead: parsePerMillion(p.input_cache_read) ?? 0,
				cacheWrite: parsePerMillion(p.input_cache_write) ?? 0,
			};
		}
	}

	const result: RemoteRawModel = { id };
	if (rawName) result.name = rawName;
	if (reasoning !== undefined) result.reasoning = reasoning;
	if (input) result.input = input;
	if (rawCtx) result.contextWindow = rawCtx;
	if (rawMaxOut) result.maxTokens = rawMaxOut;
	if (cost) result.cost = cost;
	return result;
}

function firstPositiveNumber(...vals: unknown[]): number | undefined {
	for (const v of vals) {
		if (typeof v === "number" && Number.isFinite(v) && v > 0) return v;
	}
	return undefined;
}

function parsePerMillion(raw: unknown): number | undefined {
	const num = typeof raw === "string" ? Number.parseFloat(raw) : typeof raw === "number" ? raw : Number.NaN;
	if (!Number.isFinite(num) || num < 0) return undefined;
	// OpenRouter reports price per token (e.g. "0.0000003" -> 0.3 / 1M); avoid inflating $0.005/1M
	return num < 0.001 ? Number((num * 1_000_000).toFixed(4)) : num;
}

/**
 * Enriches a remote or draft model with metadata from Pi's catalog and family profiles,
 * preserving any explicit remote values and tracking field provenance.
 */
export function enrichModelMetadata(
	remote: RemoteRawModel,
	catalog: ReadonlyArray<CatalogEntry>,
): EnrichedModelResult {
	const matched = matchCatalogEntry(remote.id, catalog);
	const cat = matched?.entry;
	const profile = inferFamilyProfile(remote.id);

	const sources: ModelFieldSources = {};
	const model: ModelConfigJson = { id: remote.id };

	if (remote.name) {
		model.name = remote.name;
		sources.name = "remote";
	} else if (cat?.name) {
		model.name = cat.name;
		sources.name = "catalog";
	}

	if (remote.reasoning !== undefined) {
		model.reasoning = remote.reasoning;
		sources.reasoning = "remote";
	} else if (cat?.reasoning !== undefined) {
		model.reasoning = cat.reasoning;
		sources.reasoning = "catalog";
	} else if (profile?.reasoning !== undefined) {
		model.reasoning = profile.reasoning;
		sources.reasoning = "inferred";
	}

	if (remote.input && remote.input.length > 0) {
		model.input = remote.input;
		sources.input = "remote";
	} else if (cat?.input && cat.input.length > 0) {
		model.input = [...cat.input];
		sources.input = "catalog";
	} else if (profile?.vision !== undefined) {
		model.input = profile.vision ? ["text", "image"] : ["text"];
		sources.input = "inferred";
	} else {
		model.input = ["text"];
		sources.input = "inferred";
	}

	if (remote.contextWindow) {
		model.contextWindow = remote.contextWindow;
		sources.contextWindow = "remote";
	} else if (cat?.contextWindow) {
		model.contextWindow = cat.contextWindow;
		sources.contextWindow = "catalog";
	} else if (profile?.contextWindow) {
		model.contextWindow = profile.contextWindow;
		sources.contextWindow = "inferred";
	} else {
		model.contextWindow = 128000;
		sources.contextWindow = "inferred";
	}

	if (remote.maxTokens) {
		model.maxTokens = remote.maxTokens;
		sources.maxTokens = "remote";
	} else if (cat?.maxTokens) {
		model.maxTokens = cat.maxTokens;
		sources.maxTokens = "catalog";
	} else if (profile?.maxTokens) {
		model.maxTokens = profile.maxTokens;
		sources.maxTokens = "inferred";
	} else {
		model.maxTokens = 16384;
		sources.maxTokens = "inferred";
	}

	if (remote.cost) {
		model.cost = remote.cost;
		sources.cost = "remote";
	} else if (cat?.cost) {
		model.cost = cat.cost;
		sources.cost = "catalog";
	}

	if (cat?.thinkingLevelMap) {
		model.thinkingLevelMap = cat.thinkingLevelMap;
		sources.thinkingLevelMap = "catalog";
	} else if (profile?.thinkingLevelMap) {
		model.thinkingLevelMap = profile.thinkingLevelMap;
		sources.thinkingLevelMap = "inferred";
	}

	if (cat?.promptCache) {
		model.promptCache = cat.promptCache;
	}

	return {
		model,
		sources,
		matchedCatalog: matched ? { provider: matched.entry.provider, id: matched.entry.id, score: matched.score } : undefined,
		suggestedCompat: cat?.compat ?? profile?.suggestedCompat,
	};
}

export function searchCatalog(query: string, catalog: ReadonlyArray<CatalogEntry>, limit = 20): CatalogEntry[] {
	const q = query.trim().toLowerCase();
	if (!q) return catalog.slice(0, limit);
	const tokens = q.split(/\s+/).filter(Boolean);
	const scored: { entry: CatalogEntry; score: number }[] = [];

	for (const entry of catalog) {
		const hay = `${entry.provider}/${entry.id} ${entry.name || ""}`.toLowerCase();
		if (!tokens.every((t) => hay.includes(t))) continue;
		let score = 1;
		if (entry.id.toLowerCase() === q) score += 100;
		else if (entry.id.toLowerCase().startsWith(q)) score += 40;
		else if (`${entry.provider}/${entry.id}`.toLowerCase().includes(q)) score += 20;
		if (entry.source === "live") score += 2;
		scored.push({ entry, score });
	}

	scored.sort((a, b) => b.score - a.score || a.entry.id.localeCompare(b.entry.id));
	return scored.slice(0, limit).map((s) => s.entry);
}

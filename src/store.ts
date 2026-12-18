import { execFile, execFileSync } from "node:child_process";
import { promises as fs } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { t } from "./i18n.ts";
import type {
	BackupInfo,
	DefaultSettings,
	MaskedModelConfig,
	MaskedProviderConfig,
	ModelConfigJson,
	ModelOverrideJson,
	ModelsJsonFile,
	ProviderConfigJson,
	ProviderDraftInput,
	ProvidersStateFile,
	ResolvedValueResult,
	SecretClassification,
	SecretKind,
} from "./types.ts";

const execFileAsync = promisify(execFile);

export const MASK = "••••••";
export const MODELS_SCHEMA_URL = "https://pi.dev/schemas/models.schema.json";
const DEFAULT_SETTINGS_KEYS = ["defaultProvider", "defaultModel", "defaultThinkingLevel"] as const;
const MAX_BACKUPS = 15;
const SENSITIVE_HEADER_EXACT_RE =
	/^(authorization|proxy-authorization|x-api-key|x-goog-api-key|api-key|x-auth-token|x-access-token|x-secret-key)$/i;
const SENSITIVE_HEADER_SECRET_RE = /secret/i;
const BRACED_ENV_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const BARE_ENV_NAME_RE = /^[A-Z_][A-Z0-9_]{1,}/;

export class MalformedJsonError extends Error {
	readonly filePath: string;
	override readonly cause: unknown;

	constructor(filePath: string, cause: unknown) {
		const msg = cause instanceof Error ? cause.message : String(cause);
		super(t("store.err.malformedJson", { file: basename(filePath), msg }));
		this.name = "MalformedJsonError";
		this.filePath = filePath;
		this.cause = cause;
	}
}

export interface ConfigPaths {
	dir: string;
	models: string;
	modelsStore: string;
	settings: string;
	state: string;
	legacyState: string;
	backupsDir: string;
}

export function configPaths(configDir?: string): ConfigPaths {
	const dir = resolve(
		configDir ||
			process.env.PI_PROVIDER_HUB_CONFIG_DIR ||
			process.env.PI_PROVIDERS_CONFIG_DIR ||
			join(homedir(), ".pi", "agent"),
	);
	return {
		dir,
		models: join(dir, "models.json"),
		modelsStore: join(dir, "models-store.json"),
		settings: join(dir, "settings.json"),
		state: join(dir, "pi-provider-hub-state.json"),
		legacyState: join(dir, "pi-providers-state.json"),
		backupsDir: join(dir, "models.backups"),
	};
}

export function isSensitiveHeader(name: string): boolean {
	const trimmed = name.trim();
	return SENSITIVE_HEADER_EXACT_RE.test(trimmed) || SENSITIVE_HEADER_SECRET_RE.test(trimmed);
}

/**
 * Classifies a secret/config value without masking `$ENV` or `!command` templates.
 * Only literal secret strings are replaced with `MASK`.
 */
export function classifySecret(raw?: string): SecretClassification {
	if (typeof raw !== "string" || raw.trim() === "") {
		return { kind: "empty", display: "", hasValue: false };
	}
	const trimmed = raw.trim();
	if (trimmed === MASK) {
		return { kind: "literal", display: MASK, hasValue: true };
	}
	if (trimmed.startsWith("!")) {
		return { kind: "command", display: trimmed, hasValue: true };
	}
	if (hasEnvReference(trimmed)) {
		return { kind: "env", display: trimmed, hasValue: true };
	}
	return { kind: "literal", display: MASK, hasValue: true };
}

function hasEnvReference(value: string): boolean {
	let i = 0;
	while (i < value.length) {
		if (value[i] === "$") {
			const next = value[i + 1];
			if (next === "$" || next === "!") {
				i += 2;
				continue;
			}
			if (next === "{") {
				const end = value.indexOf("}", i + 2);
				if (end > i + 2 && BRACED_ENV_NAME_RE.test(value.slice(i + 2, end))) {
					return true;
				}
			} else if (next && BARE_ENV_NAME_RE.test(value.slice(i + 1))) {
				return true;
			}
		}
		i += 1;
	}
	return false;
}

function resolveNonCommandValue(trimmed: string, env: NodeJS.ProcessEnv): ResolvedValueResult {
	const missingVars: string[] = [];
	let sawEnv = false;
	let out = "";
	let i = 0;

	if (trimmed.startsWith("$!")) {
		out += "!";
		i = 2;
	}

	while (i < trimmed.length) {
		if (trimmed[i] === "$") {
			const next = trimmed[i + 1];
			if (next === "$") {
				out += "$";
				i += 2;
				continue;
			}
			if (next === "{") {
				const end = trimmed.indexOf("}", i + 2);
				const name = end > i + 2 ? trimmed.slice(i + 2, end) : "";
				if (name && BRACED_ENV_NAME_RE.test(name)) {
					sawEnv = true;
					const val = env[name];
					if (val === undefined || val === "") missingVars.push(name);
					else out += val;
					i = end + 1;
					continue;
				}
			} else {
				const m = trimmed.slice(i + 1).match(BARE_ENV_NAME_RE);
				if (m) {
					const name = m[0];
					sawEnv = true;
					const val = env[name];
					if (val === undefined || val === "") missingVars.push(name);
					else out += val;
					i += 1 + name.length;
					continue;
				}
			}
		}
		out += trimmed[i];
		i += 1;
	}

	if (missingVars.length > 0) {
		return {
			ok: false,
			value: "",
			kind: "env",
			error: t("store.err.envMissing", { vars: Array.from(new Set(missingVars)).join(", ") }),
		};
	}

	return {
		ok: true,
		value: out,
		kind: sawEnv ? "env" : "literal",
	};
}

function validatePreResolve(raw?: string): { trimmed: string; immediate?: ResolvedValueResult } {
	if (typeof raw !== "string" || raw.trim() === "") {
		return { trimmed: "", immediate: { ok: true, value: "", kind: "empty" } };
	}
	const trimmed = raw.trim();
	if (trimmed === MASK) {
		return {
			trimmed,
			immediate: { ok: false, value: "", kind: "literal", error: t("store.err.maskedPlaceholder") },
		};
	}
	return { trimmed };
}

/**
 * Resolves Pi's `apiKey` / header value syntax synchronously:
 * - `!command` executes `/bin/sh -lc <command>` and returns trimmed stdout
 * - `$UPPER_CASE` / `${NAME}` interpolates environment variables
 * - `$$` produces literal `$`; leading `$!` produces literal `!`
 */
export function resolveConfigValue(raw?: string, env: NodeJS.ProcessEnv = process.env): ResolvedValueResult {
	const { trimmed, immediate } = validatePreResolve(raw);
	if (immediate) return immediate;

	if (trimmed.startsWith("!")) {
		const cmd = trimmed.slice(1).trim();
		if (!cmd) {
			return { ok: false, value: "", kind: "command", error: t("store.err.emptyCmd") };
		}
		try {
			const out = execFileSync("/bin/sh", ["-lc", cmd], {
				timeout: 5000,
				encoding: "utf8",
				env,
				stdio: ["ignore", "pipe", "pipe"],
			}).trim();
			if (!out) {
				return { ok: false, value: "", kind: "command", error: t("store.err.emptyCmdOut", { cmd: trimmed }) };
			}
			return { ok: true, value: out, kind: "command" };
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			return { ok: false, value: "", kind: "command", error: t("store.err.cmdFailed", { cmd: trimmed, msg }) };
		}
	}

	return resolveNonCommandValue(trimmed, env);
}

/**
 * Asynchronous counterpart to `resolveConfigValue` so `!command` execution does not block the event loop.
 */
export async function resolveConfigValueAsync(
	raw?: string,
	env: NodeJS.ProcessEnv = process.env,
): Promise<ResolvedValueResult> {
	const { trimmed, immediate } = validatePreResolve(raw);
	if (immediate) return immediate;

	if (trimmed.startsWith("!")) {
		const cmd = trimmed.slice(1).trim();
		if (!cmd) {
			return { ok: false, value: "", kind: "command", error: t("store.err.emptyCmd") };
		}
		try {
			const { stdout } = await execFileAsync("/bin/sh", ["-lc", cmd], {
				timeout: 5000,
				encoding: "utf8",
				env,
			});
			const out = stdout.trim();
			if (!out) {
				return { ok: false, value: "", kind: "command", error: t("store.err.emptyCmdOut", { cmd: trimmed }) };
			}
			return { ok: true, value: out, kind: "command" };
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			return { ok: false, value: "", kind: "command", error: t("store.err.cmdFailed", { cmd: trimmed, msg }) };
		}
	}

	return resolveNonCommandValue(trimmed, env);
}

export async function readJsonSafe<T = Record<string, unknown>>(filePath: string, fallback: T = {} as T): Promise<T> {
	try {
		const raw = await fs.readFile(filePath, "utf8");
		return JSON.parse(raw) as T;
	} catch {
		return fallback;
	}
}

export async function readJsonStrict<T = Record<string, unknown>>(filePath: string, fallback: T = {} as T): Promise<T> {
	let raw: string;
	try {
		raw = await fs.readFile(filePath, "utf8");
	} catch (err) {
		if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
			return fallback;
		}
		throw err;
	}
	try {
		return JSON.parse(raw) as T;
	} catch (err) {
		throw new MalformedJsonError(filePath, err);
	}
}

export async function writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
	const dir = dirname(filePath);
	await fs.mkdir(dir, { recursive: true });
	const tmp = join(dir, `.${basename(filePath)}.tmp-${process.pid}-${Date.now()}`);
	const content = `${JSON.stringify(data, null, 2)}\n`;
	await fs.writeFile(tmp, content, { encoding: "utf8", mode: 0o600 });
	await fs.chmod(tmp, 0o600);
	await fs.rename(tmp, filePath);
}

export async function backupModelsFile(modelsPath: string, backupsDir: string): Promise<string | undefined> {
	try {
		const existing = await fs.readFile(modelsPath, "utf8");
		await fs.mkdir(backupsDir, { recursive: true });
		const ts = new Date().toISOString().replace(/[:.]/g, "-");
		const filename = `models-${ts}.json`;
		const dest = join(backupsDir, filename);
		await fs.writeFile(dest, existing, { encoding: "utf8", mode: 0o600 });
		await fs.chmod(dest, 0o600);
		const files = (await fs.readdir(backupsDir))
			.filter((f) => f.startsWith("models-") && f.endsWith(".json"))
			.sort();
		while (files.length > MAX_BACKUPS) {
			const oldest = files.shift();
			if (oldest) await fs.rm(join(backupsDir, oldest), { force: true });
		}
		return filename;
	} catch {
		return undefined;
	}
}

export async function listBackups(backupsDir: string): Promise<BackupInfo[]> {
	try {
		const entries = (await fs.readdir(backupsDir))
			.filter((f) => f.startsWith("models-") && f.endsWith(".json"))
			.sort()
			.reverse();
		const out: BackupInfo[] = [];
		for (const filename of entries) {
			const full = join(backupsDir, filename);
			try {
				const stat = await fs.stat(full);
				const parsed = await readJsonSafe<ModelsJsonFile>(full, {});
				const providerIds =
					parsed.providers && typeof parsed.providers === "object" ? Object.keys(parsed.providers) : [];
				out.push({
					filename,
					createdAt: stat.mtime.toISOString(),
					sizeBytes: stat.size,
					providerCount: providerIds.length,
					providerIds,
				});
			} catch {
				// skip unreadable backup
			}
		}
		return out;
	} catch {
		return [];
	}
}

function validateBackupFilename(filename: string): void {
	if (!filename || filename.includes("/") || filename.includes("\\") || filename.includes("..")) {
		throw new Error(t("store.err.invalidBackupName", { filename }));
	}
}

export async function readBackupPreview(
	backupsDir: string,
	filename: string,
): Promise<{ filename: string; providers: string[]; content: string }> {
	validateBackupFilename(filename);
	const backupPath = join(backupsDir, filename);
	const raw = await fs.readFile(backupPath, "utf8");
	let parsed: ModelsJsonFile;
	try {
		parsed = JSON.parse(raw) as ModelsJsonFile;
	} catch (err) {
		throw new MalformedJsonError(backupPath, err);
	}
	const providers = parsed.providers && typeof parsed.providers === "object" ? Object.keys(parsed.providers) : [];
	return { filename, providers, content: raw };
}

export async function restoreBackup(modelsPath: string, backupsDir: string, filename: string): Promise<void> {
	validateBackupFilename(filename);
	const backupPath = join(backupsDir, filename);
	const raw = await fs.readFile(backupPath, "utf8");
	let parsed: ModelsJsonFile;
	try {
		parsed = JSON.parse(raw) as ModelsJsonFile;
	} catch (err) {
		throw new MalformedJsonError(backupPath, err);
	}
	await backupModelsFile(modelsPath, backupsDir);
	await writeJsonAtomic(modelsPath, { $schema: MODELS_SCHEMA_URL, ...parsed });
}

function maskHeaders(headers?: Record<string, string>): {
	headers?: Record<string, string>;
	headerKinds?: Record<string, SecretKind>;
} {
	if (!headers || Object.keys(headers).length === 0) return {};
	const maskedHeaders: Record<string, string> = {};
	const headerKinds: Record<string, SecretKind> = {};
	for (const [k, v] of Object.entries(headers)) {
		const info = classifySecret(v);
		headerKinds[k] = info.kind;
		maskedHeaders[k] = isSensitiveHeader(k) ? info.display : v;
	}
	return { headers: maskedHeaders, headerKinds };
}

export function maskProviderForClient(provider: ProviderConfigJson): MaskedProviderConfig {
	const keyInfo = classifySecret(provider.apiKey);
	const { headers: maskedHeaders, headerKinds } = maskHeaders(provider.headers);

	const cloned: MaskedProviderConfig = {
		...provider,
		apiKey: keyInfo.display,
		apiKeyKind: keyInfo.kind,
		hasApiKey: keyInfo.hasValue,
	};
	if (maskedHeaders) {
		cloned.headers = maskedHeaders;
		cloned.headerKinds = headerKinds;
	} else {
		delete cloned.headers;
		delete cloned.headerKinds;
	}

	if (Array.isArray(provider.models)) {
		cloned.models = provider.models.map((m): MaskedModelConfig => {
			const mh = maskHeaders(m.headers);
			if (!mh.headers) {
				const copy: MaskedModelConfig = { ...m };
				delete copy.headers;
				delete copy.headerKinds;
				return copy;
			}
			return {
				...m,
				headers: mh.headers,
				headerKinds: mh.headerKinds,
			};
		});
	}

	if (provider.modelOverrides && typeof provider.modelOverrides === "object") {
		const maskedOverrides: Record<string, ModelOverrideJson> = {};
		for (const [mid, ov] of Object.entries(provider.modelOverrides)) {
			if (!ov || typeof ov !== "object") continue;
			const mh = maskHeaders(ov.headers);
			if (mh.headers) {
				maskedOverrides[mid] = { ...ov, headers: mh.headers };
			} else {
				const copy = { ...ov };
				delete copy.headers;
				maskedOverrides[mid] = copy;
			}
		}
		cloned.modelOverrides = maskedOverrides;
	}

	return cloned;
}

function cleanRecord(obj?: Record<string, unknown>): Record<string, unknown> | undefined {
	if (!obj) return undefined;
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(obj)) {
		if (v !== undefined) out[k] = v;
	}
	return Object.keys(out).length > 0 ? out : undefined;
}

export function findOrigHeaderValue(origHeaders: Record<string, string> | undefined, key: string): string | undefined {
	if (!origHeaders) return undefined;
	if (origHeaders[key] !== undefined) return origHeaders[key];
	const target = key.toLowerCase();
	for (const [ok, ov] of Object.entries(origHeaders)) {
		if (ok.toLowerCase() === target) return ov;
	}
	return undefined;
}

function mergeHeaders(
	draftHeaders: Record<string, string>,
	origHeaders?: Record<string, string>,
): Record<string, string> | undefined {
	const nextHeaders: Record<string, string> = {};
	for (const [rawK, rawV] of Object.entries(draftHeaders)) {
		const k = rawK.trim();
		if (!k) continue;
		const v = typeof rawV === "string" ? rawV.trim() : String(rawV ?? "").trim();
		if (v === MASK) {
			const origVal = findOrigHeaderValue(origHeaders, k);
			if (origVal !== undefined && origVal !== "") nextHeaders[k] = origVal;
		} else if (v !== "") {
			nextHeaders[k] = v;
		}
	}
	return Object.keys(nextHeaders).length > 0 ? nextHeaders : undefined;
}

function mergeModelItem(draft: ModelConfigJson, existing?: ModelConfigJson): ModelConfigJson {
	const base = existing ? { ...existing } : ({} as ModelConfigJson);
	const merged: ModelConfigJson = {
		...base,
		...draft,
		id: draft.id.trim(),
	};
	delete (merged as Record<string, unknown>).headerKinds;
	if (merged.name === "" || merged.name === null) delete merged.name;
	if (merged.baseUrl === "" || merged.baseUrl === null) delete merged.baseUrl;
	if (merged.api === "" || merged.api === null) delete merged.api;
	for (const optKey of [
		"contextWindow",
		"maxTokens",
		"cost",
		"thinkingLevelMap",
		"samplingParams",
		"samplingParamsByThinkingLevel",
		"promptCache",
		"inputLimits",
	] as const) {
		const val = (merged as Record<string, unknown>)[optKey];
		if (val === null || (val && typeof val === "object" && !Array.isArray(val) && Object.keys(val).length === 0)) {
			delete (merged as Record<string, unknown>)[optKey];
		}
	}
	if (merged.compat === null || (merged.compat && Object.keys(merged.compat).length === 0)) delete merged.compat;
	if (draft.headers !== undefined) {
		const restored = mergeHeaders(draft.headers, existing?.headers);
		if (restored) merged.headers = restored;
		else delete merged.headers;
	} else if (merged.headers && Object.keys(merged.headers).length === 0) {
		delete merged.headers;
	}
	return merged;
}

/**
 * Merges a UI/TUI draft into an existing provider config while preserving fields
 * not directly edited by the form (such as `oauth`, `modelOverrides`, per-model `cost`,
 * `inputLimits`, `promptCache`, `samplingParams`, `thinkingLevelMap`).
 */
export function mergeProviderDraft(draft: ProviderDraftInput, existing?: ProviderConfigJson): ProviderConfigJson {
	const orig = existing ? { ...existing } : {};
	const merged: ProviderConfigJson = { ...orig };

	// Ensure UI-only properties are never persisted into models.json
	delete (merged as Record<string, unknown>).apiKeyKind;
	delete (merged as Record<string, unknown>).hasApiKey;
	delete (merged as Record<string, unknown>).headerKinds;
	delete (merged as Record<string, unknown>).clearApiKey;
	delete (merged as Record<string, unknown>).isBuiltinOverride;

	if (draft.name !== undefined) {
		const trimmed = draft.name.trim();
		if (trimmed) merged.name = trimmed;
		else delete merged.name;
	}
	if (draft.baseUrl !== undefined) {
		const trimmed = draft.baseUrl.trim();
		if (trimmed) merged.baseUrl = trimmed;
		else delete merged.baseUrl;
	}
	if (draft.api !== undefined) {
		const trimmed = String(draft.api).trim();
		if (trimmed) merged.api = trimmed;
		else delete merged.api;
	}
	if (draft.authHeader !== undefined) {
		if (draft.authHeader) merged.authHeader = true;
		else delete merged.authHeader;
	}
	if (draft.oauth !== undefined) {
		const trimmed = String(draft.oauth).trim();
		if (trimmed) merged.oauth = trimmed;
		else delete merged.oauth;
	}

	if (draft.clearApiKey) {
		delete merged.apiKey;
	} else if (draft.apiKey !== undefined) {
		const rawKey = draft.apiKey.trim();
		if (rawKey === MASK || rawKey === "") {
			if (orig.apiKey) merged.apiKey = orig.apiKey;
			else delete merged.apiKey;
		} else {
			merged.apiKey = rawKey;
		}
	}

	if (draft.headers !== undefined) {
		const nextHeaders = mergeHeaders(draft.headers, orig.headers);
		if (nextHeaders) merged.headers = nextHeaders;
		else delete merged.headers;
	}

	if (draft.compat !== undefined) {
		const cleaned = cleanRecord(draft.compat);
		if (cleaned) merged.compat = cleaned;
		else delete merged.compat;
	}

	if (draft.modelOverrides !== undefined) {
		if (Object.keys(draft.modelOverrides).length > 0) {
			const nextOverrides: Record<string, ModelOverrideJson> = {};
			for (const [mid, ov] of Object.entries(draft.modelOverrides)) {
				if (!ov || typeof ov !== "object") continue;
				const nextOv: ModelOverrideJson = { ...ov };
				if (ov.headers !== undefined) {
					const restored = mergeHeaders(ov.headers, orig.modelOverrides?.[mid]?.headers);
					if (restored) nextOv.headers = restored;
					else delete nextOv.headers;
				}
				nextOverrides[mid] = nextOv;
			}
			merged.modelOverrides = nextOverrides;
		} else {
			delete merged.modelOverrides;
		}
	}

	if (draft.isBuiltinOverride === true) {
		delete merged.models;
	} else if (draft.models !== undefined) {
		const origById = new Map<string, ModelConfigJson>();
		for (const m of orig.models || []) origById.set(m.id, m);
		merged.models = draft.models
			.filter((m) => m && typeof m.id === "string" && m.id.trim() !== "")
			.map((m) => mergeModelItem(m, origById.get(m.id.trim())));
	} else if (draft.isBuiltinOverride === false) {
		merged.models = Array.isArray(orig.models) ? orig.models : [];
	}

	return merged;
}

export async function readModelsFile(modelsPath: string): Promise<ModelsJsonFile> {
	const data = await readJsonStrict<ModelsJsonFile>(modelsPath, {});
	return {
		...data,
		providers: data.providers && typeof data.providers === "object" ? data.providers : {},
	};
}

export async function writeModelsFile(
	modelsPath: string,
	backupsDir: string,
	nextData: ModelsJsonFile,
): Promise<string | undefined> {
	const backupName = await backupModelsFile(modelsPath, backupsDir);
	const ordered: ModelsJsonFile = {
		$schema: nextData.$schema || MODELS_SCHEMA_URL,
		...nextData,
		providers: nextData.providers || {},
	};
	await writeJsonAtomic(modelsPath, ordered);
	return backupName;
}

export async function readProvidersState(statePath: string, legacyStatePath?: string): Promise<ProvidersStateFile> {
	let raw: Partial<ProvidersStateFile>;
	try {
		const text = await fs.readFile(statePath, "utf8");
		try {
			raw = JSON.parse(text) as Partial<ProvidersStateFile>;
		} catch (err) {
			throw new MalformedJsonError(statePath, err);
		}
	} catch (err) {
		if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") throw err;
		raw = legacyStatePath ? await readJsonStrict<Partial<ProvidersStateFile>>(legacyStatePath, {}) : {};
	}
	return {
		lang: raw.lang === "zh" || raw.lang === "en" ? raw.lang : undefined,
		disabledProviders:
			raw.disabledProviders && typeof raw.disabledProviders === "object" ? raw.disabledProviders : {},
		lastProbes: raw.lastProbes && typeof raw.lastProbes === "object" ? raw.lastProbes : {},
	};
}

export async function writeProvidersState(statePath: string, state: ProvidersStateFile): Promise<void> {
	await writeJsonAtomic(statePath, state);
}

export async function readDefaultSettings(settingsPath: string): Promise<DefaultSettings> {
	const raw = await readJsonStrict<Record<string, unknown>>(settingsPath, {});
	return {
		defaultProvider: typeof raw.defaultProvider === "string" ? raw.defaultProvider : undefined,
		defaultModel: typeof raw.defaultModel === "string" ? raw.defaultModel : undefined,
		defaultThinkingLevel:
			typeof raw.defaultThinkingLevel === "string" ? raw.defaultThinkingLevel : undefined,
	};
}

export async function writeDefaultSettings(settingsPath: string, defaults: DefaultSettings): Promise<void> {
	const raw = await readJsonStrict<Record<string, unknown>>(settingsPath, {});
	const next: Record<string, unknown> = { ...raw };
	for (const key of DEFAULT_SETTINGS_KEYS) {
		const val = defaults[key];
		if (val === undefined) continue;
		if (val === "" || val === null) delete next[key];
		else next[key] = val;
	}
	await writeJsonAtomic(settingsPath, next);
}

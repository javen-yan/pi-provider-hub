import { loadCatalogEntries, searchCatalog } from "./catalog.ts";
import { normalizeLang, resolveLang, setActiveLang, t } from "./i18n.ts";
import { getLocalizedPresets, parseSmartImport } from "./presets.ts";
import { deepProbeProvider, discoverRemoteModels, type DeepProbeOptions, type ProbeTargetInput } from "./probe.ts";
import {
	configPaths,
	listBackups,
	maskProviderForClient,
	mergeProviderDraft,
	readBackupPreview,
	readDefaultSettings,
	readModelsFile,
	readProvidersState,
	restoreBackup,
	writeDefaultSettings,
	writeModelsFile,
	writeProvidersState,
	type ConfigPaths,
} from "./store.ts";
import type {
	CatalogEntry,
	CompatConfig,
	DefaultSettings,
	DiscoverResult,
	EnrichedModelResult,
	Lang,
	ModelConfigJson,
	ProbeReport,
	ProviderConfigJson,
	ProviderDraftInput,
	ProviderViewItem,
	ServiceMutationResult,
	ServiceSnapshot,
	SmartImportResult,
} from "./types.ts";

export interface PiRuntimeAdapter {
	setModel?: (model: any) => Promise<boolean>;
	setThinkingLevel?: (level: any) => void;
	getThinkingLevel?: () => string | undefined;
	isIdle?: () => boolean;
	modelRegistry?: {
		refresh?: () => Promise<unknown>;
		getError?: () => string | undefined;
		getAll?: () => any[];
		find?: (provider: string, modelId: string) => any;
	};
	getCurrentModel?: () => { provider?: string; id?: string; name?: string } | undefined;
}

const VALID_THINKING_LEVELS = new Set(["off", "minimal", "low", "medium", "high", "xhigh", "max"]);

export class ProviderService {
	private listeners = new Set<() => void>();
	private runtime: PiRuntimeAdapter = {};
	private configDirOverride?: string;
	private fetchImpl: typeof fetch;
	private cachedCatalog: CatalogEntry[] = [];

	constructor(options: { configDir?: string; fetchImpl?: typeof fetch; runtime?: PiRuntimeAdapter } = {}) {
		this.configDirOverride = options.configDir;
		this.fetchImpl = options.fetchImpl ?? fetch;
		if (options.runtime) this.runtime = options.runtime;
	}

	paths(): ConfigPaths {
		return configPaths(this.configDirOverride);
	}

	attach(ctx: any, pi?: any): void {
		this.runtime = {
			setModel: pi?.setModel ? (m: any) => pi.setModel(m) : this.runtime.setModel,
			setThinkingLevel: pi?.setThinkingLevel ? (lvl: any) => pi.setThinkingLevel(lvl) : this.runtime.setThinkingLevel,
			getThinkingLevel: pi?.getThinkingLevel ? () => pi.getThinkingLevel() : this.runtime.getThinkingLevel,
			isIdle: ctx?.isIdle ? () => ctx.isIdle() : this.runtime.isIdle,
			modelRegistry: ctx?.modelRegistry ?? this.runtime.modelRegistry,
			getCurrentModel: ctx
				? () => (ctx.model ? { provider: ctx.model.provider, id: ctx.model.id, name: ctx.model.name } : undefined)
				: this.runtime.getCurrentModel,
		};
	}

	subscribe(fn: () => void): () => void {
		this.listeners.add(fn);
		return () => {
			this.listeners.delete(fn);
		};
	}

	private emitChange(): void {
		for (const fn of this.listeners) {
			try {
				fn();
			} catch {
				// isolate listener errors
			}
		}
	}

	async getLang(): Promise<Lang> {
		const p = this.paths();
		const state = await readProvidersState(p.state, p.legacyState);
		const lang = resolveLang({ persisted: state.lang });
		setActiveLang(lang);
		return lang;
	}

	async setLang(lang: Lang): Promise<Lang> {
		const normalized = normalizeLang(lang) ?? "en";
		const p = this.paths();
		const state = await readProvidersState(p.state, p.legacyState);
		state.lang = normalized;
		await writeProvidersState(p.state, state);
		setActiveLang(normalized);
		this.emitChange();
		return normalized;
	}

	async getCatalog(forceReload = false): Promise<CatalogEntry[]> {
		if (!forceReload && this.cachedCatalog.length > 0) return this.cachedCatalog;
		const p = this.paths();
		const liveModels = this.runtime.modelRegistry?.getAll?.() ?? [];
		this.cachedCatalog = await loadCatalogEntries(p.modelsStore, liveModels);
		return this.cachedCatalog;
	}

	async searchCatalog(query: string, limit = 20): Promise<CatalogEntry[]> {
		const catalog = await this.getCatalog();
		return searchCatalog(query, catalog, limit);
	}

	async refreshPiRegistry(): Promise<{ registryError?: string }> {
		try {
			await this.runtime.modelRegistry?.refresh?.();
		} catch (err) {
			return { registryError: err instanceof Error ? err.message : String(err) };
		}
		const err = this.runtime.modelRegistry?.getError?.();
		return err ? { registryError: err } : {};
	}

	async getSnapshot(): Promise<ServiceSnapshot> {
		const p = this.paths();
		const [modelsFile, stateFile, defaults, backups, catalog] = await Promise.all([
			readModelsFile(p.models),
			readProvidersState(p.state, p.legacyState),
			readDefaultSettings(p.settings),
			listBackups(p.backupsDir),
			this.getCatalog(true),
		]);

		const lang = resolveLang({ persisted: stateFile.lang });
		setActiveLang(lang);

		const items: ProviderViewItem[] = [];
		const activeProviders = modelsFile.providers || {};

		for (const [id, cfg] of Object.entries(activeProviders)) {
			items.push({
				id,
				enabled: true,
				isBuiltinOverride: !Array.isArray(cfg.models),
				config: maskProviderForClient(cfg),
				lastProbe: stateFile.lastProbes[id],
			});
		}

		for (const [id, entry] of Object.entries(stateFile.disabledProviders || {})) {
			if (activeProviders[id]) continue;
			items.push({
				id,
				enabled: false,
				isBuiltinOverride: !Array.isArray(entry.config.models),
				config: maskProviderForClient(entry.config),
				lastProbe: stateFile.lastProbes[id],
				disabledAt: entry.disabledAt,
			});
		}

		const cur = this.runtime.getCurrentModel?.();
		const builtinProviders = Array.from(new Set(catalog.map((c) => c.provider))).sort();

		return {
			lang,
			configDir: p.dir,
			modelsPath: p.models,
			settingsPath: p.settings,
			providers: items,
			defaults,
			currentModel: cur?.provider && cur?.id ? { provider: cur.provider, id: cur.id, name: cur.name } : undefined,
			canApplyToSession: Boolean(this.runtime.setModel),
			isStreaming: this.runtime.isIdle ? !this.runtime.isIdle() : false,
			registryError: this.runtime.modelRegistry?.getError?.(),
			presets: getLocalizedPresets(lang),
			backups,
			catalogSize: catalog.length,
			builtinProviders,
		};
	}

	private async readRawProvider(providerId: string): Promise<{
		raw?: ProviderConfigJson;
		enabled: boolean;
	}> {
		const p = this.paths();
		const modelsFile = await readModelsFile(p.models);
		if (modelsFile.providers?.[providerId]) {
			return { raw: modelsFile.providers[providerId], enabled: true };
		}
		const state = await readProvidersState(p.state, p.legacyState);
		if (state.disabledProviders[providerId]) {
			return { raw: state.disabledProviders[providerId].config, enabled: false };
		}
		return { raw: undefined, enabled: true };
	}

	async saveProvider(
		providerId: string,
		draft: ProviderDraftInput,
		options: { renameFrom?: string; allowOverwrite?: boolean } = {},
	): Promise<ServiceMutationResult & { id: string }> {
		const id = providerId.trim();
		if (!id) throw new Error(t("service.err.emptyId"));
		if (/[\s/]/.test(id)) throw new Error(t("service.err.invalidIdChars"));

		const p = this.paths();
		const modelsFile = await readModelsFile(p.models);
		const state = await readProvidersState(p.state, p.legacyState);

		const renameFrom = options.renameFrom?.trim();
		const isRenaming = Boolean(renameFrom && renameFrom !== id);

		if (isRenaming && !options.allowOverwrite) {
			if (modelsFile.providers?.[id] || state.disabledProviders[id]) {
				throw new Error(t("service.err.idExists", { id }));
			}
		}

		const sourceId = renameFrom || id;
		const wasDisabled = !modelsFile.providers?.[sourceId] && Boolean(state.disabledProviders[sourceId]);
		const existing =
			modelsFile.providers?.[sourceId] ||
			state.disabledProviders[sourceId]?.config ||
			modelsFile.providers?.[id];

		const merged = mergeProviderDraft(draft, existing);
		const warning =
			Array.isArray(merged.models) && merged.models.length === 0
				? t("service.warn.emptyModels", { id })
				: undefined;

		let stateDirty = false;
		if (isRenaming && renameFrom) {
			if (state.lastProbes[renameFrom]) {
				state.lastProbes[id] = { ...state.lastProbes[renameFrom], providerId: id };
				delete state.lastProbes[renameFrom];
				stateDirty = true;
			}
			const defaults = await readDefaultSettings(p.settings);
			if (defaults.defaultProvider === renameFrom) {
				await writeDefaultSettings(p.settings, { defaultProvider: id });
			}
		}

		if (wasDisabled) {
			if (isRenaming && renameFrom) {
				delete state.disabledProviders[renameFrom];
			}
			state.disabledProviders[id] = {
				id,
				config: merged,
				disabledAt: state.disabledProviders[id]?.disabledAt || Date.now(),
			};
			await writeProvidersState(p.state, state);
			this.emitChange();
			return { ok: true, id, ...(warning ? { warning } : {}) };
		}

		if (stateDirty) {
			await writeProvidersState(p.state, state);
		}

		const nextProviders = { ...(modelsFile.providers || {}) };
		if (isRenaming && renameFrom) {
			delete nextProviders[renameFrom];
		}
		nextProviders[id] = merged;

		const backup = await writeModelsFile(p.models, p.backupsDir, {
			...modelsFile,
			providers: nextProviders,
		});

		const { registryError } = await this.refreshPiRegistry();
		this.emitChange();
		return { ok: true, id, registryError, backup, ...(warning ? { warning } : {}) };
	}

	async deleteProvider(providerId: string): Promise<ServiceMutationResult> {
		const p = this.paths();
		const modelsFile = await readModelsFile(p.models);
		const state = await readProvidersState(p.state, p.legacyState);

		let backup: string | undefined;
		if (modelsFile.providers?.[providerId]) {
			const nextProviders = { ...modelsFile.providers };
			delete nextProviders[providerId];
			backup = await writeModelsFile(p.models, p.backupsDir, {
				...modelsFile,
				providers: nextProviders,
			});
		}

		let stateChanged = false;
		if (state.disabledProviders[providerId]) {
			delete state.disabledProviders[providerId];
			stateChanged = true;
		}
		if (state.lastProbes[providerId]) {
			delete state.lastProbes[providerId];
			stateChanged = true;
		}
		if (stateChanged) await writeProvidersState(p.state, state);

		const defaults = await readDefaultSettings(p.settings);
		if (defaults.defaultProvider === providerId) {
			await writeDefaultSettings(p.settings, { defaultProvider: "", defaultModel: "" });
		}

		const { registryError } = await this.refreshPiRegistry();
		this.emitChange();
		return { ok: true, registryError, backup };
	}

	async cloneProvider(
		sourceId: string,
		targetId: string,
		patch?: Partial<ProviderDraftInput>,
	): Promise<ServiceMutationResult & { id: string }> {
		const target = targetId.trim();
		if (!target) throw new Error(t("service.err.emptyId"));
		if (/[\s/]/.test(target)) throw new Error(t("service.err.invalidIdChars"));
		const existingTarget = await this.readRawProvider(target);
		if (existingTarget.raw) {
			throw new Error(t("service.err.idExists", { id: target }));
		}
		const { raw } = await this.readRawProvider(sourceId);
		if (!raw) throw new Error(t("service.err.sourceNotFound", { id: sourceId }));
		const cloned: ProviderDraftInput = {
			...structuredClone(raw),
			...patch,
			isBuiltinOverride: !Array.isArray(raw.models) && !patch?.models,
		};
		return this.saveProvider(target, cloned);
	}

	async setProviderEnabled(
		providerId: string,
		enabled: boolean,
	): Promise<{ ok: boolean; enabled: boolean; registryError?: string; warning?: string }> {
		const p = this.paths();
		const modelsFile = await readModelsFile(p.models);
		const state = await readProvidersState(p.state, p.legacyState);
		let warning: string | undefined;

		if (enabled) {
			if (modelsFile.providers?.[providerId]) {
				return { ok: true, enabled: true };
			}
			const entry = state.disabledProviders[providerId];
			if (!entry) throw new Error(t("service.err.pausedNotFound", { id: providerId }));
			const nextProviders = { ...(modelsFile.providers || {}), [providerId]: entry.config };
			await writeModelsFile(p.models, p.backupsDir, { ...modelsFile, providers: nextProviders });
			delete state.disabledProviders[providerId];
			await writeProvidersState(p.state, state);
		} else {
			const existing = modelsFile.providers?.[providerId];
			if (!existing) {
				if (state.disabledProviders[providerId]) return { ok: true, enabled: false };
				throw new Error(t("service.err.notFound", { id: providerId }));
			}
			state.disabledProviders[providerId] = {
				id: providerId,
				config: existing,
				disabledAt: Date.now(),
			};
			await writeProvidersState(p.state, state);
			const nextProviders = { ...modelsFile.providers };
			delete nextProviders[providerId];
			await writeModelsFile(p.models, p.backupsDir, { ...modelsFile, providers: nextProviders });

			const defaults = await readDefaultSettings(p.settings);
			if (defaults.defaultProvider === providerId) {
				warning = t("service.warn.disabledDefault", { id: providerId });
			}
		}

		const { registryError } = await this.refreshPiRegistry();
		this.emitChange();
		return { ok: true, enabled, registryError, ...(warning ? { warning } : {}) };
	}

	async setDefaults(
		defaults: DefaultSettings,
		options: { applyToCurrentSession?: boolean } = {},
	): Promise<{ ok: boolean; defaults: DefaultSettings; applied?: boolean; applyError?: string }> {
		if (
			defaults.defaultThinkingLevel !== undefined &&
			defaults.defaultThinkingLevel !== "" &&
			!VALID_THINKING_LEVELS.has(defaults.defaultThinkingLevel)
		) {
			throw new Error(t("service.err.invalidThinkingLevel", { level: String(defaults.defaultThinkingLevel) }));
		}

		const p = this.paths();
		await writeDefaultSettings(p.settings, defaults);
		const next = await readDefaultSettings(p.settings);

		if (!options.applyToCurrentSession) {
			this.emitChange();
			return { ok: true, defaults: next };
		}

		const hasModelUpdate = defaults.defaultProvider !== undefined || defaults.defaultModel !== undefined;
		const hasThinkingUpdate = defaults.defaultThinkingLevel !== undefined;

		if (hasModelUpdate && !this.runtime.setModel) {
			this.emitChange();
			return { ok: true, defaults: next, applied: false, applyError: t("service.err.noSwitchSupport") };
		}
		if (!hasModelUpdate && hasThinkingUpdate && next.defaultThinkingLevel && !this.runtime.setThinkingLevel) {
			this.emitChange();
			return { ok: true, defaults: next, applied: false, applyError: t("service.err.noSwitchSupport") };
		}
		if (this.runtime.isIdle && !this.runtime.isIdle()) {
			this.emitChange();
			return { ok: true, defaults: next, applied: false, applyError: t("service.err.agentBusy") };
		}

		if (hasModelUpdate && next.defaultProvider && next.defaultModel) {
			const switchRes = await this.useModelNow(next.defaultProvider, next.defaultModel);
			if (!switchRes.ok) {
				this.emitChange();
				return { ok: true, defaults: next, applied: false, applyError: switchRes.error };
			}
		}

		if (next.defaultThinkingLevel && this.runtime.setThinkingLevel) {
			this.runtime.setThinkingLevel(next.defaultThinkingLevel);
		}

		this.emitChange();
		return { ok: true, defaults: next, applied: true };
	}

	async useModelNow(providerId: string, modelId: string): Promise<{ ok: boolean; error?: string }> {
		await this.refreshPiRegistry();
		const model = this.runtime.modelRegistry?.find?.(providerId, modelId);
		if (!model) {
			return { ok: false, error: t("service.err.modelNotFound", { provider: providerId, model: modelId }) };
		}
		if (!this.runtime.setModel) {
			return { ok: false, error: t("service.err.noSwitchSupport") };
		}
		const switched = await this.runtime.setModel(model);
		if (!switched) {
			return { ok: false, error: t("service.err.switchAuthFailed", { provider: providerId, model: modelId }) };
		}
		this.emitChange();
		return { ok: true };
	}

	async restoreBackupByName(filename: string): Promise<{ ok: boolean; registryError?: string }> {
		const p = this.paths();
		await restoreBackup(p.models, p.backupsDir, filename);
		const { registryError } = await this.refreshPiRegistry();
		this.emitChange();
		return { ok: true, registryError };
	}

	async getBackupPreview(filename: string): Promise<{ filename: string; providers: string[]; content: string }> {
		const p = this.paths();
		return readBackupPreview(p.backupsDir, filename);
	}

	async parseImport(rawText: string, lang?: Lang): Promise<SmartImportResult> {
		const resolvedLang = lang ?? (await this.getLang());
		const catalog = await this.getCatalog();
		return parseSmartImport(rawText, catalog, resolvedLang);
	}

	async discover(input: ProbeTargetInput): Promise<DiscoverResult> {
		await this.getLang();
		const catalog = await this.getCatalog();
		const stored = input.providerId ? (await this.readRawProvider(input.providerId)).raw : undefined;
		return discoverRemoteModels({ ...input, storedProvider: stored }, catalog, this.fetchImpl);
	}

	async probe(input: ProbeTargetInput, options: DeepProbeOptions = {}): Promise<ProbeReport> {
		await this.getLang();
		const stored = input.providerId ? (await this.readRawProvider(input.providerId)).raw : undefined;
		const report = await deepProbeProvider({ ...input, storedProvider: stored }, options, this.fetchImpl);
		if (input.providerId) {
			const p = this.paths();
			const state = await readProvidersState(p.state, p.legacyState);
			state.lastProbes[input.providerId] = report;
			await writeProvidersState(p.state, state);
			this.emitChange();
		}
		return report;
	}

	async applyProbeSuggestions(
		providerId: string,
		modelId: string | undefined,
		report: ProbeReport,
	): Promise<{ ok: boolean; registryError?: string }> {
		const { raw } = await this.readRawProvider(providerId);
		if (!raw) throw new Error(t("service.err.notFound", { id: providerId }));

		const nextCompat = { ...(raw.compat || {}), ...(report.suggestedCompat || {}) };
		let nextModels = raw.models ? [...raw.models] : undefined;

		if (nextModels && report.suggestedModelPatch) {
			const targetId = modelId || report.modelId;
			if (targetId) {
				nextModels = nextModels.map((m) => (m.id === targetId ? { ...m, ...report.suggestedModelPatch } : m));
			}
		}

		const res = await this.saveProvider(providerId, {
			...raw,
			compat: nextCompat,
			...(nextModels ? { models: nextModels } : {}),
			isBuiltinOverride: !Array.isArray(raw.models),
		});

		const p = this.paths();
		const state = await readProvidersState(p.state, p.legacyState);
		const cached = state.lastProbes[providerId];
		if (cached && (cached.suggestedCompat || cached.suggestedModelPatch)) {
			const nextCached = { ...cached };
			delete nextCached.suggestedCompat;
			delete nextCached.suggestedModelPatch;
			state.lastProbes[providerId] = nextCached;
			await writeProvidersState(p.state, state);
			this.emitChange();
		}

		return res;
	}

	async upsertDiscoveredModels(
		providerId: string,
		selectedModels: ModelConfigJson[],
		compatSuggestion?: Record<string, unknown>,
		enrichedResults?: EnrichedModelResult[],
	): Promise<{ ok: boolean; count: number; registryError?: string }> {
		const { raw } = await this.readRawProvider(providerId);
		if (!raw) throw new Error(t("service.err.notFound", { id: providerId }));
		if (!Array.isArray(raw.models)) {
			throw new Error(t("service.err.overrideSyncBlocked", { id: providerId }));
		}

		const resultById = new Map<string, EnrichedModelResult>();
		for (const r of enrichedResults || []) {
			resultById.set(r.model.id, r);
		}

		// Detect whether selected enriched results carry differing family compat
		let hasDifferingCompat = false;
		if (resultById.size > 1) {
			const compats = new Set<string>();
			for (const m of selectedModels) {
				const sc = resultById.get(m.id)?.suggestedCompat;
				if (sc && Object.keys(sc).length > 0) compats.add(JSON.stringify(sc));
			}
			hasDifferingCompat = compats.size > 1;
		}

		const existingById = new Map<string, ModelConfigJson>();
		for (const m of raw.models) existingById.set(m.id, m);

		const mergedList: ModelConfigJson[] = [];
		const seen = new Set<string>();
		for (const incoming of selectedModels) {
			seen.add(incoming.id);
			const prev = existingById.get(incoming.id);
			const res = resultById.get(incoming.id);

			let merged: ModelConfigJson;
			if (!prev) {
				merged = { ...incoming };
			} else {
				merged = { ...incoming, ...prev, id: incoming.id };

				const hasRich = (field: "contextWindow" | "maxTokens" | "reasoning" | "input"): boolean => {
					const src = res?.sources[field];
					return src === "remote" || src === "catalog";
				};

				if (
					incoming.contextWindow !== undefined &&
					(hasRich("contextWindow") ||
						prev.contextWindow === undefined ||
						(prev.contextWindow === 128000 && incoming.contextWindow !== 128000))
				) {
					merged.contextWindow = incoming.contextWindow;
				}
				if (
					incoming.maxTokens !== undefined &&
					(hasRich("maxTokens") ||
						prev.maxTokens === undefined ||
						(prev.maxTokens === 16384 && incoming.maxTokens !== 16384))
				) {
					merged.maxTokens = incoming.maxTokens;
				}
				if (incoming.reasoning !== undefined && (hasRich("reasoning") || prev.reasoning === undefined)) {
					merged.reasoning = incoming.reasoning;
				}
				if (
					incoming.input &&
					incoming.input.length > 0 &&
					(hasRich("input") ||
						!prev.input ||
						prev.input.length === 0 ||
						(prev.input.length === 1 && prev.input[0] === "text" && incoming.input.includes("image")))
				) {
					merged.input = incoming.input;
				}
			}

			if (hasDifferingCompat && res?.suggestedCompat) {
				merged.compat = {
					...(res.suggestedCompat as CompatConfig),
					...(merged.compat || {}),
				};
			}

			mergedList.push(merged);
		}
		for (const prev of raw.models) {
			if (!seen.has(prev.id)) mergedList.push(prev);
		}

		const nextCompat = compatSuggestion ? { ...(raw.compat || {}), ...compatSuggestion } : raw.compat;
		const res = await this.saveProvider(providerId, {
			...raw,
			...(nextCompat ? { compat: nextCompat } : {}),
			models: mergedList,
			isBuiltinOverride: false,
		});
		return { ok: res.ok, count: mergedList.length, registryError: res.registryError };
	}
}

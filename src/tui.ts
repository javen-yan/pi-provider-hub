import { Input, matchesKey, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { getActiveLang, normalizeLang, t, type MessageKey } from "./i18n.ts";
import type { ProviderService } from "./service.ts";
import {
	formatAuthBadge,
	formatModelBadges,
	formatProbeSummary,
	formatProvenanceBadge,
	formatTokenCount,
	getCompatFieldsMeta,
	parseTokenInput,
} from "./tui-model.ts";
import type {
	ApiProtocol,
	CatalogEntry,
	CompatConfig,
	CostConfig,
	EnrichedModelResult,
	ModelConfigJson,
	ProbeReport,
	ProviderDraftInput,
	ProviderPreset,
	ProviderViewItem,
	ServiceSnapshot,
	SmartImportResult,
	ThinkingLevelMap,
} from "./types.ts";

export type TuiCloseResult =
	| { action: "closed" }
	| { action: "import" }
	| { action: "open_web" };

export interface TuiCursorState {
	providerId?: string;
	modelId?: string;
	focusPane?: "providers" | "models";
}

export const PROVIDERS_OVERLAY_OPTIONS = {
	anchor: "center" as const,
	width: "90%",
	maxHeight: "86%",
	margin: 1,
	visible: (width: number, height: number) => width >= 44 && height >= 14,
};

type ViewMode =
	| "main"
	| "preset"
	| "edit-provider"
	| "edit-compat"
	| "discover"
	| "add-model"
	| "edit-model"
	| "probe"
	| "import-review"
	| "backups"
	| "clone"
	| "help";

const MASK_PLACEHOLDER = "••••••";

const API_PROTOCOLS: ApiProtocol[] = [
	"openai-completions",
	"openai-responses",
	"anthropic-messages",
	"google-generative-ai",
	"azure-openai-responses",
];

function padRight(str: string, width: number): string {
	const w = visibleWidth(str);
	if (w >= width) return truncateToWidth(str, width, "…", true);
	return str + " ".repeat(width - w);
}

function parseHeadersText(raw: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const part of raw.split(/[;\n]/)) {
		const idx = part.indexOf("=");
		if (idx <= 0) continue;
		const k = part.slice(0, idx).trim();
		const v = part.slice(idx + 1).trim();
		if (k && v) out[k] = v;
	}
	return out;
}

function formatHeadersText(headers?: Record<string, string>): string {
	if (!headers) return "";
	return Object.entries(headers)
		.map(([k, v]) => `${k}=${v}`)
		.join("; ");
}

function computeWindow(
	cursor: number,
	scroll: number,
	total: number,
	visibleRows: number,
): { start: number; end: number; nextScroll: number } {
	if (total <= 0 || visibleRows <= 0) return { start: 0, end: 0, nextScroll: 0 };
	if (total <= visibleRows) return { start: 0, end: total, nextScroll: 0 };
	const maxScroll = Math.max(0, total - visibleRows);
	let nextScroll = Math.min(Math.max(0, scroll), maxScroll);
	if (cursor < nextScroll) nextScroll = cursor;
	if (cursor >= nextScroll + visibleRows) nextScroll = cursor - visibleRows + 1;
	nextScroll = Math.min(Math.max(0, nextScroll), maxScroll);
	return { start: nextScroll, end: Math.min(total, nextScroll + visibleRows), nextScroll };
}

function formatErr(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

function formatBackupTime(iso: string): string {
	if (!iso) return "";
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return iso;
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export class ProviderManagerPane {
	private snapshot: ServiceSnapshot | null = null;
	private mode: ViewMode = "main";
	private focusPane: "providers" | "models" = "providers";
	private providerIdx = 0;
	private modelIdx = 0;
	private presetIdx = 0;
	private compatIdx = 0;
	private backupIdx = 0;

	private providerScroll = 0;
	private modelScroll = 0;
	private presetScroll = 0;
	private compatScroll = 0;
	private discoverScroll = 0;
	private addModelScroll = 0;
	private backupScroll = 0;
	private probeScroll = 0;
	private importScroll = 0;
	private helpScroll = 0;
	private helpReturnMode: ViewMode = "main";

	private lastProviderRows = 10;
	private lastModelRows = 8;
	private lastListRows = 8;

	private confirmAction?: { label: string; run: () => Promise<void> };
	private toast?: { text: string; tone: "info" | "error" | "success"; until: number };
	private toastTimer?: ReturnType<typeof setTimeout>;
	private busyText?: string;
	private busySeq = 0;
	private searchSeq = 0;
	private probeSeq = 0;
	private providerFilter = "";
	private modelFilter = "";
	private mainFiltering = false;
	private pendingCursorState?: TuiCursorState;
	private unsubscribe?: () => void;

	private _focused = false;
	private activeInput?: Input;

	private providerForm?: {
		renameFrom?: string;
		returnMode: "main" | "preset" | "import-review";
		id: string;
		name: string;
		baseUrl: string;
		api: string;
		apiKey: string;
		clearApiKey: boolean;
		headersText: string;
		authHeader: boolean;
		isBuiltinOverride: boolean;
		compat?: CompatConfig;
		models?: ModelConfigJson[];
		fieldIdx: number; // 0:id, 1:name, 2:baseUrl, 3:api, 4:apiKey, 5:headers, 6:authHeader, 7:override
		editingText: boolean;
	};

	private compatDraft: CompatConfig = {};
	private compatTargetId = "";

	private discoverState?: {
		providerId: string;
		items: Array<EnrichedModelResult & { selected: boolean }>;
		cursor: number;
		filterText: string;
		filtering: boolean;
		error?: string;
	};

	private addModelState?: {
		providerId: string;
		query: string;
		matches: CatalogEntry[];
		cursor: number;
	};

	private modelForm?: {
		providerId: string;
		origId?: string;
		isNewModel: boolean;
		fromMode: "main" | "add-model";
		id: string;
		name: string;
		reasoning: boolean;
		vision: boolean;
		contextWindow: string;
		maxTokens: string;
		cost?: CostConfig;
		thinkingLevelMap?: ThinkingLevelMap;
		promptCache?: { short?: number; long?: number };
		compat?: CompatConfig;
		fieldIdx: number; // 0:id, 1:name, 2:reasoning, 3:vision, 4:ctx, 5:maxTokens
		editingText: boolean;
	};

	private probeState?: {
		providerId: string;
		modelId?: string;
		testTools: boolean;
		loading: boolean;
		applied: boolean;
		report?: ProbeReport;
	};

	private importState?: SmartImportResult;

	private cloneState?: {
		sourceId: string;
		error?: string;
	};

	private backupPreview?: {
		filename: string;
		providers: string[];
		content: string;
		scroll: number;
	};

	constructor(
		private service: ProviderService,
		private tui: any,
		private theme: any,
		_keybindings: any,
		private done: (result: TuiCloseResult) => void,
		options?: {
			initialMode?: ViewMode;
			initialImport?: SmartImportResult;
			cursorState?: TuiCursorState;
		},
	) {
		if (options?.initialMode) this.mode = options.initialMode;
		if (options?.initialImport) this.importState = options.initialImport;
		if (options?.cursorState) this.pendingCursorState = options.cursorState;

		this.unsubscribe = service.subscribe(() => {
			void this.reloadSnapshot();
		});
		void this.initAndLoad();
	}

	private async initAndLoad(): Promise<void> {
		try {
			await this.service.getLang();
			await this.reloadSnapshot();
		} catch (err) {
			this.notify(formatErr(err), "error");
		}
	}

	get focused(): boolean {
		return this._focused;
	}

	set focused(value: boolean) {
		this._focused = value;
		if (this.activeInput) this.activeInput.focused = value;
	}

	getCursorState(): TuiCursorState {
		return {
			providerId: this.selectedProvider()?.id,
			modelId: this.selectedModel()?.id,
			focusPane: this.focusPane,
		};
	}

	invalidate(): void {
		// rendered dynamically per frame
	}

	dispose(): void {
		if (this.toastTimer) {
			clearTimeout(this.toastTimer);
			this.toastTimer = undefined;
		}
		this.unsubscribe?.();
		this.unsubscribe = undefined;
	}

	private close(result: TuiCloseResult): void {
		this.dispose();
		this.done(result);
	}

	private notify(text: string, tone: "info" | "error" | "success" = "info"): void {
		if (this.toastTimer) {
			clearTimeout(this.toastTimer);
			this.toastTimer = undefined;
		}
		this.toast = { text, tone, until: Date.now() + 4500 };
		this.toastTimer = setTimeout(() => {
			this.toast = undefined;
			this.toastTimer = undefined;
			this.tui.requestRender();
		}, 4500);
		this.tui.requestRender();
	}

	private async reloadSnapshot(preferProviderId?: string, preferModelId?: string): Promise<void> {
		try {
			this.snapshot = await this.service.getSnapshot();
			const list = this.snapshot.providers;

			if (this.pendingCursorState) {
				const pending = this.pendingCursorState;
				this.pendingCursorState = undefined;
				if (pending.providerId) preferProviderId = preferProviderId ?? pending.providerId;
				if (pending.modelId) preferModelId = preferModelId ?? pending.modelId;
				if (pending.focusPane) this.focusPane = pending.focusPane;
			}

			if (preferProviderId && list.some((p) => p.id === preferProviderId)) {
				const curVisible = this.getVisibleProviders();
				if (curVisible.every((p) => p.id !== preferProviderId)) {
					this.providerFilter = "";
				}
			}

			const visibleProviders = this.getVisibleProviders();
			if (preferProviderId) {
				const idx = visibleProviders.findIndex((p) => p.id === preferProviderId);
				if (idx >= 0) this.providerIdx = idx;
			}
			if (this.providerIdx >= visibleProviders.length) {
				this.providerIdx = Math.max(0, visibleProviders.length - 1);
			}

			const curProvider = this.selectedProvider();
			const allModels = curProvider?.config.models || [];
			if (preferModelId && allModels.some((m) => m.id === preferModelId)) {
				const curVisibleModels = this.getVisibleModels();
				if (curVisibleModels.every((m) => m.id !== preferModelId)) {
					this.modelFilter = "";
				}
			}

			const visibleModels = this.getVisibleModels();
			if (preferModelId) {
				const midx = visibleModels.findIndex((m) => m.id === preferModelId);
				if (midx >= 0) this.modelIdx = midx;
			}
			if (this.modelIdx >= visibleModels.length) {
				this.modelIdx = Math.max(0, visibleModels.length - 1);
			}

			if (!curProvider || curProvider.isBuiltinOverride) {
				if (this.focusPane === "models") this.focusPane = "providers";
			}

			if (this.mode === "add-model" && this.addModelState && this.addModelState.matches.length === 0) {
				const seq = ++this.searchSeq;
				const matches = await this.service.searchCatalog(this.activeInput?.getValue() || "", 20);
				if (seq === this.searchSeq && this.addModelState) {
					this.addModelState.matches = matches;
				}
			}
			this.tui.requestRender();
		} catch (err) {
			this.notify(formatErr(err), "error");
		}
	}

	private getVisibleProviders(): ProviderViewItem[] {
		const list = this.snapshot?.providers || [];
		const q = this.providerFilter.trim().toLowerCase();
		if (!q) return list;
		return list.filter((p) => `${p.id} ${p.config.name || ""} ${p.config.api || ""}`.toLowerCase().includes(q));
	}

	private getVisibleModels(): ModelConfigJson[] {
		const list = this.selectedProvider()?.config.models || [];
		const q = this.modelFilter.trim().toLowerCase();
		if (!q) return list;
		return list.filter((m) => `${m.id} ${m.name || ""}`.toLowerCase().includes(q));
	}

	private selectedProvider(): ProviderViewItem | undefined {
		return this.getVisibleProviders()[this.providerIdx];
	}

	private selectedModel(): ModelConfigJson | undefined {
		return this.getVisibleModels()[this.modelIdx];
	}

	private createInput(initial: string, placeholder?: string): Input {
		const input = new Input({ placeholder } as never);
		input.setValue(initial);
		input.focused = this._focused;
		this.activeInput = input;
		return input;
	}

	private clearInput(): void {
		if (this.activeInput) this.activeInput.focused = false;
		this.activeInput = undefined;
	}

	private isPageUp(is: (k: string) => boolean): boolean {
		return is("pageUp") || is("pageup");
	}

	private isPageDown(is: (k: string) => boolean): boolean {
		return is("pageDown") || is("pagedown");
	}

	private isTypingInput(): boolean {
		if (this.mode === "main" && this.mainFiltering) return true;
		if (this.mode === "edit-provider" && this.providerForm?.editingText) return true;
		if (this.mode === "edit-model" && this.modelForm?.editingText) return true;
		if (this.mode === "add-model") return true;
		if (this.mode === "discover" && this.discoverState?.filtering) return true;
		if (this.mode === "clone") return true;
		return false;
	}

	// ------------------------------------------------------------------ input

	handleInput(data: string): void {
		const is = (id: string) => matchesKey(data, id as never);

		if (this.busyText) {
			if (is("escape") || is("esc") || is("ctrl+c")) {
				this.busySeq += 1;
				this.busyText = undefined;
				this.notify(t("app.cancelled"), "info");
			}
			return;
		}

		if (this.confirmAction) {
			if (data === "y" || data === "Y") {
				const act = this.confirmAction;
				this.confirmAction = undefined;
				void this.runConfirmed(act.run);
				return;
			}
			if (data === "n" || data === "N" || is("escape") || is("esc") || is("ctrl+c")) {
				this.confirmAction = undefined;
				this.notify(t("app.cancelled"));
				return;
			}
			return;
		}

		if (is("ctrl+c")) {
			this.clearInput();
			this.close({ action: "closed" });
			return;
		}

		if (data === "L" && !this.isTypingInput()) {
			void this.toggleLanguage();
			return;
		}
		if (data === "?" && !this.isTypingInput()) {
			if (this.mode === "help") {
				this.mode = this.helpReturnMode;
			} else {
				this.helpReturnMode = this.mode;
				this.helpScroll = 0;
				this.mode = "help";
			}
			this.tui.requestRender();
			return;
		}

		if (this.mode === "help") return this.handleHelpInput(data, is);
		if (this.mode === "preset") return this.handlePresetInput(data, is);
		if (this.mode === "edit-provider") return this.handleProviderFormInput(data, is);
		if (this.mode === "edit-compat") return this.handleCompatInput(data, is);
		if (this.mode === "discover") return this.handleDiscoverInput(data, is);
		if (this.mode === "add-model") return this.handleAddModelInput(data, is);
		if (this.mode === "edit-model") return this.handleModelFormInput(data, is);
		if (this.mode === "probe") return this.handleProbeInput(data, is);
		if (this.mode === "import-review") return this.handleImportReviewInput(data, is);
		if (this.mode === "backups") return this.handleBackupsInput(data, is);
		if (this.mode === "clone") return this.handleCloneInput(data, is);
		return this.handleMainInput(data, is);
	}

	private async runConfirmed(fn: () => Promise<void>): Promise<void> {
		try {
			await fn();
		} catch (err) {
			this.notify(formatErr(err), "error");
		} finally {
			this.tui.requestRender();
		}
	}

	private async toggleLanguage(): Promise<void> {
		try {
			const cur = getActiveLang();
			const next = normalizeLang(cur === "zh" ? "en" : "zh") ?? "en";
			await this.service.setLang(next);
			await this.reloadSnapshot();
			this.notify(t("app.langSwitched"), "success");
		} catch (err) {
			this.notify(formatErr(err), "error");
		}
	}

	private enterModelsPane(current?: ProviderViewItem): void {
		if (!current) return;
		if (current.isBuiltinOverride) {
			this.notify(t("tui.toast.overrideBlocked"), "error");
			return;
		}
		this.focusPane = "models";
		this.tui.requestRender();
	}

	private handleMainInput(data: string, is: (k: string) => boolean): void {
		if (this.mainFiltering && this.activeInput) {
			if (is("escape") || is("esc")) {
				this.clearInput();
				this.mainFiltering = false;
				if (this.focusPane === "models") {
					this.modelFilter = "";
					this.modelIdx = 0;
					this.modelScroll = 0;
				} else {
					this.providerFilter = "";
					this.providerIdx = 0;
					this.providerScroll = 0;
					this.modelIdx = 0;
					this.modelScroll = 0;
				}
				this.tui.requestRender();
				return;
			}
			if (is("enter") || is("return")) {
				this.clearInput();
				this.mainFiltering = false;
				this.tui.requestRender();
				return;
			}
			this.activeInput.handleInput(data);
			const q = this.activeInput.getValue();
			if (this.focusPane === "models") {
				this.modelFilter = q;
				this.modelIdx = 0;
				this.modelScroll = 0;
			} else {
				this.providerFilter = q;
				this.providerIdx = 0;
				this.providerScroll = 0;
				this.modelIdx = 0;
				this.modelScroll = 0;
				this.modelFilter = "";
			}
			this.tui.requestRender();
			return;
		}

		const providers = this.getVisibleProviders();
		const current = this.selectedProvider();
		const models = this.getVisibleModels();

		if (is("escape") || is("esc")) {
			if (this.focusPane === "models") {
				if (this.modelFilter.trim() !== "") {
					this.modelFilter = "";
					this.modelIdx = 0;
					this.modelScroll = 0;
					this.tui.requestRender();
					return;
				}
				this.focusPane = "providers";
				this.tui.requestRender();
				return;
			}
			if (this.providerFilter.trim() !== "") {
				this.providerFilter = "";
				this.providerIdx = 0;
				this.providerScroll = 0;
				this.modelIdx = 0;
				this.modelScroll = 0;
				this.modelFilter = "";
				this.tui.requestRender();
				return;
			}
			this.close({ action: "closed" });
			return;
		}
		if (data === "/") {
			if ((this.snapshot?.providers.length ?? 0) === 0) return;
			if (this.focusPane === "models" && (!current || current.isBuiltinOverride)) return;
			const curVal = this.focusPane === "models" ? this.modelFilter : this.providerFilter;
			this.createInput(curVal, "filter...");
			this.mainFiltering = true;
			this.tui.requestRender();
			return;
		}
		if (data === "q") {
			if (this.focusPane === "providers") {
				this.close({ action: "closed" });
			} else {
				this.focusPane = "providers";
				this.tui.requestRender();
			}
			return;
		}
		if (is("tab")) {
			if (this.focusPane === "providers") {
				this.enterModelsPane(current);
			} else {
				this.focusPane = "providers";
				this.tui.requestRender();
			}
			return;
		}
		if (is("right") || data === "l") {
			if (this.focusPane === "providers") this.enterModelsPane(current);
			return;
		}
		if (is("left") || data === "h" || is("backspace")) {
			if (this.focusPane === "models") {
				this.focusPane = "providers";
				this.tui.requestRender();
			}
			return;
		}

		if (is("up") || data === "k") {
			if (this.focusPane === "providers" && providers.length > 0) {
				this.providerIdx = (this.providerIdx - 1 + providers.length) % providers.length;
				this.modelIdx = 0;
				this.modelScroll = 0;
				this.modelFilter = "";
			} else if (this.focusPane === "models" && models.length > 0) {
				this.modelIdx = (this.modelIdx - 1 + models.length) % models.length;
			}
			this.tui.requestRender();
			return;
		}
		if (is("down") || data === "j") {
			if (this.focusPane === "providers" && providers.length > 0) {
				this.providerIdx = (this.providerIdx + 1) % providers.length;
				this.modelIdx = 0;
				this.modelScroll = 0;
				this.modelFilter = "";
			} else if (this.focusPane === "models" && models.length > 0) {
				this.modelIdx = (this.modelIdx + 1) % models.length;
			}
			this.tui.requestRender();
			return;
		}
		if (this.isPageUp(is)) {
			if (this.focusPane === "providers" && providers.length > 0) {
				const step = Math.max(1, this.lastProviderRows - 1);
				this.providerIdx = Math.max(0, this.providerIdx - step);
				this.modelIdx = 0;
				this.modelScroll = 0;
				this.modelFilter = "";
			} else if (this.focusPane === "models" && models.length > 0) {
				const step = Math.max(1, this.lastModelRows - 1);
				this.modelIdx = Math.max(0, this.modelIdx - step);
			}
			this.tui.requestRender();
			return;
		}
		if (this.isPageDown(is)) {
			if (this.focusPane === "providers" && providers.length > 0) {
				const step = Math.max(1, this.lastProviderRows - 1);
				this.providerIdx = Math.min(providers.length - 1, this.providerIdx + step);
				this.modelIdx = 0;
				this.modelScroll = 0;
				this.modelFilter = "";
			} else if (this.focusPane === "models" && models.length > 0) {
				const step = Math.max(1, this.lastModelRows - 1);
				this.modelIdx = Math.min(models.length - 1, this.modelIdx + step);
			}
			this.tui.requestRender();
			return;
		}
		if (is("enter") || is("return")) {
			if (this.focusPane === "providers" && current) {
				this.enterModelsPane(current);
			} else if (this.focusPane === "models" && current && this.selectedModel()) {
				void this.useSelectedModel();
			}
			return;
		}

		if (data === "n") {
			this.presetIdx = 0;
			this.presetScroll = 0;
			this.mode = "preset";
			this.tui.requestRender();
			return;
		}
		if (data === "i") {
			this.close({ action: "import" });
			return;
		}
		if (data === "w") {
			this.close({ action: "open_web" });
			return;
		}
		if (data === "b") {
			this.backupIdx = 0;
			this.backupScroll = 0;
			this.backupPreview = undefined;
			this.mode = "backups";
			this.tui.requestRender();
			return;
		}
		if (data === "T") {
			void this.cycleDefaultThinkingLevel();
			return;
		}

		if (!current) return;

		if (data === "e") {
			this.openProviderForm(current.id, current.config, current.isBuiltinOverride, current.id, "main");
			return;
		}
		if (data === "x") {
			this.compatTargetId = current.id;
			this.compatDraft = { ...(current.config.compat || {}) };
			this.compatIdx = 0;
			this.compatScroll = 0;
			this.mode = "edit-compat";
			this.tui.requestRender();
			return;
		}
		if (data === "s") {
			if (current.isBuiltinOverride) {
				this.notify(t("tui.toast.overrideBlocked"), "error");
				return;
			}
			void this.openDiscover(current);
			return;
		}
		if (data === "a") {
			if (current.isBuiltinOverride) {
				this.notify(t("tui.toast.overrideBlocked"), "error");
				return;
			}
			void this.openAddModel(current.id);
			return;
		}
		if (data === "m") {
			if (current.isBuiltinOverride) {
				this.notify(t("tui.toast.overrideBlocked"), "error");
				return;
			}
			const m = this.selectedModel();
			if (!m) {
				this.notify(t("tui.toast.needModel"), "error");
				return;
			}
			this.openModelForm(current.id, m, { isNewModel: false, fromMode: "main" });
			return;
		}
		if (data === "t") {
			void this.openAndRunProbe(current, this.selectedModel()?.id);
			return;
		}
		if (data === "u") {
			void this.useSelectedModel();
			return;
		}
		if (data === "D") {
			void this.setAsDefault();
			return;
		}
		if (data === "p") {
			void this.toggleEnabled(current);
			return;
		}
		if (data === "c") {
			this.openCloneView(current);
			return;
		}
		if (data === "X" || is("delete")) {
			if (this.focusPane === "models") {
				const m = this.selectedModel();
				if (!m) {
					this.notify(t("tui.toast.needModel"), "error");
					return;
				}
				this.confirmAction = {
					label: t("tui.confirm.deleteModel", { provider: current.id, model: m.id }),
					run: async () => {
						const nextModels = (current.config.models || []).filter((x) => x.id !== m.id);
						const res = await this.service.saveProvider(
							current.id,
							{ ...current.config, models: nextModels, isBuiltinOverride: current.isBuiltinOverride },
							{ allowOverwrite: true },
						);
						await this.reloadSnapshot(current.id);
						if (res.registryError) {
							this.notify(t("app.registryWarning", { error: res.registryError }), "error");
						} else {
							this.notify(t("tui.toast.modelDeleted", { id: m.id }), "success");
						}
					},
				};
			} else {
				this.confirmAction = {
					label: t("tui.confirm.deleteProvider", { id: current.id }),
					run: async () => {
						const res = await this.service.deleteProvider(current.id);
						await this.reloadSnapshot();
						if (res.registryError) {
							this.notify(t("app.registryWarning", { error: res.registryError }), "error");
						} else {
							this.notify(t("tui.toast.providerDeleted", { id: current.id }), "success");
						}
					},
				};
			}
			this.tui.requestRender();
		}
	}

	private handlePresetInput(data: string, is: (k: string) => boolean): void {
		const presets = this.snapshot?.presets || [];
		if (is("escape") || is("esc") || data === "q") {
			this.mode = "main";
			this.tui.requestRender();
			return;
		}
		if (presets.length === 0) return;

		if (is("up") || data === "k") {
			this.presetIdx = (this.presetIdx - 1 + presets.length) % presets.length;
			this.tui.requestRender();
			return;
		}
		if (is("down") || data === "j") {
			this.presetIdx = (this.presetIdx + 1) % presets.length;
			this.tui.requestRender();
			return;
		}
		if (this.isPageUp(is)) {
			this.presetIdx = Math.max(0, this.presetIdx - Math.max(1, this.lastListRows - 1));
			this.tui.requestRender();
			return;
		}
		if (this.isPageDown(is)) {
			this.presetIdx = Math.min(presets.length - 1, this.presetIdx + Math.max(1, this.lastListRows - 1));
			this.tui.requestRender();
			return;
		}
		if (is("enter") || is("return")) {
			const preset = presets[this.presetIdx];
			if (!preset) return;
			this.openFormFromPreset(preset);
		}
	}

	private openFormFromPreset(preset: ProviderPreset): void {
		const existingIds = new Set((this.snapshot?.providers || []).map((p) => p.id));
		let candidateId = preset.defaultProviderId;
		if (!preset.isBuiltinOverride && existingIds.has(candidateId)) {
			let n = 2;
			while (existingIds.has(`${candidateId}-${n}`)) n += 1;
			candidateId = `${candidateId}-${n}`;
		}
		this.openProviderForm(
			candidateId,
			{
				baseUrl: preset.defaultBaseUrl,
				api: preset.api,
				apiKey: preset.defaultApiKey,
				compat: preset.compat ? { ...preset.compat } : undefined,
				models: preset.sampleModels ? structuredClone(preset.sampleModels) : [],
			},
			Boolean(preset.isBuiltinOverride),
			undefined,
			"preset",
		);
	}

	private openProviderForm(
		id: string,
		cfg: Partial<ProviderDraftInput>,
		isBuiltinOverride: boolean,
		renameFrom: string | undefined,
		returnMode: "main" | "preset" | "import-review",
	): void {
		this.clearInput();
		this.providerForm = {
			renameFrom,
			returnMode,
			id,
			name: cfg.name || "",
			baseUrl: cfg.baseUrl || "",
			api: cfg.api || "openai-completions",
			apiKey: cfg.apiKey || "",
			clearApiKey: Boolean(cfg.clearApiKey),
			headersText: formatHeadersText(cfg.headers),
			authHeader: Boolean(cfg.authHeader),
			isBuiltinOverride,
			compat: cfg.compat,
			models: isBuiltinOverride ? undefined : (cfg.models ?? []),
			fieldIdx: 0,
			editingText: false,
		};
		this.mode = "edit-provider";
		this.tui.requestRender();
	}

	private commitProviderFormField(): void {
		const f = this.providerForm;
		if (!f || !this.activeInput) return;
		const val = this.activeInput.getValue();
		const trimmed = val.trim();
		const idx = f.fieldIdx;
		if (idx === 0) f.id = trimmed;
		else if (idx === 1) f.name = trimmed;
		else if (idx === 2) f.baseUrl = trimmed;
		else if (idx === 3) {
			if (trimmed) f.api = trimmed;
		} else if (idx === 4) {
			if (trimmed === "-") {
				f.clearApiKey = true;
				f.apiKey = "";
			} else if (trimmed === "") {
				// Keep existing masked placeholder if already set, otherwise keep empty/cleared
				if (f.apiKey === MASK_PLACEHOLDER) {
					f.clearApiKey = false;
				} else {
					f.apiKey = "";
				}
			} else {
				f.apiKey = trimmed;
				f.clearApiKey = false;
			}
		} else if (idx === 5) {
			f.headersText = trimmed;
		}
		this.clearInput();
		f.editingText = false;
	}

	private toggleOverrideInForm(): void {
		const f = this.providerForm;
		if (!f) return;
		if (!f.isBuiltinOverride) {
			if (f.models && f.models.length > 0) {
				this.confirmAction = {
					label: t("tui.confirm.toggleOverride", { id: f.id || "(new)", count: f.models.length }),
					run: async () => {
						if (this.providerForm) {
							this.providerForm.isBuiltinOverride = true;
							this.providerForm.models = undefined;
						}
					},
				};
				this.tui.requestRender();
				return;
			}
			f.isBuiltinOverride = true;
			f.models = undefined;
		} else {
			f.isBuiltinOverride = false;
			f.models = f.models ?? [];
		}
		this.tui.requestRender();
	}

	private handleProviderFormInput(data: string, is: (k: string) => boolean): void {
		const f = this.providerForm;
		if (!f) return;

		if (f.editingText && this.activeInput) {
			if (is("escape") || is("esc")) {
				this.clearInput();
				f.editingText = false;
				this.tui.requestRender();
				return;
			}
			if (is("ctrl+s")) {
				this.commitProviderFormField();
				void this.submitProviderForm();
				return;
			}
			if (is("enter") || is("return") || is("tab")) {
				this.commitProviderFormField();
				f.fieldIdx = (f.fieldIdx + 1) % 8;
				this.tui.requestRender();
				return;
			}
			this.activeInput.handleInput(data);
			this.tui.requestRender();
			return;
		}

		if (is("escape") || is("esc")) {
			this.clearInput();
			const back = f.returnMode;
			this.providerForm = undefined;
			this.mode = back;
			this.tui.requestRender();
			return;
		}
		if (is("up") || data === "k") {
			f.fieldIdx = (f.fieldIdx - 1 + 8) % 8;
			this.tui.requestRender();
			return;
		}
		if (is("down") || data === "j" || is("tab")) {
			f.fieldIdx = (f.fieldIdx + 1) % 8;
			this.tui.requestRender();
			return;
		}
		if (is("left") || is("right")) {
			if (f.fieldIdx === 3) {
				const idx = API_PROTOCOLS.indexOf(f.api as ApiProtocol);
				const base = idx >= 0 ? idx : 0;
				const delta = is("left") ? -1 : 1;
				f.api = API_PROTOCOLS[(base + delta + API_PROTOCOLS.length) % API_PROTOCOLS.length];
				this.tui.requestRender();
				return;
			}
			if (f.fieldIdx === 6) {
				f.authHeader = !f.authHeader;
				this.tui.requestRender();
				return;
			}
			if (f.fieldIdx === 7) {
				this.toggleOverrideInForm();
				return;
			}
		}
		if (data === "s" || is("ctrl+s")) {
			void this.submitProviderForm();
			return;
		}
		if (is("enter") || is("return") || data === " ") {
			if (f.fieldIdx === 3 && data === " ") {
				const idx = API_PROTOCOLS.indexOf(f.api as ApiProtocol);
				const base = idx >= 0 ? idx : -1;
				f.api = API_PROTOCOLS[(base + 1) % API_PROTOCOLS.length];
				this.tui.requestRender();
				return;
			}
			if (f.fieldIdx === 6) {
				f.authHeader = !f.authHeader;
				this.tui.requestRender();
				return;
			}
			if (f.fieldIdx === 7) {
				this.toggleOverrideInForm();
				return;
			}
			if (f.fieldIdx === 4) {
				const initial = f.apiKey === MASK_PLACEHOLDER ? "" : f.apiKey;
				this.createInput(initial, t("tui.field.apiKeyPh"));
			} else {
				const initial =
					f.fieldIdx === 0
						? f.id
						: f.fieldIdx === 1
							? f.name
							: f.fieldIdx === 2
								? f.baseUrl
								: f.fieldIdx === 3
									? f.api
									: f.headersText;
				this.createInput(initial);
			}
			f.editingText = true;
			this.tui.requestRender();
		}
	}

	private async submitProviderForm(): Promise<void> {
		const f = this.providerForm;
		if (!f) return;
		const id = f.id.trim();
		if (!id) {
			this.notify(t("service.err.emptyId"), "error");
			return;
		}

		if (f.returnMode === "import-review" && this.importState?.providers?.[0]) {
			const entry = this.importState.providers[0];
			entry.id = id;
			(entry as unknown as { isBuiltinOverride?: boolean }).isBuiltinOverride = f.isBuiltinOverride;
			entry.config = {
				...entry.config,
				name: f.name.trim() || undefined,
				baseUrl: f.baseUrl.trim() || undefined,
				api: f.api,
				apiKey: f.clearApiKey ? undefined : f.apiKey || entry.config.apiKey,
				headers: parseHeadersText(f.headersText),
				authHeader: f.authHeader || undefined,
				compat: f.compat,
				models: f.isBuiltinOverride ? undefined : f.models,
			};
			if (f.isBuiltinOverride) {
				entry.enrichedModels = [];
			}
			this.providerForm = undefined;
			this.mode = "import-review";
			this.tui.requestRender();
			return;
		}

		try {
			const res = await this.service.saveProvider(
				id,
				{
					name: f.name.trim(),
					baseUrl: f.baseUrl,
					api: f.api,
					apiKey: f.clearApiKey ? undefined : f.apiKey,
					clearApiKey: f.clearApiKey || undefined,
					headers: parseHeadersText(f.headersText),
					authHeader: f.authHeader,
					compat: f.compat,
					models: f.isBuiltinOverride ? undefined : (f.models ?? []),
					isBuiltinOverride: f.isBuiltinOverride,
				},
				{ renameFrom: f.renameFrom },
			);
			const savedId = res.id ?? id;
			this.providerForm = undefined;
			this.mode = "main";
			await this.reloadSnapshot(savedId);
			if (res.registryError) {
				this.notify(t("app.registryWarning", { error: res.registryError }), "error");
			} else if (res.warning) {
				this.notify(res.warning, "info");
			} else {
				this.notify(t("tui.toast.saved", { id: savedId }), "success");
			}
		} catch (err) {
			this.notify(formatErr(err), "error");
		}
	}

	private handleCompatInput(data: string, is: (k: string) => boolean): void {
		const fields = getCompatFieldsMeta(getActiveLang());
		const total = fields.length;
		if (is("escape") || is("esc") || data === "q") {
			this.mode = "main";
			this.tui.requestRender();
			return;
		}
		if (total === 0) return;

		if (is("up") || data === "k") {
			this.compatIdx = (this.compatIdx - 1 + total) % total;
			this.tui.requestRender();
			return;
		}
		if (is("down") || data === "j") {
			this.compatIdx = (this.compatIdx + 1) % total;
			this.tui.requestRender();
			return;
		}
		if (this.isPageUp(is)) {
			this.compatIdx = Math.max(0, this.compatIdx - Math.max(1, this.lastListRows - 1));
			this.tui.requestRender();
			return;
		}
		if (this.isPageDown(is)) {
			this.compatIdx = Math.min(total - 1, this.compatIdx + Math.max(1, this.lastListRows - 1));
			this.tui.requestRender();
			return;
		}
		if (data === "0" || is("backspace")) {
			const meta = fields[this.compatIdx];
			if (meta) {
				delete (this.compatDraft as Record<string, unknown>)[meta.key];
				this.tui.requestRender();
			}
			return;
		}
		if (is("left") || is("right") || data === " " || is("enter") || is("return")) {
			const meta = fields[this.compatIdx];
			if (!meta) return;
			const reverse = is("left");
			const cur = this.compatDraft[meta.key];
			if (meta.kind === "boolean") {
				// cycle forward: unset -> true -> false -> unset
				// cycle backward: unset -> false -> true -> unset
				if (!reverse) {
					if (cur === undefined) (this.compatDraft as Record<string, unknown>)[meta.key] = true;
					else if (cur === true) (this.compatDraft as Record<string, unknown>)[meta.key] = false;
					else delete (this.compatDraft as Record<string, unknown>)[meta.key];
				} else {
					if (cur === undefined) (this.compatDraft as Record<string, unknown>)[meta.key] = false;
					else if (cur === false) (this.compatDraft as Record<string, unknown>)[meta.key] = true;
					else delete (this.compatDraft as Record<string, unknown>)[meta.key];
				}
			} else if (meta.options && meta.options.length > 0) {
				const idx = meta.options.indexOf(typeof cur === "string" ? cur : "");
				const safeIdx = idx >= 0 ? idx : 0;
				const delta = reverse ? -1 : 1;
				const next = meta.options[(safeIdx + delta + meta.options.length) % meta.options.length];
				if (next) (this.compatDraft as Record<string, unknown>)[meta.key] = next;
				else delete (this.compatDraft as Record<string, unknown>)[meta.key];
			}
			this.tui.requestRender();
			return;
		}
		if (data === "s" || is("ctrl+s")) {
			void this.saveCompat();
		}
	}

	private async saveCompat(): Promise<void> {
		const target = this.snapshot?.providers.find((p) => p.id === this.compatTargetId);
		if (!target) return;
		try {
			const res = await this.service.saveProvider(
				target.id,
				{
					...target.config,
					compat: this.compatDraft,
					isBuiltinOverride: target.isBuiltinOverride,
				},
				{ allowOverwrite: true },
			);
			this.mode = "main";
			await this.reloadSnapshot(target.id);
			if (res.registryError) {
				this.notify(t("app.registryWarning", { error: res.registryError }), "error");
			} else {
				this.notify(t("tui.toast.saved", { id: target.id }), "success");
			}
		} catch (err) {
			this.notify(formatErr(err), "error");
		}
	}

	private async openDiscover(item: ProviderViewItem): Promise<void> {
		const seq = ++this.busySeq;
		this.busyText = t("tui.busy.discover", { id: item.id });
		this.tui.requestRender();
		try {
			const res = await this.service.discover({ providerId: item.id });
			if (seq !== this.busySeq) return;
			const existingIds = new Set((item.config.models || []).map((m) => m.id));
			this.discoverScroll = 0;
			this.discoverState = {
				providerId: item.id,
				items: res.models.map((m) => ({
					...m,
					selected: existingIds.size === 0 ? true : existingIds.has(m.model.id),
				})),
				cursor: 0,
				filterText: "",
				filtering: false,
				error: res.ok ? undefined : res.error,
			};
			this.mode = "discover";
		} catch (err) {
			if (seq === this.busySeq) {
				this.notify(formatErr(err), "error");
			}
		} finally {
			if (seq === this.busySeq) {
				this.busyText = undefined;
				this.tui.requestRender();
			}
		}
	}

	private getFilteredDiscoverItems(): Array<EnrichedModelResult & { selected: boolean }> {
		const st = this.discoverState;
		if (!st) return [];
		const q = st.filterText.trim().toLowerCase();
		if (!q) return st.items;
		return st.items.filter((x) => x.model.id.toLowerCase().includes(q));
	}

	private handleDiscoverInput(data: string, is: (k: string) => boolean): void {
		const st = this.discoverState;
		if (!st) return;

		if (st.filtering && this.activeInput) {
			if (is("escape") || is("esc")) {
				this.clearInput();
				st.filtering = false;
				st.filterText = "";
				st.cursor = 0;
				this.discoverScroll = 0;
				this.tui.requestRender();
				return;
			}
			if (is("enter") || is("return")) {
				this.clearInput();
				st.filtering = false;
				this.tui.requestRender();
				return;
			}
			this.activeInput.handleInput(data);
			st.filterText = this.activeInput.getValue();
			st.cursor = 0;
			this.discoverScroll = 0;
			this.tui.requestRender();
			return;
		}

		if (is("escape") || is("esc")) {
			if (st.filterText.trim() !== "") {
				st.filterText = "";
				st.cursor = 0;
				this.discoverScroll = 0;
				this.tui.requestRender();
				return;
			}
			this.clearInput();
			this.discoverState = undefined;
			this.mode = "main";
			this.tui.requestRender();
			return;
		}
		if (data === "q") {
			this.clearInput();
			this.discoverState = undefined;
			this.mode = "main";
			this.tui.requestRender();
			return;
		}
		if (data === "/") {
			this.createInput(st.filterText, "filter...");
			st.filtering = true;
			this.tui.requestRender();
			return;
		}

		const visible = this.getFilteredDiscoverItems();
		if (visible.length === 0) return;
		if (st.cursor >= visible.length) st.cursor = Math.max(0, visible.length - 1);

		if (is("up") || data === "k") {
			st.cursor = (st.cursor - 1 + visible.length) % visible.length;
			this.tui.requestRender();
			return;
		}
		if (is("down") || data === "j") {
			st.cursor = (st.cursor + 1) % visible.length;
			this.tui.requestRender();
			return;
		}
		if (this.isPageUp(is)) {
			st.cursor = Math.max(0, st.cursor - Math.max(1, this.lastListRows - 1));
			this.tui.requestRender();
			return;
		}
		if (this.isPageDown(is)) {
			st.cursor = Math.min(visible.length - 1, st.cursor + Math.max(1, this.lastListRows - 1));
			this.tui.requestRender();
			return;
		}
		if (data === " ") {
			const item = visible[st.cursor];
			if (item) item.selected = !item.selected;
			this.tui.requestRender();
			return;
		}
		if (data === "a" || data === "A") {
			const allSelected = visible.every((x) => x.selected);
			for (const x of visible) x.selected = !allSelected;
			this.tui.requestRender();
			return;
		}
		if (is("enter") || is("return") || data === "s") {
			const chosen = st.items.filter((x) => x.selected).map((x) => x.model);
			if (chosen.length === 0) {
				this.notify(t("tui.toast.pickAtLeastOne"), "error");
				return;
			}
			void this.applyDiscovered(st.providerId, chosen);
		}
	}

	private async applyDiscovered(providerId: string, models: ModelConfigJson[]): Promise<void> {
		try {
			const res = await this.service.upsertDiscoveredModels(providerId, models);
			this.clearInput();
			this.discoverState = undefined;
			this.mode = "main";
			await this.reloadSnapshot(providerId);
			if (res.registryError) {
				this.notify(t("app.registryWarning", { error: res.registryError }), "error");
			} else {
				this.notify(t("tui.toast.synced", { picked: models.length, total: res.count }), "success");
			}
		} catch (err) {
			this.notify(formatErr(err), "error");
		}
	}

	private async openAddModel(providerId: string): Promise<void> {
		const seq = ++this.searchSeq;
		this.clearInput();
		this.createInput("", t("web.catalogPlaceholder"));
		this.addModelScroll = 0;
		this.addModelState = { providerId, query: "", matches: [], cursor: 0 };
		this.mode = "add-model";
		this.tui.requestRender();
		try {
			const matches = await this.service.searchCatalog("", 20);
			if (seq === this.searchSeq && this.addModelState && this.addModelState.providerId === providerId) {
				this.addModelState.matches = matches;
				this.tui.requestRender();
			}
		} catch (err) {
			this.notify(formatErr(err), "error");
		}
	}

	private handleAddModelInput(data: string, is: (k: string) => boolean): void {
		const st = this.addModelState;
		if (!st) return;
		if (is("escape") || is("esc")) {
			this.searchSeq += 1;
			this.clearInput();
			this.addModelState = undefined;
			this.mode = "main";
			this.tui.requestRender();
			return;
		}
		if (is("up")) {
			if (st.matches.length > 0) st.cursor = (st.cursor - 1 + st.matches.length) % st.matches.length;
			this.tui.requestRender();
			return;
		}
		if (is("down")) {
			if (st.matches.length > 0) st.cursor = (st.cursor + 1) % st.matches.length;
			this.tui.requestRender();
			return;
		}
		if (this.isPageUp(is)) {
			if (st.matches.length > 0) {
				st.cursor = Math.max(0, st.cursor - Math.max(1, this.lastListRows - 1));
				this.tui.requestRender();
			}
			return;
		}
		if (this.isPageDown(is)) {
			if (st.matches.length > 0) {
				st.cursor = Math.min(st.matches.length - 1, st.cursor + Math.max(1, this.lastListRows - 1));
				this.tui.requestRender();
			}
			return;
		}
		if (is("tab")) {
			const typed = (this.activeInput?.getValue() || "").trim();
			if (!typed) return;
			this.openModelForm(
				st.providerId,
				{ id: typed, input: ["text"], contextWindow: 128000, maxTokens: 16384 },
				{ isNewModel: true, fromMode: "add-model" },
			);
			return;
		}
		if (is("enter") || is("return")) {
			const picked = st.matches[st.cursor];
			const typed = (this.activeInput?.getValue() || "").trim();
			if (st.matches.length > 0 && picked) {
				this.openModelForm(
					st.providerId,
					{
						id: picked.id,
						name: picked.name,
						reasoning: picked.reasoning,
						input: picked.input || ["text"],
						contextWindow: picked.contextWindow || 128000,
						maxTokens: picked.maxTokens || 16384,
						cost: picked.cost,
						thinkingLevelMap: picked.thinkingLevelMap,
						promptCache: picked.promptCache,
						compat: picked.compat,
					},
					{ isNewModel: true, fromMode: "add-model" },
				);
			} else if (typed) {
				this.openModelForm(
					st.providerId,
					{ id: typed, input: ["text"], contextWindow: 128000, maxTokens: 16384 },
					{ isNewModel: true, fromMode: "add-model" },
				);
			}
			return;
		}

		if (this.activeInput) {
			this.activeInput.handleInput(data);
			const q = this.activeInput.getValue();
			st.query = q;
			const seq = ++this.searchSeq;
			void this.service
				.searchCatalog(q, 20)
				.then((matches) => {
					if (seq !== this.searchSeq || !this.addModelState) return;
					this.addModelState.matches = matches;
					this.addModelState.cursor = 0;
					this.addModelScroll = 0;
					this.tui.requestRender();
				})
				.catch((err) => {
					if (seq === this.searchSeq) this.notify(formatErr(err), "error");
				});
			this.tui.requestRender();
		}
	}

	private openModelForm(
		providerId: string,
		model: ModelConfigJson,
		opts: { isNewModel: boolean; fromMode: "main" | "add-model" },
	): void {
		this.clearInput();
		if (opts.fromMode !== "add-model") {
			this.addModelState = undefined;
		}
		this.modelForm = {
			providerId,
			origId: opts.isNewModel ? undefined : model.id,
			isNewModel: opts.isNewModel,
			fromMode: opts.fromMode,
			id: model.id,
			name: model.name || "",
			reasoning: Boolean(model.reasoning),
			vision: Boolean(model.input?.includes("image")),
			contextWindow: model.contextWindow ? String(model.contextWindow) : "",
			maxTokens: model.maxTokens ? String(model.maxTokens) : "",
			cost: model.cost,
			thinkingLevelMap: model.thinkingLevelMap,
			promptCache: model.promptCache,
			compat: model.compat,
			fieldIdx: 0,
			editingText: false,
		};
		this.mode = "edit-model";
		this.tui.requestRender();
	}

	private commitModelFormField(): void {
		const f = this.modelForm;
		if (!f || !this.activeInput) return;
		const v = this.activeInput.getValue().trim();
		if (f.fieldIdx === 0) f.id = v;
		else if (f.fieldIdx === 1) f.name = v;
		else if (f.fieldIdx === 4) f.contextWindow = v;
		else if (f.fieldIdx === 5) f.maxTokens = v;
		this.clearInput();
		f.editingText = false;
	}

	private handleModelFormInput(data: string, is: (k: string) => boolean): void {
		const f = this.modelForm;
		if (!f) return;

		if (f.editingText && this.activeInput) {
			if (is("escape") || is("esc")) {
				this.clearInput();
				f.editingText = false;
				this.tui.requestRender();
				return;
			}
			if (is("ctrl+s")) {
				this.commitModelFormField();
				void this.submitModelForm();
				return;
			}
			if (is("enter") || is("return") || is("tab")) {
				this.commitModelFormField();
				f.fieldIdx = (f.fieldIdx + 1) % 6;
				this.tui.requestRender();
				return;
			}
			this.activeInput.handleInput(data);
			this.tui.requestRender();
			return;
		}

		if (is("escape") || is("esc")) {
			this.clearInput();
			const backMode = f.fromMode;
			const providerId = f.providerId;
			this.modelForm = undefined;
			if (backMode === "add-model") {
				if (this.addModelState && this.addModelState.providerId === providerId) {
					this.createInput(this.addModelState.query, t("web.catalogPlaceholder"));
					this.mode = "add-model";
					this.tui.requestRender();
				} else {
					void this.openAddModel(providerId);
				}
			} else {
				this.mode = "main";
				this.tui.requestRender();
			}
			return;
		}
		if (is("up") || data === "k") {
			f.fieldIdx = (f.fieldIdx - 1 + 6) % 6;
			this.tui.requestRender();
			return;
		}
		if (is("down") || data === "j" || is("tab")) {
			f.fieldIdx = (f.fieldIdx + 1) % 6;
			this.tui.requestRender();
			return;
		}
		if (is("left") || is("right")) {
			if (f.fieldIdx === 2) {
				f.reasoning = !f.reasoning;
				this.tui.requestRender();
				return;
			}
			if (f.fieldIdx === 3) {
				f.vision = !f.vision;
				this.tui.requestRender();
				return;
			}
		}
		if (data === "s" || is("ctrl+s")) {
			void this.submitModelForm();
			return;
		}
		if (is("enter") || is("return") || data === " ") {
			if (f.fieldIdx === 2) {
				f.reasoning = !f.reasoning;
				this.tui.requestRender();
				return;
			}
			if (f.fieldIdx === 3) {
				f.vision = !f.vision;
				this.tui.requestRender();
				return;
			}
			const initial =
				f.fieldIdx === 0 ? f.id : f.fieldIdx === 1 ? f.name : f.fieldIdx === 4 ? f.contextWindow : f.maxTokens;
			this.createInput(initial);
			f.editingText = true;
			this.tui.requestRender();
		}
	}

	private async submitModelForm(): Promise<void> {
		const f = this.modelForm;
		if (!f) return;
		const id = f.id.trim();
		if (!id) {
			this.notify(t("tui.field.modelId") + ": " + t("app.empty"), "error");
			return;
		}
		const target = this.snapshot?.providers.find((p) => p.id === f.providerId);
		if (!target) return;

		let ctxNum: number | undefined;
		if (f.contextWindow.trim()) {
			ctxNum = parseTokenInput(f.contextWindow);
			if (ctxNum === undefined) {
				this.notify(t("tui.toast.invalidTokenNum"), "error");
				return;
			}
		}

		let maxNum: number | undefined;
		if (f.maxTokens.trim()) {
			maxNum = parseTokenInput(f.maxTokens);
			if (maxNum === undefined) {
				this.notify(t("tui.toast.invalidTokenNum"), "error");
				return;
			}
		}

		const existing = [...(target.config.models || [])];
		if (f.isNewModel) {
			if (existing.some((m) => m.id === id)) {
				this.notify(t("tui.toast.duplicateModelId", { id }), "error");
				return;
			}
		} else if (id !== f.origId && existing.some((m) => m.id === id)) {
			this.notify(t("tui.toast.duplicateModelId", { id }), "error");
			return;
		}

		const existingIdx = f.isNewModel ? -1 : existing.findIndex((m) => m.id === f.origId);
		const baseModel: Partial<ModelConfigJson> = existingIdx >= 0 ? { ...existing[existingIdx] } : {};
		if (!f.name.trim()) delete baseModel.name;
		if (ctxNum === undefined) delete baseModel.contextWindow;
		if (maxNum === undefined) delete baseModel.maxTokens;

		const nextModel: ModelConfigJson = {
			...baseModel,
			...(f.cost ? { cost: f.cost } : {}),
			...(f.thinkingLevelMap ? { thinkingLevelMap: f.thinkingLevelMap } : {}),
			...(f.promptCache ? { promptCache: f.promptCache } : {}),
			...(f.compat ? { compat: f.compat } : {}),
			id,
			...(f.name.trim() ? { name: f.name.trim() } : {}),
			reasoning: f.reasoning,
			input: f.vision ? ["text", "image"] : ["text"],
			...(ctxNum !== undefined ? { contextWindow: ctxNum } : {}),
			...(maxNum !== undefined ? { maxTokens: maxNum } : {}),
		};

		if (existingIdx >= 0) existing[existingIdx] = nextModel;
		else existing.push(nextModel);

		try {
			const res = await this.service.saveProvider(
				target.id,
				{ ...target.config, models: existing, isBuiltinOverride: false },
				{ allowOverwrite: true },
			);
			this.modelForm = undefined;
			this.addModelState = undefined;
			this.mode = "main";
			await this.reloadSnapshot(target.id, nextModel.id);
			if (res.registryError) {
				this.notify(t("app.registryWarning", { error: res.registryError }), "error");
			} else {
				this.notify(t("tui.toast.modelSaved", { id: nextModel.id }), "success");
			}
		} catch (err) {
			this.notify(formatErr(err), "error");
		}
	}

	private async openAndRunProbe(item: ProviderViewItem, modelId?: string, testTools = true): Promise<void> {
		const seq = ++this.probeSeq;
		this.probeScroll = 0;
		this.probeState = { providerId: item.id, modelId, testTools, loading: true, applied: false };
		this.mode = "probe";
		this.tui.requestRender();
		try {
			const report = await this.service.probe({ providerId: item.id }, { modelId, testTools });
			if (seq !== this.probeSeq) return;
			if (this.probeState && this.probeState.providerId === item.id) {
				this.probeState.loading = false;
				this.probeState.report = report;
			}
			await this.reloadSnapshot(item.id);
		} catch (err) {
			if (seq !== this.probeSeq) return;
			if (this.probeState && this.probeState.providerId === item.id) {
				this.probeState.loading = false;
			}
			this.notify(formatErr(err), "error");
		} finally {
			if (seq === this.probeSeq) this.tui.requestRender();
		}
	}

	private handleProbeInput(data: string, is: (k: string) => boolean): void {
		const st = this.probeState;
		if (!st) return;
		if (is("escape") || is("esc") || data === "q") {
			this.probeSeq += 1;
			this.probeState = undefined;
			this.mode = "main";
			this.tui.requestRender();
			return;
		}
		if (is("up") || data === "k") {
			this.probeScroll = Math.max(0, this.probeScroll - 1);
			this.tui.requestRender();
			return;
		}
		if (is("down") || data === "j") {
			this.probeScroll += 1;
			this.tui.requestRender();
			return;
		}
		if (this.isPageUp(is)) {
			this.probeScroll = Math.max(0, this.probeScroll - Math.max(1, this.lastListRows - 1));
			this.tui.requestRender();
			return;
		}
		if (this.isPageDown(is)) {
			this.probeScroll += Math.max(1, this.lastListRows - 1);
			this.tui.requestRender();
			return;
		}
		if (data === "r" && !st.loading) {
			const item = this.snapshot?.providers.find((p) => p.id === st.providerId);
			if (item) void this.openAndRunProbe(item, st.modelId, st.testTools);
			return;
		}
		if (data === "x" && !st.loading) {
			const item = this.snapshot?.providers.find((p) => p.id === st.providerId);
			if (item) void this.openAndRunProbe(item, st.modelId, !st.testTools);
			return;
		}
		if (data === "f" && !st.loading && !st.applied && st.report && (st.report.suggestedCompat || st.report.suggestedModelPatch)) {
			void this.applyProbeFixes(st.providerId, st.modelId, st.report);
		}
	}

	private async applyProbeFixes(providerId: string, modelId: string | undefined, report: ProbeReport): Promise<void> {
		try {
			const res = await this.service.applyProbeSuggestions(providerId, modelId, report);
			if (this.probeState && this.probeState.providerId === providerId) {
				this.probeState.applied = true;
			}
			await this.reloadSnapshot(providerId);
			if (res.registryError) {
				this.notify(t("app.registryWarning", { error: res.registryError }), "error");
			} else {
				this.notify(t("tui.toast.probeApplied"), "success");
			}
		} catch (err) {
			this.notify(formatErr(err), "error");
		}
	}

	private handleImportReviewInput(data: string, is: (k: string) => boolean): void {
		const imp = this.importState;
		if (!imp) return;
		if (is("escape") || is("esc") || data === "q") {
			this.importState = undefined;
			this.mode = "main";
			this.tui.requestRender();
			return;
		}
		if (is("up") || data === "k") {
			this.importScroll = Math.max(0, this.importScroll - 1);
			this.tui.requestRender();
			return;
		}
		if (is("down") || data === "j") {
			this.importScroll += 1;
			this.tui.requestRender();
			return;
		}
		if (this.isPageUp(is)) {
			this.importScroll = Math.max(0, this.importScroll - Math.max(1, this.lastListRows - 1));
			this.tui.requestRender();
			return;
		}
		if (this.isPageDown(is)) {
			this.importScroll += Math.max(1, this.lastListRows - 1);
			this.tui.requestRender();
			return;
		}
		if (data === "e" && imp.ok && imp.providers.length > 0) {
			const first = imp.providers[0];
			this.openProviderForm(
				first.id,
				{
					...first.config,
					models: first.enrichedModels.map((em) => em.model),
				},
				Boolean((first as unknown as { isBuiltinOverride?: boolean }).isBuiltinOverride),
				undefined,
				"import-review",
			);
			return;
		}
		if ((is("enter") || is("return") || data === "s") && imp.ok && imp.providers.length > 0) {
			void this.commitImport(imp);
		}
	}

	private async commitImport(imp: SmartImportResult): Promise<void> {
		try {
			let lastId = "";
			let lastWarn: string | undefined;
			for (const entry of imp.providers) {
				const isOverride = (entry as unknown as { isBuiltinOverride?: boolean }).isBuiltinOverride;
				const res = await this.service.saveProvider(
					entry.id,
					{
						...entry.config,
						...(isOverride !== undefined ? { isBuiltinOverride: isOverride } : {}),
					},
					{ allowOverwrite: true },
				);
				lastId = res.id ?? entry.id;
				if (res.registryError) lastWarn = res.registryError;
			}
			this.importState = undefined;
			this.mode = "main";
			await this.reloadSnapshot(lastId);
			if (lastWarn) {
				this.notify(t("app.registryWarning", { error: lastWarn }), "error");
			} else {
				this.notify(t("tui.toast.imported", { count: imp.providers.length }), "success");
			}
		} catch (err) {
			this.notify(formatErr(err), "error");
		}
	}

	private async openBackupPreview(filename: string): Promise<void> {
		try {
			const res = await this.service.getBackupPreview(filename);
			if (this.mode !== "backups") return;
			this.backupPreview = {
				filename: res.filename,
				providers: res.providers,
				content: res.content,
				scroll: 0,
			};
			this.tui.requestRender();
		} catch (err) {
			this.notify(formatErr(err), "error");
		}
	}

	private handleBackupsInput(data: string, is: (k: string) => boolean): void {
		const backups = this.snapshot?.backups || [];
		if (this.backupPreview) {
			if (is("escape") || is("esc") || data === "q" || data === "v" || data === " ") {
				this.backupPreview = undefined;
				this.tui.requestRender();
				return;
			}
			if (is("up") || data === "k") {
				this.backupPreview.scroll = Math.max(0, this.backupPreview.scroll - 1);
				this.tui.requestRender();
				return;
			}
			if (is("down") || data === "j") {
				this.backupPreview.scroll += 1;
				this.tui.requestRender();
				return;
			}
			if (this.isPageUp(is)) {
				this.backupPreview.scroll = Math.max(0, this.backupPreview.scroll - Math.max(1, this.lastListRows - 1));
				this.tui.requestRender();
				return;
			}
			if (this.isPageDown(is)) {
				this.backupPreview.scroll += Math.max(1, this.lastListRows - 1);
				this.tui.requestRender();
				return;
			}
			if (is("enter") || is("return")) {
				const targetName = this.backupPreview.filename;
				const match = backups.find((x) => x.filename === targetName);
				this.confirmAction = {
					label: t("tui.confirm.restoreBackup", {
						filename: targetName,
						count: match?.providerCount ?? this.backupPreview.providers.length,
					}),
					run: async () => {
						const res = await this.service.restoreBackupByName(targetName);
						this.backupPreview = undefined;
						this.mode = "main";
						await this.reloadSnapshot();
						if (res.registryError) {
							this.notify(t("app.registryWarning", { error: res.registryError }), "error");
						} else {
							this.notify(t("tui.toast.restored", { filename: targetName }), "success");
						}
					},
				};
				this.tui.requestRender();
			}
			return;
		}

		if (is("escape") || is("esc") || data === "q") {
			this.backupPreview = undefined;
			this.mode = "main";
			this.tui.requestRender();
			return;
		}
		if (backups.length === 0) return;
		if (is("up") || data === "k") {
			this.backupIdx = (this.backupIdx - 1 + backups.length) % backups.length;
			this.tui.requestRender();
			return;
		}
		if (is("down") || data === "j") {
			this.backupIdx = (this.backupIdx + 1) % backups.length;
			this.tui.requestRender();
			return;
		}
		if (this.isPageUp(is)) {
			this.backupIdx = Math.max(0, this.backupIdx - Math.max(1, this.lastListRows - 1));
			this.tui.requestRender();
			return;
		}
		if (this.isPageDown(is)) {
			this.backupIdx = Math.min(backups.length - 1, this.backupIdx + Math.max(1, this.lastListRows - 1));
			this.tui.requestRender();
			return;
		}
		if (data === "v" || data === " ") {
			const b = backups[this.backupIdx];
			if (b) void this.openBackupPreview(b.filename);
			return;
		}
		if (is("enter") || is("return")) {
			const b = backups[this.backupIdx];
			if (!b) return;
			this.confirmAction = {
				label: t("tui.confirm.restoreBackup", { filename: b.filename, count: b.providerCount }),
				run: async () => {
					const res = await this.service.restoreBackupByName(b.filename);
					this.backupPreview = undefined;
					this.mode = "main";
					await this.reloadSnapshot();
					if (res.registryError) {
						this.notify(t("app.registryWarning", { error: res.registryError }), "error");
					} else {
						this.notify(t("tui.toast.restored", { filename: b.filename }), "success");
					}
				},
			};
			this.tui.requestRender();
		}
	}

	private async useSelectedModel(): Promise<void> {
		const item = this.selectedProvider();
		const m = this.selectedModel();
		if (!item || !m) {
			this.notify(t("tui.toast.needModel"), "error");
			return;
		}
		if (!item.enabled) {
			this.notify(t("tui.toast.pausedCantUse"), "error");
			return;
		}
		try {
			const res = await this.service.useModelNow(item.id, m.id);
			if (res.ok) {
				await this.reloadSnapshot(item.id, m.id);
				this.notify(t("tui.toast.switched", { provider: item.id, model: m.id }), "success");
			} else {
				this.notify(res.error || t("service.err.switchAuthFailed", { provider: item.id, model: m.id }), "error");
			}
		} catch (err) {
			this.notify(formatErr(err), "error");
		}
	}

	private async setAsDefault(): Promise<void> {
		const item = this.selectedProvider();
		const m = this.selectedModel();
		if (!item) return;
		try {
			await this.service.setDefaults({
				defaultProvider: item.id,
				...(m ? { defaultModel: m.id } : {}),
			});
			await this.reloadSnapshot(item.id);
			this.notify(
				t("tui.toast.defaultSet", { provider: item.id, model: m ? ` / ${m.id}` : "" }),
				"success",
			);
		} catch (err) {
			this.notify(formatErr(err), "error");
		}
	}

	private async toggleEnabled(item: ProviderViewItem): Promise<void> {
		try {
			const nextEnabled = !item.enabled;
			const res = await this.service.setProviderEnabled(item.id, nextEnabled);
			await this.reloadSnapshot(item.id);
			if (res.warning) {
				this.notify(res.warning, "info");
			} else {
				this.notify(
					nextEnabled ? t("tui.toast.resumed", { id: item.id }) : t("tui.toast.paused", { id: item.id }),
					"info",
				);
			}
		} catch (err) {
			this.notify(formatErr(err), "error");
		}
	}

	private openCloneView(item: ProviderViewItem): void {
		const existing = new Set((this.snapshot?.providers || []).map((p) => p.id));
		let n = 2;
		let targetId = `${item.id}-copy`;
		while (existing.has(targetId)) {
			targetId = `${item.id}-copy-${n}`;
			n += 1;
		}
		this.clearInput();
		this.createInput(targetId);
		this.cloneState = { sourceId: item.id };
		this.mode = "clone";
		this.tui.requestRender();
	}

	private handleCloneInput(data: string, is: (k: string) => boolean): void {
		const st = this.cloneState;
		if (!st) return;
		if (is("escape") || is("esc")) {
			this.clearInput();
			this.cloneState = undefined;
			this.mode = "main";
			this.tui.requestRender();
			return;
		}
		if (is("enter") || is("return")) {
			const targetId = (this.activeInput?.getValue() || "").trim();
			if (!targetId) {
				st.error = t("service.err.emptyId");
				this.tui.requestRender();
				return;
			}
			if (/[\s/]/.test(targetId)) {
				st.error = t("service.err.invalidIdChars");
				this.tui.requestRender();
				return;
			}
			const existing = new Set((this.snapshot?.providers || []).map((p) => p.id));
			if (existing.has(targetId)) {
				st.error = t("service.err.alreadyExists", { id: targetId });
				this.tui.requestRender();
				return;
			}
			void this.submitClone(st.sourceId, targetId);
			return;
		}
		if (this.activeInput) {
			this.activeInput.handleInput(data);
			st.error = undefined;
			this.tui.requestRender();
		}
	}

	private async submitClone(sourceId: string, targetId: string): Promise<void> {
		try {
			const res = await this.service.cloneProvider(sourceId, targetId);
			this.clearInput();
			this.cloneState = undefined;
			this.mode = "main";
			await this.reloadSnapshot(targetId);
			if (res.registryError) {
				this.notify(t("app.registryWarning", { error: res.registryError }), "error");
			} else {
				this.notify(t("tui.toast.cloned", { id: targetId }), "success");
			}
		} catch (err) {
			if (this.cloneState) {
				this.cloneState.error = formatErr(err);
				this.tui.requestRender();
			} else {
				this.notify(formatErr(err), "error");
			}
		}
	}

	private async cycleDefaultThinkingLevel(): Promise<void> {
		const levels = ["", "off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
		const cur = this.snapshot?.defaults.defaultThinkingLevel || "";
		const idx = levels.indexOf(cur as (typeof levels)[number]);
		const next = levels[(idx + 1) % levels.length];
		try {
			const res = await this.service.setDefaults(
				{ defaultThinkingLevel: next },
				{ applyToCurrentSession: true },
			);
			await this.reloadSnapshot(this.selectedProvider()?.id);
			if (next && res.applied) {
				this.notify(t("tui.toast.defaultThinkingApplied", { level: next }), "success");
			} else {
				this.notify(
					t("tui.toast.defaultThinkingSet", { level: next || t("app.none") }),
					"success",
				);
			}
		} catch (err) {
			this.notify(formatErr(err), "error");
		}
	}

	// ------------------------------------------------------------------ render

	render(width: number): string[] {
		const th = this.theme;
		const innerWidth = Math.max(40, width - 2);
		const termRows = process.stdout.rows || 34;
		const maxTotalLines = Math.max(14, Math.floor(termRows * 0.86));
		const bodyMaxLines = Math.max(6, maxTotalLines - 8);

		const langBadge = getActiveLang() === "zh" ? "[ZH]" : "[EN]";
		const titleLeft = th.bold(th.fg("accent", ` ◆ ${t("app.title")} `)) + th.fg("dim", langBadge);
		const defThink = this.snapshot?.defaults.defaultThinkingLevel
			? ` · ${t("tui.header.defThinking", { level: this.snapshot.defaults.defaultThinkingLevel })}`
			: "";
		const curModelText = this.snapshot?.currentModel
			? `${t("app.currentModel", { spec: `${this.snapshot.currentModel.provider}/${this.snapshot.currentModel.id}` })}${defThink}`
			: `${t("app.subtitle")}${defThink}`;
		const curModel = this.snapshot?.currentModel ? th.fg("muted", curModelText) : th.fg("dim", curModelText);
		const headerLine = this.composeSplitLine(titleLeft, curModel, innerWidth);

		let bodyLines: string[] = [];
		if (this.busyText) {
			bodyLines = ["", th.fg("accent", `  ⟳ ${this.busyText}`), ""];
		} else if (this.mode === "preset") {
			bodyLines = this.renderPresetView(innerWidth, bodyMaxLines);
		} else if (this.mode === "edit-provider") {
			bodyLines = this.renderProviderForm(innerWidth, bodyMaxLines);
		} else if (this.mode === "edit-compat") {
			bodyLines = this.renderCompatView(innerWidth, bodyMaxLines);
		} else if (this.mode === "discover") {
			bodyLines = this.renderDiscoverView(innerWidth, bodyMaxLines);
		} else if (this.mode === "add-model") {
			bodyLines = this.renderAddModelView(innerWidth, bodyMaxLines);
		} else if (this.mode === "edit-model") {
			bodyLines = this.renderModelForm(innerWidth, bodyMaxLines);
		} else if (this.mode === "probe") {
			bodyLines = this.renderProbeView(innerWidth, bodyMaxLines);
		} else if (this.mode === "import-review") {
			bodyLines = this.renderImportReviewView(innerWidth, bodyMaxLines);
		} else if (this.mode === "backups") {
			bodyLines = this.renderBackupsView(innerWidth, bodyMaxLines);
		} else if (this.mode === "clone") {
			bodyLines = this.renderCloneView(innerWidth, bodyMaxLines);
		} else if (this.mode === "help") {
			bodyLines = this.renderHelpView(innerWidth, bodyMaxLines);
		} else {
			bodyLines = this.renderMainView(innerWidth, bodyMaxLines);
		}

		let statusLine = "";
		if (this.confirmAction) {
			statusLine = th.fg("warning", th.bold(` ${t("tui.confirmPrompt", { label: this.confirmAction.label })}`));
		} else if (this.toast && Date.now() < this.toast.until) {
			const color = this.toast.tone === "error" ? "error" : this.toast.tone === "success" ? "success" : "accent";
			statusLine = th.fg(color, ` ${this.toast.text}`);
		} else {
			statusLine = this.renderFooterHints(innerWidth);
		}

		const clampedBody = bodyLines.slice(0, bodyMaxLines);
		const border = th.fg("border", "─".repeat(innerWidth));
		const framed: string[] = [];
		framed.push(th.fg("border", "┌") + border + th.fg("border", "┐"));
		framed.push(th.fg("border", "│") + padRight(headerLine, innerWidth) + th.fg("border", "│"));
		framed.push(th.fg("border", "├") + border + th.fg("border", "┤"));
		for (const line of clampedBody) {
			framed.push(th.fg("border", "│") + padRight(line, innerWidth) + th.fg("border", "│"));
		}
		framed.push(th.fg("border", "├") + border + th.fg("border", "┤"));
		framed.push(th.fg("border", "│") + padRight(statusLine, innerWidth) + th.fg("border", "│"));
		framed.push(th.fg("border", "└") + border + th.fg("border", "┘"));
		return framed;
	}

	private composeSplitLine(left: string, right: string, width: number): string {
		const lw = visibleWidth(left);
		const rw = visibleWidth(right);
		if (lw + rw + 2 <= width) {
			return left + " ".repeat(width - lw - rw) + right;
		}
		return truncateToWidth(`${left} ${right}`, width, "…", true);
	}

	private formatHints(items: Array<[string, string]>, width: number): string {
		const th = this.theme;
		const sep = th.fg("borderMuted", width >= 96 ? "  ·  " : " · ");
		const body = items
			.map(([k, label]) => `${th.bold(th.fg("accent", k))} ${th.fg("muted", label)}`)
			.join(sep);
		return ` ${body}`;
	}

	private renderFooterHints(width: number): string {
		const zh = getActiveLang() === "zh";
		const langToggle: [string, string] = ["L", zh ? "EN" : "中文"];

		switch (this.mode) {
			case "main": {
				if (this.mainFiltering) {
					return this.formatHints(
						zh ? [["Enter", "应用筛选"], ["Esc", "清除筛选"]] : [["Enter", "Apply"], ["Esc", "Clear"]],
						width,
					);
				}
				const count = this.snapshot?.providers.length ?? 0;
				if (count === 0) {
					return this.formatHints(
						zh
							? [["n", "新建"], ["i", "导入"], ["b", "备份"], ["w", "网页"], langToggle, ["q", "退出"]]
							: [["n", "New"], ["i", "Import"], ["b", "Backups"], ["w", "Web"], langToggle, ["q", "Quit"]],
						width,
					);
				}
				if (this.focusPane === "models") {
					return this.formatHints(
						zh
							? [["Enter", "切换"], ["D", "默认"], ["a", "加模型"], ["m", "编辑"], ["/", "筛选"], ["t", "探测"], ["Esc", "返回"], ["?", "全部"]]
							: [["Enter", "Use"], ["D", "Default"], ["a", "Add"], ["m", "Edit"], ["/", "Filter"], ["t", "Probe"], ["Esc", "Back"], ["?", "Help"]],
						width,
					);
				}
				return this.formatHints(
					zh
						? [["n", "新建"], ["i", "导入"], ["e", "编辑"], ["/", "筛选"], ["s", "同步"], ["t", "探测"], ["Enter/Tab", "模型"], ["?", "全部快捷键"], ["q", "退出"]]
						: [["n", "New"], ["i", "Import"], ["e", "Edit"], ["/", "Filter"], ["s", "Sync"], ["t", "Probe"], ["Enter/Tab", "Models"], ["?", "Help"], ["q", "Quit"]],
					width,
				);
			}
			case "preset":
				return this.formatHints(
					zh ? [["↑↓", "选择"], ["Enter", "确认"], langToggle, ["Esc", "返回"]] : [["↑↓", "Select"], ["Enter", "Choose"], langToggle, ["Esc", "Back"]],
					width,
				);
			case "edit-provider":
			case "edit-model":
				return this.providerForm?.editingText || this.modelForm?.editingText
					? this.formatHints(
							zh ? [["Enter/Tab", "确认"], ["Esc", "取消"]] : [["Enter/Tab", "Confirm"], ["Esc", "Cancel"]],
							width,
						)
					: this.formatHints(
							zh ? [["↑↓/Tab", "切换"], ["Enter", "编辑"], ["s", "保存并热刷新"], ["Esc", "返回"]] : [["↑↓/Tab", "Field"], ["Enter", "Edit"], ["s", "Save"], ["Esc", "Back"]],
							width,
						);
			case "edit-compat":
				return this.formatHints(
					zh ? [["↑↓", "选择"], ["←/→/Space", "切换"], ["0/Bksp", "自动"], ["s", "保存"], langToggle, ["Esc", "返回"]] : [["↑↓", "Field"], ["←/→/Space", "Cycle"], ["0/Bksp", "Auto"], ["s", "Save"], langToggle, ["Esc", "Back"]],
					width,
				);
			case "discover":
				return this.discoverState?.filtering
					? this.formatHints(
							zh ? [["Enter", "应用筛选"], ["Esc", "取消"]] : [["Enter", "Apply"], ["Esc", "Cancel"]],
							width,
						)
					: this.formatHints(
							zh ? [["↑↓", "移动"], ["Space", "勾选"], ["A", "全选"], ["/", "筛选"], ["Enter", "合并保存"], ["Esc", "返回"]] : [["↑↓", "Move"], ["Space", "Toggle"], ["A", "All"], ["/", "Filter"], ["Enter", "Merge"], ["Esc", "Back"]],
							width,
						);
			case "add-model":
				return this.formatHints(
					zh ? [["↑↓", "选择"], ["Enter", "预填元数据"], ["Tab", "用输入ID"], ["Esc", "返回"]] : [["↑↓", "Pick"], ["Enter", "Prefill"], ["Tab", "Raw ID"], ["Esc", "Back"]],
					width,
				);
			case "probe": {
				const toolsState = this.probeState?.testTools === false ? (zh ? "关" : "Off") : zh ? "开" : "On";
				return this.formatHints(
					zh
						? [["r", "重测"], ["x", `工具测试:${toolsState}`], ["f", "应用修复"], langToggle, ["Esc", "返回"]]
						: [["r", "Re-probe"], ["x", `Tools:${toolsState}`], ["f", "Apply Fix"], langToggle, ["Esc", "Back"]],
					width,
				);
			}
			case "import-review":
				return this.formatHints(
					zh ? [["Enter/s", "确认导入"], ["e", "编辑配置"], langToggle, ["Esc", "取消"]] : [["Enter/s", "Import"], ["e", "Edit"], langToggle, ["Esc", "Cancel"]],
					width,
				);
			case "backups":
				return this.backupPreview
					? this.formatHints(
							zh ? [["↑↓", "滚动"], ["Enter", "回滚恢复"], langToggle, ["Esc/v", "返回列表"]] : [["↑↓", "Scroll"], ["Enter", "Restore"], langToggle, ["Esc/v", "List"]],
							width,
						)
					: this.formatHints(
							zh ? [["↑↓", "选择"], ["v/Space", "预览"], ["Enter", "回滚恢复"], langToggle, ["Esc", "返回"]] : [["↑↓", "Select"], ["v/Space", "Preview"], ["Enter", "Restore"], langToggle, ["Esc", "Back"]],
							width,
						);
			case "clone":
				return this.formatHints(
					zh ? [["Enter", "确认克隆"], ["Esc", "返回"]] : [["Enter", "Clone"], ["Esc", "Back"]],
					width,
				);
			case "help":
				return this.formatHints(
					zh ? [["↑↓", "滚动"], langToggle, ["?/Esc/Enter", "返回"]] : [["↑↓", "Scroll"], langToggle, ["?/Esc/Enter", "Back"]],
					width,
				);
		}
	}

	private handleHelpInput(data: string, is: (k: string) => boolean): void {
		if (is("escape") || is("esc") || is("enter") || is("return") || data === "q" || data === "?") {
			this.mode = this.helpReturnMode;
			this.tui.requestRender();
			return;
		}
		if (is("up") || data === "k") {
			this.helpScroll = Math.max(0, this.helpScroll - 1);
			this.tui.requestRender();
			return;
		}
		if (is("down") || data === "j") {
			this.helpScroll += 1;
			this.tui.requestRender();
			return;
		}
		if (this.isPageUp(is)) {
			this.helpScroll = Math.max(0, this.helpScroll - Math.max(1, this.lastListRows - 1));
			this.tui.requestRender();
			return;
		}
		if (this.isPageDown(is)) {
			this.helpScroll += Math.max(1, this.lastListRows - 1);
			this.tui.requestRender();
		}
	}

	private renderHelpView(width: number, maxLines: number): string[] {
		const th = this.theme;
		const zh = getActiveLang() === "zh";
		const header = [th.bold(th.fg("accent", t("tui.view.helpTitle"))), ""];
		const kv = (k: string, desc: string) => `   ${th.bold(th.fg("accent", padRight(k, 10)))} ${desc}`;
		const content: string[] = [
			th.bold(th.fg("muted", ` ▸ ${t("tui.help.groupProviders")}`)),
			kv("n", zh ? "从预设模板新建 Provider" : "New provider from preset"),
			kv("i", zh ? "粘贴 cURL / JSON / .env / SDK 智能导入" : "Smart import (cURL / JSON / .env / SDK)"),
			kv("e", zh ? "编辑连接信息 (URL / 协议 / Key / Headers)" : "Edit connection (URL / API / Key / Headers)"),
			kv("x", zh ? "Compat 兼容性参数调优" : "Tune Compat flags"),
			kv("s", zh ? "从远端 /models 同步并补全元数据" : "Sync remote /models & enrich metadata"),
			kv("p", zh ? "暂停 / 恢复启用当前 Provider" : "Pause / resume selected provider"),
			kv("c", zh ? "克隆当前 Provider（支持自定义 ID）" : "Clone selected provider (custom ID)"),
			kv("/", zh ? "按关键词筛选当前列表" : "Filter current list (providers or models)"),
			kv("X / Del", zh ? "删除 Provider（先自动备份）" : "Delete provider (auto-backed up)"),
			"",
			th.bold(th.fg("muted", ` ▸ ${t("tui.help.groupModels")}`)),
			kv("Tab / ←→", zh ? "在供应商列表与模型列表间切换焦点" : "Switch focus between Providers & Models"),
			kv("Enter / u", zh ? "在当前 Pi 会话立即切换至选中模型" : "Use selected model in current session"),
			kv("D", zh ? "写入 settings.json 设为默认模型" : "Set as default in settings.json"),
			kv("a", zh ? "搜索 Pi 目录并添加模型" : "Search Pi catalog & add model"),
			kv("m", zh ? "编辑选中模型元数据" : "Edit selected model metadata"),
			kv("t", zh ? "运行 Active Deep Probe 实测连通与兼容" : "Run Active Deep Probe"),
			kv("X / Del", zh ? "删除选中模型（模型列表焦点下）" : "Delete selected model (when Models focused)"),
			"",
			th.bold(th.fg("muted", ` ▸ ${t("tui.help.groupGlobal")}`)),
			kv("T", zh ? "循环切换默认思考级别 (defaultThinkingLevel)" : "Cycle defaultThinkingLevel"),
			kv("b", zh ? "查看 models.json 自动备份并回滚" : "View & restore models.json backups"),
			kv("w", zh ? "打开本地 Web 管理控制台" : "Open optional local Web UI"),
			kv("L", zh ? "实时切换简体中文 / English" : "Toggle English / 简体中文"),
			kv("q / Esc", zh ? "返回上一级或关闭浮层" : "Back or close overlay"),
		].map((line) => truncateToWidth(line, width, "…", true));

		const visibleRows = Math.max(2, maxLines - header.length);
		this.lastListRows = visibleRows;
		const maxScroll = Math.max(0, content.length - visibleRows);
		if (this.helpScroll > maxScroll) this.helpScroll = maxScroll;
		return [...header, ...content.slice(this.helpScroll, this.helpScroll + visibleRows)];
	}

	private renderMainView(width: number, maxLines: number): string[] {
		const th = this.theme;
		const snap = this.snapshot;
		if (!snap) return [`  ${t("app.loading")}`];

		const bannerLines: string[] = [];
		if (snap.registryError) {
			const msg = ` ⚠ ${t("app.modelsSchemaError", { error: snap.registryError })}`;
			for (const wl of wrapTextWithAnsi(th.fg("error", msg), width).slice(0, 2)) {
				bannerLines.push(wl);
			}
		}

		const availLines = Math.max(4, maxLines - bannerLines.length);
		const allProviders = snap.providers;
		if (allProviders.length === 0) {
			return [
				...bannerLines,
				"",
				th.fg("muted", `  ${t("tui.emptyState1")}`),
				th.fg("accent", `  ${t("tui.emptyState2")}`),
				"",
			];
		}

		const providers = this.getVisibleProviders();
		const isWide = width >= 92;
		const leftWidth = isWide ? Math.min(38, Math.floor(width * 0.36)) : width;
		const rightWidth = isWide ? width - leftWidth - 3 : width;
		const lang = getActiveLang();

		const renderProvidersPane = (paneWidth: number, paneMaxLines: number): string[] => {
			const lines: string[] = [];
			const showFilterLine = (this.focusPane === "providers" && this.mainFiltering) || this.providerFilter !== "";
			const visibleRows = Math.max(1, paneMaxLines - (showFilterLine ? 2 : 1));
			const win = computeWindow(this.providerIdx, this.providerScroll, providers.length, visibleRows);
			this.providerScroll = win.nextScroll;
			this.lastProviderRows = visibleRows;

			const posTag = providers.length > visibleRows ? ` [${this.providerIdx + 1}/${providers.length}]` : "";
			const headerText = ` ${this.focusPane === "providers" ? "▸" : " "} ${t("tui.pane.providers", { count: providers.length })}${posTag}`;
			lines.push(th.bold(this.focusPane === "providers" ? th.fg("accent", headerText) : th.fg("muted", headerText)));

			if (this.focusPane === "providers" && this.mainFiltering && this.activeInput) {
				for (const rl of this.activeInput.render(Math.max(12, paneWidth - 5)).slice(0, 1)) {
					lines.push(` / ${rl}`);
				}
			} else if (this.providerFilter) {
				lines.push(th.fg("accent", ` / ${this.providerFilter}`));
			}

			if (providers.length === 0) {
				lines.push(th.fg("dim", lang === "zh" ? "   (无匹配 · Esc清除)" : "   (no matches · Esc clear)"));
				return lines;
			}

			for (let idx = win.start; idx < win.end; idx += 1) {
				const p = providers[idx];
				const selected = idx === this.providerIdx;
				const isDef = snap.defaults.defaultProvider === p.id;
				const isLive = snap.currentModel?.provider === p.id;
				const dot = !p.enabled
					? th.fg("dim", "○")
					: p.lastProbe?.ok === true
						? th.fg("success", "●")
						: p.lastProbe?.ok === false
							? th.fg("error", "●")
							: th.fg("accent", "●");
				const auth = formatAuthBadge(p.config.apiKeyKind, p.config.hasApiKey, lang);
				const cnt = p.isBuiltinOverride ? t("probe.badge.override") : `${p.config.models?.length ?? 0}m`;
				const liveMark = isLive ? th.fg("accent", "◆") : "";
				const star = isDef ? th.fg("warning", "★") : "";
				const pausedTag = p.enabled ? "" : th.fg("warning", ` [${t("probe.badge.paused")}]`);
				const label = `${dot} ${liveMark}${p.id}${star}${pausedTag} ${th.fg("dim", `(${cnt}·${auth})`)}`;
				lines.push(selected ? th.bg("selectedBg", padRight(` ${label}`, paneWidth)) : ` ${label}`);
			}
			return lines;
		};

		const renderDetailsPane = (paneWidth: number, paneMaxLines: number): string[] => {
			const lines: string[] = [];
			const cur = this.selectedProvider();
			if (!cur) return lines;

			const c = cur.config;
			const pausedTag = cur.enabled ? "" : ` [${t("probe.badge.paused")}]`;
			const detailHdr = ` ${this.focusPane === "models" ? "▸" : " "} ${t("tui.pane.details", { id: cur.id })}${pausedTag}`;
			lines.push(th.bold(this.focusPane === "models" ? th.fg("accent", detailHdr) : th.fg("muted", detailHdr)));
			lines.push(` ${th.fg("dim", "URL:")}  ${c.baseUrl || t("app.auto")}`);
			lines.push(
				` ${th.fg("dim", "API:")}  ${c.api || "openai-completions"}  ${th.fg("dim", "Key:")} ${
					c.hasApiKey
						? `${formatAuthBadge(c.apiKeyKind, true, lang)} ${c.apiKey || ""}`
						: th.fg("warning", t("tui.detail.noKey"))
				}`,
			);
			const compatKeys = Object.entries(c.compat || {}).map(([k, v]) => `${k}=${String(v)}`);
			lines.push(
				` ${th.fg("dim", "Compat:")} ${compatKeys.length > 0 ? compatKeys.join(", ") : th.fg("dim", t("tui.detail.compatDefault"))}`,
			);
			lines.push(
				` ${th.fg("dim", "Probe:")}  ${formatProbeSummary(cur.lastProbe, lang)}${
					cur.lastProbe?.modelId ? th.fg("dim", ` (${cur.lastProbe.modelId})`) : ""
				}`,
			);
			lines.push(th.fg("borderMuted", ` ${"─".repeat(Math.max(10, paneWidth - 2))}`));

			if (cur.isBuiltinOverride) {
				lines.push(th.fg("accent", ` ${t("tui.detail.overrideBanner")}`));
			} else {
				const allModels = c.models || [];
				const models = this.getVisibleModels();
				const showModelFilter = (this.focusPane === "models" && this.mainFiltering) || this.modelFilter !== "";
				const remainRows = Math.max(1, paneMaxLines - lines.length - (showModelFilter ? 2 : 1));
				const win = computeWindow(this.modelIdx, this.modelScroll, models.length, remainRows);
				this.modelScroll = win.nextScroll;
				this.lastModelRows = remainRows;

				const mPos = models.length > remainRows ? ` [${this.modelIdx + 1}/${models.length}]` : "";
				lines.push(th.fg("muted", ` ${t("tui.detail.modelsHeader", { count: models.length })}${mPos}`));

				if (this.focusPane === "models" && this.mainFiltering && this.activeInput) {
					for (const rl of this.activeInput.render(Math.max(12, paneWidth - 5)).slice(0, 1)) {
						lines.push(` / ${rl}`);
					}
				} else if (this.modelFilter) {
					lines.push(th.fg("accent", ` / ${this.modelFilter}`));
				}

				if (allModels.length === 0) {
					lines.push(th.fg("dim", `   ${t("tui.detail.noModels")}`));
				} else if (models.length === 0) {
					lines.push(th.fg("dim", lang === "zh" ? "   (无匹配模型 · Esc清除)" : "   (no matching models · Esc clear)"));
				} else {
					for (let idx = win.start; idx < win.end; idx += 1) {
						const m = models[idx];
						const active = this.focusPane === "models" && idx === this.modelIdx;
						const isDef = snap.defaults.defaultProvider === cur.id && snap.defaults.defaultModel === m.id;
						const isLive = snap.currentModel?.provider === cur.id && snap.currentModel?.id === m.id;
						const badges = formatModelBadges(m);
						const winText = `${formatTokenCount(m.contextWindow)}/${formatTokenCount(m.maxTokens)}`;
						const liveMark = isLive ? th.fg("accent", "◆") : " ";
						const defMark = isDef ? th.fg("warning", "★") : " ";
						const row = `${liveMark}${defMark}${m.id} ${th.fg("dim", `${badges} ${winText}`)}`;
						lines.push(active ? th.bg("selectedBg", padRight(` ${row}`, paneWidth)) : ` ${row}`);
					}
				}
			}
			return lines;
		};

		if (isWide) {
			const leftLines = renderProvidersPane(leftWidth, availLines);
			const rightLines = renderDetailsPane(rightWidth, availLines);
			const rows = Math.min(availLines, Math.max(leftLines.length, rightLines.length));
			const combined: string[] = [...bannerLines];
			for (let i = 0; i < rows; i += 1) {
				const l = padRight(leftLines[i] || "", leftWidth);
				const r = padRight(rightLines[i] || "", rightWidth);
				combined.push(`${l} ${th.fg("borderMuted", "│")} ${r}`);
			}
			return combined;
		}

		// Narrow single-pane layout (< 92 cols)
		const tabHeader = th.bold(
			th.fg("accent", ` ${this.focusPane === "providers" ? t("tui.pane.narrowProviders") : t("tui.pane.narrowModels")}`),
		);
		const narrowAvail = Math.max(3, availLines - 1);
		const paneLines =
			this.focusPane === "providers"
				? renderProvidersPane(width, narrowAvail)
				: renderDetailsPane(width, narrowAvail);
		return [...bannerLines, tabHeader, ...paneLines];
	}

	private renderPresetView(width: number, maxLines: number): string[] {
		const th = this.theme;
		const presets = this.snapshot?.presets || [];
		const lines = [th.bold(th.fg("accent", t("tui.view.presetTitle"))), ""];
		if (presets.length === 0) return lines;

		const activePreset = presets[this.presetIdx];
		const detailLines: string[] = [];
		if (activePreset) {
			detailLines.push("");
			for (const wl of wrapTextWithAnsi(th.fg("muted", `   ${activePreset.description}`), width)) {
				detailLines.push(wl);
			}
			for (const h of activePreset.hints || []) {
				for (const wl of wrapTextWithAnsi(th.fg("dim", `   • ${h}`), width)) {
					detailLines.push(wl);
				}
			}
		}

		const visibleRows = Math.max(2, maxLines - lines.length - detailLines.length);
		const win = computeWindow(this.presetIdx, this.presetScroll, presets.length, visibleRows);
		this.presetScroll = win.nextScroll;
		this.lastListRows = visibleRows;

		if (presets.length > visibleRows) {
			lines[0] = th.bold(th.fg("accent", `${t("tui.view.presetTitle")} [${this.presetIdx + 1}/${presets.length}]`));
		}

		for (let idx = win.start; idx < win.end; idx += 1) {
			const p = presets[idx];
			const active = idx === this.presetIdx;
			const row = ` ${active ? "▸" : " "} ${p.label} ${th.fg("dim", `[${p.api}]`)}`;
			lines.push(active ? th.bg("selectedBg", padRight(row, width)) : row);
		}
		lines.push(...detailLines);
		return lines;
	}

	private renderProviderForm(width: number, _maxLines: number): string[] {
		const th = this.theme;
		const f = this.providerForm;
		if (!f) return [];
		const title = f.renameFrom
			? t("tui.view.editProviderTitle", { id: f.renameFrom })
			: t("tui.view.newProviderTitle");
		const lines = [th.bold(th.fg("accent", title)), ""];

		const apiKeyDisplay = f.clearApiKey
			? th.fg("warning", getActiveLang() === "zh" ? "(将清空 / will clear)" : "(will clear)")
			: f.apiKey || th.fg("dim", t("app.empty"));

		const rows: Array<{ label: string; value: string; hint?: string }> = [
			{ label: t("tui.field.id"), value: f.id || th.fg("dim", t("app.empty")) },
			{ label: t("tui.field.name"), value: f.name || th.fg("dim", t("app.optional")) },
			{ label: t("tui.field.baseUrl"), value: f.baseUrl || th.fg("dim", t("app.empty")) },
			{ label: t("tui.field.api"), value: f.api, hint: t("tui.field.apiHint") },
			{ label: t("tui.field.apiKey"), value: apiKeyDisplay, hint: t("tui.field.apiKeyHint") },
			{ label: t("tui.field.headers"), value: f.headersText || th.fg("dim", t("app.empty")), hint: t("tui.field.headersHint") },
			{ label: t("tui.field.authHeader"), value: f.authHeader ? t("app.yes") : t("app.no") },
			{
				label: t("tui.field.override"),
				value: f.isBuiltinOverride ? t("tui.field.overrideYes") : t("tui.field.overrideNo"),
			},
		];

		rows.forEach((r, idx) => {
			const active = idx === f.fieldIdx;
			if (active && f.editingText && this.activeInput) {
				lines.push(th.fg("accent", ` ▸ ${r.label}:`));
				const rendered = this.activeInput.render(Math.max(20, width - 6));
				for (const rl of rendered) lines.push(`   ${rl}`);
				if (r.hint) {
					for (const wl of wrapTextWithAnsi(th.fg("dim", `   ${r.hint}`), width)) {
						lines.push(wl);
					}
				}
			} else {
				const text = ` ${active ? "▸" : " "} ${padRight(r.label, 16)} ${r.value}`;
				lines.push(active ? th.bg("selectedBg", padRight(text, width)) : text);
				if (active && r.hint) {
					for (const wl of wrapTextWithAnsi(th.fg("dim", `     ${r.hint}`), width)) {
						lines.push(wl);
					}
				}
			}
		});
		return lines;
	}

	private renderCompatView(width: number, maxLines: number): string[] {
		const th = this.theme;
		const fields = getCompatFieldsMeta(getActiveLang());
		const lines = [th.bold(th.fg("accent", t("tui.view.compatTitle", { id: this.compatTargetId }))), ""];

		const activeMeta = fields[this.compatIdx];
		const descLines: string[] = [];
		if (activeMeta) {
			descLines.push("");
			for (const wl of wrapTextWithAnsi(th.fg("muted", `   ${activeMeta.label}: ${activeMeta.description}`), width)) {
				descLines.push(wl);
			}
		}

		const visibleRows = Math.max(2, maxLines - lines.length - descLines.length);
		const win = computeWindow(this.compatIdx, this.compatScroll, fields.length, visibleRows);
		this.compatScroll = win.nextScroll;
		this.lastListRows = visibleRows;

		if (fields.length > visibleRows) {
			lines[0] = th.bold(
				th.fg("accent", `${t("tui.view.compatTitle", { id: this.compatTargetId })} [${this.compatIdx + 1}/${fields.length}]`),
			);
		}

		const keyColW = Math.min(38, Math.max(18, width - 18));
		for (let idx = win.start; idx < win.end; idx += 1) {
			const meta = fields[idx];
			const active = idx === this.compatIdx;
			const val = this.compatDraft[meta.key];
			const display = val === undefined ? th.fg("dim", t("app.auto")) : th.fg("accent", String(val));
			const row = ` ${active ? "▸" : " "} ${padRight(String(meta.key), keyColW)} ${display}`;
			lines.push(active ? th.bg("selectedBg", padRight(row, width)) : row);
		}
		lines.push(...descLines);
		return lines;
	}

	private renderDiscoverView(width: number, maxLines: number): string[] {
		const th = this.theme;
		const st = this.discoverState;
		if (!st) return [];
		const selectedCount = st.items.filter((x) => x.selected).length;
		const title = t("tui.view.discoverTitle", {
			id: st.providerId,
			sel: selectedCount,
			tot: st.items.length,
		});
		const lines = [th.bold(th.fg("accent", title))];
		if (st.error) {
			lines.push("");
			for (const wl of wrapTextWithAnsi(th.fg("warning", ` ⚠ ${st.error}`), width)) {
				lines.push(wl);
			}
			lines.push(th.fg("dim", `   ${t("tui.detail.noModels")}`));
			return lines;
		}

		lines.push(th.fg("dim", t("tui.view.discoverNote")));
		if (st.filtering && this.activeInput) {
			for (const rl of this.activeInput.render(Math.max(20, width - 6))) {
				lines.push(`  / ${rl}`);
			}
		} else if (st.filterText) {
			lines.push(th.fg("accent", `  / ${st.filterText}`));
		} else {
			lines.push("");
		}

		const visible = this.getFilteredDiscoverItems();
		const visibleRows = Math.max(2, maxLines - lines.length);
		const win = computeWindow(st.cursor, this.discoverScroll, visible.length, visibleRows);
		this.discoverScroll = win.nextScroll;
		this.lastListRows = visibleRows;

		if (visible.length > visibleRows) {
			lines[0] = th.bold(th.fg("accent", `${title} (${st.cursor + 1}/${visible.length})`));
		}

		for (let idx = win.start; idx < win.end; idx += 1) {
			const item = visible[idx];
			const active = idx === st.cursor;
			const check = item.selected ? th.fg("success", "[x]") : "[ ]";
			const m = item.model;
			const src = formatProvenanceBadge(item.sources.contextWindow);
			const meta = `${formatModelBadges(m)} ${formatTokenCount(m.contextWindow)}/${formatTokenCount(m.maxTokens)} ${src}`.trim();
			const row = ` ${check} ${m.id} ${th.fg("dim", meta)}`;
			lines.push(active ? th.bg("selectedBg", padRight(row, width)) : row);
		}
		return lines;
	}

	private renderAddModelView(width: number, maxLines: number): string[] {
		const th = this.theme;
		const st = this.addModelState;
		if (!st) return [];
		const lines = [th.bold(th.fg("accent", t("tui.view.addModelTitle", { id: st.providerId }))), ""];
		if (this.activeInput) {
			for (const rl of this.activeInput.render(Math.max(20, width - 4))) {
				lines.push(`  ${rl}`);
			}
		}
		lines.push("");
		const hintIdx = lines.length;
		lines.push(th.fg("muted", t("tui.view.addModelHint")));

		const visibleRows = Math.max(2, maxLines - lines.length);
		const win = computeWindow(st.cursor, this.addModelScroll, st.matches.length, visibleRows);
		this.addModelScroll = win.nextScroll;
		this.lastListRows = visibleRows;

		if (st.matches.length > visibleRows) {
			lines[hintIdx] = th.fg("muted", `${t("tui.view.addModelHint")} [${st.cursor + 1}/${st.matches.length}]`);
		}

		for (let idx = win.start; idx < win.end; idx += 1) {
			const entry = st.matches[idx];
			const active = idx === st.cursor;
			const row = ` ${active ? "▸" : " "} ${entry.provider}/${entry.id} ${th.fg("dim", `${formatTokenCount(entry.contextWindow)}/${formatTokenCount(entry.maxTokens)}`)}`;
			lines.push(active ? th.bg("selectedBg", padRight(row, width)) : row);
		}
		return lines;
	}

	private renderModelForm(width: number, _maxLines: number): string[] {
		const th = this.theme;
		const f = this.modelForm;
		if (!f) return [];
		const lines = [th.bold(th.fg("accent", t("tui.view.editModelTitle", { id: f.providerId }))), ""];
		const rows = [
			{ label: t("tui.field.modelId"), value: f.id || th.fg("dim", t("app.empty")) },
			{ label: t("tui.field.modelName"), value: f.name || th.fg("dim", t("app.optional")) },
			{ label: t("tui.field.reasoning"), value: f.reasoning ? t("app.yes") : t("app.no") },
			{ label: t("tui.field.vision"), value: f.vision ? t("app.yes") : t("app.no") },
			{ label: t("tui.field.ctxWin"), value: f.contextWindow || th.fg("dim", t("app.optional")) },
			{ label: t("tui.field.maxOut"), value: f.maxTokens || th.fg("dim", t("app.optional")) },
		];
		rows.forEach((r, idx) => {
			const active = idx === f.fieldIdx;
			if (active && f.editingText && this.activeInput) {
				lines.push(th.fg("accent", ` ▸ ${r.label}:`));
				for (const rl of this.activeInput.render(Math.max(20, width - 6))) lines.push(`   ${rl}`);
			} else {
				const text = ` ${active ? "▸" : " "} ${padRight(r.label, 20)} ${r.value}`;
				lines.push(active ? th.bg("selectedBg", padRight(text, width)) : text);
			}
		});
		return lines;
	}

	private renderProbeView(width: number, maxLines: number): string[] {
		const th = this.theme;
		const st = this.probeState;
		if (!st) return [];
		const target = `${st.providerId}${st.modelId ? ` / ${st.modelId}` : ""}`;
		const header = [th.bold(th.fg("accent", t("tui.view.probeTitle", { target }))), ""];
		if (st.loading) {
			for (const wl of wrapTextWithAnsi(th.fg("accent", `  ⟳${t("tui.view.probeRunning")}`), width)) {
				header.push(wl);
			}
			return header;
		}
		const r = st.report;
		if (!r) return header;

		const content: string[] = [];
		for (const step of r.steps) {
			const badge =
				step.status === "pass"
					? th.fg("success", "✓")
					: step.status === "warn"
						? th.fg("warning", "!")
						: step.status === "skip"
							? th.fg("dim", "-")
							: th.fg("error", "✕");
			const ms = step.durationMs !== undefined ? th.fg("dim", ` (${step.durationMs}ms)`) : "";
			const stepLabel = t(`probe.step.${step.id}` as MessageKey) || step.label;
			const stepDetail = step.detailKey
				? t(step.detailKey as MessageKey, step.detailParams)
				: step.detail;
			const line = `  ${badge} ${th.bold(stepLabel)}${ms}: ${stepDetail}`;
			for (const wl of wrapTextWithAnsi(line, width)) {
				content.push(wl);
			}
		}

		if (r.suggestedCompat || r.suggestedModelPatch) {
			content.push("");
			if (st.applied) {
				for (const wl of wrapTextWithAnsi(th.fg("success", t("tui.view.probeAppliedDone")), width)) {
					content.push(wl);
				}
			} else {
				const json = JSON.stringify({
					...(r.suggestedCompat || {}),
					...(r.suggestedModelPatch || {}),
				});
				for (const wl of wrapTextWithAnsi(th.fg("warning", t("tui.view.probeSuggested", { json })), width)) {
					content.push(wl);
				}
			}
		}

		const visibleRows = Math.max(2, maxLines - header.length);
		this.lastListRows = visibleRows;
		const maxScroll = Math.max(0, content.length - visibleRows);
		if (this.probeScroll > maxScroll) this.probeScroll = maxScroll;
		return [...header, ...content.slice(this.probeScroll, this.probeScroll + visibleRows)];
	}

	private renderImportReviewView(width: number, maxLines: number): string[] {
		const th = this.theme;
		const imp = this.importState;
		if (!imp) return [];
		const header = [th.bold(th.fg("accent", t("tui.view.importTitle", { format: imp.format }))), ""];
		if (!imp.ok) {
			for (const wl of wrapTextWithAnsi(th.fg("error", `  ✕ ${imp.error || t("import.err.unrecognized")}`), width)) {
				header.push(wl);
			}
			return header;
		}

		const existingIds = new Set((this.snapshot?.providers || []).map((p) => p.id));
		const lang = getActiveLang();
		const content: string[] = [];

		for (const w of imp.warnings) {
			for (const wl of wrapTextWithAnsi(th.fg("warning", `  ⚠ ${w}`), width)) {
				content.push(wl);
			}
		}

		for (const p of imp.providers) {
			if (existingIds.has(p.id)) {
				for (const wl of wrapTextWithAnsi(th.fg("warning", t("tui.view.importCollision", { id: p.id })), width)) {
					content.push(wl);
				}
			}
			const topLine = `  ● ${th.bold(p.id)}  [${p.config.api || "openai-completions"}]  ${p.config.baseUrl || t("tui.detail.noKey")}`;
			for (const wl of wrapTextWithAnsi(topLine, width)) {
				content.push(wl);
			}
			const keyKind = p.config.apiKey
				? p.config.apiKey.startsWith("$")
					? "env"
					: p.config.apiKey.startsWith("!")
						? "command"
						: "literal"
				: "empty";
			const keyLabel = p.config.apiKey ? formatAuthBadge(keyKind, true, lang) : t("tui.detail.noKey");
			content.push(`    Key: ${keyLabel} · ${p.enrichedModels.length}m`);
			for (const em of p.enrichedModels.slice(0, 6)) {
				content.push(
					th.fg(
						"dim",
						`      - ${em.model.id} ${formatModelBadges(em.model)} ${formatTokenCount(em.model.contextWindow)}/${formatTokenCount(em.model.maxTokens)}`,
					),
				);
			}
			if (p.enrichedModels.length > 6) {
				const extra = p.enrichedModels.length - 6;
				content.push(
					th.fg("dim", lang === "zh" ? `      ... 其余 ${extra} 个模型` : `      ... +${extra} more`),
				);
			}
		}

		const visibleRows = Math.max(2, maxLines - header.length);
		this.lastListRows = visibleRows;
		const maxScroll = Math.max(0, content.length - visibleRows);
		if (this.importScroll > maxScroll) this.importScroll = maxScroll;
		return [...header, ...content.slice(this.importScroll, this.importScroll + visibleRows)];
	}

	private renderBackupsView(width: number, maxLines: number): string[] {
		const th = this.theme;
		if (this.backupPreview) {
			const prev = this.backupPreview;
			const header = [
				th.bold(
					th.fg(
						"accent",
						t("tui.view.backupPreviewTitle", {
							filename: prev.filename,
							count: prev.providers.length,
						}),
					),
				),
				th.fg("dim", `  Providers: ${prev.providers.join(", ") || t("app.none")}`),
				"",
			];
			const wrapped: string[] = [];
			for (const rawLine of prev.content.split(/\r?\n/)) {
				const chunks = wrapTextWithAnsi(rawLine, Math.max(20, width - 3));
				if (chunks.length === 0) wrapped.push("  ");
				else for (const wl of chunks) wrapped.push(`  ${wl}`);
			}
			const visibleRows = Math.max(2, maxLines - header.length);
			this.lastListRows = visibleRows;
			const maxScroll = Math.max(0, wrapped.length - visibleRows);
			if (prev.scroll > maxScroll) prev.scroll = maxScroll;
			return [...header, ...wrapped.slice(prev.scroll, prev.scroll + visibleRows)];
		}

		const backups = this.snapshot?.backups || [];
		const lines = [th.bold(th.fg("accent", t("tui.view.backupsTitle", { count: backups.length }))), ""];
		if (backups.length === 0) {
			lines.push(th.fg("dim", t("tui.view.noBackups")));
			return lines;
		}

		const visibleRows = Math.max(2, maxLines - lines.length);
		const win = computeWindow(this.backupIdx, this.backupScroll, backups.length, visibleRows);
		this.backupScroll = win.nextScroll;
		this.lastListRows = visibleRows;

		if (backups.length > visibleRows) {
			lines[0] = th.bold(
				th.fg("accent", `${t("tui.view.backupsTitle", { count: backups.length })} [${this.backupIdx + 1}/${backups.length}]`),
			);
		}

		for (let idx = win.start; idx < win.end; idx += 1) {
			const b = backups[idx];
			const active = idx === this.backupIdx;
			const ts = formatBackupTime(b.createdAt);
			const ids = b.providerIds?.length ? ` · ${b.providerIds.join(", ")}` : "";
			const row = ` ${active ? "▸" : " "} ${b.filename}  ${th.fg("dim", `${ts} · ${b.providerCount}p · ${b.sizeBytes}B${ids}`)}`;
			lines.push(active ? th.bg("selectedBg", padRight(row, width)) : row);
		}
		return lines;
	}

	private renderCloneView(width: number, _maxLines: number): string[] {
		const th = this.theme;
		const st = this.cloneState;
		if (!st) return [];
		const lines = [
			th.bold(th.fg("accent", t("tui.view.cloneTitle", { id: st.sourceId }))),
			"",
			th.fg("muted", t("tui.view.cloneHint")),
			"",
		];
		if (this.activeInput) {
			for (const rl of this.activeInput.render(Math.max(20, width - 4))) {
				lines.push(`  ${rl}`);
			}
		}
		if (st.error) {
			lines.push("");
			for (const wl of wrapTextWithAnsi(th.fg("error", `  ✕ ${st.error}`), width)) {
				lines.push(wl);
			}
		}
		return lines;
	}
}

import { spawn } from "node:child_process";
import { normalizeLang, t, type MessageKey } from "../src/i18n.ts";
import { ProviderService } from "../src/service.ts";
import { formatProbeSummary, formatProviderLineLabel } from "../src/tui-model.ts";
import {
	PROVIDERS_OVERLAY_OPTIONS,
	ProviderManagerPane,
	type TuiCloseResult,
	type TuiCursorState,
} from "../src/tui.ts";
import type { ProviderViewItem } from "../src/types.ts";
import { ProviderWebServer } from "../src/web/server.ts";

interface AutocompleteItem {
	value: string;
	label: string;
}

const SUBCOMMANDS = ["add", "import", "list", "test", "sync", "use", "web", "lang"] as const;
const GLOBAL_WEB_KEY = Symbol.for("@javen-yan/pi-provider-hub.webServer");

function getActiveWebServer(): ProviderWebServer | undefined {
	return (globalThis as Record<PropertyKey, unknown>)[GLOBAL_WEB_KEY] as ProviderWebServer | undefined;
}

function setActiveWebServer(srv?: ProviderWebServer): void {
	const store = globalThis as Record<PropertyKey, unknown>;
	if (srv) store[GLOBAL_WEB_KEY] = srv;
	else delete store[GLOBAL_WEB_KEY];
}

function openBrowserUrl(url: string): void {
	try {
		if (process.platform === "darwin") {
			spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
		} else if (process.platform === "win32") {
			spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
		} else {
			spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
		}
	} catch {
		// best-effort browser launch
	}
}

export default function providerHubExtension(pi: any): void {
	const service = new ProviderService();
	let cachedProviders: ProviderViewItem[] = [];

	const refreshCache = async (): Promise<void> => {
		try {
			const snap = await service.getSnapshot();
			cachedProviders = snap.providers;
		} catch {
			// ignore background cache refresh errors
		}
	};

	service.subscribe(() => {
		void refreshCache();
	});

	const stopWeb = async (ctx: any): Promise<void> => {
		const active = getActiveWebServer();
		if (!active || !active.isRunning()) {
			setActiveWebServer(undefined);
			ctx.ui?.notify?.(t("cli.webNotRunning"), "info");
			return;
		}
		setActiveWebServer(undefined);
		await active.stop();
		ctx.ui?.notify?.(t("cli.webStopped"), "info");
	};

	const startWeb = async (ctx: any, noOpen: boolean): Promise<void> => {
		let active = getActiveWebServer();
		if (active && !(active instanceof ProviderWebServer)) {
			// Replace pre-/reload server instance so the reloaded Web UI serves fresh code
			setActiveWebServer(undefined);
			try {
				await active.stop();
			} catch {
				// ignore stale server teardown errors
			}
			active = undefined;
		}
		if (!active) {
			active = new ProviderWebServer(service);
			setActiveWebServer(active);
		}
		const { url } = await active.start();
		ctx.ui?.notify?.(t("cli.webStarted", { url }), "info");
		const envNoOpen =
			process.env.PI_PROVIDERS_WEB_NO_OPEN === "1" || process.env.PI_PROVIDER_HUB_WEB_NO_OPEN === "1";
		if (!noOpen && !envNoOpen) {
			openBrowserUrl(url);
		}
	};

	const openTuiLoop = async (
		ctx: any,
		initialMode?: "main" | "preset" | "import-review",
		initialImport?: Awaited<ReturnType<ProviderService["parseImport"]>>,
		initialCursorState?: TuiCursorState,
	): Promise<void> => {
		if (!ctx?.hasUI || typeof ctx.ui?.custom !== "function") {
			ctx?.ui?.notify?.(t("cli.tuiRequired"), "warning");
			return;
		}

		let mode = initialMode;
		let pendingImport = initialImport;
		let cursorState: TuiCursorState | undefined = initialCursorState;

		while (true) {
			let capturedCursor: TuiCursorState | undefined;
			const result = await ctx.ui.custom<TuiCloseResult>(
				(tui: any, theme: any, keybindings: any, done: (r: TuiCloseResult) => void) => {
					let pane!: ProviderManagerPane;
					pane = new ProviderManagerPane(
						service,
						tui,
						theme,
						keybindings,
						(res) => {
							capturedCursor = pane.getCursorState();
							done(res);
						},
						{
							initialMode: mode,
							initialImport: pendingImport,
							cursorState,
						},
					);
					return pane;
				},
				{
					overlay: true,
					overlayOptions: PROVIDERS_OVERLAY_OPTIONS,
				},
			);

			if (capturedCursor) cursorState = capturedCursor;

			if (result?.action === "import") {
				if (typeof ctx.ui?.editor !== "function") {
					ctx.ui?.notify?.(t("cli.tuiRequired"), "warning");
					return;
				}
				const rawText = await ctx.ui.editor(t("cli.editorTitle"), "");
				if (!rawText || !rawText.trim()) {
					mode = "main";
					pendingImport = undefined;
					continue;
				}
				pendingImport = await service.parseImport(rawText);
				mode = "import-review";
				continue;
			}

			if (result?.action === "open_web") {
				await startWeb(ctx, false);
				return;
			}

			return;
		}
	};

	const openImportFlow = async (ctx: any): Promise<void> => {
		if (!ctx?.hasUI || typeof ctx.ui?.editor !== "function") {
			ctx?.ui?.notify?.(t("cli.tuiRequired"), "warning");
			return;
		}
		const rawText = await ctx.ui.editor(t("cli.editorTitle"), "");
		if (!rawText || !rawText.trim()) {
			ctx.ui?.notify?.(t("app.cancelled"), "info");
			return;
		}
		const parsed = await service.parseImport(rawText);
		await openTuiLoop(ctx, "import-review", parsed);
	};

	const getArgumentCompletions = (prefix: string): AutocompleteItem[] | null => {
		const hasSpace = prefix.includes(" ");
		if (!hasSpace) {
			const needle = prefix.trim().toLowerCase();
			const items = SUBCOMMANDS.filter((s) => s.startsWith(needle)).map((s) => ({
				value: s === "test" || s === "sync" || s === "use" || s === "lang" ? `${s} ` : s,
				label: t(`cli.comp.${s}` as MessageKey),
			}));
			return items.length > 0 ? items : null;
		}

		const firstSpace = prefix.indexOf(" ");
		const sub = prefix.slice(0, firstSpace).toLowerCase();
		const rest = prefix.slice(firstSpace + 1);

		if (sub === "lang") {
			const needle = rest.trim().toLowerCase();
			const items = (["zh", "en"] as const)
				.filter((l) => l.startsWith(needle))
				.map((l) => ({ value: `lang ${l}`, label: l }));
			return items.length > 0 ? items : null;
		}

		if (sub === "web") {
			const needle = rest.trim().toLowerCase();
			const items = ["--no-open", "stop"]
				.filter((flag) => flag.startsWith(needle))
				.map((flag) => ({ value: `web ${flag}`, label: flag }));
			return items.length > 0 ? items : null;
		}

		if (sub === "test" || sub === "sync") {
			const parts = rest.trimStart().split(/\s+/);
			if (parts.length <= 1 && !rest.endsWith(" ")) {
				const needle = (parts[0] || "").toLowerCase();
				const items = cachedProviders
					.filter((p) => p.id.toLowerCase().startsWith(needle))
					.map((p) => ({ value: `${sub} ${p.id}`, label: p.id }));
				return items.length > 0 ? items : null;
			}
			if (sub === "test") {
				const providerId = parts[0];
				const modelNeedle = (rest.endsWith(" ") ? "" : parts[1] || "").toLowerCase();
				const provider = cachedProviders.find((p) => p.id === providerId);
				if (provider?.config.models?.length) {
					const items = provider.config.models
						.filter((m) => m.id.toLowerCase().startsWith(modelNeedle))
						.map((m) => ({ value: `test ${providerId} ${m.id}`, label: m.id }));
					return items.length > 0 ? items : null;
				}
			}
			return null;
		}

		if (sub === "use") {
			const needle = rest.trim().toLowerCase();
			const items: AutocompleteItem[] = [];
			for (const p of cachedProviders) {
				if (!p.enabled || p.isBuiltinOverride) continue;
				for (const m of p.config.models || []) {
					const spec = `${p.id}/${m.id}`;
					if (spec.toLowerCase().startsWith(needle)) {
						items.push({ value: `use ${spec}`, label: spec });
					}
				}
			}
			return items.length > 0 ? items : null;
		}

		return null;
	};

	const handleCommand = async (rawArgs: string, ctx: any): Promise<void> => {
		service.attach(ctx, pi);
		const activeLang = await service.getLang();
		await refreshCache();

		const trimmed = (rawArgs || "").trim();
		if (!trimmed) {
			try {
				await openTuiLoop(ctx);
			} catch (err) {
				ctx.ui?.notify?.(err instanceof Error ? err.message : String(err), "error");
			}
			return;
		}

		const parts = trimmed.split(/\s+/);
		const sub = parts[0].toLowerCase();

		switch (sub) {
			case "add": {
				try {
					await openTuiLoop(ctx, "preset");
				} catch (err) {
					ctx.ui?.notify?.(err instanceof Error ? err.message : String(err), "error");
				}
				return;
			}
			case "import": {
				try {
					await openImportFlow(ctx);
				} catch (err) {
					ctx.ui?.notify?.(err instanceof Error ? err.message : String(err), "error");
				}
				return;
			}
			case "list": {
				try {
					const snap = await service.getSnapshot();
					cachedProviders = snap.providers;
					if (snap.providers.length === 0) {
						ctx.ui?.notify?.(t("cli.listEmpty"), "info");
						return;
					}
					const lines = snap.providers.map((p) => {
						const isDef = snap.defaults.defaultProvider === p.id;
						const label = formatProviderLineLabel(p, isDef, snap.lang);
						const probe = formatProbeSummary(p.lastProbe, snap.lang);
						return `• ${label} · ${p.config.api || "openai-completions"} · ${probe}`;
					});
					ctx.ui?.notify?.(lines.join("\n"), "info");
				} catch (err) {
					ctx.ui?.notify?.(err instanceof Error ? err.message : String(err), "error");
				}
				return;
			}
			case "test": {
				const id = parts[1];
				const modelId = parts[2];
				if (!id) {
					ctx.ui?.notify?.(t("cli.usageTest"), "warning");
					return;
				}
				const target = modelId ? `${id}/${modelId}` : id;
				ctx.ui?.notify?.(t("cli.probing", { target }), "info");
				try {
					const report = await service.probe({ providerId: id }, { modelId, testTools: true });
					const lines = report.steps.map((s) => {
						const icon =
							s.status === "pass"
								? "✓"
								: s.status === "warn"
									? "!"
									: s.status === "skip"
										? "-"
										: "✕";
						const label = t(`probe.step.${s.id}` as MessageKey) || s.label;
						const detail = s.detailKey ? t(s.detailKey as MessageKey, s.detailParams) : s.detail;
						const ms = s.durationMs !== undefined ? ` (${s.durationMs}ms)` : "";
						return `${icon} ${label}${ms}: ${detail}`;
					});
					if (report.suggestedCompat && Object.keys(report.suggestedCompat).length > 0) {
						lines.push(`★ ${JSON.stringify(report.suggestedCompat)}`);
					}
					ctx.ui?.notify?.(lines.join("\n"), report.ok ? "success" : "error");
				} catch (err) {
					ctx.ui?.notify?.(err instanceof Error ? err.message : String(err), "error");
				}
				return;
			}
			case "sync": {
				const id = parts[1];
				if (!id) {
					ctx.ui?.notify?.(t("cli.usageSync"), "warning");
					return;
				}
				try {
					const disc = await service.discover({ providerId: id });
					if (!disc.ok) {
						ctx.ui?.notify?.(disc.error || t("probe.err.discoverFailed"), "error");
						return;
					}
					const up = await service.upsertDiscoveredModels(
						id,
						disc.models.map((m) => m.model),
					);
					if (up.registryError) {
						ctx.ui?.notify?.(t("app.registryWarning", { error: up.registryError }), "warning");
					} else {
						ctx.ui?.notify?.(t("cli.syncDone", { fetched: disc.models.length, id, total: up.count }), "success");
					}
				} catch (err) {
					ctx.ui?.notify?.(err instanceof Error ? err.message : String(err), "error");
				}
				return;
			}
			case "use": {
				const spec = parts[1];
				if (!spec) {
					ctx.ui?.notify?.(t("cli.usageUse"), "warning");
					return;
				}
				const slashIdx = spec.indexOf("/");
				if (slashIdx <= 0 || slashIdx === spec.length - 1) {
					ctx.ui?.notify?.(t("cli.usageUse"), "warning");
					return;
				}
				const providerId = spec.slice(0, slashIdx);
				const modelId = spec.slice(slashIdx + 1);
				try {
					const res = await service.useModelNow(providerId, modelId);
					if (res.ok) {
						ctx.ui?.notify?.(t("cli.useDone", { provider: providerId, model: modelId }), "success");
					} else {
						ctx.ui?.notify?.(
							res.error || t("service.err.switchAuthFailed", { provider: providerId, model: modelId }),
							"error",
						);
					}
				} catch (err) {
					ctx.ui?.notify?.(err instanceof Error ? err.message : String(err), "error");
				}
				return;
			}
			case "web": {
				try {
					const webArg = parts[1]?.toLowerCase();
					if (webArg === "stop" || webArg === "close") {
						await stopWeb(ctx);
					} else {
						const noOpen = parts.slice(1).includes("--no-open");
						await startWeb(ctx, noOpen);
					}
				} catch (err) {
					ctx.ui?.notify?.(err instanceof Error ? err.message : String(err), "error");
				}
				return;
			}
			case "lang": {
				const next = normalizeLang(parts[1]);
				if (!next) {
					ctx.ui?.notify?.(t("cli.usageLang", undefined, activeLang), "warning");
					return;
				}
				try {
					await service.setLang(next);
					ctx.ui?.notify?.(t("app.langSwitched", undefined, next), "success");
				} catch (err) {
					ctx.ui?.notify?.(err instanceof Error ? err.message : String(err), "error");
				}
				return;
			}
			default: {
				ctx.ui?.notify?.(t("cli.unknownSub", { sub: parts[0] }), "warning");
			}
		}
	};

	const registerCommandAlias = (name: string): void => {
		pi.registerCommand(name, {
			description: t("cli.desc"),
			getArgumentCompletions,
			handler: handleCommand,
		});
	};

	registerCommandAlias("provider-hub");
	registerCommandAlias("pv");
	if (process.env.PI_PROVIDER_HUB_ALIAS_PROVIDERS === "1") {
		registerCommandAlias("providers");
	}

	pi.on("session_start", async (_event: unknown, ctx: any) => {
		service.attach(ctx, pi);
		try {
			await service.getLang();
			await refreshCache();
		} catch {
			// ignore startup read failures
		}
	});

	pi.on("session_shutdown", async () => {
		const active = getActiveWebServer();
		setActiveWebServer(undefined);
		if (active) {
			await active.stop();
		}
	});
}

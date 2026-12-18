# Changelog

## [0.2.1] - 2026-12-18

- Renamed package to `@javen-yan/pi-provider-hub` with collision-free `/provider-hub` and `/pv` slash commands (optional `PI_PROVIDER_HUB_ALIAS_PROVIDERS=1` legacy `/providers` alias).
- Added full bilingual ZH/EN (`i18n`) support with automatic locale detection (`PI_PROVIDER_HUB_LANG` → persisted preference → browser/OS locale → `en`) and instant `L` (TUI) / `中/EN` (Web UI) switching, including live translation of cached probe steps.
- TUI overhaul: windowed scrolling (`PgUp`/`PgDn` + position indicator) on all lists, responsive `<92` col single-pane switching, safe `apiKey` clearing (`-` / Clear button), functional `isBuiltinOverride` toggle, `PgUp`/`PgDn`/`←`/`→` navigation, `Delete`/`Backspace`/`X` delete separated from `D` default, explicit `y`-only destructive confirmation, async lock + `try/catch/finally`, and dynamic Compat layout.
- Web UI overhaul: zero inline `onclick` handlers (strict `data-*` delegation + full escaping), strict error handling that preserves unsaved drafts, styled `<dialog>` modals replacing browser `prompt()`/`confirm()`, unsaved-changes dirty indicator + guard, `Cmd/Ctrl+S` shortcut, sidebar & model search filters, advanced model drawer (`cost`, `thinkingLevelMap`, `samplingParams`, per-model `compat`/`headers`), Raw JSON preview/edit & Copy, and `localStorage` theme persistence.
- Core & Gateway Probe overhaul: Ollama `/api/tags` + `/api/show` (`num_ctx` parsing) now executes reliably, Deep Probe detects HTTP 200 error wrappers & SSO HTML walls, probes `developer`-role compatibility, infers model-appropriate `thinkingFormat`, unwraps Node `fetch` `err.cause`, masks per-model secret headers, guards against corrupt `models.json` overwrites, writes `models.json` with `0o600`, and migrates `defaultProvider`/`lastProbes` on rename/delete.
- Navigation & parity polish: context-aware TUI footer + `?` grouped shortcuts reference, `/` live search filters for providers & models, custom clone target ID view (`c`), backup JSON preview (`v`/`Space`), custom API protocol editing + display `name`, `x` Tool Calling toggle in Deep Probe, and reliable enter/back navigation (`Ctrl+C` global close, `Backspace` return from models).
- Defaults & session parity: Web dual Save Defaults / Save & Apply Now buttons (`setModel` before `setThinkingLevel`), TUI `T` thinking-level cycle with live apply when idle, live (`◆`) & default (`★`) badges in Web sidebar and models table, inline Web import field editing, and clearing cached probe suggestions on apply.

## [0.1.0] - 2026-12-18

- Initial prototype release as `pi-providers`.

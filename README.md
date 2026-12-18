# @javen-yan/pi-provider-hub

[简体中文文档](./README.zh-CN.md)

A bilingual (`EN` / `中文`) keyboard-first TUI overlay and zero-dependency local Web Control Panel for managing custom LLM providers, multi-source model metadata enrichment, smart paste import, and active deep probes in `pi-coding-agent` (`1.10.0+`).

---

## Highlights

- **Keyboard-First TUI Overlay + Optional Zero-CDN Web UI**
  - Run `/provider-hub` (or `/pv`) inside `pi-coding-agent` to open the native TUI overlay—smooth over SSH and `tmux`, with windowed scrolling (`PgUp` / `PgDn`), responsive narrow-terminal single-pane switching, and instant `L` bilingual toggle (`EN` / `中文`).
  - Run `/provider-hub web` (or press `w` in the TUI) to launch a self-contained local Web UI (`127.0.0.1`, CSRF-protected with `x-pi-provider-hub-token`, dark/light theme persisted in `localStorage`, unsaved-change guards, `Cmd/Ctrl+S` save, `Cmd/Ctrl+K` search, Raw JSON editor, and advanced per-model drawers).
- **Multi-Source Model Metadata Enrichment**
  - Combines **remote `/models`** (including Ollama `/api/tags` + `/api/show` `num_ctx` inspection), **Pi's live/local catalog** (`ctx.modelRegistry` + `~/.pi/agent/models-store.json` fuzzy matching), and **model-family heuristics** to auto-fill `contextWindow`, `maxTokens`, `reasoning`, `input: ["text", "image"]`, `thinkingLevelMap`, and `cost`, tracking field provenance (`remote`, `catalog`, `inferred`, `manual`).
- **Active Deep Probe**
  - Safely resolves `$ENV_VAR` / `${ENV_VAR}` and `!command` secrets before making live requests.
  - Runs a 5-step diagnostic timeline: **Credentials** → **Model Discovery** → **Live Chat Stream** (TTFB latency, reasoning/thinking detection, SSO HTML wall & HTTP 200 error payload detection) → **Developer Role** compatibility → **Tool Calling**, and generates 1-click `suggestedCompat` fixes.
- **Smart Paste Import & Safe Lifecycle**
  - Paste `curl` commands, `models.json` snippets, OpenAI Python/JS SDK code, `.env` files, or plain `URL + API Key` text to parse and preview provider configs with collision warnings.
  - Built-in presets (OpenAI-Compatible, vLLM, SGLang, DeepSeek, GLM/Z.AI, Volces Ark, Anthropic-Compatible, Ollama, Built-in Override), pause/resume without deletion, clone, automatic timestamped backups (`models.backups/`) with preview & 1-click restore, and instant `modelRegistry.refresh()` + `pi.setModel()`.

---

## Installation

```bash
# Install from npm
pi install npm:@javen-yan/pi-provider-hub

# Or install from a local checkout
pi install /path/to/pi-provider-hub

# Or try temporarily in the current session
pi -e npm:@javen-yan/pi-provider-hub
```

### Migrating from `@keywaytech/pi-provider-manager`

If you previously installed `@keywaytech/pi-provider-manager`, remove the old package before installing `@javen-yan/pi-provider-hub`:

```bash
pi remove npm:@keywaytech/pi-provider-manager
pi install npm:@javen-yan/pi-provider-hub
```

Your existing `~/.pi/agent/models.json`, `settings.json`, and `models.backups/` remain fully compatible.

---

## Slash Commands

| Command | Description |
|---|---|
| `/provider-hub` / `/pv` | Open the native TUI management overlay |
| `/provider-hub add` | Open the preset picker to create a new provider |
| `/provider-hub import` | Open editor for Smart Paste Import (`cURL` / JSON / `.env` / SDK / URL+Key) |
| `/provider-hub list` | List all active and paused providers with probe summaries |
| `/provider-hub test <id> [model]` | Run Active Deep Probe against a provider |
| `/provider-hub sync <id>` | Discover remote `/models` and enrich metadata from the Pi catalog |
| `/provider-hub use <id>/<model>` | Refresh registry and switch the active session model |
| `/provider-hub web [--no-open \| stop]` | Start or stop the local Web Control Panel |
| `/provider-hub lang <zh\|en>` | Switch and persist interface language (`zh` or `en`) |

> **Note:** `/pv` works identically for all subcommands (e.g. `/pv web`, `/pv test deepseek`). If you prefer the legacy `/providers` command name, set `PI_PROVIDER_HUB_ALIAS_PROVIDERS=1`.

---

## Bilingual TUI & Web UI

- **Language Detection Order**: `PI_PROVIDER_HUB_LANG` → persisted language in `pi-providers-state.json` → browser `Accept-Language` (Web) / OS locale (`LC_ALL`, `LANG`) → `en`.
- **Instant Toggle**: Press `L` anywhere in the TUI or click `中文` / `EN` in the Web UI header to switch languages immediately without losing unsaved edits—including live re-translation of cached Deep Probe step diagnostics.
- **TUI Keybindings (Main View)**:
  - `↑`/`↓`, `PgUp`/`PgDn`: Navigate providers & models
  - `Tab`: Switch pane focus (or toggle panes on narrow `<92` col terminals)
  - `n`: New from preset · `i`: Smart Import · `e`: Edit connection · `x`: Compat tuning
  - `s`: Sync remote `/models` · `a`: Add model from catalog · `m`: Edit model
  - `t`: Run Deep Probe · `u` / `Enter`: Use model · `D`: Set default
  - `p`: Pause/Resume · `c`: Clone · `X`/`Delete`: Delete provider · `b`: Backups · `w`: Open Web UI · `L`: Language · `q`: Quit
- **Web UI Shortcuts**:
  - `Cmd/Ctrl + S`: Save & hot-reload active provider
  - `Cmd/Ctrl + K`: Focus provider search
  - `Esc`: Close open dialogs

---

## Environment Variables

| Variable | Description |
|---|---|
| `PI_PROVIDER_HUB_LANG` | Force interface language (`zh` or `en`) |
| `PI_PROVIDER_HUB_CONFIG_DIR` | Override Pi config directory (default `~/.pi/agent`) |
| `PI_PROVIDER_HUB_ALIAS_PROVIDERS` | Set to `1` to also register the legacy `/providers` command alias |
| `PI_PROVIDER_HUB_WEB_NO_OPEN` | Set to `1` to skip auto-opening the browser when starting the Web UI |

---

## Development & Testing

```bash
npm test
```

## License

MIT

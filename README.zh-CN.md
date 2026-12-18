# @javen-yan/pi-provider-hub

[English](./README.md)

为 `pi-coding-agent`（`1.10.0+`）打造的中英双语（`中文` / `EN`）自定义 Provider 与模型管理中心：**终端原生 TUI 浮层为主 + 零外部依赖本地 Web 控制台**。

---

## 核心特性

- **原生 TUI 浮层 + 零构建本地 Web 控制台**
  - 在 `pi-coding-agent` 中执行 `/provider-hub`（或 `/pv`）即可打开交互式 TUI 浮层，SSH / `tmux` 环境下流畅可用，支持分页滚动（`PgUp` / `PgDn`）、窄终端（`<92` 列）单栏切换以及按 `L` 一键切换中/英文。
  - 执行 `/provider-hub web`（或在 TUI 内按 `w`）启动零 CDN 依赖的本地 Web 控制台（仅监听 `127.0.0.1`，使用 `x-pi-provider-hub-token` 防 CSRF，支持深/浅色主题持久化、未保存修改提醒与离开拦截、`Cmd/Ctrl+S` 保存、`Cmd/Ctrl+K` 搜索、Raw JSON 实时编辑以及模型高级抽屉）。
- **多源模型元数据自动补全**
  - 自动融合 **远端 `/models`**（含 Ollama `/api/tags` + `/api/show` 读取真实 `num_ctx`）、**Pi 内置/本地模型目录**（`ctx.modelRegistry` + `~/.pi/agent/models-store.json` 模糊匹配）及 **主流模型家族特征库**，自动补齐 `contextWindow`、`maxTokens`、`reasoning`、`input: ["text", "image"]`、`thinkingLevelMap` 与 `cost`，并标注字段来源（`remote` / `catalog` / `inferred` / `manual`）。
- **Active Deep Probe（五步实测探测）**
  - 先行安全解析 `$ENV_VAR` / `${ENV_VAR}` 与 `!command` 密钥模板，再发起真实请求。
  - 依次检测：**密钥解析** → **模型列表发现** → **实时流式对话**（记录首字延迟、思考流识别、拦截 SSO HTML 登录墙与 HTTP 200 伪装错误包）→ **Developer 角色兼容性** → **Tool Calling 工具调用**，并一键生成可应用的 `suggestedCompat` 修复建议。
- **Smart Paste Import 与全生命周期管理**
  - 支持直接粘贴 `curl` 命令、`models.json` 片段、Python/JS OpenAI SDK 代码、`.env` 配置或「URL + API Key」文本，自动解析并提示 ID 冲突警告。
  - 内置 9 套场景预设（OpenAI 兼容、vLLM、SGLang、DeepSeek、智谱 GLM/Z.AI、火山方舟 Ark、Anthropic 代理、Ollama、内置 Provider 代理覆写），支持暂停/恢复、克隆、写入前自动备份（`models.backups/`）与内容预览/一键回滚，保存后立即调用 `modelRegistry.refresh()` 热重载并支持 `pi.setModel()` 切换。

---

## 安装

```bash
# 通过 npm 安装
pi install npm:@javen-yan/pi-provider-hub

# 或从本地目录安装
pi install /path/to/pi-provider-hub

# 或仅在当前会话临时加载试用
pi -e npm:@javen-yan/pi-provider-hub
```

### 从 `@keywaytech/pi-provider-manager` 迁移

如果你此前安装了旧插件 `@keywaytech/pi-provider-manager`，建议先卸载旧包再安装 `@javen-yan/pi-provider-hub`：

```bash
pi remove npm:@keywaytech/pi-provider-manager
pi install npm:@javen-yan/pi-provider-hub
```

原有的 `~/.pi/agent/models.json`、`settings.json` 与 `models.backups/` 配置文件完全兼容，无需手动迁移。

---

## 命令一览

| 命令 | 说明 |
|---|---|
| `/provider-hub` 或 `/pv` | 打开原生 TUI 管理浮层 |
| `/provider-hub add` | 打开预设模板列表新建 Provider |
| `/provider-hub import` | 打开编辑器粘贴 `cURL` / JSON / `.env` / SDK 智能导入 |
| `/provider-hub list` | 列出所有已启用与已暂停的 Provider 及探测状态 |
| `/provider-hub test <id> [model]` | 运行 Active Deep Probe 实测连接与兼容性 |
| `/provider-hub sync <id>` | 从远端拉取 `/models` 并结合 Pi 目录补全元数据 |
| `/provider-hub use <id>/<model>` | 热刷新注册表并立即切换当前会话模型 |
| `/provider-hub web [--no-open \| stop]` | 启动或停止本地 Web 管理控制台 |
| `/provider-hub lang <zh\|en>` | 切换并持久化界面语言（`zh` 或 `en`） |

> **提示**：`/pv` 支持以上全部子命令（例如 `/pv web`、`/pv test deepseek`）。如需保留旧版 `/providers` 命令别名，请设置环境变量 `PI_PROVIDER_HUB_ALIAS_PROVIDERS=1`。

---

## 双语支持与快捷键

- **语言优先级**：`PI_PROVIDER_HUB_LANG` → `pi-providers-state.json` 持久化设置 → 浏览器 `Accept-Language`（Web 端）/ 系统 Locale（`LC_ALL`、`LANG`）→ `en`。
- **实时无缝切换**：在 TUI 中按 `L` 或在 Web 端点击 `中文` / `EN` 即可切换语言，不会丢失正在编辑的草稿，并会实时翻译已缓存的 Deep Probe 探测步骤说明。
- **TUI 常用快捷键（主界面）**：
  - `↑`/`↓`、`PgUp`/`PgDn`：浏览 Provider 与模型列表
  - `Tab`：切换左右面板焦点（`<92` 列窄终端下自动切换视图）
  - `n`：从预设新建 · `i`：智能导入 · `e`：编辑连接 · `x`：Compat 调优
  - `s`：同步远端 `/models` · `a`：从目录添加模型 · `m`：编辑模型
  - `t`：Deep Probe 实测 · `u` / `Enter`：切换使用模型 · `D`：设为默认
  - `p`：暂停/恢复 · `c`：克隆 · `X`/`Delete`：删除 · `b`：备份回滚 · `w`：打开 Web UI · `L`：切换语言 · `q`：退出
- **Web 端快捷键**：
  - `Cmd/Ctrl + S`：保存当前 Provider 并热刷新
  - `Cmd/Ctrl + K`：聚焦左侧 Provider 搜索框
  - `Esc`：关闭当前弹窗

---

## 环境变量

| 变量名 | 说明 |
|---|---|
| `PI_PROVIDER_HUB_LANG` | 强制指定界面语言（`zh` 或 `en`） |
| `PI_PROVIDER_HUB_CONFIG_DIR` | 覆盖 Pi 配置目录（默认 `~/.pi/agent`） |
| `PI_PROVIDER_HUB_ALIAS_PROVIDERS` | 设为 `1` 时额外注册旧版 `/providers` 命令别名 |
| `PI_PROVIDER_HUB_WEB_NO_OPEN` | 设为 `1` 时启动 Web 控制台不自动打开浏览器 |

---

## 本地测试

```bash
npm test
```

## 开源协议

MIT

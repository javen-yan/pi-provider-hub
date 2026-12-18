import { getWebI18nBundle } from "../i18n.ts";
import type { Lang, MessageKey } from "../types.ts";

function safeJsonForScript(val: unknown): string {
	return JSON.stringify(val).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

const EXTRA_I18N = {
	en: {
		"ext.catalogCount": "{count} catalog models",
		"ext.emptyProviders": "No custom providers yet",
		"ext.emptyDetailTitle": "No provider selected",
		"ext.emptyDetailHint": "Create one from a preset or paste a cURL / JSON / .env / SDK snippet to get started.",
		"ext.noFilteredProviders": "No providers match current search or filter",
		"ext.clearFilter": "Clear filter",
		"ext.displayName": "Display Name",
		"ext.apiProtocol": "API Protocol (supports custom values)",
		"ext.apiKeyLabel": "API Key ($ENV_VAR / !command / literal)",
		"ext.apiKeyPh": "Enter new key, $ENV_VAR, or !command",
		"ext.maskedSaved": "Masked (saved)",
		"ext.authHeaderLabel": "Force Authorization: Bearer header (authHeader)",
		"ext.overrideLabel": "Built-in provider proxy override only (preserve official model list)",
		"ext.overrideBanner": "Built-in override mode is active. Pi preserves the official model catalog and pricing.",
		"ext.disableOverride": "Switch to Custom Model List",
		"ext.modelsDisabledHint": "Models tab is disabled in built-in override mode.",
		"ext.configuredModels": "Configured Models",
		"ext.noModels": "No models configured yet.",
		"ext.modelId": "Model ID",
		"ext.modelName": "Name",
		"ext.reasoning": "Reasoning",
		"ext.vision": "Vision",
		"ext.context": "Context",
		"ext.maxOut": "Max Out",
		"ext.actions": "Actions",
		"ext.adv": "Adv",
		"ext.use": "Use",
		"ext.def": "Default",
		"ext.del": "Del",
		"ext.costInput": "Cost Input ($/1M)",
		"ext.costOutput": "Cost Output ($/1M)",
		"ext.costCacheRead": "Cache Read ($/1M)",
		"ext.costCacheWrite": "Cache Write ($/1M)",
		"ext.perModelApi": "Per-Model API",
		"ext.perModelBaseUrl": "Per-Model Base URL",
		"ext.thinkingLevelMap": "thinkingLevelMap (JSON)",
		"ext.samplingParams": "samplingParams (JSON)",
		"ext.perModelCompat": "Per-Model compat (JSON)",
		"ext.perModelHeaders": "Per-Model headers (Key=Val or Key: Val)",
		"ext.discoveredTitle": "Remote Discovered Models (Enriched via Pi Catalog)",
		"ext.discoverFilterPh": "Filter discovered models...",
		"ext.compatSection": "Compat Overrides",
		"ext.headersSection": "Custom Headers (Key=Val or Key: Val per line; supports $ENV_VAR)",
		"ext.headersMalformed": "Malformed header line(s) ignored (expected Key=Value or Key: Value): {lines}",
		"ext.vllmPriority": "vllmPriority (numeric)",
		"ext.chatTemplateKwargs": "chatTemplateKwargs (JSON)",
		"ext.modelOverrides": "modelOverrides (JSON)",
		"ext.invalidJson": "Invalid JSON: {msg}",
		"ext.probeModel": "Test Model ID (leave blank for first)",
		"ext.probeTools": "Test Tool Calling",
		"ext.probeResult": "Probe Result",
		"ext.probePass": "PASS",
		"ext.probeFail": "FAIL",
		"ext.probeEndpoint": "Endpoint",
		"ext.probeReply": "Sample reply",
		"ext.probeSuggestions": "Suggested fixes",
		"ext.rawJsonTitle": "Provider Raw JSON (Draft Preview & Editor)",
		"ext.copied": "Copied JSON to clipboard",
		"ext.jsonApplied": "Applied JSON to draft (save to persist)",
		"ext.jsonMustObject": "JSON must be a plain object",
		"ext.presetsTitle": "Choose a Provider Preset",
		"ext.presetSamples": "{count} sample model(s)",
		"ext.backupsTitle": "models.json Auto-Backups",
		"ext.noBackups": "No backup files yet",
		"ext.preview": "Preview",
		"ext.restoreBtn": "Restore",
		"ext.backupPreviewTitle": "Backup Preview: {file}",
		"ext.providersLabel": "Providers",
		"ext.createdAt": "Created",
		"ext.targetId": "Target Provider ID",
		"ext.importCollision": 'Collision: "{id}" already exists and will be overwritten',
		"ext.importFormat": "Format: {format}",
		"ext.importModels": "Models",
		"ext.importBaseUrl": "Base URL",
		"ext.importApi": "API Protocol",
		"ext.importApiKey": "API Key",
		"ext.liveBadge": "Active",
		"ext.defaultBadge": "Default",
		"ext.idEmpty": "Provider ID cannot be empty",
		"ext.idInvalid": "Provider ID cannot contain spaces or slashes",
		"ext.idExists": 'Provider "{id}" already exists',
		"ext.noMatches": "No matches",
		"ext.add": "Add",
		"ext.loading": "Working...",
		"ext.confirm": "Confirm",
		"ext.discardSwitch": "Discard & Switch",
		"ext.saving": "Saving...",
		"ext.savedNotice": "Saved & hot-reloaded {id}",
		"ext.defaultsSaved": "Default settings written to settings.json",
		"ext.mergedNotice": "Merged {count} model(s) into draft (click Save to persist)",
		"ext.addedCatalog": "Added {id} to draft (click Save to persist)",
		"ext.probeRunning": "Running Deep Probe...",
		"ext.probePassToast": "Deep Probe passed",
		"ext.probeFailToast": "Deep Probe detected issues",
		"ext.discovering": "Discovering remote /models & enriching from Pi catalog...",
		"ext.discoveredCount": "Discovered {count} model(s)",
		"ext.keyMaskedHint": "A literal key is saved on disk. Type a new value to replace it, or click Clear Key.",
	},
	zh: {
		"ext.catalogCount": "目录 {count} 模型",
		"ext.emptyProviders": "暂无自定义 Provider",
		"ext.emptyDetailTitle": "未选择 Provider",
		"ext.emptyDetailHint": "可从预设模板新建，或粘贴 cURL / JSON / .env / SDK 代码智能导入。",
		"ext.noFilteredProviders": "没有匹配当前搜索或筛选条件的 Provider",
		"ext.clearFilter": "清除筛选",
		"ext.displayName": "显示名称 (name)",
		"ext.apiProtocol": "API 协议（支持自定义协议名）",
		"ext.apiKeyLabel": "API Key（支持 $ENV_VAR / !command / 字面量）",
		"ext.apiKeyPh": "输入新密钥、$ENV_VAR 或 !command",
		"ext.maskedSaved": "已保存（掩码保护）",
		"ext.authHeaderLabel": "强制使用 Authorization: Bearer 鉴权 (authHeader)",
		"ext.overrideLabel": "仅代理覆写内置模型（保留 Pi 官方模型目录）",
		"ext.overrideBanner": "当前处于内置 Provider 代理覆写模式，Pi 会保留官方模型目录与定价。",
		"ext.disableOverride": "切换为自定义模型列表",
		"ext.modelsDisabledHint": "内置覆写模式下模型管理标签页已禁用。",
		"ext.configuredModels": "已配置模型",
		"ext.noModels": "暂无模型配置。",
		"ext.modelId": "Model ID",
		"ext.modelName": "显示名称",
		"ext.reasoning": "推理",
		"ext.vision": "视觉",
		"ext.context": "上下文",
		"ext.maxOut": "最大输出",
		"ext.actions": "操作",
		"ext.adv": "高级",
		"ext.use": "使用",
		"ext.def": "默认",
		"ext.del": "删",
		"ext.costInput": "输入单价 ($/1M)",
		"ext.costOutput": "输出单价 ($/1M)",
		"ext.costCacheRead": "缓存读取 ($/1M)",
		"ext.costCacheWrite": "缓存写入 ($/1M)",
		"ext.perModelApi": "模型级 API",
		"ext.perModelBaseUrl": "模型级 Base URL",
		"ext.thinkingLevelMap": "thinkingLevelMap (JSON)",
		"ext.samplingParams": "samplingParams (JSON)",
		"ext.perModelCompat": "模型级 compat (JSON)",
		"ext.perModelHeaders": "模型级 headers（支持 Key=Val 或 Key: Val）",
		"ext.discoveredTitle": "远端发现的模型（已结合 Pi 目录自动补全）",
		"ext.discoverFilterPh": "筛选发现的模型...",
		"ext.compatSection": "Compat 兼容性覆写",
		"ext.headersSection": "自定义 Headers（每行 Key=Val 或 Key: Val，支持 $ENV_VAR）",
		"ext.headersMalformed": "检测到格式异常的 Header 行已忽略（需 Key=Val 或 Key: Val）: {lines}",
		"ext.vllmPriority": "vllmPriority（数值）",
		"ext.chatTemplateKwargs": "chatTemplateKwargs (JSON)",
		"ext.modelOverrides": "modelOverrides (JSON)",
		"ext.invalidJson": "JSON 格式错误: {msg}",
		"ext.probeModel": "测试模型 ID（留空自动选首个）",
		"ext.probeTools": "同时测试 Tool Calling",
		"ext.probeResult": "探测结果",
		"ext.probePass": "通过",
		"ext.probeFail": "失败",
		"ext.probeEndpoint": "探测端点",
		"ext.probeReply": "回复示例",
		"ext.probeSuggestions": "建议修复",
		"ext.rawJsonTitle": "Provider Raw JSON（实时草稿预览与编辑）",
		"ext.copied": "已复制 JSON 到剪贴板",
		"ext.jsonApplied": "已将 JSON 应用到草稿（点击保存生效）",
		"ext.jsonMustObject": "JSON 必须为普通对象",
		"ext.presetsTitle": "选择 Provider 预设模板",
		"ext.presetSamples": "{count} 个示例模型",
		"ext.backupsTitle": "models.json 自动备份历史",
		"ext.noBackups": "暂无历史备份文件",
		"ext.preview": "预览",
		"ext.restoreBtn": "回滚恢复",
		"ext.backupPreviewTitle": "备份内容预览: {file}",
		"ext.providersLabel": "包含 Providers",
		"ext.createdAt": "创建时间",
		"ext.targetId": "目标 Provider ID",
		"ext.importCollision": '注意：Provider "{id}" 已存在，导入将覆盖更新',
		"ext.importFormat": "识别格式: {format}",
		"ext.importModels": "模型",
		"ext.importBaseUrl": "Base URL",
		"ext.importApi": "API 协议",
		"ext.importApiKey": "API Key",
		"ext.liveBadge": "当前",
		"ext.defaultBadge": "默认",
		"ext.idEmpty": "Provider ID 不能为空",
		"ext.idInvalid": "Provider ID 不能包含空格或斜杠",
		"ext.idExists": 'Provider "{id}" 已存在',
		"ext.noMatches": "无匹配项",
		"ext.add": "添加",
		"ext.loading": "处理中...",
		"ext.confirm": "确认",
		"ext.discardSwitch": "放弃修改并切换",
		"ext.saving": "保存中...",
		"ext.savedNotice": "已保存并热刷新 {id}",
		"ext.defaultsSaved": "默认设置已写入 settings.json",
		"ext.mergedNotice": "已合并 {count} 个模型到草稿（点击保存生效）",
		"ext.addedCatalog": "已添加 {id} 到草稿（点击保存生效）",
		"ext.probeRunning": "正在执行 Deep Probe...",
		"ext.probePassToast": "Deep Probe 测试通过",
		"ext.probeFailToast": "Deep Probe 发现问题",
		"ext.discovering": "正在拉取远端模型并匹配 Pi 目录...",
		"ext.discoveredCount": "发现 {count} 个模型",
		"ext.keyMaskedHint": "磁盘已保存字面量密钥。输入新值将替换原密钥，或点击「清空密钥」移除。",
	},
};

export function renderPageHtml(
	token: string,
	initialLang: Lang = "en",
	i18nBundle: { en: Record<MessageKey, string>; zh: Record<MessageKey, string> } = getWebI18nBundle(),
): string {
	const safeToken = safeJsonForScript(token);
	const safeLang = safeJsonForScript(initialLang);
	const safeBundle = safeJsonForScript(i18nBundle);
	const safeExtraI18n = safeJsonForScript(EXTRA_I18N);
	const htmlLang = initialLang === "zh" ? "zh-CN" : "en";

	return `<!doctype html>
<html lang="${htmlLang}" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>pi-provider-hub</title>
<style>
:root {
  --bg: #0d1017;
  --panel: #141923;
  --panel2: #1b2230;
  --panel3: #222b3c;
  --border: #2a3346;
  --text: #e7ecf4;
  --muted: #8c97ab;
  --accent: #5b9cf6;
  --accent-hover: #4a8df0;
  --accent-bg: rgba(91,156,246,0.14);
  --ok: #3fb950;
  --ok-bg: rgba(63,185,80,0.12);
  --warn: #d29922;
  --warn-bg: rgba(210,153,34,0.12);
  --err: #f85149;
  --err-bg: rgba(248,81,73,0.12);
  --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}
html[data-theme="light"] {
  --bg: #f3f5f9;
  --panel: #ffffff;
  --panel2: #f7f9fc;
  --panel3: #eef2f7;
  --border: #d8e0ec;
  --text: #17202e;
  --muted: #5d6a80;
  --accent: #2563eb;
  --accent-hover: #1d4ed8;
  --accent-bg: rgba(37,99,235,0.1);
  --ok: #16a34a;
  --ok-bg: rgba(22,163,74,0.1);
  --warn: #d97706;
  --warn-bg: rgba(217,119,6,0.1);
  --err: #dc2626;
  --err-bg: rgba(220,38,38,0.1);
}
* { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 13px;
  line-height: 1.5;
}
:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
header {
  position: sticky;
  top: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 18px;
  background: var(--panel);
  border-bottom: 1px solid var(--border);
  gap: 12px;
  flex-wrap: wrap;
}
.brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 15px; flex-wrap: wrap; }
.brand span.dot { color: var(--accent); font-size: 16px; }
.pill {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 500;
  border: 1px solid var(--border); background: var(--panel2); color: var(--muted);
  white-space: nowrap;
}
.pill.ok { color: var(--ok); border-color: rgba(63,185,80,0.45); background: var(--ok-bg); }
.pill.warn { color: var(--warn); border-color: rgba(210,153,34,0.45); background: var(--warn-bg); }
.pill.err { color: var(--err); border-color: rgba(248,81,73,0.45); background: var(--err-bg); }
.pill.accent { color: var(--accent); border-color: rgba(91,156,246,0.45); background: var(--accent-bg); }
.toolbar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
button {
  cursor: pointer; border-radius: 6px; padding: 6px 11px; font-size: 12px; font-weight: 500;
  background: var(--panel2); color: var(--text); border: 1px solid var(--border);
  transition: border-color 0.12s ease, background 0.12s ease, opacity 0.12s ease;
}
button:hover:not(:disabled) { border-color: var(--accent); background: var(--panel3); }
button.primary { background: var(--accent); color: #fff; border-color: var(--accent); }
button.primary:hover:not(:disabled) { background: var(--accent-hover); border-color: var(--accent-hover); }
button.primary.dirty-save { box-shadow: 0 0 0 2px var(--warn-bg), 0 0 0 1px var(--warn); }
button.danger { color: var(--err); border-color: rgba(248,81,73,0.45); }
button.danger:hover:not(:disabled) { background: var(--err-bg); border-color: var(--err); }
button.sm { padding: 4px 8px; font-size: 11px; }
button:disabled { opacity: 0.45; cursor: not-allowed; }
.seg { display: inline-flex; border: 1px solid var(--border); border-radius: 6px; overflow: hidden; width: 100%; }
.seg button {
  flex: 1; border: none; border-radius: 0; padding: 5px 6px; font-size: 11px;
  background: var(--bg); color: var(--muted);
}
.seg button + button { border-left: 1px solid var(--border); }
.seg button.active { background: var(--accent-bg); color: var(--accent); font-weight: 600; }

main {
  display: grid;
  grid-template-columns: 300px 1fr;
  min-height: calc(100vh - 53px);
}
aside {
  background: var(--panel);
  border-right: 1px solid var(--border);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  height: calc(100vh - 53px);
  position: sticky;
  top: 53px;
}
#provider-list {
  flex: 1;
  min-height: 120px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-right: 2px;
}
@media (max-width: 820px) {
  main { grid-template-columns: 1fr; }
  aside {
    position: static;
    height: auto;
    max-height: none;
    border-right: none;
    border-bottom: 1px solid var(--border);
  }
  #provider-list { max-height: 280px; }
}
.provider-item {
  padding: 9px 10px;
  border-radius: 8px;
  border: 1px solid transparent;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
  text-align: left;
  width: 100%;
  background: transparent;
}
.provider-item:hover { background: var(--panel2); border-color: var(--border); }
.provider-item.active { background: var(--accent-bg); border-color: var(--accent); }
.provider-item.paused { opacity: 0.68; }
.row-between { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.mono { font-family: var(--mono); }
.muted { color: var(--muted); }
.content { padding: 16px 20px; overflow: auto; min-width: 0; }
.tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--border); margin-bottom: 14px; flex-wrap: wrap; }
.tab {
  padding: 8px 12px; border: none; background: transparent; color: var(--muted);
  border-bottom: 2px solid transparent; border-radius: 0; font-weight: 500;
}
.tab:hover:not(:disabled) { color: var(--text); background: var(--panel2); border-color: transparent; }
.tab.active { color: var(--text); border-bottom-color: var(--accent); font-weight: 600; }
.card {
  background: var(--panel); border: 1px solid var(--border); border-radius: 10px;
  padding: 14px; margin-bottom: 14px;
}
.grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px; }
.grid4 { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 10px; }
label { display: block; font-size: 11px; color: var(--muted); margin-bottom: 4px; }
label.check-label {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  color: var(--text);
  font-size: 12px;
  cursor: pointer;
}
label.check-label input[type="checkbox"] {
  width: auto;
  margin: 0;
  accent-color: var(--accent);
}
input, select, textarea {
  width: 100%; padding: 7px 9px; border-radius: 6px;
  background: var(--bg); color: var(--text); border: 1px solid var(--border);
  font-size: 12px; font-family: inherit;
}
input[type="checkbox"] { width: auto; accent-color: var(--accent); }
input.mono, textarea.mono { font-family: var(--mono); }
.table-wrap { overflow-x: auto; width: 100%; }
table { width: 100%; border-collapse: collapse; min-width: 680px; }
th, td { text-align: left; padding: 7px 6px; border-bottom: 1px solid var(--border); font-size: 12px; vertical-align: middle; }
th { color: var(--muted); font-weight: 500; font-size: 11px; }
tr.adv-row td { background: var(--panel2); padding: 12px; }
.alert {
  padding: 9px 12px;
  border-radius: 8px;
  font-size: 12px;
  border: 1px solid var(--border);
  margin-bottom: 10px;
}
.alert.warn { background: var(--warn-bg); border-color: rgba(210,153,34,0.45); color: var(--warn); }
.alert.err { background: var(--err-bg); border-color: rgba(248,81,73,0.45); color: var(--err); }
.alert.info { background: var(--accent-bg); border-color: rgba(91,156,246,0.4); color: var(--text); }
.toast {
  position: fixed; right: 16px; bottom: 16px; z-index: 99;
  padding: 9px 12px; border-radius: 8px; background: var(--panel);
  border: 1px solid var(--accent); box-shadow: 0 8px 24px rgba(0,0,0,0.4);
  display: flex; align-items: center; gap: 10px; max-width: 460px;
}
.toast button.close-toast {
  padding: 0 6px; font-size: 14px; line-height: 1.4; border: none; background: transparent; color: var(--muted);
}
.toast button.close-toast:hover { color: var(--text); }
dialog {
  background: var(--panel); color: var(--text); border: 1px solid var(--border);
  border-radius: 12px; padding: 18px; max-width: 780px; width: 92vw;
  box-shadow: 0 18px 48px rgba(0,0,0,0.45);
}
dialog.sm-dialog { max-width: 480px; }
dialog::backdrop { background: rgba(0,0,0,0.58); backdrop-filter: blur(2px); }
.step-row { display: flex; gap: 10px; padding: 8px 0; border-bottom: 1px dashed var(--border); align-items: center; flex-wrap: wrap; }
.preset-card {
  margin: 0; cursor: pointer; text-align: left; width: 100%;
  display: flex; flex-direction: column; gap: 6px;
  transition: border-color 0.12s ease, transform 0.08s ease;
}
.preset-card:hover { border-color: var(--accent); background: var(--panel2); }
.hints-list { margin: 4px 0 0 16px; padding: 0; font-size: 11px; color: var(--muted); }
.hints-list li { margin-bottom: 2px; }
pre.json-preview {
  background: var(--bg); border: 1px solid var(--border); border-radius: 8px;
  padding: 10px; max-height: 240px; overflow: auto; font-family: var(--mono); font-size: 11px;
  margin: 8px 0 0; white-space: pre-wrap; word-break: break-word;
}
.empty-state {
  text-align: center; padding: 36px 20px; border: 1px dashed var(--border); border-radius: 12px;
  background: var(--panel);
}
</style>
</head>
<body>
<header>
  <div class="brand">
    <span class="dot">◆</span>
    <span>pi-provider-hub</span>
    <span id="current-pill" class="pill">...</span>
    <span id="reg-error-pill" class="pill err" style="display:none"></span>
    <span id="header-dirty-pill" class="pill warn" style="display:none"></span>
  </div>
  <div class="toolbar">
    <button class="primary" data-action="open-preset" id="btn-new-preset"></button>
    <button data-action="open-import" id="btn-import"></button>
    <button data-action="open-backups" id="btn-backups"></button>
    <button data-action="toggle-theme" id="btn-theme"></button>
    <button data-action="toggle-lang" id="btn-lang"></button>
  </div>
</header>

<main>
  <aside>
    <div class="row-between">
      <strong style="font-size:12px;" id="sidebar-title">Providers</strong>
      <span id="catalog-count" class="muted" style="font-size:11px;"></span>
    </div>
    <input id="provider-search" class="mono" data-input="provider-search" autocomplete="off" />
    <div class="seg" role="group" aria-label="Provider status filter">
      <button type="button" data-action="set-filter" data-filter="all" class="active" id="filter-all"></button>
      <button type="button" data-action="set-filter" data-filter="active" id="filter-active"></button>
      <button type="button" data-action="set-filter" data-filter="paused" id="filter-paused"></button>
    </div>
    <div id="provider-list"></div>
    <div class="card" style="margin-top:auto; margin-bottom:0;">
      <strong style="font-size:12px;" id="defaults-title"></strong>
      <div id="defaults-hint" class="muted" style="font-size:11px;margin-top:2px;"></div>
      <div style="margin-top:8px;">
        <label for="def-provider">defaultProvider</label>
        <input id="def-provider" class="mono" list="default-providers-list" autocomplete="off" />
        <datalist id="default-providers-list"></datalist>
      </div>
      <div style="margin-top:6px;">
        <label for="def-model">defaultModel</label>
        <input id="def-model" class="mono" list="default-models-list" autocomplete="off" />
        <datalist id="default-models-list"></datalist>
      </div>
      <div style="margin-top:6px;">
        <label for="def-thinking">defaultThinkingLevel</label>
        <select id="def-thinking">
          <option value="" id="opt-thinking-none"></option>
          <option value="off">off</option>
          <option value="minimal">minimal</option>
          <option value="low">low</option>
          <option value="medium">medium</option>
          <option value="high">high</option>
          <option value="xhigh">xhigh</option>
          <option value="max">max</option>
        </select>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px;">
        <button class="sm" data-action="save-defaults" id="btn-save-defaults"></button>
        <button class="sm primary" data-action="save-apply-defaults" id="btn-save-apply-defaults"></button>
      </div>
    </div>
  </aside>

  <section class="content" id="detail-area"></section>
</main>

<datalist id="api-protocols">
  <option value="openai-completions"></option>
  <option value="openai-responses"></option>
  <option value="anthropic-messages"></option>
  <option value="google-generative-ai"></option>
  <option value="azure-openai-responses"></option>
</datalist>

<dialog id="preset-dialog">
  <div class="row-between" style="margin-bottom:12px;">
    <strong id="preset-modal-title"></strong>
    <button class="sm" data-action="close-modal" data-modal="preset-dialog" id="preset-close-btn"></button>
  </div>
  <div id="preset-grid" class="grid2"></div>
</dialog>

<dialog id="import-dialog">
  <div class="row-between" style="margin-bottom:10px;">
    <strong id="import-modal-title"></strong>
    <button class="sm" data-action="close-modal" data-modal="import-dialog" id="import-close-btn"></button>
  </div>
  <textarea id="import-raw" class="mono" rows="8"></textarea>
  <div class="row-between" style="margin-top:10px;">
    <button class="primary" data-action="parse-import" id="import-parse-btn"></button>
    <button id="import-commit-btn" class="primary" style="display:none;" data-action="commit-import"></button>
  </div>
  <div id="import-preview" style="margin-top:12px;"></div>
</dialog>

<dialog id="backups-dialog">
  <div class="row-between" style="margin-bottom:10px;">
    <strong id="backups-modal-title"></strong>
    <button class="sm" data-action="close-modal" data-modal="backups-dialog" id="backups-close-btn"></button>
  </div>
  <div id="backups-list"></div>
  <div id="backup-preview-box" style="display:none; margin-top:12px;"></div>
</dialog>

<dialog id="catalog-dialog">
  <div class="row-between" style="margin-bottom:10px;">
    <strong id="catalog-modal-title"></strong>
    <button class="sm" data-action="close-modal" data-modal="catalog-dialog" id="catalog-close-btn"></button>
  </div>
  <input id="catalog-search" class="mono" data-input="catalog-search" autocomplete="off" />
  <div id="catalog-results" style="margin-top:10px; max-height:360px; overflow:auto;"></div>
</dialog>

<dialog id="clone-dialog" class="sm-dialog">
  <div class="row-between" style="margin-bottom:10px;">
    <strong id="clone-modal-title"></strong>
    <button class="sm" data-action="close-modal" data-modal="clone-dialog" id="clone-close-btn"></button>
  </div>
  <label for="clone-target-input" id="clone-target-label"></label>
  <input id="clone-target-input" class="mono" data-input="clone-target" autocomplete="off" />
  <div id="clone-error" class="alert err" style="display:none; margin-top:8px;"></div>
  <div class="row-between" style="margin-top:14px; justify-content:flex-end;">
    <button data-action="close-modal" data-modal="clone-dialog" id="clone-cancel-btn"></button>
    <button class="primary" data-action="submit-clone" id="clone-submit-btn"></button>
  </div>
</dialog>

<dialog id="confirm-dialog" class="sm-dialog">
  <div class="row-between" style="margin-bottom:10px;">
    <strong id="confirm-modal-title"></strong>
    <button class="sm" data-action="confirm-cancel" id="confirm-x-btn">×</button>
  </div>
  <div id="confirm-modal-msg" style="margin-bottom:10px;"></div>
  <div id="confirm-modal-detail"></div>
  <div class="row-between" style="margin-top:14px; justify-content:flex-end;">
    <button data-action="confirm-cancel" id="confirm-cancel-btn"></button>
    <button data-action="confirm-accept" id="confirm-ok-btn"></button>
  </div>
</dialog>

<div id="toast" class="toast" role="status" aria-live="polite" style="display:none;">
  <span id="toast-text" style="flex:1;"></span>
  <button type="button" class="close-toast" data-action="close-toast" aria-label="Close">×</button>
</div>

<script>
(function () {
  "use strict";

  const TOKEN = ${safeToken};
  const INITIAL_LANG = ${safeLang};
  const BUNDLE = ${safeBundle};
  const EXTRA_I18N = ${safeExtraI18n};

  let currentLang = INITIAL_LANG === "zh" ? "zh" : "en";
  let state = null;
  let selectedId = null;
  let activeTab = "conn";
  let draft = null;
  let savedDraftSnapshot = "";
  let searchQuery = "";
  let statusFilter = "all";
  let modelSearchQuery = "";
  let discoverFilterQuery = "";
  let expandedModels = new Set();
  let parsedImport = null;
  let discoveredModels = [];
  let probeReport = null;
  let catalogAbort = null;
  let catalogTimer = null;
  let confirmResolver = null;
  let toastTimer = null;

  function t(key, params) {
    const dict = BUNDLE[currentLang] || BUNDLE.en;
    const extra = EXTRA_I18N[currentLang] || EXTRA_I18N.en;
    let msg = dict[key] ?? extra[key] ?? BUNDLE.en[key] ?? EXTRA_I18N.en[key] ?? key;
    if (params) {
      msg = msg.replace(/\\{(\\w+)\\}/g, function (_all, k) {
        return params[k] !== undefined ? String(params[k]) : "{" + k + "}";
      });
    }
    return msg;
  }

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatTokens(n) {
    if (!n || n <= 0) return "—";
    if (n >= 1000000) {
      if (n === 1048576 || n === 1000000) return "1M";
      const m = n % 1048576 === 0 ? n / 1048576 : Number((n / 1000000).toFixed(1));
      return m + "M";
    }
    if (n >= 1000) {
      if (n % 1000 === 0) return (n / 1000) + "K";
      if (n % 1024 === 0) return (n / 1024) + "K";
      return Math.round(n / 1000) + "K";
    }
    return String(n);
  }

  function formatDate(isoOrMs) {
    if (!isoOrMs) return "";
    const d = new Date(isoOrMs);
    if (Number.isNaN(d.getTime())) return String(isoOrMs);
    return d.toLocaleString(currentLang === "zh" ? "zh-CN" : "en-US", {
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit"
    });
  }

  function initTheme() {
    let saved = "";
    try { saved = localStorage.getItem("pi-provider-hub-theme") || ""; } catch {}
    if (saved === "light" || saved === "dark") {
      document.documentElement.dataset.theme = saved;
    } else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) {
      document.documentElement.dataset.theme = "light";
    } else {
      document.documentElement.dataset.theme = "dark";
    }
  }

  function toggleTheme() {
    const html = document.documentElement;
    const next = html.dataset.theme === "dark" ? "light" : "dark";
    html.dataset.theme = next;
    try { localStorage.setItem("pi-provider-hub-theme", next); } catch {}
  }

  function toast(msg, isErr) {
    const el = document.getElementById("toast");
    const txt = document.getElementById("toast-text");
    if (!el || !txt) return;
    txt.textContent = msg;
    el.style.borderColor = isErr ? "var(--err)" : "var(--accent)";
    el.style.display = "flex";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.display = "none"; }, 4500);
  }

  async function api(path, opts) {
    const o = opts || {};
    const headers = Object.assign({}, o.headers || {});
    const method = (o.method || "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      headers["x-pi-provider-hub-token"] = TOKEN;
      if (!headers["content-type"]) headers["content-type"] = "application/json";
    }
    const res = await fetch(path, Object.assign({}, o, { headers: headers }));
    const rawText = await res.text();
    let data = null;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(res.ok ? "Invalid JSON response" : ("HTTP " + res.status));
      }
    }
    if (!res.ok || (data && data.ok === false && !o.softError)) {
      throw new Error((data && data.error) || ("HTTP " + res.status));
    }
    return data || {};
  }

  async function runAction(btn, fn) {
    const prevText = btn ? btn.textContent : "";
    if (btn) {
      btn.disabled = true;
      btn.dataset.busy = "1";
    }
    try {
      return await fn();
    } catch (err) {
      toast((err && err.message) ? err.message : String(err), true);
      return null;
    } finally {
      if (btn && btn.isConnected) {
        btn.disabled = false;
        delete btn.dataset.busy;
        if (prevText && btn.textContent === t("ext.loading")) {
          btn.textContent = prevText;
        }
      }
    }
  }

  function parseHeadersInput(text) {
    const next = {};
    const malformed = [];
    const lines = String(text || "").split(/\\r?\\n/);
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i].trim();
      if (!raw) continue;
      const m = raw.match(/^([A-Za-z0-9!#$%&'*+.^_\`|~-]+)\\s*[:=]\\s*(.*)$/);
      if (!m) {
        malformed.push(raw);
        continue;
      }
      const k = m[1].trim();
      const v = m[2].trim();
      if (!k || !v) {
        malformed.push(raw);
        continue;
      }
      next[k] = v;
    }
    return { headers: next, malformed: malformed };
  }

  function formatHeadersInput(headers) {
    return Object.entries(headers || {}).map(function (kv) { return kv[0] + "=" + kv[1]; }).join("\\n");
  }

  function canonicalDraft(d) {
    if (!d) return null;
    return {
      id: d.id,
      name: d.name || "",
      baseUrl: d.baseUrl || "",
      api: d.api || "",
      apiKeyInput: d.apiKeyInput || "",
      clearApiKey: Boolean(d.clearApiKey),
      authHeader: Boolean(d.authHeader),
      isBuiltinOverride: Boolean(d.isBuiltinOverride),
      headersText: d.headersText || "",
      compat: d.compat || {},
      modelOverrides: d.modelOverrides || undefined,
      models: d.models || []
    };
  }

  function isDirty() {
    if (!draft) return false;
    return JSON.stringify(canonicalDraft(draft)) !== savedDraftSnapshot;
  }

  function updateDirtyUI() {
    const dirty = isDirty();
    const hPill = document.getElementById("header-dirty-pill");
    if (hPill) {
      hPill.style.display = dirty ? "inline-flex" : "none";
      hPill.textContent = t("web.unsaved");
    }
    const dPill = document.getElementById("detail-dirty-pill");
    if (dPill) {
      dPill.style.display = dirty ? "inline-flex" : "none";
      dPill.textContent = t("web.unsaved");
    }
    const saveBtn = document.getElementById("btn-save-provider");
    if (saveBtn) {
      saveBtn.classList.toggle("dirty-save", dirty);
    }
  }

  function markSnapshotClean() {
    savedDraftSnapshot = draft ? JSON.stringify(canonicalDraft(draft)) : "";
    updateDirtyUI();
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el && !el.open) el.showModal();
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el && el.open) el.close();
  }

  function confirmModal(opts) {
    return new Promise(function (resolve) {
      if (confirmResolver) {
        const prev = confirmResolver;
        confirmResolver = null;
        prev(false);
      }
      confirmResolver = resolve;
      document.getElementById("confirm-modal-title").textContent = opts.title || t("ext.confirm");
      document.getElementById("confirm-modal-msg").textContent = opts.message || "";
      document.getElementById("confirm-modal-detail").innerHTML = opts.detailHtml || "";
      document.getElementById("confirm-cancel-btn").textContent = opts.cancelText || t("app.cancel");
      const okBtn = document.getElementById("confirm-ok-btn");
      okBtn.textContent = opts.confirmText || t("ext.confirm");
      okBtn.className = opts.danger ? "danger" : "primary";
      openModal("confirm-dialog");
    });
  }

  function resolveConfirm(accepted) {
    const res = confirmResolver;
    confirmResolver = null;
    closeModal("confirm-dialog");
    if (res) res(accepted);
  }

  function updateStaticTexts() {
    document.documentElement.lang = currentLang === "zh" ? "zh-CN" : "en";
    document.getElementById("btn-new-preset").textContent = t("web.newPreset");
    document.getElementById("btn-import").textContent = t("web.importBtn");
    document.getElementById("btn-backups").textContent = t("web.backupsBtn");
    document.getElementById("btn-theme").textContent = t("web.themeBtn");
    document.getElementById("btn-lang").textContent = t("web.langBtn");
    document.getElementById("provider-search").placeholder = t("web.searchProviders");
    document.getElementById("filter-all").textContent = t("web.filterAll");
    document.getElementById("filter-active").textContent = t("web.filterActive");
    document.getElementById("filter-paused").textContent = t("web.filterPaused");
    document.getElementById("defaults-title").textContent = t("web.defaultsTitle");
    document.getElementById("defaults-hint").textContent = t("web.defaultsHint");
    document.getElementById("opt-thinking-none").textContent = t("app.none");
    document.getElementById("btn-save-defaults").textContent = t("web.saveDefaults");
    document.getElementById("btn-save-apply-defaults").textContent = t("web.saveApplyDefaults");
    document.getElementById("preset-modal-title").textContent = t("ext.presetsTitle");
    document.getElementById("preset-close-btn").textContent = t("app.close");
    document.getElementById("import-modal-title").textContent = t("web.importTitle");
    document.getElementById("import-close-btn").textContent = t("app.close");
    document.getElementById("import-raw").placeholder = t("web.importPlaceholder");
    document.getElementById("import-parse-btn").textContent = t("web.parseBtn");
    document.getElementById("import-commit-btn").textContent = t("web.commitImportBtn");
    document.getElementById("backups-modal-title").textContent = t("ext.backupsTitle");
    document.getElementById("backups-close-btn").textContent = t("app.close");
    document.getElementById("catalog-modal-title").textContent = t("web.catalogTitle");
    document.getElementById("catalog-close-btn").textContent = t("app.close");
    document.getElementById("catalog-search").placeholder = t("web.catalogPlaceholder");
    document.getElementById("clone-modal-title").textContent = t("web.cloneTitle");
    document.getElementById("clone-close-btn").textContent = t("app.close");
    document.getElementById("clone-cancel-btn").textContent = t("app.cancel");
    document.getElementById("clone-target-label").textContent = t("web.cloneTargetLabel");
    document.getElementById("clone-submit-btn").textContent = t("web.clone");

    if (state && state.snapshot) {
      updateHeaderFromSnapshot(state.snapshot);
    }
  }

  function updateHeaderFromSnapshot(snap) {
    document.getElementById("catalog-count").textContent = t("ext.catalogCount", { count: snap.catalogSize });
    const curPill = document.getElementById("current-pill");
    curPill.textContent = snap.currentModel
      ? t("app.currentModel", { spec: snap.currentModel.provider + "/" + snap.currentModel.id })
      : t("app.noSession");
    const errPill = document.getElementById("reg-error-pill");
    if (snap.registryError) {
      errPill.style.display = "inline-flex";
      errPill.textContent = snap.registryError;
      errPill.title = snap.registryError;
    } else {
      errPill.style.display = "none";
    }
    const applyBtn = document.getElementById("btn-save-apply-defaults");
    if (applyBtn) {
      const canApply = Boolean(snap.canApplyToSession) && !snap.isStreaming;
      applyBtn.disabled = !canApply;
      applyBtn.title = canApply ? "" : t("web.defaultsApplyUnavailable");
    }
  }

  function updateDefaultsDatalists() {
    const snap = state && state.snapshot;
    if (!snap) return;
    const provSet = new Set();
    for (const p of snap.providers || []) provSet.add(p.id);
    for (const bp of snap.builtinProviders || []) provSet.add(bp);
    document.getElementById("default-providers-list").innerHTML =
      Array.from(provSet).map(function (id) { return '<option value="' + esc(id) + '"></option>'; }).join("");

    const defProv = (document.getElementById("def-provider").value || "").trim();
    const modelIds = new Set();
    for (const p of snap.providers || []) {
      if (!defProv || p.id === defProv) {
        for (const m of (p.config && p.config.models) || []) {
          if (m && m.id) modelIds.add(m.id);
        }
      }
    }
    document.getElementById("default-models-list").innerHTML =
      Array.from(modelIds).map(function (id) { return '<option value="' + esc(id) + '"></option>'; }).join("");
  }

  async function loadState(preferId) {
    const data = await api("/api/state");
    state = data;
    const snap = data.snapshot;
    if (snap.lang) currentLang = snap.lang;
    updateStaticTexts();

    document.getElementById("def-provider").value = snap.defaults.defaultProvider || "";
    document.getElementById("def-model").value = snap.defaults.defaultModel || "";
    document.getElementById("def-thinking").value = snap.defaults.defaultThinkingLevel || "";
    updateDefaultsDatalists();

    if (preferId) selectedId = preferId;
    if (!selectedId || !snap.providers.some(function (p) { return p.id === selectedId; })) {
      selectedId = snap.providers[0] ? snap.providers[0].id : null;
    }
    syncDraftFromSelected();
    renderSidebar();
    renderDetail();
  }

  function syncDraftFromSelected() {
    const item = state && state.snapshot && state.snapshot.providers.find(function (p) { return p.id === selectedId; });
    if (!item) {
      draft = null;
      probeReport = null;
      discoveredModels = [];
      expandedModels = new Set();
      markSnapshotClean();
      return;
    }
    const c = item.config;
    const isTemplateKey = c.apiKeyKind === "env" || c.apiKeyKind === "command";
    draft = {
      origId: item.id,
      id: item.id,
      name: c.name || "",
      enabled: item.enabled,
      isBuiltinOverride: Boolean(item.isBuiltinOverride),
      baseUrl: c.baseUrl || "",
      api: c.api || "openai-completions",
      apiKeyInput: isTemplateKey ? (c.apiKey || "") : "",
      clearApiKey: false,
      apiKeyKind: c.apiKeyKind,
      hasApiKey: Boolean(c.hasApiKey),
      authHeader: Boolean(c.authHeader),
      headers: Object.assign({}, c.headers || {}),
      headersText: formatHeadersInput(c.headers || {}),
      headerMalformed: [],
      compat: JSON.parse(JSON.stringify(c.compat || {})),
      compatJsonText: {
        chatTemplateKwargs: c.compat && c.compat.chatTemplateKwargs ? JSON.stringify(c.compat.chatTemplateKwargs, null, 2) : "",
        modelOverrides: c.modelOverrides ? JSON.stringify(c.modelOverrides, null, 2) : ""
      },
      jsonErrors: {},
      modelOverrides: c.modelOverrides ? JSON.parse(JSON.stringify(c.modelOverrides)) : undefined,
      models: JSON.parse(JSON.stringify(c.models || []))
    };
    probeReport = item.lastProbe || null;
    discoveredModels = [];
    expandedModels = new Set();
    if (draft.isBuiltinOverride && activeTab === "models") activeTab = "conn";
    markSnapshotClean();
  }

  function renderSidebar() {
    const list = document.getElementById("provider-list");
    const allProviders = (state && state.snapshot && state.snapshot.providers) || [];
    const defProv = state && state.snapshot && state.snapshot.defaults && state.snapshot.defaults.defaultProvider;
    const curProv = state && state.snapshot && state.snapshot.currentModel && state.snapshot.currentModel.provider;

    if (allProviders.length === 0) {
      list.innerHTML =
        '<div class="muted" style="padding:12px 8px;text-align:center;">' +
          '<div>' + esc(t("ext.emptyProviders")) + '</div>' +
        '</div>';
      return;
    }

    const q = searchQuery.trim().toLowerCase();
    const filtered = allProviders.filter(function (p) {
      if (statusFilter === "active" && !p.enabled) return false;
      if (statusFilter === "paused" && p.enabled) return false;
      if (q) {
        const hay = (p.id + " " + (p.config.name || "") + " " + (p.config.api || "")).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      list.innerHTML =
        '<div class="muted" style="padding:12px 8px;text-align:center;">' +
          '<div style="margin-bottom:8px;">' + esc(t("ext.noFilteredProviders")) + '</div>' +
          '<button type="button" class="sm" data-action="clear-sidebar-filter">' + esc(t("ext.clearFilter")) + '</button>' +
        '</div>';
      return;
    }

    list.innerHTML = filtered.map(function (p) {
      const active = p.id === selectedId ? "active" : "";
      const paused = p.enabled ? "" : "paused";
      const probeHtml = p.lastProbe
        ? (p.lastProbe.ok
            ? '<span class="pill ok">' + esc(t("probe.summary.ok")) + (p.lastProbe.latencyMs ? " " + p.lastProbe.latencyMs + "ms" : "") + '</span>'
            : '<span class="pill err">' + esc(t("probe.summary.fail")) + '</span>')
        : "";
      const cnt = p.isBuiltinOverride
        ? t("probe.badge.override")
        : ((p.config.models ? p.config.models.length : 0) + "m");
      const keyTag = p.config.hasApiKey
        ? (p.config.apiKeyKind === "env" ? "$ENV" : p.config.apiKeyKind === "command" ? "!CMD" : "key")
        : t("probe.badge.noKey");
      const star = defProv === p.id ? " ★" : "";
      const liveMark = curProv === p.id ? "◆ " : "";
      const pauseTag = p.enabled ? "" : (" [" + t("probe.badge.paused") + "]");

      return '<button type="button" class="provider-item ' + active + ' ' + paused + '" data-action="select-provider" data-id="' + esc(p.id) + '">' +
        '<div class="row-between" style="width:100%;">' +
          '<strong class="mono" style="overflow:hidden;text-overflow:ellipsis;">' + esc(liveMark + p.id + star + pauseTag) + '</strong>' +
          probeHtml +
        '</div>' +
        '<div class="row-between muted" style="font-size:11px;width:100%;">' +
          '<span style="overflow:hidden;text-overflow:ellipsis;">' + esc(p.config.api || "openai-completions") + '</span>' +
          '<span>' + esc(cnt + " · " + keyTag) + '</span>' +
        '</div>' +
      '</button>';
    }).join("");
  }

  async function selectProvider(id) {
    if (id === selectedId) return;
    if (isDirty()) {
      const ok = await confirmModal({
        title: t("web.unsaved"),
        message: t("web.dirtyGuard"),
        confirmText: t("ext.discardSwitch"),
        danger: true
      });
      if (!ok) return;
    }
    selectedId = id;
    syncDraftFromSelected();
    renderSidebar();
    renderDetail();
  }

  function renderDetail() {
    const area = document.getElementById("detail-area");
    if (!draft) {
      area.innerHTML =
        '<div class="empty-state">' +
          '<strong style="font-size:15px;">' + esc(t("ext.emptyDetailTitle")) + '</strong>' +
          '<p class="muted" style="margin:8px 0 16px;">' + esc(t("ext.emptyDetailHint")) + '</p>' +
          '<div class="toolbar" style="justify-content:center;">' +
            '<button type="button" class="primary" data-action="open-preset">' + esc(t("web.newPreset")) + '</button>' +
            '<button type="button" data-action="open-import">' + esc(t("web.importBtn")) + '</button>' +
          '</div>' +
        '</div>';
      updateDirtyUI();
      return;
    }

    const tabs = [
      ["conn", t("web.tabConn"), false],
      ["models", t("web.tabModels") + " (" + draft.models.length + ")", draft.isBuiltinOverride],
      ["compat", t("web.tabCompat"), false],
      ["probe", t("web.tabProbe"), false],
      ["json", t("web.tabJson"), false]
    ];

    const tabsHtml = tabs.map(function (entry) {
      const k = entry[0];
      const label = entry[1];
      const disabled = entry[2];
      return '<button type="button" class="tab ' + (activeTab === k ? "active" : "") + '" ' +
        'data-action="switch-tab" data-tab="' + esc(k) + '"' +
        (disabled ? ' disabled title="' + esc(t("ext.modelsDisabledHint")) + '"' : "") + '>' +
        esc(label) + '</button>';
    }).join("");

    let bodyHtml = "";
    if (activeTab === "conn") bodyHtml = renderConnTab();
    else if (activeTab === "models") bodyHtml = renderModelsTab();
    else if (activeTab === "compat") bodyHtml = renderCompatTab();
    else if (activeTab === "probe") bodyHtml = renderProbeTab();
    else bodyHtml = renderJsonTab();

    area.innerHTML =
      '<div class="row-between" style="margin-bottom:10px; flex-wrap:wrap;">' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
          '<strong id="detail-title" class="mono" style="font-size:16px;">' + esc(draft.id) + '</strong>' +
          (draft.isBuiltinOverride ? '<span class="pill accent">' + esc(t("probe.badge.override")) + '</span>' : "") +
          (draft.enabled ? "" : '<span class="pill warn">' + esc(t("probe.badge.paused")) + '</span>') +
          '<span id="detail-dirty-pill" class="pill warn" style="display:none;">' + esc(t("web.unsaved")) + '</span>' +
        '</div>' +
        '<div class="toolbar">' +
          '<button type="button" class="sm" data-action="toggle-pause">' + esc(draft.enabled ? t("web.pause") : t("web.resume")) + '</button>' +
          '<button type="button" class="sm" data-action="open-clone">' + esc(t("web.clone")) + '</button>' +
          '<button type="button" class="sm danger" data-action="delete-provider">' + esc(t("web.delete")) + '</button>' +
          '<button type="button" id="btn-save-provider" class="primary" data-action="save-provider">' + esc(t("web.saveHotReload")) + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="tabs">' + tabsHtml + '</div>' +
      bodyHtml;

    updateDirtyUI();
  }

  function renderConnTab() {
    let keyBadge = "";
    if (draft.clearApiKey) {
      keyBadge = '<span class="pill warn">' + esc(t("web.keyCleared")) + '</span>';
    } else if (draft.apiKeyKind === "env") {
      keyBadge = '<span class="pill accent">$ENV</span>';
    } else if (draft.apiKeyKind === "command") {
      keyBadge = '<span class="pill accent">!CMD</span>';
    } else if (draft.hasApiKey && !draft.apiKeyInput) {
      keyBadge = '<span class="pill ok">' + esc(t("ext.maskedSaved")) + '</span>';
    }

    const keyHint = (draft.hasApiKey && draft.apiKeyKind === "literal" && !draft.apiKeyInput && !draft.clearApiKey)
      ? '<div class="muted" style="font-size:11px;margin-top:4px;">' + esc(t("ext.keyMaskedHint")) + '</div>'
      : "";

    return '<div class="card"><div class="grid2">' +
      '<div>' +
        '<label for="conn-id">' + esc(t("tui.field.id")) + '</label>' +
        '<input id="conn-id" class="mono" data-conn="id" value="' + esc(draft.id) + '" />' +
      '</div>' +
      '<div>' +
        '<label for="conn-name">' + esc(t("ext.displayName")) + '</label>' +
        '<input id="conn-name" data-conn="name" value="' + esc(draft.name) + '" placeholder="' + esc(t("app.optional")) + '" />' +
      '</div>' +
      '<div>' +
        '<label for="conn-api">' + esc(t("ext.apiProtocol")) + '</label>' +
        '<input id="conn-api" class="mono" list="api-protocols" data-conn="api" value="' + esc(draft.api) + '" />' +
      '</div>' +
      '<div>' +
        '<label for="conn-baseurl">' + esc(t("tui.field.baseUrl")) + '</label>' +
        '<input id="conn-baseurl" class="mono" data-conn="baseUrl" value="' + esc(draft.baseUrl) + '" placeholder="https://api.example.com/v1" />' +
      '</div>' +
      '<div style="grid-column:1/-1;">' +
        '<div class="row-between" style="margin-bottom:4px;">' +
          '<label for="conn-apikey" style="margin:0;">' + esc(t("ext.apiKeyLabel")) + '</label>' +
          '<div style="display:flex;align-items:center;gap:6px;">' + keyBadge + '</div>' +
        '</div>' +
        '<div style="display:flex;gap:8px;">' +
          '<input id="conn-apikey" class="mono" data-conn="apiKeyInput" value="' + esc(draft.apiKeyInput) + '" placeholder="' + esc(t("ext.apiKeyPh")) + '" autocomplete="off" />' +
          '<button type="button" class="sm danger" style="white-space:nowrap;" data-action="clear-key">' + esc(t("web.clearKey")) + '</button>' +
        '</div>' +
        keyHint +
      '</div>' +
      '<div>' +
        '<label class="check-label">' +
          '<input type="checkbox" data-conn-check="authHeader"' + (draft.authHeader ? " checked" : "") + ' />' +
          '<span>' + esc(t("ext.authHeaderLabel")) + '</span>' +
        '</label>' +
      '</div>' +
      '<div>' +
        '<label class="check-label">' +
          '<input type="checkbox" data-conn-check="isBuiltinOverride"' + (draft.isBuiltinOverride ? " checked" : "") + ' />' +
          '<span>' + esc(t("ext.overrideLabel")) + '</span>' +
        '</label>' +
      '</div>' +
    '</div></div>';
  }

  function renderModelsTab() {
    if (draft.isBuiltinOverride && draft.models.length === 0) {
      return '<div class="card">' +
        '<div class="alert info" style="margin-bottom:10px;">' + esc(t("ext.overrideBanner")) + '</div>' +
        '<button type="button" class="sm" data-action="disable-override">' + esc(t("ext.disableOverride")) + '</button>' +
      '</div>';
    }

    const mq = modelSearchQuery.trim().toLowerCase();
    const visibleModels = [];
    for (let i = 0; i < draft.models.length; i++) {
      const m = draft.models[i];
      if (mq) {
        const hay = ((m.id || "") + " " + (m.name || "")).toLowerCase();
        if (hay.indexOf(mq) === -1) continue;
      }
      visibleModels.push({ m: m, idx: i });
    }

    const snap = state && state.snapshot;
    const curMod = snap && snap.currentModel;
    const defs = snap && snap.defaults;

    const rows = visibleModels.map(function (entry) {
      const m = entry.m;
      const idx = entry.idx;
      const isExpanded = expandedModels.has(idx);
      const isLive = Boolean(curMod && curMod.provider === draft.origId && curMod.id === m.id);
      const isDef = Boolean(defs && defs.defaultProvider === draft.origId && defs.defaultModel === m.id);
      const badgesHtml = (isLive || isDef)
        ? '<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;">' +
            (isLive ? '<span class="pill accent">◆ ' + esc(t("ext.liveBadge")) + '</span>' : "") +
            (isDef ? '<span class="pill warn">★ ' + esc(t("ext.defaultBadge")) + '</span>' : "") +
          '</div>'
        : "";
      const mainRow =
        '<tr>' +
          '<td><input class="mono" data-model-field="id" data-idx="' + idx + '" value="' + esc(m.id || "") + '" />' + badgesHtml + '</td>' +
          '<td><input data-model-field="name" data-idx="' + idx + '" value="' + esc(m.name || "") + '" placeholder="' + esc(t("app.optional")) + '" /></td>' +
          '<td style="text-align:center;"><input type="checkbox" data-model-check="reasoning" data-idx="' + idx + '"' + (m.reasoning ? " checked" : "") + ' /></td>' +
          '<td style="text-align:center;"><input type="checkbox" data-model-check="vision" data-idx="' + idx + '"' + (m.input && m.input.indexOf("image") !== -1 ? " checked" : "") + ' /></td>' +
          '<td><input type="number" class="mono" data-model-num="contextWindow" data-idx="' + idx + '" value="' + esc(m.contextWindow || "") + '" title="' + esc(formatTokens(m.contextWindow)) + '" /></td>' +
          '<td><input type="number" class="mono" data-model-num="maxTokens" data-idx="' + idx + '" value="' + esc(m.maxTokens || "") + '" title="' + esc(formatTokens(m.maxTokens)) + '" /></td>' +
          '<td style="white-space:nowrap;">' +
            '<button type="button" class="sm" data-action="toggle-model-adv" data-idx="' + idx + '">' + esc(t("ext.adv")) + (isExpanded ? " ▲" : " ▼") + '</button> ' +
            '<button type="button" class="sm" data-action="use-model" data-idx="' + idx + '">' + esc(t("ext.use")) + '</button> ' +
            '<button type="button" class="sm" data-action="set-default-model" data-idx="' + idx + '">' + esc(t("ext.def")) + '</button> ' +
            '<button type="button" class="sm danger" data-action="delete-model" data-idx="' + idx + '">' + esc(t("ext.del")) + '</button>' +
          '</td>' +
        '</tr>';

      if (!isExpanded) return mainRow;

      const cost = m.cost || {};
      const tlmVal = m.thinkingLevelMap ? JSON.stringify(m.thinkingLevelMap, null, 2) : "";
      const spVal = m.samplingParams ? JSON.stringify(m.samplingParams, null, 2) : "";
      const mcVal = m.compat ? JSON.stringify(m.compat, null, 2) : "";
      const mhVal = formatHeadersInput(m.headers || {});

      const advRow =
        '<tr class="adv-row"><td colspan="7">' +
          '<div class="grid4" style="margin-bottom:10px;">' +
            '<div><label>' + esc(t("ext.costInput")) + '</label><input type="number" step="any" class="mono" data-model-cost="input" data-idx="' + idx + '" value="' + esc(cost.input ?? "") + '" /></div>' +
            '<div><label>' + esc(t("ext.costOutput")) + '</label><input type="number" step="any" class="mono" data-model-cost="output" data-idx="' + idx + '" value="' + esc(cost.output ?? "") + '" /></div>' +
            '<div><label>' + esc(t("ext.costCacheRead")) + '</label><input type="number" step="any" class="mono" data-model-cost="cacheRead" data-idx="' + idx + '" value="' + esc(cost.cacheRead ?? "") + '" /></div>' +
            '<div><label>' + esc(t("ext.costCacheWrite")) + '</label><input type="number" step="any" class="mono" data-model-cost="cacheWrite" data-idx="' + idx + '" value="' + esc(cost.cacheWrite ?? "") + '" /></div>' +
          '</div>' +
          '<div class="grid2" style="margin-bottom:10px;">' +
            '<div><label>' + esc(t("ext.perModelApi")) + '</label><input class="mono" list="api-protocols" data-model-field="api" data-idx="' + idx + '" value="' + esc(m.api || "") + '" placeholder="' + esc(t("app.optional")) + '" /></div>' +
            '<div><label>' + esc(t("ext.perModelBaseUrl")) + '</label><input class="mono" data-model-field="baseUrl" data-idx="' + idx + '" value="' + esc(m.baseUrl || "") + '" placeholder="' + esc(t("app.optional")) + '" /></div>' +
          '</div>' +
          '<div class="grid2">' +
            '<div><label>' + esc(t("ext.thinkingLevelMap")) + '</label><textarea class="mono" rows="3" data-model-json="thinkingLevelMap" data-idx="' + idx + '" placeholder="{&quot;high&quot;:&quot;high&quot;}">' + esc(tlmVal) + '</textarea></div>' +
            '<div><label>' + esc(t("ext.samplingParams")) + '</label><textarea class="mono" rows="3" data-model-json="samplingParams" data-idx="' + idx + '" placeholder="{&quot;temperature&quot;:0.7}">' + esc(spVal) + '</textarea></div>' +
            '<div><label>' + esc(t("ext.perModelCompat")) + '</label><textarea class="mono" rows="3" data-model-json="compat" data-idx="' + idx + '" placeholder="{&quot;supportsStore&quot;:false}">' + esc(mcVal) + '</textarea></div>' +
            '<div><label>' + esc(t("ext.perModelHeaders")) + '</label><textarea class="mono" rows="3" data-model-headers="' + idx + '" placeholder="X-Custom=value">' + esc(mhVal) + '</textarea></div>' +
          '</div>' +
        '</td></tr>';

      return mainRow + advRow;
    }).join("");

    let discHtml = "";
    if (discoveredModels.length > 0) {
      const dq = discoverFilterQuery.trim().toLowerCase();
      const filteredDisc = [];
      for (let i = 0; i < discoveredModels.length; i++) {
        const dItem = discoveredModels[i];
        if (dq && dItem.model.id.toLowerCase().indexOf(dq) === -1) continue;
        filteredDisc.push({ item: dItem, idx: i });
      }
      discHtml =
        '<div class="card">' +
          '<div class="row-between" style="margin-bottom:10px;flex-wrap:wrap;">' +
            '<strong>' + esc(t("ext.discoveredTitle")) + ' (' + discoveredModels.length + ')</strong>' +
            '<div class="toolbar">' +
              '<button type="button" class="sm" data-action="discover-all">' + esc(t("web.selectAll")) + '</button>' +
              '<button type="button" class="sm" data-action="discover-none">' + esc(t("web.selectNone")) + '</button>' +
              '<button type="button" class="sm primary" data-action="merge-discovered">' + esc(t("web.mergeSelected")) + '</button>' +
            '</div>' +
          '</div>' +
          '<input class="mono" style="margin-bottom:8px;" data-input="discover-filter" value="' + esc(discoverFilterQuery) + '" placeholder="' + esc(t("ext.discoverFilterPh")) + '" />' +
          '<div style="max-height:280px;overflow:auto;">' +
            filteredDisc.map(function (entry) {
              const item = entry.item;
              const i = entry.idx;
              const src = (item.sources && (item.sources.contextWindow || item.sources.reasoning || item.sources.cost)) || "inferred";
              return '<label class="check-label" style="display:flex;padding:5px 0;border-bottom:1px dashed var(--border);">' +
                '<input type="checkbox" data-discover-idx="' + i + '"' + (item._checked ? " checked" : "") + ' />' +
                '<span class="mono">' + esc(item.model.id) + '</span>' +
                '<span class="pill">' + (item.model.reasoning ? "Reasoning" : "Chat") + '</span>' +
                '<span class="pill">' + esc(formatTokens(item.model.contextWindow)) + ' ctx</span>' +
                '<span class="pill accent">' + esc(src) + '</span>' +
              '</label>';
            }).join("") +
          '</div>' +
        '</div>';
    }

    return '<div class="card">' +
      '<div class="row-between" style="margin-bottom:10px;flex-wrap:wrap;">' +
        '<strong>' + esc(t("ext.configuredModels")) + '</strong>' +
        '<div class="toolbar">' +
          '<button type="button" class="sm" data-action="discover-models">' + esc(t("web.syncRemote")) + '</button>' +
          '<button type="button" class="sm" data-action="open-catalog">' + esc(t("web.searchCatalog")) + '</button>' +
          '<button type="button" class="sm" data-action="add-blank-model">' + esc(t("web.addRow")) + '</button>' +
        '</div>' +
      '</div>' +
      '<input id="model-search" class="mono" style="margin-bottom:10px;" data-input="model-search" value="' + esc(modelSearchQuery) + '" placeholder="' + esc(t("web.searchModels")) + '" />' +
      '<div class="table-wrap">' +
        '<table><thead><tr>' +
          '<th>' + esc(t("ext.modelId")) + '</th>' +
          '<th>' + esc(t("ext.modelName")) + '</th>' +
          '<th style="text-align:center;">' + esc(t("ext.reasoning")) + '</th>' +
          '<th style="text-align:center;">' + esc(t("ext.vision")) + '</th>' +
          '<th>' + esc(t("ext.context")) + '</th>' +
          '<th>' + esc(t("ext.maxOut")) + '</th>' +
          '<th>' + esc(t("ext.actions")) + '</th>' +
        '</tr></thead>' +
        '<tbody>' + (rows || '<tr><td colspan="7" class="muted">' + esc(t("ext.noModels")) + '</td></tr>') + '</tbody>' +
        '</table>' +
      '</div>' +
    '</div>' + discHtml;
  }

  function renderCompatTab() {
    const meta = (state && state.compatMeta) || [];
    const compatHtml = meta.map(function (item) {
      const val = draft.compat[item.key];
      if (item.kind === "boolean") {
        const sel = val === true ? "true" : val === false ? "false" : "";
        return '<div>' +
          '<label title="' + esc(item.description) + '">' + esc(item.key) + ' <span class="muted">(' + esc(item.label) + ')</span></label>' +
          '<select data-compat-key="' + esc(item.key) + '" data-compat-kind="boolean">' +
            '<option value=""' + (sel === "" ? " selected" : "") + '>' + esc(t("app.auto")) + '</option>' +
            '<option value="true"' + (sel === "true" ? " selected" : "") + '>true</option>' +
            '<option value="false"' + (sel === "false" ? " selected" : "") + '>false</option>' +
          '</select>' +
        '</div>';
      }
      return '<div>' +
        '<label title="' + esc(item.description) + '">' + esc(item.key) + ' <span class="muted">(' + esc(item.label) + ')</span></label>' +
        '<select data-compat-key="' + esc(item.key) + '" data-compat-kind="enum">' +
          (item.options || []).map(function (opt) {
            return '<option value="' + esc(opt) + '"' + ((val || "") === opt ? " selected" : "") + '>' + esc(opt || t("app.auto")) + '</option>';
          }).join("") +
        '</select>' +
      '</div>';
    }).join("");

    const vllmVal = draft.compat.vllmPriority !== undefined ? String(draft.compat.vllmPriority) : "";
    const chatErr = draft.jsonErrors.chatTemplateKwargs;
    const modErr = draft.jsonErrors.modelOverrides;
    const hdrErrHtml = draft.headerMalformed && draft.headerMalformed.length > 0
      ? '<div class="alert warn" style="margin-top:8px;">' + esc(t("ext.headersMalformed", { lines: draft.headerMalformed.join(", ") })) + '</div>'
      : "";

    return '<div class="card">' +
      '<strong>' + esc(t("ext.compatSection")) + '</strong>' +
      '<div class="grid2" style="margin-top:10px;">' +
        compatHtml +
        '<div>' +
          '<label for="compat-vllm-priority">' + esc(t("ext.vllmPriority")) + '</label>' +
          '<input id="compat-vllm-priority" type="number" class="mono" data-compat-num="vllmPriority" value="' + esc(vllmVal) + '" placeholder="' + esc(t("app.optional")) + '" />' +
        '</div>' +
      '</div>' +
      '<div class="grid2" style="margin-top:12px;">' +
        '<div>' +
          '<label for="compat-ctk">' + esc(t("ext.chatTemplateKwargs")) + '</label>' +
          '<textarea id="compat-ctk" class="mono" rows="4" data-compat-json="chatTemplateKwargs" placeholder="{&quot;enable_thinking&quot;:true}">' + esc(draft.compatJsonText.chatTemplateKwargs || "") + '</textarea>' +
          '<div id="err-compat-chatTemplateKwargs" class="alert err" style="display:' + (chatErr ? "block" : "none") + ';margin-top:6px;">' + esc(chatErr || "") + '</div>' +
        '</div>' +
        '<div>' +
          '<label for="compat-mo">' + esc(t("ext.modelOverrides")) + '</label>' +
          '<textarea id="compat-mo" class="mono" rows="4" data-draft-json="modelOverrides" placeholder="{&quot;gpt-4o&quot;:{&quot;maxTokens&quot;:16384}}">' + esc(draft.compatJsonText.modelOverrides || "") + '</textarea>' +
          '<div id="err-compat-modelOverrides" class="alert err" style="display:' + (modErr ? "block" : "none") + ';margin-top:6px;">' + esc(modErr || "") + '</div>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="card">' +
      '<strong>' + esc(t("ext.headersSection")) + '</strong>' +
      '<textarea id="headers-textarea" class="mono" rows="4" style="margin-top:8px;" data-input="headers-text" placeholder="X-Custom-Header=value&#10;Authorization: Bearer $TOKEN">' + esc(draft.headersText || "") + '</textarea>' +
      '<div id="headers-warn-box">' + hdrErrHtml + '</div>' +
    '</div>';
  }

  function formatProbeStepLabel(s) {
    const k = "probe.step." + s.id;
    const translated = t(k);
    return translated !== k ? translated : (s.label || s.id);
  }

  function formatProbeStepDetail(s) {
    if (s.detailKey) {
      const translated = t(s.detailKey, s.detailParams || {});
      if (translated !== s.detailKey) return translated;
    }
    return s.detail || "";
  }

  function renderProbeTab() {
    const modelOptions = draft.models.map(function (m) {
      return '<option value="' + esc(m.id) + '"></option>';
    }).join("");

    let reportHtml = "";
    if (probeReport) {
      const sug = Object.assign({}, probeReport.suggestedCompat || {}, probeReport.suggestedModelPatch || {});
      const hasSug = Object.keys(sug).length > 0;
      reportHtml =
        '<div class="card">' +
          '<div class="row-between" style="flex-wrap:wrap;">' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<strong>' + esc(t("ext.probeResult")) + '</strong>' +
              '<span class="pill ' + (probeReport.ok ? "ok" : "err") + '">' +
                esc(probeReport.ok ? t("ext.probePass") : t("ext.probeFail")) +
                (probeReport.latencyMs !== undefined ? (" · " + probeReport.latencyMs + "ms") : "") +
              '</span>' +
              (probeReport.endpointUsed ? '<span class="pill mono">' + esc(t("ext.probeEndpoint") + ": " + probeReport.endpointUsed) + '</span>' : "") +
            '</div>' +
            (probeReport.timestamp ? '<span class="muted" style="font-size:11px;">' + esc(formatDate(probeReport.timestamp)) + '</span>' : "") +
          '</div>' +
          '<div style="margin-top:10px;">' +
            (probeReport.steps || []).map(function (s) {
              const cls = s.status === "pass" ? "ok" : s.status === "warn" ? "warn" : s.status === "skip" ? "" : "err";
              return '<div class="step-row">' +
                '<span class="pill ' + cls + '">' + esc(String(s.status || "").toUpperCase()) + '</span>' +
                '<strong>' + esc(formatProbeStepLabel(s)) + '</strong>' +
                (s.durationMs !== undefined ? '<span class="pill mono">' + esc(s.durationMs + "ms") + '</span>' : "") +
                '<span class="muted" style="flex:1;min-width:200px;">' + esc(formatProbeStepDetail(s)) + '</span>' +
              '</div>';
            }).join("") +
          '</div>' +
          (probeReport.sampleReply
            ? '<div class="alert info" style="margin-top:10px;margin-bottom:0;"><strong>' + esc(t("ext.probeReply")) + ':</strong> <span class="mono">' + esc(probeReport.sampleReply) + '</span></div>'
            : "") +
          (hasSug
            ? '<div class="row-between" style="margin-top:12px;flex-wrap:wrap;gap:8px;">' +
                '<span class="mono" style="color:var(--warn);font-size:12px;">' + esc(t("ext.probeSuggestions") + ": " + JSON.stringify(sug)) + '</span>' +
                '<button type="button" class="primary sm" data-action="apply-probe-fix">' + esc(t("web.applyFixes")) + '</button>' +
              '</div>'
            : "") +
        '</div>';
    }

    return '<div class="card">' +
      '<div class="grid2">' +
        '<div>' +
          '<label for="probe-model">' + esc(t("ext.probeModel")) + '</label>' +
          '<input id="probe-model" class="mono" list="probe-models-list" value="' + esc((draft.models[0] && draft.models[0].id) || "") + '" />' +
          '<datalist id="probe-models-list">' + modelOptions + '</datalist>' +
        '</div>' +
        '<div style="display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;">' +
          '<label class="check-label"><input id="probe-tools" type="checkbox" checked /><span>' + esc(t("ext.probeTools")) + '</span></label>' +
          '<button type="button" class="primary" data-action="run-probe">' + esc(t("web.runProbe")) + '</button>' +
        '</div>' +
      '</div>' +
    '</div>' + reportHtml;
  }

  function serializeModelForSave(m) {
    const out = Object.assign({}, m);
    for (const k of ["name", "api", "baseUrl"]) {
      if (out[k] === undefined || out[k] === null) out[k] = "";
    }
    for (const k of ["contextWindow", "maxTokens"]) {
      if (out[k] === undefined || out[k] === null) out[k] = null;
    }
    for (const k of ["thinkingLevelMap", "samplingParams", "compat", "headers"]) {
      if (out[k] === undefined) out[k] = {};
    }
    return out;
  }

  function buildSaveDraft(forPreview) {
    if (forPreview) {
      const out = {
        name: draft.name.trim() || undefined,
        baseUrl: draft.baseUrl.trim() || undefined,
        api: draft.api.trim() || undefined,
        authHeader: draft.authHeader || undefined,
        headers: Object.keys(draft.headers || {}).length > 0 ? draft.headers : undefined,
        compat: Object.keys(draft.compat || {}).length > 0 ? draft.compat : undefined,
        modelOverrides: draft.modelOverrides && Object.keys(draft.modelOverrides).length > 0 ? draft.modelOverrides : undefined,
        isBuiltinOverride: Boolean(draft.isBuiltinOverride),
        models: draft.isBuiltinOverride ? undefined : draft.models
      };
      if (draft.clearApiKey) {
        out.clearApiKey = true;
      } else if (draft.apiKeyInput && draft.apiKeyInput.trim()) {
        out.apiKey = draft.apiKeyInput.trim();
      } else if (draft.hasApiKey) {
        out.apiKey = draft.apiKeyKind === "literal" ? "••••••" : draft.apiKeyInput;
      }
      const clean = {};
      for (const kv of Object.entries(out)) {
        if (kv[1] !== undefined) clean[kv[0]] = kv[1];
      }
      return clean;
    }

    const out = {
      name: draft.name.trim(),
      baseUrl: draft.baseUrl.trim(),
      api: draft.api.trim(),
      authHeader: Boolean(draft.authHeader),
      headers: draft.headers || {},
      compat: draft.compat || {},
      modelOverrides: draft.modelOverrides || {},
      isBuiltinOverride: Boolean(draft.isBuiltinOverride)
    };
    if (!draft.isBuiltinOverride) {
      out.models = (draft.models || []).map(serializeModelForSave);
    }
    if (draft.clearApiKey) {
      out.clearApiKey = true;
    } else if (draft.apiKeyInput && draft.apiKeyInput.trim()) {
      out.apiKey = draft.apiKeyInput.trim();
    }
    return out;
  }

  function renderJsonTab() {
    const preview = buildSaveDraft(true);
    return '<div class="card">' +
      '<div class="row-between" style="margin-bottom:10px;flex-wrap:wrap;">' +
        '<strong>' + esc(t("ext.rawJsonTitle")) + '</strong>' +
        '<div class="toolbar">' +
          '<button type="button" class="sm" data-action="copy-raw-json">' + esc(t("web.copyJson")) + '</button>' +
          '<button type="button" class="sm primary" data-action="apply-raw-json">' + esc(t("web.applyJson")) + '</button>' +
        '</div>' +
      '</div>' +
      '<textarea id="raw-json-editor" class="mono" rows="18">' + esc(JSON.stringify(preview, null, 2)) + '</textarea>' +
      '<div id="raw-json-error" class="alert err" style="display:none;margin-top:8px;"></div>' +
    '</div>';
  }

  function commitJsonTextarea(el) {
    if (!el || !draft || !el.dataset) return true;
    if (el.dataset.compatJson) {
      const key = el.dataset.compatJson;
      const raw = el.value.trim();
      draft.compatJsonText[key] = el.value;
      const errEl = document.getElementById("err-compat-" + key);
      if (!raw) {
        delete draft.compat[key];
        delete draft.jsonErrors[key];
        if (errEl) { errEl.style.display = "none"; errEl.textContent = ""; }
      } else {
        try {
          const parsed = JSON.parse(raw);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(t("ext.jsonMustObject"));
          draft.compat[key] = parsed;
          delete draft.jsonErrors[key];
          if (errEl) { errEl.style.display = "none"; errEl.textContent = ""; }
        } catch (err) {
          const msg = t("ext.invalidJson", { msg: (err && err.message) ? err.message : String(err) });
          draft.jsonErrors[key] = msg;
          if (errEl) { errEl.style.display = "block"; errEl.textContent = msg; }
          return false;
        }
      }
      updateDirtyUI();
      return true;
    }

    if (el.dataset.draftJson) {
      const key = el.dataset.draftJson;
      const raw = el.value.trim();
      draft.compatJsonText[key] = el.value;
      const errEl = document.getElementById("err-compat-" + key);
      if (!raw) {
        draft[key] = undefined;
        delete draft.jsonErrors[key];
        if (errEl) { errEl.style.display = "none"; errEl.textContent = ""; }
      } else {
        try {
          const parsed = JSON.parse(raw);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(t("ext.jsonMustObject"));
          draft[key] = parsed;
          delete draft.jsonErrors[key];
          if (errEl) { errEl.style.display = "none"; errEl.textContent = ""; }
        } catch (err) {
          const msg = t("ext.invalidJson", { msg: (err && err.message) ? err.message : String(err) });
          draft.jsonErrors[key] = msg;
          if (errEl) { errEl.style.display = "block"; errEl.textContent = msg; }
          return false;
        }
      }
      updateDirtyUI();
      return true;
    }

    if (el.dataset.modelJson) {
      const idx = Number(el.dataset.idx);
      const key = el.dataset.modelJson;
      const m = draft.models[idx];
      if (!m) return true;
      const raw = el.value.trim();
      if (!raw) {
        delete m[key];
        updateDirtyUI();
        return true;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(t("ext.jsonMustObject"));
        m[key] = parsed;
        updateDirtyUI();
        return true;
      } catch (err) {
        toast(t("ext.invalidJson", { msg: (err && err.message) ? err.message : String(err) }), true);
        return false;
      }
    }
    return true;
  }

  function flushPendingJsonInputs() {
    let ok = true;
    document.querySelectorAll("[data-compat-json], [data-draft-json], [data-model-json]").forEach(function (el) {
      if (!commitJsonTextarea(el)) ok = false;
    });
    if (!ok) {
      const firstErr = draft && draft.jsonErrors && (draft.jsonErrors.chatTemplateKwargs || draft.jsonErrors.modelOverrides);
      throw new Error(firstErr || t("ext.invalidJson", { msg: "check highlighted fields" }));
    }
  }

  async function saveCurrent() {
    if (!draft) return;
    flushPendingJsonInputs();
    const id = draft.id.trim();
    if (!id) throw new Error(t("service.err.emptyId"));
    if (/[\\s/]/.test(id)) throw new Error(t("service.err.invalidIdChars"));
    const payload = buildSaveDraft(false);
    const res = await api("/api/providers/" + encodeURIComponent(id), {
      method: "PUT",
      body: JSON.stringify({ renameFrom: draft.origId, draft: payload, allowOverwrite: true })
    });
    toast(
      res.registryError
        ? t("app.registryWarning", { error: res.registryError })
        : t("ext.savedNotice", { id: res.id || id }),
      Boolean(res.registryError)
    );
    await loadState(res.id || id);
  }

  async function togglePause() {
    if (!draft) return;
    await api("/api/providers/" + encodeURIComponent(draft.origId) + "/toggle", {
      method: "POST",
      body: JSON.stringify({ enabled: !draft.enabled })
    });
    toast(draft.enabled ? t("tui.toast.paused", { id: draft.origId }) : t("tui.toast.resumed", { id: draft.origId }));
    await loadState(draft.origId);
  }

  function openCloneModal() {
    if (!draft) return;
    const input = document.getElementById("clone-target-input");
    input.value = draft.origId + "-copy";
    document.getElementById("clone-error").style.display = "none";
    validateCloneInput();
    openModal("clone-dialog");
    input.focus();
    input.select();
  }

  function validateCloneInput() {
    const val = (document.getElementById("clone-target-input").value || "").trim();
    const errBox = document.getElementById("clone-error");
    const submitBtn = document.getElementById("clone-submit-btn");
    const existing = new Set(((state && state.snapshot && state.snapshot.providers) || []).map(function (p) { return p.id; }));
    let err = "";
    if (!val) err = t("ext.idEmpty");
    else if (/[\\s/]/.test(val)) err = t("ext.idInvalid");
    else if (existing.has(val)) err = t("ext.idExists", { id: val });
    errBox.style.display = err ? "block" : "none";
    errBox.textContent = err;
    submitBtn.disabled = Boolean(err);
    return !err;
  }

  async function submitClone() {
    if (!draft || !validateCloneInput()) return;
    const targetId = document.getElementById("clone-target-input").value.trim();
    const res = await api("/api/providers/" + encodeURIComponent(draft.origId) + "/clone", {
      method: "POST",
      body: JSON.stringify({ targetId: targetId })
    });
    closeModal("clone-dialog");
    toast(t("tui.toast.cloned", { id: res.id || targetId }));
    await loadState(res.id || targetId);
  }

  async function deleteCurrent() {
    if (!draft) return;
    const id = draft.origId;
    const ok = await confirmModal({
      title: t("web.deleteTitle"),
      message: t("web.deleteConfirmMsg", { id: id }),
      confirmText: t("web.delete"),
      danger: true
    });
    if (!ok) return;
    await api("/api/providers/" + encodeURIComponent(id), { method: "DELETE" });
    toast(t("tui.toast.providerDeleted", { id: id }));
    selectedId = null;
    await loadState();
  }

  async function discoverModels() {
    if (!draft) return;
    toast(t("ext.discovering"));
    const body = {
      providerId: draft.origId,
      baseUrl: draft.baseUrl,
      api: draft.api,
      headers: draft.headers,
      authHeader: draft.authHeader,
      clearApiKey: Boolean(draft.clearApiKey)
    };
    if (draft.apiKeyInput && draft.apiKeyInput.trim()) body.apiKey = draft.apiKeyInput.trim();
    const res = await api("/api/discover", {
      method: "POST",
      softError: true,
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      toast(res.error || t("probe.err.discoverFailed"), true);
      return;
    }
    const existing = new Set(draft.models.map(function (m) { return m.id; }));
    discoveredModels = (res.models || []).map(function (item) {
      return Object.assign({}, item, { _checked: existing.size === 0 ? true : existing.has(item.model.id) });
    });
    discoverFilterQuery = "";
    toast(t("ext.discoveredCount", { count: discoveredModels.length }));
    renderDetail();
  }

  function mergeDiscovered() {
    if (!draft) return;
    const byId = new Map(draft.models.map(function (m) { return [m.id, m]; }));
    let count = 0;
    for (const item of discoveredModels) {
      if (!item._checked) continue;
      count++;
      const prev = byId.get(item.model.id);
      byId.set(item.model.id, prev ? Object.assign({}, item.model, prev, { id: item.model.id }) : item.model);
    }
    draft.models = Array.from(byId.values());
    discoveredModels = [];
    toast(t("ext.mergedNotice", { count: count }));
    renderDetail();
  }

  async function runProbe() {
    if (!draft) return;
    const modelId = (document.getElementById("probe-model") && document.getElementById("probe-model").value) || "";
    const testTools = Boolean(document.getElementById("probe-tools") && document.getElementById("probe-tools").checked);
    toast(t("ext.probeRunning"));
    const body = {
      providerId: draft.origId,
      baseUrl: draft.baseUrl,
      api: draft.api,
      headers: draft.headers,
      authHeader: draft.authHeader,
      compat: draft.compat,
      clearApiKey: Boolean(draft.clearApiKey),
      modelId: modelId || undefined,
      testTools: testTools
    };
    if (draft.apiKeyInput && draft.apiKeyInput.trim()) body.apiKey = draft.apiKeyInput.trim();
    const res = await api("/api/probe", {
      method: "POST",
      body: JSON.stringify(body)
    });
    probeReport = res.report;
    renderDetail();
    toast(probeReport.ok ? t("ext.probePassToast") : t("ext.probeFailToast"), !probeReport.ok);
  }

  async function applyProbeFix() {
    if (!draft || !probeReport) return;
    await api("/api/providers/" + encodeURIComponent(draft.origId) + "/apply-probe", {
      method: "POST",
      body: JSON.stringify({ modelId: probeReport.modelId, report: probeReport })
    });
    toast(t("tui.toast.probeApplied"));
    await loadState(draft.origId);
  }

  async function useModelByIdx(idx) {
    if (!draft) return;
    const m = draft.models[idx];
    if (!m || !m.id) {
      toast(t("tui.toast.needModel"), true);
      return;
    }
    await api("/api/use", {
      method: "POST",
      body: JSON.stringify({ providerId: draft.origId, modelId: m.id })
    });
    toast(t("tui.toast.switched", { provider: draft.origId, model: m.id }));
    await loadState(draft.origId);
  }

  async function setDefaultModelByIdx(idx) {
    if (!draft) return;
    const m = draft.models[idx];
    if (!m || !m.id) {
      toast(t("tui.toast.needModel"), true);
      return;
    }
    const res = await api("/api/defaults", {
      method: "PUT",
      body: JSON.stringify({ defaultProvider: draft.origId, defaultModel: m.id })
    });
    if (state && state.snapshot && res.defaults) {
      state.snapshot.defaults = res.defaults;
      document.getElementById("def-provider").value = res.defaults.defaultProvider || "";
      document.getElementById("def-model").value = res.defaults.defaultModel || "";
    }
    renderSidebar();
    toast(t("tui.toast.defaultSet", { provider: draft.origId, model: "/" + m.id }));
  }

  async function saveDefaults(applyNow) {
    const res = await api("/api/defaults", {
      method: "PUT",
      body: JSON.stringify({
        defaultProvider: document.getElementById("def-provider").value.trim(),
        defaultModel: document.getElementById("def-model").value.trim(),
        defaultThinkingLevel: document.getElementById("def-thinking").value,
        applyToCurrentSession: Boolean(applyNow)
      })
    });
    if (state && state.snapshot && res.defaults) {
      state.snapshot.defaults = res.defaults;
      if (applyNow && res.applied && res.defaults.defaultProvider && res.defaults.defaultModel) {
        state.snapshot.currentModel = { provider: res.defaults.defaultProvider, id: res.defaults.defaultModel };
        updateHeaderFromSnapshot(state.snapshot);
      }
      updateDefaultsDatalists();
      renderSidebar();
    }
    if (applyNow) {
      if (res.applied) {
        toast(t("web.defaultsSavedApplied"));
      } else {
        toast(t("web.defaultsSavedApplyFailed", { error: res.applyError || "" }), true);
      }
    } else {
      toast(t("web.defaultsSavedOnly"));
    }
  }

  function openPresetModal() {
    const grid = document.getElementById("preset-grid");
    const presets = (state && state.snapshot && state.snapshot.presets) || [];
    grid.innerHTML = presets.map(function (p) {
      const sampleCnt = p.sampleModels ? p.sampleModels.length : 0;
      const hintsHtml = (p.hints && p.hints.length > 0)
        ? '<ul class="hints-list">' + p.hints.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join("") + '</ul>'
        : "";
      return '<button type="button" class="card preset-card" data-action="create-preset" data-id="' + esc(p.id) + '">' +
        '<div class="row-between" style="width:100%;">' +
          '<strong>' + esc(p.label) + '</strong>' +
          '<span class="pill accent">' + esc(p.api) + '</span>' +
        '</div>' +
        '<div class="muted" style="font-size:11px;">' + esc(p.description) + '</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
          '<span class="pill mono">' + esc(p.defaultProviderId) + '</span>' +
          (sampleCnt > 0 ? '<span class="pill">' + esc(t("ext.presetSamples", { count: sampleCnt })) + '</span>' : "") +
          (p.isBuiltinOverride ? '<span class="pill warn">' + esc(t("probe.badge.override")) + '</span>' : "") +
        '</div>' +
        hintsHtml +
      '</button>';
    }).join("");
    openModal("preset-dialog");
  }

  async function createFromPreset(presetId) {
    if (isDirty()) {
      const ok = await confirmModal({
        title: t("web.unsaved"),
        message: t("web.dirtyGuard"),
        confirmText: t("ext.discardSwitch"),
        danger: true
      });
      if (!ok) return;
    }
    const presets = (state && state.snapshot && state.snapshot.presets) || [];
    const p = presets.find(function (x) { return x.id === presetId; });
    if (!p) return;
    const existing = new Set(((state && state.snapshot && state.snapshot.providers) || []).map(function (x) { return x.id; }));
    let id = p.defaultProviderId;
    if (!p.isBuiltinOverride && existing.has(id)) {
      let n = 2;
      while (existing.has(id + "-" + n)) n++;
      id = id + "-" + n;
    }
    await api("/api/providers/" + encodeURIComponent(id), {
      method: "PUT",
      body: JSON.stringify({
        allowOverwrite: true,
        draft: {
          baseUrl: p.defaultBaseUrl,
          api: p.api,
          apiKey: p.defaultApiKey,
          compat: p.compat || {},
          models: p.sampleModels || [],
          isBuiltinOverride: Boolean(p.isBuiltinOverride)
        }
      })
    });
    closeModal("preset-dialog");
    toast(t("ext.savedNotice", { id: id }));
    await loadState(id);
  }

  function openImportModal() {
    parsedImport = null;
    document.getElementById("import-raw").value = "";
    document.getElementById("import-preview").innerHTML = "";
    document.getElementById("import-commit-btn").style.display = "none";
    openModal("import-dialog");
  }

  function renderImportPreview() {
    const prev = document.getElementById("import-preview");
    const commitBtn = document.getElementById("import-commit-btn");
    if (!parsedImport) {
      prev.innerHTML = "";
      commitBtn.style.display = "none";
      return;
    }
    if (!parsedImport.ok) {
      prev.innerHTML = '<div class="alert err">' + esc(parsedImport.error || "Import failed") + '</div>';
      commitBtn.style.display = "none";
      return;
    }
    const existing = new Set(((state && state.snapshot && state.snapshot.providers) || []).map(function (x) { return x.id; }));
    const warnHtml = (parsedImport.warnings && parsedImport.warnings.length > 0)
      ? '<div class="alert warn">' + parsedImport.warnings.map(function (w) { return '<div>⚠ ' + esc(w) + '</div>'; }).join("") + '</div>'
      : "";
    const fmtHtml = '<div style="margin-bottom:8px;"><span class="pill accent">' + esc(t("ext.importFormat", { format: parsedImport.format })) + '</span></div>';

    const cardsHtml = parsedImport.providers.map(function (p, i) {
      const targetId = p.targetId || p.id;
      const cfg = p.config || {};
      const collides = existing.has(targetId);
      const modelIds = (p.enrichedModels || []).map(function (m) { return m.model.id; }).join(", ") || t("app.none");
      return '<div class="card" style="margin-bottom:8px;">' +
        '<div class="grid2" style="margin-bottom:6px;">' +
          '<div>' +
            '<label>' + esc(t("ext.targetId")) + '</label>' +
            '<input class="mono" data-import-id-idx="' + i + '" value="' + esc(targetId) + '" />' +
          '</div>' +
          '<div>' +
            '<label>' + esc(t("ext.importApi")) + '</label>' +
            '<input class="mono" list="api-protocols" data-import-field="api" data-import-idx="' + i + '" value="' + esc(cfg.api || "openai-completions") + '" />' +
          '</div>' +
          '<div>' +
            '<label>' + esc(t("ext.importBaseUrl")) + '</label>' +
            '<input class="mono" data-import-field="baseUrl" data-import-idx="' + i + '" value="' + esc(cfg.baseUrl || "") + '" placeholder="https://api.example.com/v1" />' +
          '</div>' +
          '<div>' +
            '<label>' + esc(t("ext.importApiKey")) + '</label>' +
            '<input class="mono" data-import-field="apiKey" data-import-idx="' + i + '" value="' + esc(cfg.apiKey || "") + '" placeholder="' + esc(t("ext.apiKeyPh")) + '" autocomplete="off" />' +
          '</div>' +
        '</div>' +
        '<div data-import-collision="' + i + '" class="alert warn" style="display:' + (collides ? "block" : "none") + ';margin-bottom:6px;">' +
          esc(t("ext.importCollision", { id: targetId })) +
        '</div>' +
        '<div class="muted" style="font-size:11px;">' + esc(t("ext.importModels") + ": " + modelIds) + '</div>' +
      '</div>';
    }).join("");

    prev.innerHTML = warnHtml + fmtHtml + cardsHtml;
    commitBtn.style.display = "inline-block";
  }

  async function parseImport() {
    const rawText = document.getElementById("import-raw").value;
    parsedImport = await api("/api/import/parse", {
      method: "POST",
      softError: true,
      body: JSON.stringify({ rawText: rawText })
    });
    if (parsedImport && parsedImport.providers) {
      parsedImport.providers.forEach(function (p) { p.targetId = p.id; });
    }
    renderImportPreview();
  }

  async function commitImport() {
    if (!parsedImport || !parsedImport.ok) return;
    let lastId = "";
    for (const p of parsedImport.providers) {
      const targetId = (p.targetId || p.id || "").trim();
      if (!targetId) throw new Error(t("ext.idEmpty"));
      await api("/api/providers/" + encodeURIComponent(targetId), {
        method: "PUT",
        body: JSON.stringify({ draft: p.config, allowOverwrite: true })
      });
      lastId = targetId;
    }
    closeModal("import-dialog");
    toast(t("tui.toast.imported", { count: parsedImport.providers.length }));
    await loadState(lastId);
  }

  function openBackupsModal() {
    const list = document.getElementById("backups-list");
    const previewBox = document.getElementById("backup-preview-box");
    previewBox.style.display = "none";
    previewBox.innerHTML = "";

    const backups = (state && state.snapshot && state.snapshot.backups) || [];
    list.innerHTML = backups.length === 0
      ? '<div class="muted">' + esc(t("ext.noBackups")) + '</div>'
      : backups.map(function (b) {
        const idsPreview = (b.providerIds && b.providerIds.length > 0)
          ? '<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;">' +
              b.providerIds.map(function (id) { return '<span class="pill mono">' + esc(id) + '</span>'; }).join("") +
            '</div>'
          : "";
        return '<div class="row-between" style="padding:10px 0;border-bottom:1px solid var(--border);align-items:flex-start;">' +
          '<div>' +
            '<strong class="mono">' + esc(b.filename) + '</strong>' +
            '<div class="muted" style="font-size:11px;">' +
              esc(formatDate(b.createdAt)) + ' · ' + b.providerCount + ' providers · ' + b.sizeBytes + 'B' +
            '</div>' +
            idsPreview +
          '</div>' +
          '<div class="toolbar">' +
            '<button type="button" class="sm" data-action="preview-backup" data-id="' + esc(b.filename) + '">' + esc(t("ext.preview")) + '</button>' +
            '<button type="button" class="sm" data-action="restore-backup" data-id="' + esc(b.filename) + '">' + esc(t("ext.restoreBtn")) + '</button>' +
          '</div>' +
        '</div>';
      }).join("");
    openModal("backups-dialog");
  }

  async function previewBackup(filename) {
    const data = await api("/api/backups/" + encodeURIComponent(filename));
    const box = document.getElementById("backup-preview-box");
    const pills = (data.providers || []).map(function (id) {
      return '<span class="pill mono">' + esc(id) + '</span>';
    }).join(" ");
    box.style.display = "block";
    box.innerHTML =
      '<div class="card" style="margin-bottom:0;">' +
        '<div class="row-between" style="margin-bottom:6px;flex-wrap:wrap;">' +
          '<strong>' + esc(t("ext.backupPreviewTitle", { file: data.filename })) + '</strong>' +
          '<div>' + pills + '</div>' +
        '</div>' +
        '<pre class="json-preview">' + esc(data.content || "") + '</pre>' +
      '</div>';
  }

  async function restoreBackup(filename) {
    const backups = (state && state.snapshot && state.snapshot.backups) || [];
    const info = backups.find(function (b) { return b.filename === filename; });
    const detailHtml = info
      ? '<div class="card" style="margin:0;padding:10px;">' +
          '<div class="muted" style="font-size:11px;">' + esc(t("ext.createdAt") + ": " + formatDate(info.createdAt)) + '</div>' +
          ((info.providerIds && info.providerIds.length > 0)
            ? '<div style="margin-top:6px;display:flex;gap:4px;flex-wrap:wrap;">' +
                info.providerIds.map(function (id) { return '<span class="pill mono">' + esc(id) + '</span>'; }).join("") +
              '</div>'
            : "") +
        '</div>'
      : "";
    const ok = await confirmModal({
      title: t("web.restoreTitle"),
      message: t("web.restoreConfirmMsg", { filename: filename }),
      detailHtml: detailHtml,
      confirmText: t("ext.restoreBtn"),
      danger: true
    });
    if (!ok) return;
    await api("/api/backups/restore", {
      method: "POST",
      body: JSON.stringify({ filename: filename })
    });
    closeModal("backups-dialog");
    toast(t("tui.toast.restored", { filename: filename }));
    await loadState();
  }

  function openCatalogModal() {
    document.getElementById("catalog-search").value = "";
    openModal("catalog-dialog");
    searchCatalogLive();
    document.getElementById("catalog-search").focus();
  }

  function scheduleCatalogSearch() {
    clearTimeout(catalogTimer);
    catalogTimer = setTimeout(function () { searchCatalogLive(); }, 200);
  }

  async function searchCatalogLive() {
    if (catalogAbort) {
      catalogAbort.abort();
      catalogAbort = null;
    }
    const ctrl = new AbortController();
    catalogAbort = ctrl;
    const q = document.getElementById("catalog-search").value;
    try {
      const res = await api("/api/catalog?q=" + encodeURIComponent(q) + "&limit=25", { signal: ctrl.signal });
      if (catalogAbort !== ctrl) return;
      const entries = res.entries || [];
      window.__catalogCache = entries;
      const box = document.getElementById("catalog-results");
      box.innerHTML = entries.map(function (e, i) {
        return '<div class="row-between" style="padding:8px 0;border-bottom:1px solid var(--border);">' +
          '<div>' +
            '<strong class="mono">' + esc(e.provider + "/" + e.id) + '</strong>' +
            '<div class="muted" style="font-size:11px;">' +
              esc(e.name || "") + ' · ctx ' + esc(formatTokens(e.contextWindow)) + ' · out ' + esc(formatTokens(e.maxTokens)) +
            '</div>' +
          '</div>' +
          '<button type="button" class="sm" data-action="add-from-catalog" data-idx="' + i + '">' + esc(t("ext.add")) + '</button>' +
        '</div>';
      }).join("") || '<div class="muted">' + esc(t("ext.noMatches")) + '</div>';
    } catch (err) {
      if (err && err.name === "AbortError") return;
      toast((err && err.message) ? err.message : String(err), true);
    }
  }

  function addFromCatalogByIdx(idx) {
    if (!draft || !window.__catalogCache) return;
    const entry = window.__catalogCache[idx];
    if (!entry) return;
    draft.models.push(Object.assign({
      id: entry.id,
      name: entry.name,
      reasoning: entry.reasoning,
      input: entry.input || ["text"],
      contextWindow: entry.contextWindow || 128000,
      maxTokens: entry.maxTokens || 16384
    }, entry.cost ? { cost: entry.cost } : {}, entry.thinkingLevelMap ? { thinkingLevelMap: entry.thinkingLevelMap } : {}));
    closeModal("catalog-dialog");
    renderDetail();
    toast(t("ext.addedCatalog", { id: entry.id }));
  }

  async function toggleLanguage() {
    const nextLang = currentLang === "zh" ? "en" : "zh";
    await api("/api/lang", {
      method: "PUT",
      body: JSON.stringify({ lang: nextLang })
    });
    currentLang = nextLang;
    updateStaticTexts();
    // Refresh localized presets & compatMeta silently without wiping draft!
    try {
      const fresh = await api("/api/state");
      if (state) {
        state.compatMeta = fresh.compatMeta;
        if (state.snapshot && fresh.snapshot) {
          state.snapshot.presets = fresh.snapshot.presets;
          state.snapshot.lang = fresh.snapshot.lang;
        }
      }
    } catch {}
    renderSidebar();
    renderDetail();
    toast(t("app.langSwitched"));
  }

  function applyRawJsonToDraft() {
    if (!draft) return;
    const rawEl = document.getElementById("raw-json-editor");
    const errEl = document.getElementById("raw-json-error");
    if (!rawEl || !errEl) return;
    try {
      const parsed = JSON.parse(rawEl.value);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(t("ext.jsonMustObject"));
      }
      errEl.style.display = "none";
      draft.name = typeof parsed.name === "string" ? parsed.name : "";
      draft.baseUrl = typeof parsed.baseUrl === "string" ? parsed.baseUrl : "";
      draft.api = typeof parsed.api === "string" ? parsed.api : "openai-completions";
      draft.authHeader = Boolean(parsed.authHeader);
      draft.isBuiltinOverride = Boolean(parsed.isBuiltinOverride) || (parsed.models === undefined && draft.isBuiltinOverride);
      if (Array.isArray(parsed.models)) {
        draft.isBuiltinOverride = false;
        draft.models = parsed.models;
      } else if (parsed.models === undefined && parsed.isBuiltinOverride) {
        draft.models = [];
      }
      if (parsed.headers && typeof parsed.headers === "object" && !Array.isArray(parsed.headers)) {
        draft.headers = parsed.headers;
        draft.headersText = formatHeadersInput(parsed.headers);
      } else if (parsed.headers === undefined) {
        draft.headers = {};
        draft.headersText = "";
      }
      if (parsed.compat && typeof parsed.compat === "object" && !Array.isArray(parsed.compat)) {
        draft.compat = parsed.compat;
        draft.compatJsonText.chatTemplateKwargs = parsed.compat.chatTemplateKwargs
          ? JSON.stringify(parsed.compat.chatTemplateKwargs, null, 2)
          : "";
      } else if (parsed.compat === undefined) {
        draft.compat = {};
        draft.compatJsonText.chatTemplateKwargs = "";
      }
      if (parsed.modelOverrides && typeof parsed.modelOverrides === "object" && !Array.isArray(parsed.modelOverrides)) {
        draft.modelOverrides = parsed.modelOverrides;
        draft.compatJsonText.modelOverrides = JSON.stringify(parsed.modelOverrides, null, 2);
      } else if (parsed.modelOverrides === undefined) {
        draft.modelOverrides = undefined;
        draft.compatJsonText.modelOverrides = "";
      }
      if (parsed.clearApiKey === true) {
        draft.clearApiKey = true;
        draft.apiKeyInput = "";
      } else if (typeof parsed.apiKey === "string" && parsed.apiKey !== "••••••") {
        draft.clearApiKey = false;
        draft.apiKeyInput = parsed.apiKey;
      }
      renderDetail();
      toast(t("ext.jsonApplied"));
    } catch (err) {
      errEl.style.display = "block";
      errEl.textContent = t("ext.invalidJson", { msg: (err && err.message) ? err.message : String(err) });
    }
  }

  async function copyRawJson() {
    const rawEl = document.getElementById("raw-json-editor");
    const text = rawEl ? rawEl.value : JSON.stringify(buildSaveDraft(true), null, 2);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else if (rawEl) {
      rawEl.select();
      document.execCommand("copy");
    }
    toast(t("ext.copied"));
  }

  // Delegated click handler
  document.addEventListener("click", function (ev) {
    const dialogEl = ev.target && ev.target.tagName === "DIALOG" ? ev.target : null;
    if (dialogEl) {
      if (dialogEl.id === "confirm-dialog") resolveConfirm(false);
      else dialogEl.close();
      return;
    }

    const el = ev.target && ev.target.closest ? ev.target.closest("[data-action]") : null;
    if (!el) return;
    const action = el.dataset.action;

    if (action === "open-preset") openPresetModal();
    else if (action === "open-import") openImportModal();
    else if (action === "open-backups") openBackupsModal();
    else if (action === "toggle-theme") toggleTheme();
    else if (action === "toggle-lang") runAction(el, toggleLanguage);
    else if (action === "close-modal") closeModal(el.dataset.modal);
    else if (action === "close-toast") document.getElementById("toast").style.display = "none";
    else if (action === "confirm-cancel") resolveConfirm(false);
    else if (action === "confirm-accept") resolveConfirm(true);
    else if (action === "set-filter") {
      statusFilter = el.dataset.filter || "all";
      document.querySelectorAll("[data-action='set-filter']").forEach(function (b) {
        b.classList.toggle("active", b.dataset.filter === statusFilter);
      });
      renderSidebar();
    }
    else if (action === "clear-sidebar-filter") {
      searchQuery = "";
      statusFilter = "all";
      document.getElementById("provider-search").value = "";
      document.querySelectorAll("[data-action='set-filter']").forEach(function (b) {
        b.classList.toggle("active", b.dataset.filter === "all");
      });
      renderSidebar();
    }
    else if (action === "select-provider") selectProvider(el.dataset.id);
    else if (action === "save-defaults") runAction(el, function () { return saveDefaults(false); });
    else if (action === "save-apply-defaults") runAction(el, function () { return saveDefaults(true); });
    else if (action === "switch-tab") {
      if (!el.disabled) {
        try { flushPendingJsonInputs(); } catch {}
        activeTab = el.dataset.tab || "conn";
        renderDetail();
      }
    }
    else if (action === "save-provider") runAction(el, saveCurrent);
    else if (action === "toggle-pause") runAction(el, togglePause);
    else if (action === "open-clone") openCloneModal();
    else if (action === "submit-clone") runAction(el, submitClone);
    else if (action === "delete-provider") runAction(el, deleteCurrent);
    else if (action === "clear-key") {
      if (!draft) return;
      draft.clearApiKey = true;
      draft.apiKeyInput = "";
      renderDetail();
    }
    else if (action === "disable-override") {
      if (!draft) return;
      draft.isBuiltinOverride = false;
      activeTab = "models";
      renderDetail();
    }
    else if (action === "discover-models") runAction(el, discoverModels);
    else if (action === "open-catalog") openCatalogModal();
    else if (action === "add-blank-model") {
      if (!draft) return;
      draft.models.push({ id: "", input: ["text"], contextWindow: 128000, maxTokens: 16384 });
      renderDetail();
    }
    else if (action === "toggle-model-adv") {
      const idx = Number(el.dataset.idx);
      if (expandedModels.has(idx)) expandedModels.delete(idx);
      else expandedModels.add(idx);
      renderDetail();
    }
    else if (action === "use-model") runAction(el, function () { return useModelByIdx(Number(el.dataset.idx)); });
    else if (action === "set-default-model") runAction(el, function () { return setDefaultModelByIdx(Number(el.dataset.idx)); });
    else if (action === "delete-model") {
      if (!draft) return;
      const idx = Number(el.dataset.idx);
      draft.models.splice(idx, 1);
      const nextExp = new Set();
      expandedModels.forEach(function (i) {
        if (i < idx) nextExp.add(i);
        else if (i > idx) nextExp.add(i - 1);
      });
      expandedModels = nextExp;
      renderDetail();
    }
    else if (action === "discover-all") {
      discoveredModels.forEach(function (d) { d._checked = true; });
      renderDetail();
    }
    else if (action === "discover-none") {
      discoveredModels.forEach(function (d) { d._checked = false; });
      renderDetail();
    }
    else if (action === "merge-discovered") mergeDiscovered();
    else if (action === "run-probe") runAction(el, runProbe);
    else if (action === "apply-probe-fix") runAction(el, applyProbeFix);
    else if (action === "copy-raw-json") runAction(el, copyRawJson);
    else if (action === "apply-raw-json") applyRawJsonToDraft();
    else if (action === "create-preset") runAction(el, function () { return createFromPreset(el.dataset.id); });
    else if (action === "parse-import") runAction(el, parseImport);
    else if (action === "commit-import") runAction(el, commitImport);
    else if (action === "preview-backup") runAction(el, function () { return previewBackup(el.dataset.id); });
    else if (action === "restore-backup") runAction(el, function () { return restoreBackup(el.dataset.id); });
    else if (action === "add-from-catalog") addFromCatalogByIdx(Number(el.dataset.idx));
  });

  // Delegated input handler
  document.addEventListener("input", function (ev) {
    const el = ev.target;
    if (!el) return;

    if (el.id === "def-provider") {
      updateDefaultsDatalists();
      return;
    }

    if (el.dataset && el.dataset.input === "provider-search") {
      searchQuery = el.value;
      renderSidebar();
      return;
    }
    if (el.dataset && el.dataset.input === "catalog-search") {
      scheduleCatalogSearch();
      return;
    }
    if (el.dataset && el.dataset.input === "clone-target") {
      validateCloneInput();
      return;
    }
    if (el.dataset && el.dataset.importIdIdx !== undefined && parsedImport) {
      const idx = Number(el.dataset.importIdIdx);
      if (parsedImport.providers && parsedImport.providers[idx]) {
        const val = el.value.trim();
        parsedImport.providers[idx].targetId = val;
        const existing = new Set(((state && state.snapshot && state.snapshot.providers) || []).map(function (x) { return x.id; }));
        const warnEl = document.querySelector('[data-import-collision="' + idx + '"]');
        if (warnEl) {
          warnEl.style.display = existing.has(val) ? "block" : "none";
          warnEl.textContent = t("ext.importCollision", { id: val });
        }
      }
      return;
    }
    if (el.dataset && el.dataset.importField && el.dataset.importIdx !== undefined && parsedImport) {
      const idx = Number(el.dataset.importIdx);
      const field = el.dataset.importField;
      if (parsedImport.providers && parsedImport.providers[idx]) {
        const cfg = parsedImport.providers[idx].config || (parsedImport.providers[idx].config = {});
        const val = el.value.trim();
        if (val) cfg[field] = val;
        else delete cfg[field];
      }
      return;
    }

    if (!draft) return;

    if (el.dataset && el.dataset.conn) {
      const field = el.dataset.conn;
      draft[field] = el.value;
      if (field === "apiKeyInput" && el.value.trim() !== "") {
        draft.clearApiKey = false;
      }
      if (field === "id") {
        const title = document.getElementById("detail-title");
        if (title) title.textContent = el.value;
      }
      updateDirtyUI();
      return;
    }

    if (el.dataset && el.dataset.modelField) {
      const idx = Number(el.dataset.idx);
      const field = el.dataset.modelField;
      if (draft.models[idx]) {
        const v = el.value;
        if (v === "" && (field === "name" || field === "api" || field === "baseUrl")) delete draft.models[idx][field];
        else draft.models[idx][field] = v;
        updateDirtyUI();
      }
      return;
    }

    if (el.dataset && el.dataset.modelNum) {
      const idx = Number(el.dataset.idx);
      const field = el.dataset.modelNum;
      if (draft.models[idx]) {
        const n = Number(el.value);
        if (Number.isFinite(n) && n > 0) draft.models[idx][field] = n;
        else delete draft.models[idx][field];
        updateDirtyUI();
      }
      return;
    }

    if (el.dataset && el.dataset.modelCost) {
      const idx = Number(el.dataset.idx);
      const field = el.dataset.modelCost;
      if (draft.models[idx]) {
        const raw = el.value.trim();
        if (!draft.models[idx].cost) draft.models[idx].cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
        if (raw === "") {
          draft.models[idx].cost[field] = 0;
        } else {
          const n = Number(raw);
          if (Number.isFinite(n)) draft.models[idx].cost[field] = n;
        }
        updateDirtyUI();
      }
      return;
    }

    if (el.dataset && el.dataset.modelHeaders !== undefined) {
      const idx = Number(el.dataset.modelHeaders);
      if (draft.models[idx]) {
        const parsed = parseHeadersInput(el.value);
        if (Object.keys(parsed.headers).length > 0) draft.models[idx].headers = parsed.headers;
        else delete draft.models[idx].headers;
        updateDirtyUI();
      }
      return;
    }

    if (el.dataset && el.dataset.input === "model-search") {
      modelSearchQuery = el.value;
      renderDetail();
      const inp = document.getElementById("model-search");
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      return;
    }

    if (el.dataset && el.dataset.input === "discover-filter") {
      discoverFilterQuery = el.value;
      renderDetail();
      const dInp = document.querySelector('[data-input="discover-filter"]');
      if (dInp) { dInp.focus(); dInp.setSelectionRange(dInp.value.length, dInp.value.length); }
      return;
    }

    if (el.dataset && el.dataset.compatNum) {
      const key = el.dataset.compatNum;
      const raw = el.value.trim();
      if (raw === "") delete draft.compat[key];
      else {
        const n = Number(raw);
        if (Number.isFinite(n)) draft.compat[key] = n;
      }
      updateDirtyUI();
      return;
    }

    if (el.dataset && el.dataset.compatJson) {
      const key = el.dataset.compatJson;
      draft.compatJsonText[key] = el.value;
      return;
    }

    if (el.dataset && el.dataset.draftJson) {
      const key = el.dataset.draftJson;
      draft.compatJsonText[key] = el.value;
      return;
    }

    if (el.dataset && el.dataset.input === "headers-text") {
      draft.headersText = el.value;
      const parsed = parseHeadersInput(el.value);
      draft.headers = parsed.headers;
      draft.headerMalformed = parsed.malformed;
      const warnBox = document.getElementById("headers-warn-box");
      if (warnBox) {
        warnBox.innerHTML = parsed.malformed.length > 0
          ? '<div class="alert warn" style="margin-top:8px;">' + esc(t("ext.headersMalformed", { lines: parsed.malformed.join(", ") })) + '</div>'
          : "";
      }
      updateDirtyUI();
    }
  });

  // Delegated change handler (checkboxes & selects)
  document.addEventListener("change", function (ev) {
    const el = ev.target;
    if (!el || !draft) return;

    if (el.dataset && el.dataset.connCheck) {
      const field = el.dataset.connCheck;
      if (field === "isBuiltinOverride") {
        const want = Boolean(el.checked);
        if (want && draft.models.length > 0) {
          confirmModal({
            title: t("tui.field.override"),
            message: t("tui.confirm.toggleOverride", { id: draft.id, count: draft.models.length }),
            danger: true
          }).then(function (ok) {
            if (ok) {
              draft.isBuiltinOverride = true;
              draft.models = [];
              if (activeTab === "models") activeTab = "conn";
              renderDetail();
            } else {
              el.checked = false;
            }
          });
          return;
        }
        draft.isBuiltinOverride = want;
        if (want && activeTab === "models") activeTab = "conn";
        renderDetail();
        return;
      }
      draft[field] = Boolean(el.checked);
      updateDirtyUI();
      return;
    }

    if (el.dataset && el.dataset.modelCheck) {
      const idx = Number(el.dataset.idx);
      const field = el.dataset.modelCheck;
      if (draft.models[idx]) {
        if (field === "reasoning") draft.models[idx].reasoning = Boolean(el.checked);
        else if (field === "vision") draft.models[idx].input = el.checked ? ["text", "image"] : ["text"];
        updateDirtyUI();
      }
      return;
    }

    if (el.dataset && el.dataset.discoverIdx !== undefined) {
      const idx = Number(el.dataset.discoverIdx);
      if (discoveredModels[idx]) discoveredModels[idx]._checked = Boolean(el.checked);
      return;
    }

    if (el.dataset && el.dataset.compatKey) {
      const key = el.dataset.compatKey;
      const kind = el.dataset.compatKind;
      const val = el.value;
      if (val === "") delete draft.compat[key];
      else if (kind === "boolean") draft.compat[key] = val === "true";
      else draft.compat[key] = val;
      updateDirtyUI();
    }
  });

  // Blur validation for JSON textareas (updates inline error without wiping DOM)
  document.addEventListener("focusout", function (ev) {
    commitJsonTextarea(ev.target);
  });

  // Keyboard shortcuts & dialog cleanup
  document.addEventListener("keydown", function (ev) {
    const mod = ev.metaKey || ev.ctrlKey;
    if (mod && ev.key.toLowerCase() === "s") {
      ev.preventDefault();
      if (draft) {
        const btn = document.getElementById("btn-save-provider");
        runAction(btn, saveCurrent);
      }
      return;
    }
    if (mod && ev.key.toLowerCase() === "k") {
      ev.preventDefault();
      const search = document.getElementById("provider-search");
      if (search) { search.focus(); search.select(); }
    }
  });

  document.getElementById("confirm-dialog").addEventListener("cancel", function (ev) {
    ev.preventDefault();
    resolveConfirm(false);
  });

  window.addEventListener("beforeunload", function (ev) {
    if (isDirty()) {
      ev.preventDefault();
      ev.returnValue = "";
    }
  });

  initTheme();
  updateStaticTexts();
  loadState().catch(function (err) {
    toast((err && err.message) ? err.message : String(err), true);
  });
})();
</script>
</body>
</html>`;
}

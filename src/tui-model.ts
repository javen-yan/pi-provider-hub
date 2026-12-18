import { getActiveLang, t } from "./i18n.ts";
import type {
	CompatConfig,
	FieldSource,
	Lang,
	ModelConfigJson,
	ProbeReport,
	ProviderViewItem,
	SecretKind,
} from "./types.ts";

export interface CompatFieldMeta {
	key: keyof CompatConfig;
	label: string;
	kind: "boolean" | "enum";
	options?: string[];
	description: string;
}

export function getCompatFieldsMeta(lang: Lang = getActiveLang()): CompatFieldMeta[] {
	return [
		{
			key: "thinkingFormat",
			label: t("compat.thinkingFormat.label", undefined, lang),
			kind: "enum",
			options: [
				"",
				"openai",
				"deepseek",
				"zai",
				"qwen",
				"qwen-chat-template",
				"chat-template",
				"openrouter",
				"together",
				"baseten",
				"string-thinking",
			],
			description: t("compat.thinkingFormat.desc", undefined, lang),
		},
		{
			key: "maxTokensField",
			label: t("compat.maxTokensField.label", undefined, lang),
			kind: "enum",
			options: ["", "max_tokens", "max_completion_tokens"],
			description: t("compat.maxTokensField.desc", undefined, lang),
		},
		{
			key: "thinkingTokenBudgetField",
			label: t("compat.thinkingTokenBudgetField.label", undefined, lang),
			kind: "enum",
			options: ["", "thinking_token_budget", "thinking_budget", "thinking_budget_tokens"],
			description: t("compat.thinkingTokenBudgetField.desc", undefined, lang),
		},
		{
			key: "supportsStore",
			label: t("compat.supportsStore.label", undefined, lang),
			kind: "boolean",
			description: t("compat.supportsStore.desc", undefined, lang),
		},
		{
			key: "supportsDeveloperRole",
			label: t("compat.supportsDeveloperRole.label", undefined, lang),
			kind: "boolean",
			description: t("compat.supportsDeveloperRole.desc", undefined, lang),
		},
		{
			key: "supportsUsageInStreaming",
			label: t("compat.supportsUsageInStreaming.label", undefined, lang),
			kind: "boolean",
			description: t("compat.supportsUsageInStreaming.desc", undefined, lang),
		},
		{
			key: "requiresReasoningContentOnAssistantMessages",
			label: t("compat.requiresReasoningContentOnAssistantMessages.label", undefined, lang),
			kind: "boolean",
			description: t("compat.requiresReasoningContentOnAssistantMessages.desc", undefined, lang),
		},
		{
			key: "requiresThinkingAsText",
			label: t("compat.requiresThinkingAsText.label", undefined, lang),
			kind: "boolean",
			description: t("compat.requiresThinkingAsText.desc", undefined, lang),
		},
		{
			key: "supportsStrictMode",
			label: t("compat.supportsStrictMode.label", undefined, lang),
			kind: "boolean",
			description: t("compat.supportsStrictMode.desc", undefined, lang),
		},
		{
			key: "zaiToolStream",
			label: t("compat.zaiToolStream.label", undefined, lang),
			kind: "boolean",
			description: t("compat.zaiToolStream.desc", undefined, lang),
		},
	];
}

export const COMPAT_FIELDS_META: CompatFieldMeta[] = getCompatFieldsMeta("zh");

/**
 * Formats token windows cleanly across both binary (131072 -> 128K, 1048576 -> 1M)
 * and decimal (128000 -> 128K, 200000 -> 200K, 1000000 -> 1M) conventions.
 */
export function formatTokenCount(n?: number): string {
	if (!n || n <= 0) return "—";
	if (n >= 1_000_000) {
		if (n === 1_048_576 || n === 1_000_000) return "1M";
		const m = n % 1048576 === 0 ? n / 1048576 : Number((n / 1_000_000).toFixed(1));
		return `${m}M`;
	}
	if (n >= 1000) {
		if (n % 1000 === 0) return `${n / 1000}K`;
		if (n % 1024 === 0) return `${n / 1024}K`;
		const k = Math.round(n / 1000);
		return `${k}K`;
	}
	return String(n);
}

/**
 * Parses user token inputs like "128000", "128k", "256K", "1m", "1.5M".
 * Rejects trailing garbage like "128abc" instead of truncating with parseInt.
 */
export function parseTokenInput(raw: string): number | undefined {
	const s = raw.trim().toLowerCase();
	if (!s) return undefined;
	const match = s.match(/^(\d+(?:\.\d+)?)\s*([km])?$/);
	if (!match) return undefined;
	const num = Number.parseFloat(match[1]);
	if (!Number.isFinite(num) || num <= 0) return undefined;
	const unit = match[2];
	if (unit === "m") return Math.round(num * 1_000_000);
	if (unit === "k") return Math.round(num * 1000);
	return Math.round(num);
}

export function formatModelBadges(m: ModelConfigJson): string {
	const tags: string[] = [];
	if (m.reasoning) tags.push("R");
	if (m.input?.includes("image")) tags.push("V");
	return tags.length > 0 ? `[${tags.join(" ")}]` : "[T]";
}

export function formatAuthBadge(kind: SecretKind, hasKey: boolean, lang: Lang = getActiveLang()): string {
	if (!hasKey) return t("probe.badge.noKey", undefined, lang);
	if (kind === "env") return "$ENV";
	if (kind === "command") return "!CMD";
	return "key";
}

export function formatProvenanceBadge(source?: FieldSource): string {
	switch (source) {
		case "remote":
			return "RMT";
		case "catalog":
			return "CAT";
		case "inferred":
			return "INF";
		case "manual":
			return "MAN";
		default:
			return "";
	}
}

export function formatProbeSummary(report?: ProbeReport, lang: Lang = getActiveLang()): string {
	if (!report) return t("probe.summary.untested", undefined, lang);
	if (report.ok) {
		const ms = report.latencyMs !== undefined ? ` ${report.latencyMs}ms` : "";
		return `${t("probe.summary.ok", undefined, lang)}${ms}`;
	}
	return t("probe.summary.fail", undefined, lang);
}

export function formatProviderLineLabel(
	item: ProviderViewItem,
	isDefaultProvider: boolean,
	lang: Lang = getActiveLang(),
): string {
	const count = item.isBuiltinOverride
		? t("probe.badge.override", undefined, lang)
		: `${item.config.models?.length ?? 0}m`;
	const auth = formatAuthBadge(item.config.apiKeyKind, item.config.hasApiKey, lang);
	const defTag = isDefaultProvider ? " ★" : "";
	const pauseTag = item.enabled ? "" : ` [${t("probe.badge.paused", undefined, lang)}]`;
	return `${item.id}${defTag}${pauseTag} (${count} · ${auth})`;
}

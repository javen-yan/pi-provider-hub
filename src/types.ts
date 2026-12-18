export type Lang = "zh" | "en";

export type ApiProtocol =
	| "openai-completions"
	| "openai-responses"
	| "anthropic-messages"
	| "google-generative-ai"
	| "azure-openai-responses"
	| string;

export type ThinkingLevelKey = "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

export type ThinkingLevelMap = Partial<Record<ThinkingLevelKey, string | null>>;

export interface CostTier {
	inputTokensAbove: number;
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
}

export interface CostConfig {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
	imageOutput?: number;
	tiers?: CostTier[];
}

export interface CompatConfig {
	supportsStore?: boolean;
	supportsDeveloperRole?: boolean;
	supportsReasoningEffort?: boolean;
	supportsUsageInStreaming?: boolean;
	supportsFinishReason?: boolean;
	maxTokensField?: "max_completion_tokens" | "max_tokens";
	requiresToolResultName?: boolean;
	requiresAssistantAfterToolResult?: boolean;
	requiresNonNullAssistantContent?: boolean;
	requiresToolsWithToolHistory?: boolean;
	requiresThinkingAsText?: boolean;
	requiresReasoningContentOnAssistantMessages?: boolean;
	thinkingFormat?:
		| "openai"
		| "openrouter"
		| "deepseek"
		| "ant-ling"
		| "together"
		| "baseten"
		| "zai"
		| "qwen"
		| "qwen-chat-template"
		| "chat-template"
		| "string-thinking";
	chatTemplateKwargs?: Record<string, unknown>;
	chatTemplateArgs?: Record<string, unknown>;
	thinkingTokenBudgetField?: "thinking_token_budget" | "thinking_budget" | "thinking_budget_tokens";
	supportsThinkingTokenBudget?: boolean;
	supportsStrictMode?: boolean;
	supportsMidConvoSystemMessages?: boolean;
	supportsLongCacheRetention?: boolean;
	promptCacheKeyMode?: "auto" | "enabled" | "disabled";
	cacheControlFormat?: "anthropic";
	supportsTemperature?: boolean;
	supportsMaxOutputTokens?: boolean;
	supportsEagerToolInputStreaming?: boolean;
	supportsCacheControlOnTools?: boolean;
	forceAdaptiveThinking?: boolean;
	allowEmptySignature?: boolean;
	vllmPriority?: number;
	[k: string]: unknown;
}

export interface ModelConfigJson {
	id: string;
	name?: string;
	api?: ApiProtocol;
	baseUrl?: string;
	reasoning?: boolean;
	thinkingLevelMap?: ThinkingLevelMap;
	input?: ("text" | "image")[];
	inputLimits?: Record<string, unknown>;
	cost?: CostConfig;
	promptCache?: { short?: number; long?: number };
	contextWindow?: number;
	maxTokens?: number;
	samplingParams?: Record<string, unknown>;
	samplingParamsByThinkingLevel?: Record<string, Record<string, unknown>>;
	headers?: Record<string, string>;
	compat?: CompatConfig;
	[k: string]: unknown;
}

export interface ModelOverrideJson {
	name?: string;
	reasoning?: boolean;
	thinkingLevelMap?: ThinkingLevelMap;
	input?: ("text" | "image")[];
	inputLimits?: Record<string, unknown>;
	cost?: Partial<CostConfig>;
	promptCache?: { short?: number; long?: number };
	contextWindow?: number;
	maxTokens?: number;
	samplingParams?: Record<string, unknown>;
	samplingParamsByThinkingLevel?: Record<string, Record<string, unknown>>;
	headers?: Record<string, string>;
	compat?: CompatConfig;
	[k: string]: unknown;
}

export interface ProviderConfigJson {
	name?: string;
	baseUrl?: string;
	apiKey?: string;
	api?: ApiProtocol;
	oauth?: "radius" | string;
	headers?: Record<string, string>;
	compat?: CompatConfig;
	authHeader?: boolean;
	models?: ModelConfigJson[];
	modelOverrides?: Record<string, ModelOverrideJson>;
	[k: string]: unknown;
}

export interface ModelsJsonFile {
	$schema?: string;
	providers?: Record<string, ProviderConfigJson>;
	[k: string]: unknown;
}

export interface DefaultSettings {
	defaultProvider?: string;
	defaultModel?: string;
	defaultThinkingLevel?: ThinkingLevelKey | string;
}

export type SecretKind = "empty" | "env" | "command" | "literal";

export interface SecretClassification {
	kind: SecretKind;
	display: string;
	hasValue: boolean;
}

export interface ResolvedValueResult {
	ok: boolean;
	value: string;
	kind: SecretKind;
	error?: string;
}

export type FieldSource = "remote" | "catalog" | "inferred" | "manual";

export interface ModelFieldSources {
	name?: FieldSource;
	reasoning?: FieldSource;
	input?: FieldSource;
	contextWindow?: FieldSource;
	maxTokens?: FieldSource;
	cost?: FieldSource;
	thinkingLevelMap?: FieldSource;
}

export interface CatalogEntry {
	id: string;
	provider: string;
	name?: string;
	api?: string;
	reasoning?: boolean;
	input?: ("text" | "image")[];
	contextWindow?: number;
	maxTokens?: number;
	cost?: CostConfig;
	thinkingLevelMap?: ThinkingLevelMap;
	promptCache?: { short?: number; long?: number };
	compat?: CompatConfig;
	source: "live" | "store";
}

export interface EnrichedModelResult {
	model: ModelConfigJson;
	sources: ModelFieldSources;
	matchedCatalog?: { provider: string; id: string; score: number };
	suggestedCompat?: CompatConfig;
}

export interface ProviderPreset {
	id: string;
	label: string;
	description: string;
	defaultProviderId: string;
	api: ApiProtocol;
	defaultBaseUrl: string;
	defaultApiKey: string;
	compat?: CompatConfig;
	isBuiltinOverride?: boolean;
	sampleModels?: ModelConfigJson[];
	hints: string[];
}

export interface SmartImportProviderEntry {
	id: string;
	config: ProviderConfigJson;
	enrichedModels: EnrichedModelResult[];
}

export interface SmartImportResult {
	ok: boolean;
	format: "curl" | "json" | "env" | "text" | "unknown";
	providers: SmartImportProviderEntry[];
	warnings: string[];
	error?: string;
}

export type ProbeStepStatus = "pass" | "warn" | "fail" | "skip";

export interface ProbeStep {
	id: "auth" | "models" | "chat" | "developer" | "tools";
	label: string;
	status: ProbeStepStatus;
	detail: string;
	detailKey?: string;
	detailParams?: Record<string, string | number>;
	durationMs?: number;
}

export interface ProbeReport {
	ok: boolean;
	providerId?: string;
	modelId?: string;
	endpointUsed?: string;
	latencyMs?: number;
	steps: ProbeStep[];
	sampleReply?: string;
	detectedReasoning?: boolean;
	detectedUsage?: boolean;
	suggestedCompat?: CompatConfig;
	suggestedModelPatch?: Partial<ModelConfigJson>;
	timestamp: number;
}

export interface DiscoverResult {
	ok: boolean;
	models: EnrichedModelResult[];
	attempts: string[];
	endpointUnsupported?: boolean;
	error?: string;
}

export interface DisabledProviderEntry {
	id: string;
	config: ProviderConfigJson;
	disabledAt: number;
}

export interface ProvidersStateFile {
	lang?: Lang;
	disabledProviders: Record<string, DisabledProviderEntry>;
	lastProbes: Record<string, ProbeReport>;
}

export interface BackupInfo {
	filename: string;
	createdAt: string;
	sizeBytes: number;
	providerCount: number;
	providerIds?: string[];
}

export interface MaskedModelConfig extends ModelConfigJson {
	headerKinds?: Record<string, SecretKind>;
}

export interface MaskedProviderConfig extends Omit<ProviderConfigJson, "apiKey" | "headers" | "models"> {
	apiKey?: string;
	apiKeyKind: SecretKind;
	hasApiKey: boolean;
	headers?: Record<string, string>;
	headerKinds?: Record<string, SecretKind>;
	models?: MaskedModelConfig[];
}

export interface ProviderViewItem {
	id: string;
	enabled: boolean;
	isBuiltinOverride: boolean;
	config: MaskedProviderConfig;
	lastProbe?: ProbeReport;
	disabledAt?: number;
}

export interface ProviderDraftInput extends Omit<ProviderConfigJson, "models"> {
	clearApiKey?: boolean;
	isBuiltinOverride?: boolean;
	models?: ModelConfigJson[];
}

export interface ServiceMutationResult {
	ok: boolean;
	id?: string;
	registryError?: string;
	backup?: string;
	warning?: string;
}

export interface ServiceSnapshot {
	lang: Lang;
	configDir: string;
	modelsPath: string;
	settingsPath: string;
	providers: ProviderViewItem[];
	defaults: DefaultSettings;
	currentModel?: { provider: string; id: string; name?: string };
	canApplyToSession?: boolean;
	isStreaming?: boolean;
	registryError?: string;
	presets: ProviderPreset[];
	backups: BackupInfo[];
	catalogSize: number;
	builtinProviders: string[];
}

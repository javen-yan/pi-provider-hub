import assert from "node:assert/strict";
import test from "node:test";
import { getLocalizedPresets, normalizeBaseUrl, parseSmartImport } from "../src/presets.ts";
import { buildModelsUrls, deepProbeProvider, discoverRemoteModels, formatFetchError } from "../src/probe.ts";
import type { CatalogEntry } from "../src/types.ts";

const SAMPLE_CATALOG: CatalogEntry[] = [
	{
		id: "deepseek-v4-pro",
		provider: "deepseek",
		name: "DeepSeek V4 Pro",
		reasoning: true,
		input: ["text"],
		contextWindow: 1000000,
		maxTokens: 384000,
		source: "store",
	},
];

test("localized presets include ZH/EN descriptions and normalizeBaseUrl strips endpoint suffixes", () => {
	const zhPresets = getLocalizedPresets("zh");
	const enPresets = getLocalizedPresets("en");
	assert.ok(zhPresets.length >= 9);
	assert.equal(enPresets.length, zhPresets.length);
	assert.notEqual(zhPresets[0].label, enPresets[0].label);
	assert.ok(enPresets.some((p) => p.id === "builtin-override" && p.isBuiltinOverride));

	assert.deepEqual(normalizeBaseUrl("https://api.example.com/v1/chat/completions"), {
		baseUrl: "https://api.example.com/v1",
		detectedApi: "openai-completions",
	});
	assert.deepEqual(normalizeBaseUrl("https://proxy.example.com/v1/messages/"), {
		baseUrl: "https://proxy.example.com/v1",
		detectedApi: "anthropic-messages",
	});
});

test("parseSmartImport handles cURL flags, round-trip JSON, Python SDK snippets, and rejects unrelated JSON", () => {
	const curlText = `# dev gateway
curl -X POST https://gateway.example.com/v1/messages \\
  --proxy http://127.0.0.1:7890 \\
  -H"Authorization: Bearer $GATEWAY_KEY" \\
  --header="X-Tenant: team-ai" \\
  -d '{"model": "deepseek-v4-pro", "messages": [{"role": "user", "content": "hi"}]}'`;
	const curlRes = parseSmartImport(curlText, SAMPLE_CATALOG, "en");
	assert.equal(curlRes.ok, true);
	assert.equal(curlRes.format, "curl");
	assert.equal(curlRes.providers[0].config.baseUrl, "https://gateway.example.com/v1");
	assert.equal(curlRes.providers[0].config.api, "anthropic-messages");
	assert.equal(curlRes.providers[0].config.authHeader, true);
	assert.equal(curlRes.providers[0].config.apiKey, "$GATEWAY_KEY");
	assert.equal(curlRes.providers[0].config.headers?.["X-Tenant"], "team-ai");
	assert.equal(curlRes.providers[0].enrichedModels[0].model.contextWindow, 1000000);

	// Round-trip JSON preserves cost, compat, thinkingLevelMap, and modelOverrides
	const jsonRes = parseSmartImport(
		JSON.stringify({
			providers: {
				corp: {
					baseUrl: "https://gw.corp.internal/v1",
					apiKey: "!pass corp/key",
					modelOverrides: { "claude-sonnet-4": { maxTokens: 32000 } },
					models: [
						{
							id: "deepseek-v4-pro",
							cost: { input: 1, output: 3, cacheRead: 0.1, cacheWrite: 0 },
							thinkingLevelMap: { high: "high", max: "max" },
							compat: { thinkingFormat: "deepseek" },
						},
					],
				},
			},
		}),
		SAMPLE_CATALOG,
		"en",
	);
	assert.equal(jsonRes.ok, true);
	assert.deepEqual(jsonRes.providers[0].config.modelOverrides, { "claude-sonnet-4": { maxTokens: 32000 } });
	assert.deepEqual(jsonRes.providers[0].config.models?.[0].cost, { input: 1, output: 3, cacheRead: 0.1, cacheWrite: 0 });
	assert.deepEqual(jsonRes.providers[0].config.models?.[0].thinkingLevelMap, { high: "high", max: "max" });
	assert.deepEqual(jsonRes.providers[0].config.models?.[0].compat, { thinkingFormat: "deepseek" });

	// Unrelated JSON must fail
	const badJson = parseSmartImport('{"foo":"bar"}', SAMPLE_CATALOG, "en");
	assert.equal(badJson.ok, false);

	// Python SDK snippet
	const sdkRes = parseSmartImport(
		`client = OpenAI(
  base_url="https://api.sdk.internal/v1",
  api_key="sk-sdk-12345678",
)
resp = client.chat.completions.create(model="qwen3-32b")`,
		SAMPLE_CATALOG,
		"en",
	);
	assert.equal(sdkRes.ok, true);
	assert.equal(sdkRes.providers[0].config.baseUrl, "https://api.sdk.internal/v1");
	assert.equal(sdkRes.providers[0].config.apiKey, "sk-sdk-12345678");
	assert.equal(sdkRes.providers[0].config.models?.[0].id, "qwen3-32b");
});

test("buildModelsUrls puts /api/tags first for Ollama and avoids duplicate /v1", () => {
	assert.deepEqual(buildModelsUrls("https://ark.cn-beijing.volces.com/api/plan/v3"), [
		"https://ark.cn-beijing.volces.com/api/plan/v3/models",
	]);
	assert.deepEqual(buildModelsUrls("http://127.0.0.1:11434/v1"), [
		"http://127.0.0.1:11434/api/tags",
		"http://127.0.0.1:11434/v1/models",
		"http://127.0.0.1:11434/models",
	]);
});

test("discoverRemoteModels runs Ollama /api/tags + /api/show including Modelfile num_ctx", async () => {
	const seenAuth: string[] = [];
	const mockFetch: typeof fetch = async (input, init) => {
		const url = String(input);
		const headers = (init?.headers || {}) as Record<string, string>;
		if (headers.Authorization) seenAuth.push(headers.Authorization);

		if (url === "http://127.0.0.1:11434/api/tags") {
			return new Response(JSON.stringify({ models: [{ name: "qwen3:32b" }] }), { status: 200 });
		}
		if (url === "http://127.0.0.1:11434/api/show") {
			return new Response(
				JSON.stringify({
					capabilities: ["completion", "thinking", "tools"],
					parameters: "temperature 0.7\nnum_ctx 32768\n",
					model_info: { "qwen3.context_length": 131072 },
				}),
				{ status: 200 },
			);
		}
		return new Response("unexpected", { status: 500 });
	};

	const res = await discoverRemoteModels(
		{
			baseUrl: "http://127.0.0.1:11434/v1",
			api: "openai-completions",
			apiKey: "$OLLAMA_KEY",
		},
		SAMPLE_CATALOG,
		mockFetch,
		{ env: { OLLAMA_KEY: "ollama-token" } },
	);
	assert.equal(res.ok, true);
	assert.equal(seenAuth[0], "Bearer ollama-token");
	assert.equal(res.models[0].model.id, "qwen3:32b");
	assert.equal(res.models[0].model.reasoning, true);
	// Explicit Modelfile num_ctx takes precedence over model_info max context_length
	assert.equal(res.models[0].model.contextWindow, 32768);
});

test("deepProbeProvider rejects HTTP 200 SSO HTML walls & JSON error envelopes, probes developer role, and infers model-specific compat", async () => {
	// 1. HTTP 200 HTML wall must FAIL
	const htmlProbe = await deepProbeProvider(
		{ baseUrl: "https://sso.corp.internal/v1", api: "openai-completions", apiKey: "k" },
		{ modelId: "qwen3-32b" },
		async (input) => {
			if (String(input).endsWith("/models")) return new Response("not found", { status: 404 });
			return new Response("<!doctype html><html><body>Login</body></html>", {
				status: 200,
				headers: { "content-type": "text/html" },
			});
		},
	);
	assert.equal(htmlProbe.ok, false);
	assert.equal(htmlProbe.steps.find((s) => s.id === "chat")?.detailKey, "probe.err.htmlWall");

	// 2. HTTP 200 JSON error wrapper must FAIL
	const errWrapProbe = await deepProbeProvider(
		{ baseUrl: "https://gw.corp.internal/v1", api: "openai-completions", apiKey: "k" },
		{ modelId: "qwen3-32b" },
		async (input) => {
			if (String(input).endsWith("/models")) return new Response("not found", { status: 404 });
			return new Response(JSON.stringify({ error: { message: "quota exceeded" } }), {
				status: 200,
				headers: { "content-type": "application/json" },
			});
		},
	);
	assert.equal(errWrapProbe.ok, false);
	assert.equal(errWrapProbe.steps.find((s) => s.id === "chat")?.detailKey, "probe.err.jsonError200");

	// 3. Real stream + compat retries + developer role rejection + qwen thinkingFormat inference + tool calls
	let chatCalls = 0;
	const mockFetch: typeof fetch = async (input, init) => {
		const url = String(input);
		const bodyText = typeof init?.body === "string" ? init.body : "";
		if (url.endsWith("/models")) return new Response("Not Found", { status: 404 });
		if (url.endsWith("/chat/completions")) {
			const payload = JSON.parse(bodyText);
			if (payload.messages?.[0]?.role === "developer") {
				return new Response("role 'developer' is not supported", { status: 400 });
			}
			if (payload.tools) {
				return new Response(
					JSON.stringify({
						choices: [
							{
								message: {
									tool_calls: [{ id: "tc1", type: "function", function: { name: "get_status", arguments: "{}" } }],
								},
							},
						],
					}),
					{ status: 200, headers: { "content-type": "application/json" } },
				);
			}
			chatCalls += 1;
			if ("max_tokens" in payload) {
				return new Response("Unsupported parameter: 'max_tokens'. Use 'max_completion_tokens'.", { status: 400 });
			}
			if (payload.stream_options) {
				return new Response("Unknown parameter: 'stream_options'", { status: 400 });
			}
			const sse = [
				'data: {"choices":[{"delta":{"reasoning_content":"thinking..."}}]}',
				'data: {"choices":[{"delta":{"content":"OK"}}]}',
				"data: [DONE]",
			].join("\n");
			return new Response(sse, { status: 200, headers: { "content-type": "text/event-stream" } });
		}
		return new Response("bad", { status: 500 });
	};

	const report = await deepProbeProvider(
		{
			providerId: "strict-proxy",
			baseUrl: "https://proxy.example.com/v1",
			api: "openai-completions",
			apiKey: "sk-test",
		},
		{ modelId: "qwen3-32b", testTools: true },
		mockFetch,
	);

	assert.equal(report.ok, true);
	assert.equal(chatCalls, 3);
	assert.equal(report.sampleReply, "OK");
	assert.equal(report.detectedReasoning, true);
	assert.equal(report.suggestedCompat?.maxTokensField, "max_completion_tokens");
	assert.equal(report.suggestedCompat?.supportsUsageInStreaming, false);
	assert.equal(report.suggestedCompat?.supportsDeveloperRole, false);
	assert.equal(report.suggestedCompat?.thinkingFormat, "qwen");
	assert.equal(report.suggestedModelPatch?.reasoning, true);
	assert.equal(report.steps.find((s) => s.id === "developer")?.status, "warn");
	assert.equal(report.steps.find((s) => s.id === "tools")?.status, "pass");
	// Chat step preserves full detail (reasoning + reply + compat hints) without being masked by probe.chat.ok
	const chatStep = report.steps.find((s) => s.id === "chat");
	assert.equal(chatStep?.detailKey, undefined);
	assert.match(chatStep?.detail || "", /OK/);

	// Auth failure preserves specific missing env var name without generic detailKey override
	const missingEnvProbe = await deepProbeProvider(
		{ baseUrl: "https://gw.corp.internal/v1", api: "openai-completions", apiKey: "$UNSET_TEST_KEY" },
		{ modelId: "qwen3-32b" },
		mockFetch,
	);
	assert.equal(missingEnvProbe.ok, false);
	const authStep = missingEnvProbe.steps.find((s) => s.id === "auth");
	assert.equal(authStep?.detailKey, undefined);
	assert.match(authStep?.detail || "", /UNSET_TEST_KEY/);

	// Re-probing after fixes have already been applied must NOT re-suggest reasoning or compat
	const reProbe = await deepProbeProvider(
		{
			providerId: "custom-gw",
			storedProvider: {
				baseUrl: "https://gateway.example.com/v1",
				api: "openai-completions",
				apiKey: "sk-test",
				compat: {
					thinkingFormat: "zai",
					supportsDeveloperRole: true,
					maxTokensField: "max_tokens",
					supportsUsageInStreaming: true,
				},
				models: [{ id: "glm-5.3", reasoning: true }],
			},
		},
		{ modelId: "glm-5.3", testTools: true },
		async (input, init) => {
			const url = String(input);
			if (url.endsWith("/models")) {
				return new Response(JSON.stringify({ data: [{ id: "glm-5.3" }] }), {
					status: 200,
					headers: { "content-type": "application/json" },
				});
			}
			const payload = JSON.parse(String(init?.body || "{}"));
			if (payload.tools) {
				return new Response(
					JSON.stringify({
						choices: [{ message: { tool_calls: [{ id: "tc1", type: "function", function: { name: "get_status", arguments: "{}" } }] } }],
					}),
					{ status: 200, headers: { "content-type": "application/json" } },
				);
			}
			return new Response(
				'data: {"choices":[{"delta":{"reasoning_content":"think"}}]}\ndata: {"choices":[{"delta":{"content":"OK"}}]}\ndata: [DONE]\n',
				{ status: 200, headers: { "content-type": "text/event-stream" } },
			);
		},
	);
	assert.equal(reProbe.ok, true);
	assert.equal(reProbe.suggestedModelPatch, undefined);
	assert.equal(reProbe.suggestedCompat, undefined);

	// 4. formatFetchError unwraps err.cause
	const wrapped = new TypeError("fetch failed", {
		cause: Object.assign(new Error("self-signed certificate"), { code: "DEPTH_ZERO_SELF_SIGNED_CERT" }),
	});
	assert.match(formatFetchError(wrapped), /DEPTH_ZERO_SELF_SIGNED_CERT/);
});

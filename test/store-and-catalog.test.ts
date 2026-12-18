import assert from "node:assert/strict";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
	enrichModelMetadata,
	extractRemoteModelFields,
	loadCatalogEntries,
	matchCatalogEntry,
	normalizeModelKey,
	searchCatalog,
} from "../src/catalog.ts";
import { ProviderService } from "../src/service.ts";
import {
	MASK,
	MODELS_SCHEMA_URL,
	MalformedJsonError,
	classifySecret,
	configPaths,
	maskProviderForClient,
	mergeProviderDraft,
	readModelsFile,
	resolveConfigValue,
} from "../src/store.ts";

function makeTempDir(): string {
	return mkdtempSync(join(tmpdir(), "pi-hub-store-"));
}

test("classifySecret preserves $UPPER_ENV / ${env} / !cmd while masking literal passwords with $", () => {
	assert.deepEqual(classifySecret(""), { kind: "empty", display: "", hasValue: false });
	assert.deepEqual(classifySecret("$MY_API_KEY"), {
		kind: "env",
		display: "$MY_API_KEY",
		hasValue: true,
	});
	assert.deepEqual(classifySecret("${my_lower_key}"), {
		kind: "env",
		display: "${my_lower_key}",
		hasValue: true,
	});
	assert.deepEqual(classifySecret("!security find-generic-password -w"), {
		kind: "command",
		display: "!security find-generic-password -w",
		hasValue: true,
	});
	// Literal secrets (even containing lowercase $abc) must stay masked!
	assert.deepEqual(classifySecret("sk-secret-123456"), {
		kind: "literal",
		display: MASK,
		hasValue: true,
	});
	assert.deepEqual(classifySecret("abc$def"), {
		kind: "literal",
		display: MASK,
		hasValue: true,
	});
});

test("resolveConfigValue resolves env vars, commands, and literal escapes", () => {
	const envRes = resolveConfigValue("Bearer $TOKEN_A/${token_b}", {
		TOKEN_A: "abc",
		token_b: "xyz",
	});
	assert.equal(envRes.ok, true);
	assert.equal(envRes.value, "Bearer abc/xyz");
	assert.equal(envRes.kind, "env");

	const literalDollar = resolveConfigValue("p@ss$word", {});
	assert.equal(literalDollar.ok, true);
	assert.equal(literalDollar.value, "p@ss$word");
	assert.equal(literalDollar.kind, "literal");

	const missing = resolveConfigValue("$MISSING_KEY", {});
	assert.equal(missing.ok, false);
	assert.match(missing.error || "", /MISSING_KEY/);

	const esc = resolveConfigValue("$$LITERAL", {});
	assert.equal(esc.ok, true);
	assert.equal(esc.value, "$LITERAL");
	assert.equal(esc.kind, "literal");

	const bangEsc = resolveConfigValue("$!not-a-cmd", {});
	assert.equal(bangEsc.ok, true);
	assert.equal(bangEsc.value, "!not-a-cmd");

	const cmdRes = resolveConfigValue("!printf 'hello-secret'");
	assert.equal(cmdRes.ok, true);
	assert.equal(cmdRes.value, "hello-secret");
	assert.equal(cmdRes.kind, "command");
});

test("maskProviderForClient masks model-level secret headers & mergeProviderDraft handles clearApiKey and override toggle", () => {
	const masked = maskProviderForClient({
		baseUrl: "https://api.example.com/v1",
		apiKey: "sk-real-secret",
		headers: {
			Authorization: "Bearer raw-token",
			"X-Env-Key": "$GATEWAY_KEY",
			"X-Max-Tokens": "4096",
			"X-Env-Plain": "$TRACE_TAG",
		},
		models: [
			{
				id: "m1",
				headers: {
					"x-api-key": "model-secret",
					"X-Custom": "ok",
				},
			},
		],
	});
	assert.equal(masked.apiKey, MASK);
	assert.equal(masked.apiKeyKind, "literal");
	assert.equal(masked.headers?.Authorization, MASK);
	assert.equal(masked.headers?.["X-Env-Key"], "$GATEWAY_KEY");
	assert.equal(masked.headers?.["X-Max-Tokens"], "4096");
	assert.equal(masked.headerKinds?.["X-Env-Plain"], "env");
	assert.equal(masked.models?.[0].headers?.["x-api-key"], MASK);
	assert.equal(masked.models?.[0].headers?.["X-Custom"], "ok");

	const existing = {
		baseUrl: "https://old.example.com/v1",
		apiKey: "sk-real-secret",
		oauth: "radius",
		headers: { Authorization: "Bearer raw-token" },
		models: [
			{
				id: "m1",
				cost: { input: 1, output: 2, cacheRead: 0, cacheWrite: 0 },
				thinkingLevelMap: { high: "high" },
				headers: { "x-api-key": "model-secret" },
			},
		],
	};

	const merged = mergeProviderDraft(
		{
			baseUrl: "https://new.example.com/v1",
			apiKey: MASK,
			headers: { authorization: MASK, "X-Trace": "1" },
			models: [{ id: "m1", name: "Model One", contextWindow: 256000, headers: { "x-api-key": MASK } }],
		},
		existing,
	);
	assert.equal(merged.apiKey, "sk-real-secret");
	assert.equal(merged.oauth, "radius");
	assert.equal(merged.headers?.authorization, "Bearer raw-token");
	assert.equal(merged.models?.[0].headers?.["x-api-key"], "model-secret");
	assert.deepEqual(merged.models?.[0].cost, { input: 1, output: 2, cacheRead: 0, cacheWrite: 0 });

	// clearApiKey removes stored key
	const cleared = mergeProviderDraft({ clearApiKey: true, models: [] }, existing);
	assert.equal("apiKey" in cleared, false);

	// Explicit empty / null values clear existing provider & model fields instead of reverting
	const fieldCleared = mergeProviderDraft(
		{
			name: "",
			baseUrl: "",
			authHeader: false,
			headers: {},
			compat: {},
			models: [
				{
					id: "m1",
					name: "",
					contextWindow: null as unknown as number,
					cost: {} as any,
					thinkingLevelMap: {},
					headers: {},
				},
			],
		},
		{
			...existing,
			name: "Old Name",
			authHeader: true,
			compat: { supportsStore: false },
		},
	);
	assert.equal("name" in fieldCleared, false);
	assert.equal("authHeader" in fieldCleared, false);
	assert.equal("headers" in fieldCleared, false);
	assert.equal("compat" in fieldCleared, false);
	assert.equal("name" in fieldCleared.models![0], false);
	assert.equal("contextWindow" in fieldCleared.models![0], false);
	assert.equal("cost" in fieldCleared.models![0], false);
	assert.equal("thinkingLevelMap" in fieldCleared.models![0], false);
	assert.equal("headers" in fieldCleared.models![0], false);

	// Builtin override ALWAYS removes models even if draft carried stale models; turning it off keeps array
	const overrideOn = mergeProviderDraft({
		baseUrl: "https://proxy.example.com",
		isBuiltinOverride: true,
		models: [{ id: "stale" }],
	});
	assert.equal("models" in overrideOn, false);

	const overrideOff = mergeProviderDraft({
		baseUrl: "https://custom.example.com",
		isBuiltinOverride: false,
	});
	assert.deepEqual(overrideOff.models, []);
});

test("catalog normalization, tier-safe fuzzy matching, and accurate family profiles", async () => {
	const dir = makeTempDir();
	try {
		const paths = configPaths(dir);
		writeFileSync(
			paths.modelsStore,
			JSON.stringify({
				deepseek: {
					models: [
						{
							id: "deepseek-flash",
							name: "DeepSeek V4.1 Flash",
							reasoning: true,
							input: ["text", "image"],
							contextWindow: 1000000,
							maxTokens: 384000,
							cost: { input: 0.3, output: 1.2, cacheRead: 0.006, cacheWrite: 0 },
						},
					],
				},
				anthropic: {
					models: [
						{
							id: "claude-3-5-sonnet",
							name: "Claude 3.5 Sonnet",
							reasoning: false,
							input: ["text", "image"],
							contextWindow: 200000,
							maxTokens: 8192,
						},
					],
				},
			}),
			"utf8",
		);

		const catalog = await loadCatalogEntries(paths.modelsStore);
		assert.equal(normalizeModelKey("/data/models/DeepSeek-V4.1-Flash-1214-FP8"), "deepseek-v4-1-flash");
		assert.equal(normalizeModelKey("qwen3:32b-q4_k_m"), "qwen3");

		// Tier guard prevents haiku matching sonnet
		assert.equal(matchCatalogEntry("claude-3-5-haiku", catalog), undefined);

		const match = matchCatalogEntry("deepseek-v4.1-flash-1214", catalog);
		assert.ok(match);
		assert.equal(match.entry.id, "deepseek-flash");

		const remote = extractRemoteModelFields({
			id: "deepseek-v4.1-flash-1214",
			max_model_len: 524288,
			pricing: { prompt: "0.005", completion: "0.02" },
		});
		assert.ok(remote);
		// $0.005 / 1M is NOT inflated to $5000
		assert.equal(remote.cost?.input, 0.005);
		const enriched = enrichModelMetadata(remote, catalog);
		assert.equal(enriched.model.contextWindow, 524288);
		assert.equal(enriched.model.maxTokens, 384000);

		// Family profile fixes: deepseek-r1 is 128K (not 1M), claude-3.5 is non-reasoning, coder1 is non-reasoning
		const r1 = enrichModelMetadata({ id: "deepseek-r1" }, catalog);
		assert.equal(r1.model.contextWindow, 128000);
		assert.equal(r1.model.reasoning, true);

		const claude35 = enrichModelMetadata({ id: "claude-3.5-haiku" }, catalog);
		assert.equal(claude35.model.reasoning, false);

		const coder1 = enrichModelMetadata({ id: "my-coder1-model" }, catalog);
		assert.equal(coder1.model.reasoning, undefined);

		assert.equal(searchCatalog("deepseek", catalog).length, 1);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("ProviderService CRUD, 0o600 permissions, malformed JSON protection, rename migration, and backup preview", async () => {
	const dir = makeTempDir();
	let refreshed = 0;
	let switchedTo: unknown;
	try {
		const service = new ProviderService({
			configDir: dir,
			runtime: {
				modelRegistry: {
					refresh: async () => {
						refreshed += 1;
					},
					getError: () => undefined,
					getAll: () => [],
					find: (p, id) => ({ provider: p, id }),
				},
				setModel: async (m) => {
					switchedTo = m;
					return true;
				},
			},
		});

		await service.saveProvider("vllm-local", {
			baseUrl: "http://127.0.0.1:8000/v1",
			api: "openai-completions",
			apiKey: "EMPTY",
			models: [{ id: "qwen3-32b", reasoning: true, contextWindow: 131072, maxTokens: 32768 }],
		});
		assert.equal(refreshed, 1);

		const modelsPath = configPaths(dir).models;
		const mode = statSync(modelsPath).mode & 0o777;
		assert.equal(mode, 0o600);

		const modelsFile = await readModelsFile(modelsPath);
		assert.equal(modelsFile.$schema, MODELS_SCHEMA_URL);

		await service.setDefaults({ defaultProvider: "vllm-local", defaultModel: "qwen3-32b" });

		// Rename migrates defaultProvider & rejects collision
		await service.saveProvider("vllm-staging", {
			baseUrl: "http://10.0.0.2:8000/v1",
			api: "openai-completions",
			models: [{ id: "qwen3-32b" }],
		});
		await assert.rejects(
			() => service.saveProvider("vllm-staging", { baseUrl: "http://x" }, { renameFrom: "vllm-local" }),
			/already exists|已存在/,
		);
		await service.saveProvider(
			"vllm-prod",
			{ baseUrl: "http://127.0.0.1:8000/v1", api: "openai-completions", models: [{ id: "qwen3-32b" }] },
			{ renameFrom: "vllm-local" },
		);

		let snap = await service.getSnapshot();
		assert.equal(snap.defaults.defaultProvider, "vllm-prod");

		// Pause default returns warning; delete default clears defaults
		const pauseRes = await service.setProviderEnabled("vllm-prod", false);
		assert.ok(pauseRes.warning);
		await service.setProviderEnabled("vllm-prod", true);

		const useRes = await service.useModelNow("vllm-prod", "qwen3-32b");
		assert.equal(useRes.ok, true);
		assert.deepEqual(switchedTo, { provider: "vllm-prod", id: "qwen3-32b" });

		await service.deleteProvider("vllm-prod");
		snap = await service.getSnapshot();
		assert.equal(snap.defaults.defaultProvider, undefined);
		assert.ok(snap.backups.length >= 1);
		assert.ok(snap.backups[0].providerIds && snap.backups[0].providerIds.length >= 1);
		const preview = await service.getBackupPreview(snap.backups[0].filename);
		assert.ok(preview.providers.includes("vllm-prod"));

		await service.restoreBackupByName(snap.backups[0].filename);
		const restored = await readModelsFile(modelsPath);
		assert.ok(restored.providers?.["vllm-prod"]);

		// Malformed models.json throws MalformedJsonError rather than wiping existing providers
		writeFileSync(modelsPath, "{ broken json", "utf8");
		await assert.rejects(() => service.saveProvider("another", { baseUrl: "http://x" }), MalformedJsonError);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("setDefaults supports applyToCurrentSession ordering, busy/standalone guards, and level validation", async () => {
	const dir = makeTempDir();
	try {
		const callOrder: string[] = [];
		let idle = true;
		const svc = new ProviderService({
			configDir: dir,
			runtime: {
				modelRegistry: {
					refresh: async () => {},
					getError: () => undefined,
					getAll: () => [],
					find: (p, id) => ({ provider: p, id }),
				},
				setModel: async (m) => {
					callOrder.push(`setModel:${m.provider}/${m.id}`);
					return true;
				},
				setThinkingLevel: (lvl) => {
					callOrder.push(`setThinking:${lvl}`);
				},
				isIdle: () => idle,
			},
		});

		await svc.saveProvider("gw", {
			baseUrl: "https://gw.example.com/v1",
			api: "openai-completions",
			models: [{ id: "glm-5.3" }],
		});

		// Save & Apply calls setModel strictly BEFORE setThinkingLevel
		const resOk = await svc.setDefaults(
			{ defaultProvider: "gw", defaultModel: "glm-5.3", defaultThinkingLevel: "high" },
			{ applyToCurrentSession: true },
		);
		assert.equal(resOk.ok, true);
		assert.equal(resOk.applied, true);
		assert.deepEqual(callOrder, ["setModel:gw/glm-5.3", "setThinking:high"]);

		// Thinking-only Save & Apply applies setThinkingLevel without calling setModel
		callOrder.length = 0;
		const resThinkOnly = await svc.setDefaults(
			{ defaultThinkingLevel: "medium" },
			{ applyToCurrentSession: true },
		);
		assert.equal(resThinkOnly.ok, true);
		assert.equal(resThinkOnly.applied, true);
		assert.deepEqual(callOrder, ["setThinking:medium"]);

		// When streaming (isIdle === false), still saves settings.json and returns applied: false + applyError
		idle = false;
		const resBusy = await svc.setDefaults(
			{ defaultProvider: "gw", defaultModel: "glm-5.3", defaultThinkingLevel: "low" },
			{ applyToCurrentSession: true },
		);
		assert.equal(resBusy.ok, true);
		assert.equal(resBusy.defaults.defaultThinkingLevel, "low");
		assert.equal(resBusy.applied, false);
		assert.ok(resBusy.applyError);

		// Invalid thinking level throws
		await assert.rejects(
			() => svc.setDefaults({ defaultThinkingLevel: "ultra" }),
			/Invalid thinking level|无效的思考级别/,
		);

		// Standalone (no setModel) still saves and reports applied: false
		const standalone = new ProviderService({ configDir: dir });
		const resStandalone = await standalone.setDefaults(
			{ defaultThinkingLevel: "medium" },
			{ applyToCurrentSession: true },
		);
		assert.equal(resStandalone.ok, true);
		assert.equal(resStandalone.defaults.defaultThinkingLevel, "medium");
		assert.equal(resStandalone.applied, false);
		assert.ok(resStandalone.applyError);

		// applyProbeSuggestions clears cached probe suggestion fields so UI/Web banners disappear immediately
		const svcProbe = new ProviderService({
			configDir: dir,
			fetchImpl: async (input) => {
				const url = String(input);
				if (url.endsWith("/models")) {
					return new Response(JSON.stringify({ data: [{ id: "glm-5.3" }] }), { status: 200 });
				}
				return new Response(
					'data: {"choices":[{"delta":{"reasoning_content":"think","content":"OK"}}]}\ndata: [DONE]\n',
					{ status: 200, headers: { "content-type": "text/event-stream" } },
				);
			},
		});
		const probeReport = await svcProbe.probe({ providerId: "gw", apiKey: "literal-key" }, { modelId: "glm-5.3" });
		assert.ok(probeReport.suggestedModelPatch?.reasoning === true);
		await svcProbe.applyProbeSuggestions("gw", "glm-5.3", probeReport);
		const snapAfterFix = await svcProbe.getSnapshot();
		const cachedAfterFix = snapAfterFix.providers.find((p) => p.id === "gw")?.lastProbe;
		assert.equal(cachedAfterFix?.suggestedCompat, undefined);
		assert.equal(cachedAfterFix?.suggestedModelPatch, undefined);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

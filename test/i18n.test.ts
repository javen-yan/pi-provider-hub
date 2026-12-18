import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { getWebI18nBundle, normalizeLang, resolveLang, setActiveLang, t } from "../src/i18n.ts";
import { ProviderService } from "../src/service.ts";

function makeTempDir(): string {
	return mkdtempSync(join(tmpdir(), "pi-hub-i18n-"));
}

test("normalizeLang and resolveLang precedence chain", () => {
	assert.equal(normalizeLang("zh-CN"), "zh");
	assert.equal(normalizeLang("zh_TW.UTF-8"), "zh");
	assert.equal(normalizeLang("en-US"), "en");
	assert.equal(normalizeLang("fr-FR"), undefined);

	// 1. Explicit env wins over persisted & accept-language & system LANG
	assert.equal(
		resolveLang({
			env: { PI_PROVIDER_HUB_LANG: "en", LANG: "zh_CN.UTF-8" },
			persisted: "zh",
			acceptLanguage: "zh-CN,zh;q=0.9",
		}),
		"en",
	);

	// 2. Persisted wins over acceptLanguage and system LANG
	assert.equal(
		resolveLang({
			env: { LANG: "en_US.UTF-8" },
			persisted: "zh",
			acceptLanguage: "en-US",
		}),
		"zh",
	);

	// 3. Accept-Language wins over system LANG when persisted is unset
	assert.equal(
		resolveLang({
			env: { LANG: "en_US.UTF-8" },
			acceptLanguage: "zh-CN,zh;q=0.9,en;q=0.8",
		}),
		"zh",
	);

	// 4. System locale fallback, then "en"
	assert.equal(resolveLang({ env: { LC_ALL: "zh_CN.UTF-8" } }), "zh");
	assert.equal(resolveLang({ env: { LANG: "C.UTF-8" } }), "en");
});

test("EN and ZH dictionaries have 100% key parity and interpolate placeholders", () => {
	const bundle = getWebI18nBundle();
	const enKeys = Object.keys(bundle.en).sort();
	const zhKeys = Object.keys(bundle.zh).sort();
	assert.deepEqual(zhKeys, enKeys);

	for (const k of enKeys) {
		assert.ok(bundle.en[k as keyof typeof bundle.en].length > 0, `empty EN key ${k}`);
		assert.ok(bundle.zh[k as keyof typeof bundle.zh].length > 0, `empty ZH key ${k}`);
	}

	assert.equal(t("probe.models.ok", { count: 7 }, "en"), "Discovered 7 models");
	assert.equal(t("probe.models.ok", { count: 7 }, "zh"), "拉取成功，共 7 个模型");
});

test("ProviderService.setLang persists preference and updates localized presets and cached probe keys", async () => {
	const dir = makeTempDir();
	const prevActive = undefined;
	try {
		setActiveLang("en");
		const mockFetch: typeof fetch = async (input) => {
			const url = String(input);
			if (url.endsWith("/models")) {
				return new Response(JSON.stringify({ data: [{ id: "qwen3-32b" }] }), {
					status: 200,
					headers: { "content-type": "application/json" },
				});
			}
			return new Response('data: {"choices":[{"delta":{"content":"OK"}}]}\ndata: [DONE]\n', {
				status: 200,
				headers: { "content-type": "text/event-stream" },
			});
		};

		const svc = new ProviderService({ configDir: dir, fetchImpl: mockFetch });
		await svc.setLang("en");
		let snap = await svc.getSnapshot();
		assert.equal(snap.lang, "en");
		assert.match(snap.presets[0].label, /OpenAI/i);

		await svc.saveProvider("demo", {
			baseUrl: "http://127.0.0.1:8000/v1",
			api: "openai-completions",
			apiKey: "EMPTY",
			models: [{ id: "qwen3-32b" }],
		});
		const report = await svc.probe({ providerId: "demo" }, { modelId: "qwen3-32b" });
		assert.equal(report.ok, true);
		const modelsStep = report.steps.find((s) => s.id === "models");
		assert.equal(modelsStep?.detailKey, "probe.models.ok");
		assert.equal(modelsStep?.detailParams?.count, 1);

		await svc.setLang("zh");
		const svc2 = new ProviderService({ configDir: dir });
		const lang2 = await svc2.getLang();
		assert.equal(lang2, "zh");
		snap = await svc2.getSnapshot();
		assert.equal(snap.lang, "zh");
		assert.match(snap.presets[0].label, /网关/);
		// Cached probe step retains structured detailKey for live translation
		const cachedModels = snap.providers[0].lastProbe?.steps.find((s) => s.id === "models");
		assert.equal(cachedModels?.detailKey, "probe.models.ok");
		assert.equal(t(cachedModels!.detailKey as any, cachedModels!.detailParams, "zh"), "拉取成功，共 1 个模型");
	} finally {
		if (prevActive) setActiveLang(prevActive);
		rmSync(dir, { recursive: true, force: true });
	}
});

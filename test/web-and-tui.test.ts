import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ProviderService } from "../src/service.ts";
import {
	formatAuthBadge,
	formatModelBadges,
	formatProbeSummary,
	formatProviderLineLabel,
	formatProvenanceBadge,
	formatTokenCount,
	parseTokenInput,
} from "../src/tui-model.ts";
import { ProviderWebServer } from "../src/web/server.ts";

function makeTempDir(): string {
	return mkdtempSync(join(tmpdir(), "pi-hub-web-"));
}

test("tui-model formatters and parseTokenInput handle binary/decimal tokens & bilingual labels", () => {
	assert.equal(formatTokenCount(1048576), "1M");
	assert.equal(formatTokenCount(1000000), "1M");
	assert.equal(formatTokenCount(128000), "128K");
	assert.equal(formatTokenCount(131072), "128K");
	assert.equal(formatTokenCount(200000), "200K");
	assert.equal(formatTokenCount(262144), "256K");
	assert.equal(formatTokenCount(undefined), "—");

	assert.equal(parseTokenInput("128k"), 128000);
	assert.equal(parseTokenInput("1m"), 1000000);
	assert.equal(parseTokenInput("65536"), 65536);
	assert.equal(parseTokenInput("128abc"), undefined);

	assert.equal(formatModelBadges({ id: "m", reasoning: true, input: ["text", "image"] }), "[R V]");
	assert.equal(formatModelBadges({ id: "m", input: ["text"] }), "[T]");
	assert.equal(formatAuthBadge("env", true, "en"), "$ENV");
	assert.equal(formatAuthBadge("command", true, "en"), "!CMD");
	assert.equal(formatProvenanceBadge("catalog"), "CAT");
	assert.equal(formatProbeSummary({ ok: true, latencyMs: 120, steps: [], timestamp: 1 }, "en"), "OK 120ms");
	assert.equal(formatProbeSummary(undefined, "en"), "untested");
	assert.equal(formatProbeSummary(undefined, "zh"), "未探测");
	assert.equal(
		formatProviderLineLabel(
			{
				id: "custom-gw",
				enabled: true,
				isBuiltinOverride: false,
				config: { apiKeyKind: "env", hasApiKey: true, models: [{ id: "m1" }] },
			},
			true,
			"en",
		),
		"custom-gw ★ (1m · $ENV)",
	);
});

test("ProviderWebServer serves clean self-contained HTML, validates CSRF/JSON/URL, and exposes lang & backup APIs", async () => {
	const dir = makeTempDir();
	const mockFetch: typeof fetch = async (input) => {
		const url = String(input);
		if (url.endsWith("/models")) {
			return new Response(JSON.stringify({ data: [{ id: "glm-5.3", context_length: 1048576 }] }), {
				status: 200,
				headers: { "content-type": "application/json" },
			});
		}
		if (url.endsWith("/chat/completions")) {
			return new Response('data: {"choices":[{"delta":{"content":"OK"}}]}\ndata: [DONE]\n', {
				status: 200,
				headers: { "content-type": "text/event-stream" },
			});
		}
		return new Response("not found", { status: 404 });
	};

	const service = new ProviderService({ configDir: dir, fetchImpl: mockFetch });
	const server = new ProviderWebServer(service);

	try {
		const { url } = await server.start();
		const token = server.getToken();

		const htmlRes = await fetch(url);
		assert.equal(htmlRes.status, 200);
		const html = await htmlRes.text();
		assert.match(html, /pi-provider-hub/);
		assert.equal(html.includes("cdn.jsdelivr"), false);
		// Ensure zero inline onclick handlers in rendered HTML
		assert.equal(/\sonclick\s*=/i.test(html), false);
		// Formatters & parity enhancements present in Web HTML
		const idx1000 = html.indexOf("if (n % 1000 === 0)");
		const idx1024 = html.indexOf("if (n % 1024 === 0)");
		assert.ok(idx1000 > 0 && idx1024 > idx1000, "Web formatTokens must check % 1000 before % 1024");
		assert.match(html, /ext\.liveBadge/);
		assert.match(html, /ext\.defaultBadge/);
		assert.match(html, /data-import-field/);

		// Missing token must be rejected with 403
		const unauthRes = await fetch(`${url}api/providers/test-p`, {
			method: "PUT",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ draft: { baseUrl: "http://127.0.0.1:8000/v1" } }),
		});
		assert.equal(unauthRes.status, 403);

		// Invalid JSON returns 400 (not 500)
		const badJsonRes = await fetch(`${url}api/providers/test-p`, {
			method: "PUT",
			headers: {
				"content-type": "application/json",
				"x-pi-provider-hub-token": token,
			},
			body: "{bad json",
		});
		assert.equal(badJsonRes.status, 400);

		// Valid token switches language
		const langRes = await fetch(`${url}api/lang`, {
			method: "PUT",
			headers: {
				"content-type": "application/json",
				"x-pi-provider-hub-token": token,
			},
			body: JSON.stringify({ lang: "en" }),
		});
		assert.equal(langRes.status, 200);
		const langJson = (await langRes.json()) as any;
		assert.equal(langJson.lang, "en");

		// Valid token creates provider
		const putRes = await fetch(`${url}api/providers/test-p`, {
			method: "PUT",
			headers: {
				"content-type": "application/json",
				"x-pi-provider-hub-token": token,
			},
			body: JSON.stringify({
				draft: {
					baseUrl: "http://127.0.0.1:8000/v1",
					api: "openai-completions",
					apiKey: "$TEST_KEY",
					models: [{ id: "glm-5.3" }],
				},
			}),
		});
		assert.equal(putRes.status, 200);

		const stateRes = await fetch(`${url}api/state`);
		const stateJson = (await stateRes.json()) as any;
		assert.equal(stateJson.ok, true);
		assert.equal(stateJson.snapshot.lang, "en");
		assert.equal(stateJson.snapshot.providers[0].id, "test-p");
		assert.equal(stateJson.snapshot.providers[0].config.apiKey, "$TEST_KEY");

		// Probe endpoint works
		const probeRes = await fetch(`${url}api/probe`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-pi-provider-hub-token": token,
			},
			body: JSON.stringify({
				providerId: "test-p",
				apiKey: "literal-for-test",
				modelId: "glm-5.3",
			}),
		});
		const probeJson = (await probeRes.json()) as any;
		assert.equal(probeJson.ok, true);
		assert.equal(probeJson.report.ok, true);

		// PUT /api/defaults validates defaultThinkingLevel and handles applyToCurrentSession in standalone mode
		const badDefRes = await fetch(`${url}api/defaults`, {
			method: "PUT",
			headers: {
				"content-type": "application/json",
				"x-pi-provider-hub-token": token,
			},
			body: JSON.stringify({ defaultThinkingLevel: "bogus" }),
		});
		assert.equal(badDefRes.status, 400);

		const defApplyRes = await fetch(`${url}api/defaults`, {
			method: "PUT",
			headers: {
				"content-type": "application/json",
				"x-pi-provider-hub-token": token,
			},
			body: JSON.stringify({
				defaultProvider: "test-p",
				defaultModel: "glm-5.3",
				defaultThinkingLevel: "high",
				applyToCurrentSession: true,
			}),
		});
		assert.equal(defApplyRes.status, 200);
		const defApplyJson = (await defApplyRes.json()) as any;
		assert.equal(defApplyJson.ok, true);
		assert.equal(defApplyJson.defaults.defaultThinkingLevel, "high");
		assert.equal(defApplyJson.applied, false);
		assert.ok(defApplyJson.applyError);
	} finally {
		await server.stop();
		rmSync(dir, { recursive: true, force: true });
	}
});

test("ProviderWebServer.stop immediately closes open HTTP keep-alive connections and refuses new requests", async () => {
	const dir = makeTempDir();
	const service = new ProviderService({ configDir: dir });
	const server = new ProviderWebServer(service);
	const agent = new http.Agent({ keepAlive: true, maxSockets: 2 });

	try {
		const { url } = await server.start();
		assert.equal(server.isRunning(), true);

		// Open a persistent HTTP/1.1 keep-alive connection like a browser tab
		await new Promise<void>((resolve, reject) => {
			const req = http.get(`${url}api/state`, { agent }, (res) => {
				res.resume();
				res.on("end", () => resolve());
			});
			req.on("error", reject);
		});

		const t0 = Date.now();
		await server.stop();
		const elapsedMs = Date.now() - t0;

		assert.equal(server.isRunning(), false);
		assert.ok(elapsedMs < 500, `Expected stop() to close keep-alive sockets quickly, took ${elapsedMs}ms`);
		await assert.rejects(() => fetch(`${url}api/state`));
	} finally {
		agent.destroy();
		await server.stop();
		rmSync(dir, { recursive: true, force: true });
	}
});

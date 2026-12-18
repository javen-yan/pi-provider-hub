import { randomBytes, timingSafeEqual } from "node:crypto";
import http from "node:http";
import type { Socket } from "node:net";
import { getActiveLang, getWebI18nBundle, resolveLang } from "../i18n.ts";
import type { ProviderService } from "../service.ts";
import { getCompatFieldsMeta } from "../tui-model.ts";
import type { Lang } from "../types.ts";
import { renderPageHtml } from "./page.ts";

class HttpError extends Error {
	readonly status: number;
	constructor(status: number, message: string) {
		super(message);
		this.name = "HttpError";
		this.status = status;
	}
}

class BadRequestError extends HttpError {
	constructor(message: string) {
		super(400, message);
		this.name = "BadRequestError";
	}
}

function resolveErrorStatus(err: unknown): number {
	if (err instanceof HttpError) return err.status;
	if (err instanceof SyntaxError || err instanceof URIError) return 400;
	if (err && typeof err === "object") {
		const e = err as Record<string, unknown>;
		if (typeof e.status === "number" && e.status >= 400 && e.status < 500) return e.status;
		if (typeof e.statusCode === "number" && e.statusCode >= 400 && e.statusCode < 500) return e.statusCode;
		if (e.name === "BadRequestError" || e.name === "MalformedJsonError" || e.name === "ValidationError") return 400;
		if (e.code === "ENOENT") return 404;
	}
	const msg = err instanceof Error ? err.message : String(err);
	if (/not found|未找到|找不到/i.test(msg)) return 404;
	if (
		/不能为空|cannot be empty|cannot contain|already exists|已存在|invalid|无效|malformed|格式损坏|override mode|覆写模式|masked placeholder|掩码占位符/i.test(
			msg,
		)
	) {
		return 400;
	}
	return 500;
}

function send(res: http.ServerResponse, status: number, type: string, body: string): void {
	if (res.headersSent || res.writableEnded) return;
	res.writeHead(status, {
		"Content-Type": type,
		"Cache-Control": "no-store",
		"X-Content-Type-Options": "nosniff",
	});
	res.end(body);
}

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
	send(res, status, "application/json; charset=utf-8", JSON.stringify(data));
}

function readBody(req: http.IncomingMessage): Promise<string> {
	return new Promise((resolve, reject) => {
		let data = "";
		req.on("data", (chunk) => {
			data += chunk;
			if (data.length > 5_000_000) {
				req.destroy();
				reject(new HttpError(413, "Payload too large"));
			}
		});
		req.on("end", () => resolve(data));
		req.on("error", reject);
	});
}

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, any>> {
	const raw = await readBody(req);
	if (!raw.trim()) return {};
	const parsed = JSON.parse(raw) as unknown;
	if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
		throw new BadRequestError("Request body must be a JSON object");
	}
	return parsed as Record<string, any>;
}

function parseRequestUrl(rawUrl?: string): URL {
	try {
		return new URL(rawUrl || "/", "http://127.0.0.1");
	} catch {
		throw new BadRequestError("Invalid request URL");
	}
}

function isAllowedOrigin(origin: string | undefined): boolean {
	if (!origin) return true;
	try {
		const u = new URL(origin);
		return u.hostname === "127.0.0.1" || u.hostname === "localhost" || u.hostname === "[::1]";
	} catch {
		return false;
	}
}

function isPlainObject(val: unknown): val is Record<string, any> {
	return Boolean(val) && typeof val === "object" && !Array.isArray(val);
}

export class ProviderWebServer {
	private server: http.Server | null = null;
	private port = 0;
	private readonly token = randomBytes(24).toString("hex");
	private sockets = new Set<Socket>();

	constructor(private service: ProviderService) {}

	isRunning(): boolean {
		return this.server !== null;
	}

	url(): string {
		return this.port ? `http://127.0.0.1:${this.port}/` : "";
	}

	getToken(): string {
		return this.token;
	}

	private isValidToken(headerVal: string | string[] | undefined): boolean {
		if (typeof headerVal !== "string") return false;
		const actual = Buffer.from(headerVal, "utf8");
		const expected = Buffer.from(this.token, "utf8");
		if (actual.length !== expected.length) return false;
		return timingSafeEqual(actual, expected);
	}

	async start(): Promise<{ url: string; port: number }> {
		if (this.server && this.port) {
			return { url: this.url(), port: this.port };
		}
		return new Promise((resolve, reject) => {
			const server = http.createServer((req, res) => {
				this.handle(req, res).catch((err) => {
					if (!res.headersSent && !res.writableEnded) {
						const status = resolveErrorStatus(err);
						const msg = err instanceof Error ? err.message : String(err);
						sendJson(res, status, { ok: false, error: msg });
					}
				});
			});
			server.on("connection", (sock: Socket) => {
				this.sockets.add(sock);
				sock.on("close", () => {
					this.sockets.delete(sock);
				});
			});
			server.unref();
			server.on("error", reject);
			server.listen(0, "127.0.0.1", () => {
				const addr = server.address();
				this.server = server;
				this.port = typeof addr === "object" && addr ? addr.port : 0;
				resolve({ url: this.url(), port: this.port });
			});
		});
	}

	async stop(): Promise<void> {
		const srv = this.server;
		this.server = null;
		this.port = 0;
		if (!srv) return;
		await new Promise<void>((resolve) => {
			let settled = false;
			const done = () => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				resolve();
			};
			const timer = setTimeout(done, 1000);
			timer.unref();
			try {
				srv.close(() => done());
				srv.closeIdleConnections?.();
				srv.closeAllConnections?.();
				for (const sock of this.sockets) {
					try {
						sock.destroy();
					} catch {
						// ignore socket destroy errors
					}
				}
				this.sockets.clear();
			} catch {
				done();
			}
		});
	}

	private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
		const url = parseRequestUrl(req.url);
		const method = (req.method || "GET").toUpperCase();

		if (method !== "GET" && method !== "HEAD") {
			const origin = req.headers.origin;
			if (!isAllowedOrigin(typeof origin === "string" ? origin : undefined)) {
				return sendJson(res, 403, { ok: false, error: "forbidden origin" });
			}
			if (!this.isValidToken(req.headers["x-pi-provider-hub-token"])) {
				return sendJson(res, 403, { ok: false, error: "invalid csrf token" });
			}
		}

		if (method === "GET" && url.pathname === "/") {
			const persisted = await this.service.getLang();
			const acceptLanguage =
				typeof req.headers["accept-language"] === "string" ? req.headers["accept-language"] : undefined;
			const initialLang = resolveLang({ persisted, acceptLanguage });
			return send(
				res,
				200,
				"text/html; charset=utf-8",
				renderPageHtml(this.token, initialLang, getWebI18nBundle()),
			);
		}

		if (method === "GET" && url.pathname === "/api/state") {
			const snapshot = await this.service.getSnapshot();
			const lang = snapshot.lang || getActiveLang();
			return sendJson(res, 200, { ok: true, snapshot, compatMeta: getCompatFieldsMeta(lang) });
		}

		if (method === "PUT" && url.pathname === "/api/lang") {
			const body = await readJsonBody(req);
			if (body.lang !== "zh" && body.lang !== "en") {
				throw new BadRequestError("Invalid lang; expected 'zh' or 'en'");
			}
			const lang = await this.service.setLang(body.lang as Lang);
			return sendJson(res, 200, { ok: true, lang });
		}

		if (method === "GET" && url.pathname === "/api/catalog") {
			const q = url.searchParams.get("q") || "";
			const rawLimit = url.searchParams.get("limit");
			let limit = 25;
			if (rawLimit !== null && rawLimit !== "") {
				const parsed = Number(rawLimit);
				if (!Number.isFinite(parsed) || parsed < 1) {
					throw new BadRequestError("Invalid limit query parameter");
				}
				limit = Math.min(50, Math.floor(parsed));
			}
			const entries = await this.service.searchCatalog(q, limit);
			return sendJson(res, 200, { ok: true, entries });
		}

		if (method === "POST" && url.pathname === "/api/import/parse") {
			const body = await readJsonBody(req);
			if (body.rawText !== undefined && typeof body.rawText !== "string") {
				throw new BadRequestError("rawText must be a string");
			}
			const result = await this.service.parseImport(String(body.rawText || ""));
			return sendJson(res, 200, result);
		}

		if (method === "POST" && url.pathname === "/api/discover") {
			const body = await readJsonBody(req);
			if (body.headers !== undefined && !isPlainObject(body.headers)) {
				throw new BadRequestError("headers must be an object");
			}
			const result = await this.service.discover({
				providerId: typeof body.providerId === "string" ? body.providerId : undefined,
				baseUrl: typeof body.baseUrl === "string" ? body.baseUrl : undefined,
				api: typeof body.api === "string" ? body.api : undefined,
				apiKey: body.clearApiKey === true ? "" : typeof body.apiKey === "string" ? body.apiKey : undefined,
				headers: body.headers as Record<string, string> | undefined,
				authHeader: typeof body.authHeader === "boolean" ? body.authHeader : undefined,
			});
			return sendJson(res, 200, result);
		}

		if (method === "POST" && url.pathname === "/api/probe") {
			const body = await readJsonBody(req);
			if (body.headers !== undefined && !isPlainObject(body.headers)) {
				throw new BadRequestError("headers must be an object");
			}
			if (body.compat !== undefined && !isPlainObject(body.compat)) {
				throw new BadRequestError("compat must be an object");
			}
			const report = await this.service.probe(
				{
					providerId: typeof body.providerId === "string" ? body.providerId : undefined,
					baseUrl: typeof body.baseUrl === "string" ? body.baseUrl : undefined,
					api: typeof body.api === "string" ? body.api : undefined,
					apiKey: body.clearApiKey === true ? "" : typeof body.apiKey === "string" ? body.apiKey : undefined,
					headers: body.headers as Record<string, string> | undefined,
					authHeader: typeof body.authHeader === "boolean" ? body.authHeader : undefined,
					compat: body.compat as Record<string, unknown> | undefined,
				},
				{
					modelId: typeof body.modelId === "string" ? body.modelId : undefined,
					testTools: Boolean(body.testTools),
				},
			);
			return sendJson(res, 200, { ok: true, report });
		}

		if (method === "PUT" && url.pathname === "/api/defaults") {
			const body = await readJsonBody(req);
			for (const key of ["defaultProvider", "defaultModel", "defaultThinkingLevel"] as const) {
				const val = body[key];
				if (val !== undefined && val !== null && typeof val !== "string") {
					throw new BadRequestError(`${key} must be a string`);
				}
			}
			if (body.applyToCurrentSession !== undefined && typeof body.applyToCurrentSession !== "boolean") {
				throw new BadRequestError("applyToCurrentSession must be a boolean");
			}
			try {
				const resDefaults = await this.service.setDefaults(
					{
						defaultProvider: body.defaultProvider,
						defaultModel: body.defaultModel,
						defaultThinkingLevel: body.defaultThinkingLevel,
					},
					{ applyToCurrentSession: Boolean(body.applyToCurrentSession) },
				);
				return sendJson(res, 200, resDefaults);
			} catch (err) {
				throw new BadRequestError(err instanceof Error ? err.message : String(err));
			}
		}

		if (method === "POST" && url.pathname === "/api/use") {
			const body = await readJsonBody(req);
			const providerId = typeof body.providerId === "string" ? body.providerId.trim() : "";
			const modelId = typeof body.modelId === "string" ? body.modelId.trim() : "";
			if (!providerId || !modelId) {
				throw new BadRequestError("providerId and modelId are required");
			}
			const result = await this.service.useModelNow(providerId, modelId);
			return sendJson(res, result.ok ? 200 : 400, result);
		}

		if (method === "POST" && url.pathname === "/api/backups/restore") {
			const body = await readJsonBody(req);
			const filename = typeof body.filename === "string" ? body.filename.trim() : "";
			if (!filename) {
				throw new BadRequestError("filename is required");
			}
			const result = await this.service.restoreBackupByName(filename);
			return sendJson(res, 200, result);
		}

		const backupMatch = url.pathname.match(/^\/api\/backups\/([^/]+)$/);
		if (method === "GET" && backupMatch) {
			const filename = decodeURIComponent(backupMatch[1]);
			if (!filename || filename.includes("/") || filename.includes("\\") || filename.includes("..")) {
				throw new BadRequestError("Invalid backup filename");
			}
			const preview = await this.service.getBackupPreview(filename);
			return sendJson(res, 200, { ok: true, ...preview });
		}

		const providerMatch = url.pathname.match(/^\/api\/providers\/([^/]+)(?:\/(toggle|clone|apply-probe))?$/);
		if (providerMatch) {
			const id = decodeURIComponent(providerMatch[1]);
			const action = providerMatch[2];

			if (!action && method === "PUT") {
				const body = await readJsonBody(req);
				const draft = body.draft ?? body;
				if (!isPlainObject(draft)) {
					throw new BadRequestError("draft must be a JSON object");
				}
				const saveOpts: { renameFrom?: string; allowOverwrite?: boolean } = {};
				if (typeof body.renameFrom === "string") saveOpts.renameFrom = body.renameFrom;
				if (typeof body.allowOverwrite === "boolean") saveOpts.allowOverwrite = body.allowOverwrite;
				const result = await this.service.saveProvider(id, draft, saveOpts);
				return sendJson(res, 200, result);
			}
			if (!action && method === "DELETE") {
				const result = await this.service.deleteProvider(id);
				return sendJson(res, 200, result);
			}
			if (action === "toggle" && method === "POST") {
				const body = await readJsonBody(req);
				if (typeof body.enabled !== "boolean") {
					throw new BadRequestError("enabled must be a boolean");
				}
				const result = await this.service.setProviderEnabled(id, body.enabled);
				return sendJson(res, 200, result);
			}
			if (action === "clone" && method === "POST") {
				const body = await readJsonBody(req);
				const targetId = body.targetId !== undefined ? String(body.targetId).trim() : `${id}-copy`;
				if (!targetId) {
					throw new BadRequestError("targetId cannot be empty");
				}
				if (body.patch !== undefined && !isPlainObject(body.patch)) {
					throw new BadRequestError("patch must be an object");
				}
				const result = await this.service.cloneProvider(id, targetId, body.patch);
				return sendJson(res, 200, result);
			}
			if (action === "apply-probe" && method === "POST") {
				const body = await readJsonBody(req);
				if (!isPlainObject(body.report)) {
					throw new BadRequestError("report must be an object");
				}
				const result = await this.service.applyProbeSuggestions(
					id,
					typeof body.modelId === "string" ? body.modelId : undefined,
					body.report as any,
				);
				return sendJson(res, 200, result);
			}
		}

		return sendJson(res, 404, { ok: false, error: "not found" });
	}
}

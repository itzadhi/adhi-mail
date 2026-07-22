// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { routeAgentRequest } from "agents";
import { Hono } from "hono";
import { createRequestHandler } from "react-router";
import { app as apiApp, receiveEmail } from "./index";
import { EmailMCP } from "./mcp";
import type { Env } from "./types";
import { sendEmail } from "./email-sender";
import { getDirectoryStub } from "./lib/email-helpers";

export { MailboxDO } from "./durableObject";
export { EmailAgent } from "./agent";
export { EmailMCP } from "./mcp";
export { MailboxDirectory } from "./directory";

declare module "react-router" {
	export interface AppLoadContext {
		cloudflare: {
			env: Env;
			ctx: ExecutionContext;
		};
	}
}

const requestHandler = createRequestHandler(
	() => import("virtual:react-router/server-build"),
	import.meta.env.MODE,
);

// Main app that wraps the API and adds React Router fallback
const app = new Hono<{ Bindings: Env }>();

const AUTH_COOKIE = "adhi_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;

function base64Url(bytes: ArrayBuffer | Uint8Array): string {
	const value = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
	let binary = "";
	for (const byte of value) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
	const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
	const binary = atob(padded);
	return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function sign(secret: string, value: string): Promise<string> {
	const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	return base64Url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
}

async function makeOtpHash(secret: string, email: string, code: string): Promise<string> {
	return sign(secret, `otp:${email.toLowerCase()}:${code}`);
}

async function makeSession(secret: string, email: string): Promise<string> {
	const expiresAt = Date.now() + SESSION_TTL_MS;
	const payload = `${email.toLowerCase()}.${expiresAt}`;
	return `${base64Url(new TextEncoder().encode(payload))}.${await sign(secret, `session:${payload}`)}`;
}

function constantTimeEqual(left: string, right: string): boolean {
	if (left.length !== right.length) return false;
	let difference = 0;
	for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
	return difference === 0;
}

async function sessionEmail(secret: string, token: string | undefined): Promise<string | null> {
	if (!token) return null;
	const [encoded, signature] = token.split(".");
	if (!encoded || !signature) return null;
	try {
		const payload = new TextDecoder().decode(fromBase64Url(encoded));
		const [email, expiresAt] = payload.split(".");
		if (!email || Number(expiresAt) < Date.now()) return null;
		const expected = await sign(secret, `session:${payload}`);
		return constantTimeEqual(expected, signature) ? email : null;
	} catch { return null; }
}

function cookieValue(header: string | undefined, name: string): string | undefined {
	return header?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

function allowedLoginEmail(env: Env, email: string): boolean {
	const allowed = (env.AUTH_ALLOWED_EMAILS || "").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
	return allowed.length === 0 || allowed.includes(email.toLowerCase());
}

function apiKeyToken(request: Request): string {
	const header = request.headers.get("Authorization") || request.headers.get("X-Adhi-API-Key") || "";
	return header.startsWith("Bearer ") ? header.slice(7).trim() : header.trim();
}

async function apiKeyEmail(env: Env, request: Request): Promise<string | null> {
	const configured = env.ADHI_API_KEY?.trim();
	const supplied = apiKeyToken(request);
	if (!supplied) return null;
	if (configured && constantTimeEqual(supplied, configured)) return "api-key";
	if (!env.ADHI_AUTH_SECRET) return null;
	const hash = await sign(env.ADHI_AUTH_SECRET, `api-key:${supplied}`);
	const record = await getDirectoryStub(env).getApiKeyByHash(hash);
	return record?.email ?? null;
}

async function currentSessionEmail(c: { env: Env; req: { header(name: string): string | undefined } }): Promise<string | null> {
	return sessionEmail(c.env.ADHI_AUTH_SECRET, cookieValue(c.req.header("Cookie"), AUTH_COOKIE));
}

// Public, certificate-free BIMI logo endpoint. Cloudflare Access must bypass
// this path so Gmail and other mailbox providers can fetch the branding asset.
const ADHI_BIMI_SVG = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="256" height="256" viewBox="0 0 256 256"><title>Adhi Mail</title><image x="0" y="0" width="256" height="256" preserveAspectRatio="xMidYMid slice" href="https://mail.itzadhi.in/adhi-logo.png" xlink:href="https://mail.itzadhi.in/adhi-logo.png"/></svg>`;

app.get("/adhi-logo.svg", (c) => new Response(ADHI_BIMI_SVG, {
      headers: {
        "Content-Type": "image/svg+xml",
        "Cache-Control": "no-cache, no-store, must-revalidate",
      },
}));

app.post("/api/auth/request-otp", async (c) => {
	const body = (await c.req.json().catch(() => ({}))) as { email?: string };
	const email = body.email?.trim().toLowerCase() || "";
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !allowedLoginEmail(c.env, email)) return c.json({ error: "This email is not enabled for Adhi Mail login." }, 403);
	if (!c.env.ADHI_AUTH_SECRET) return c.json({ error: "Adhi login is not configured yet." }, 500);
	const directory = getDirectoryStub(c.env);
	const previous = await directory.getLoginOtp(email);
	if (previous && Date.now() - previous.lastSentAt < 30_000) return c.json({ error: "Wait 30 seconds before requesting another code." }, 429);
	const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
	await directory.putLoginOtp(email, { hash: await makeOtpHash(c.env.ADHI_AUTH_SECRET, email, code), expiresAt: Date.now() + OTP_TTL_MS, attempts: 0, lastSentAt: Date.now() });
	try {
		await sendEmail(c.env.EMAIL, { from: { email: "adhi@itzadhi.in", name: "Adhi Mail" }, to: email, subject: "Your Adhi Mail verification code", text: `Your Adhi Mail verification code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.` });
	} catch (error) {
		await directory.deleteLoginOtp(email);
		console.error("OTP delivery failed", error);
		return c.json({ error: "Could not send the verification email." }, 502);
	}
	return c.json({ ok: true });
});

app.post("/api/auth/verify-otp", async (c) => {
	const body = (await c.req.json().catch(() => ({}))) as { email?: string; code?: string };
	const email = body.email?.trim().toLowerCase() || "";
	const code = body.code?.trim() || "";
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(code)) return c.json({ error: "Enter the six-digit code from your email." }, 400);
	if (!c.env.ADHI_AUTH_SECRET) return c.json({ error: "Adhi login is not configured yet." }, 500);
	const directory = getDirectoryStub(c.env);
	const record = await directory.getLoginOtp(email);
	if (!record || record.expiresAt < Date.now() || record.attempts >= 5) { await directory.deleteLoginOtp(email); return c.json({ error: "That code expired. Request a new one." }, 401); }
	if ((await makeOtpHash(c.env.ADHI_AUTH_SECRET, email, code)) !== record.hash) {
		if (record.attempts + 1 >= 5) await directory.deleteLoginOtp(email);
		else await directory.putLoginOtp(email, { ...record, attempts: record.attempts + 1 });
		return c.json({ error: "Invalid verification code." }, 401);
	}
	await directory.deleteLoginOtp(email);
	c.header("Set-Cookie", `${AUTH_COOKIE}=${await makeSession(c.env.ADHI_AUTH_SECRET, email)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_MS / 1000}`);
	return c.json({ ok: true });
});

app.post("/api/auth/logout", (c) => {
	c.header("Set-Cookie", `${AUTH_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`);
	return c.json({ ok: true });
});

app.get("/api/auth/api-keys", async (c) => {
	const email = await currentSessionEmail(c);
	if (!email) return c.json({ error: "Sign in required" }, 401);
	return c.json({ keys: await getDirectoryStub(c.env).listApiKeys(email) });
});

app.post("/api/auth/api-keys", async (c) => {
	const email = await currentSessionEmail(c);
	if (!email) return c.json({ error: "Sign in required" }, 401);
	if (!c.env.ADHI_AUTH_SECRET) return c.json({ error: "API key management is not configured" }, 500);
	const token = `adhi_user_${crypto.randomUUID().replace(/-/g, "")}`;
	const id = crypto.randomUUID();
	const hash = await sign(c.env.ADHI_AUTH_SECRET, `api-key:${token}`);
	await getDirectoryStub(c.env).putApiKey({ id, email, hash, createdAt: new Date().toISOString() });
	return c.json({ id, email, key: token, createdAt: new Date().toISOString(), warning: "Copy this key now. It will not be shown again." }, 201);
});

app.delete("/api/auth/api-keys/:id", async (c) => {
	const email = await currentSessionEmail(c);
	if (!email) return c.json({ error: "Sign in required" }, 401);
	const deleted = await getDirectoryStub(c.env).deleteApiKey(c.req.param("id"), email);
	return deleted ? c.json({ ok: true }) : c.json({ error: "API key not found" }, 404);
});

// Adhi Mail application-session middleware.
app.use("*", async (c, next) => {
	if (c.req.path === "/adhi-logo.svg" || c.req.path === "/adhi-logo.png" || c.req.path === "/adhi-background.png" || c.req.path.startsWith("/assets/") || c.req.path.startsWith("/api/auth/") || c.req.path === "/login") return next();
	const email = await sessionEmail(c.env.ADHI_AUTH_SECRET, cookieValue(c.req.header("Cookie"), AUTH_COOKIE));
	const apiAuthenticated = c.req.path.startsWith("/api/v1/") && Boolean(await apiKeyEmail(c.env, c.req.raw));
	if (!email && !apiAuthenticated) {
		if (c.req.path.startsWith("/api/") || c.req.path.startsWith("/agents/") || c.req.path === "/mcp") return c.json({ error: "Sign in required" }, 401);
		return c.redirect(new URL("/login", c.req.url).toString());
	}
	return next();
});

// MCP server endpoint — used by AI coding tools (ProtoAgent, Claude Code, Cursor, etc.)
// Must be before API routes and React Router catch-all
const mcpHandler = EmailMCP.serve("/mcp", { binding: "EMAIL_MCP" });
app.all("/mcp", async (c) => {
	return mcpHandler.fetch(c.req.raw, c.env, c.executionCtx as ExecutionContext);
});
app.all("/mcp/*", async (c) => {
	return mcpHandler.fetch(c.req.raw, c.env, c.executionCtx as ExecutionContext);
});

// Mount the API routes
app.route("/", apiApp);

// Agent WebSocket routing - must be before React Router catch-all
app.all("/agents/*", async (c) => {
	const response = await routeAgentRequest(c.req.raw, c.env);
	if (response) return response;
	return c.text("Agent not found", 404);
});

// React Router catch-all: serves the SPA for all non-API routes
app.all("*", (c) => {
	return requestHandler(c.req.raw, {
		cloudflare: { env: c.env, ctx: c.executionCtx as ExecutionContext },
	});
});

// Export the Hono app as the default export with an email handler
export default {
	fetch: app.fetch,
	async email(
		event: { raw: ReadableStream; rawSize: number },
		env: Env,
		ctx: ExecutionContext,
	) {
		try {
			await receiveEmail(event, env, ctx);
		} catch (e) {
			console.error("Failed to process incoming email:", (e as Error).message, (e as Error).stack);
			// Re-throw so Cloudflare's email routing can retry delivery or bounce the message.
			// Swallowing the error would silently drop the email.
			throw e;
		}
	},
};

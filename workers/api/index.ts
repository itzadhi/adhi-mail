// Central REST API Router for Adhi Mail (/api/v1)
import { Hono } from "hono";
import { cors } from "hono/cors";
import type { ApiContext } from "./middleware";
import {
  securityHeadersMiddleware,
  csrfProtectionMiddleware,
  rateLimitMiddleware,
  authMiddleware,
} from "./middleware";
import { authRouter } from "./routes/auth";
import { usersRouter } from "./routes/users";
import { mailboxesRouter } from "./routes/mailboxes";
import { aliasesRouter } from "./routes/aliases";
import { messagesRouter } from "./routes/messages";
import { threadsRouter } from "./routes/threads";
import { rulesRouter } from "./routes/rules";
import { searchRouter } from "./routes/search";
import { webhooksRouter } from "./routes/webhooks";
import { keysRouter } from "./routes/keys";
import { auditRouter } from "./routes/audit";
import { aiRouter } from "./routes/ai";
import { confidentialRouter } from "./routes/confidential";
import { openapiRouter } from "./openapi";
import { rustConfig, rustHealth, rustRouteDispatch } from "../rust/bridge";

export const api = new Hono<ApiContext>();

// Global JSON error handler (prevents opaque 500 Internal Server Error text)
api.onError((err, c) => {
  if (err && typeof err === "object" && "issues" in err) {
    const issues = (err as { issues: { path: (string | number)[]; message: string }[] }).issues;
    const msg = issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
    return c.json({ error: msg || "Invalid request payload", code: "VALIDATION_ERROR" }, 400);
  }
  const message = err instanceof Error ? err.message : "Unexpected internal error";
  return c.json({ error: message, code: "INTERNAL_ERROR" }, 500);
});

// 1. Locked-down CORS
api.use(
  "*",
  cors({
    origin: (origin) => {
      if (!origin) return origin; // Same-origin
      try {
        const url = new URL(origin);
        if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return origin;
      } catch {}
      return undefined;
    },
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization", "X-Adhi-API-Key", "X-Request-Id"],
    credentials: true,
  })
);

// 2. Security Headers, CSRF Origin Check, Rust WASM Route Telemetry, & Rate Limiting
api.use("*", securityHeadersMiddleware);
api.use("*", csrfProtectionMiddleware);
api.use("*", async (c, next) => {
  const dispatch = rustRouteDispatch(c.req.method, c.req.path);
  c.header("X-Adhi-Runtime", dispatch.runtime);
  c.header("X-Adhi-Route", dispatch.target);
  await next();
});
api.use("*", rateLimitMiddleware);

// 3. OpenAPI Documentation
api.route("/docs", openapiRouter);

// 3.5. Rust-powered System Config & Health Routes (/api/v1/config, /api/v1/health)
api.get("/v1/health", (c) => c.json(rustHealth()));
api.get("/health", (c) => c.json(rustHealth()));

const handleConfig = (c: any) => {
  const cfg = rustConfig(c.env.DOMAINS || "itzadhi.in");
  const emailAddresses = c.env.EMAIL_ADDRESSES ?? [];
  return c.json({ ...cfg, emailAddresses });
};
api.get("/v1/config", handleConfig);
api.get("/config", handleConfig);

// 4. Public Auth & Confidential Viewer Routes & Authenticated security routes
for (const path of ["/v1/auth/me", "/auth/me", "/v1/auth/change-password", "/auth/change-password", "/v1/auth/toggle-2fa", "/auth/toggle-2fa", "/v1/auth/logout-all", "/auth/logout-all"]) {
  api.use(path, authMiddleware);
}
api.route("/v1/auth", authRouter);
api.route("/auth", authRouter);
api.route("/v1/confidential", confidentialRouter);

// 4.5. Legacy auth aliases for SPA client
api.use("/auth/api-keys/*", authMiddleware);
api.use("/auth/api-keys", authMiddleware);
api.route("/auth/api-keys", keysRouter);

// 5. Authenticated Protected Sub-routers
// Note: /v1/users/invite/preview and /v1/users/invite/accept must remain public for unauthenticated invitees
api.use("/v1/users", authMiddleware);
api.use("/v1/users/invite", authMiddleware);
api.use("/v1/users/:id/*", authMiddleware);
api.route("/v1/users", usersRouter);

api.use("/v1/mailboxes/*", authMiddleware);
api.route("/v1/mailboxes", mailboxesRouter);
api.route("/v1/mailboxes", aliasesRouter);
api.route("/v1/mailboxes", messagesRouter);
api.route("/v1/mailboxes", threadsRouter);
api.route("/v1/mailboxes", rulesRouter);
api.route("/v1/mailboxes", searchRouter);

api.use("/v1/webhooks/*", authMiddleware);
api.route("/v1/webhooks", webhooksRouter);

api.use("/v1/api-keys/*", authMiddleware);
api.route("/v1/api-keys", keysRouter);

api.use("/v1/audit/*", authMiddleware);
api.route("/v1/audit", auditRouter);

api.use("/v1/ai/*", authMiddleware);
api.route("/v1/ai", aiRouter);

// Catch-all 404 for API
api.all("/v1/*", (c) => c.json({ error: "Endpoint not found", code: "NOT_FOUND" }, 404));

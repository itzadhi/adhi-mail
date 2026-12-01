// Central REST API Router for Adhi Mail (/api/v1)
import { Hono } from "hono";
import { cors } from "hono/cors";
import type { ApiContext } from "./middleware";
import {
  securityHeadersMiddleware,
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
import { openapiRouter } from "./openapi";

export const api = new Hono<ApiContext>();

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

// 2. Security Headers & Rate Limiting
api.use("*", securityHeadersMiddleware);
api.use("*", rateLimitMiddleware);

// 3. OpenAPI Documentation
api.route("/docs", openapiRouter);

// 3.5. System Config & Health Routes (/api/v1/config, /api/v1/health)
api.get("/v1/health", (c) => c.json({ status: "ok", version: "1.0.0" }));
api.get("/health", (c) => c.json({ status: "ok", version: "1.0.0" }));

const handleConfig = (c: any) => {
  const domainsRaw = c.env.DOMAINS || "itzadhi.in";
  const domains = domainsRaw.split(",").map((d: string) => d.trim()).filter(Boolean);
  const emailAddresses = c.env.EMAIL_ADDRESSES ?? [];
  return c.json({ domains, emailAddresses });
};
api.get("/v1/config", handleConfig);
api.get("/config", handleConfig);

// 4. Public Auth Routes (OTP request & verify) & Authenticated /me
api.use("/v1/auth/me", authMiddleware);
api.use("/auth/me", authMiddleware);
api.route("/v1/auth", authRouter);
api.route("/auth", authRouter);

// 4.5. Legacy auth aliases for SPA client
api.use("/auth/api-keys/*", authMiddleware);
api.use("/auth/api-keys", authMiddleware);
api.route("/auth/api-keys", keysRouter);

// 5. Authenticated Protected Sub-routers
api.use("/v1/users/*", authMiddleware);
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

// Catch-all 404 for API
api.all("/v1/*", (c) => c.json({ error: "Endpoint not found", code: "NOT_FOUND" }, 404));

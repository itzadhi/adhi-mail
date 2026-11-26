// Main Worker Application Entrypoint for Adhi Mail
import { routeAgentRequest } from "agents";
import { Hono } from "hono";
import { createRequestHandler } from "react-router";
import { api as restApi } from "./api/index";
import { app as legacyApi } from "./index";
import { EmailMCP } from "./mcp";
import type { Env } from "./types";
import { processInboundEmail } from "./inbound/pipeline";
import { handleQueueMessage, handleCronTrigger } from "./queue/consumer";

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

const app = new Hono<{ Bindings: Env }>();

// 1. Long cache headers for media assets (/media/*)
app.use("/media/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "public, max-age=31536000, immutable");
});

// 2. BIMI SVG Logo endpoint (unauthenticated for mail clients)
const ADHI_BIMI_SVG = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="256" height="256" viewBox="0 0 256 256"><title>Adhi Mail</title><image x="0" y="0" width="256" height="256" preserveAspectRatio="xMidYMid slice" href="https://mail.itzadhi.in/adhi-logo.png" xlink:href="https://mail.itzadhi.in/adhi-logo.png"/></svg>`;
app.get("/adhi-logo.svg", () => new Response(ADHI_BIMI_SVG, {
  headers: {
    "Content-Type": "image/svg+xml",
    "Cache-Control": "public, max-age=86400",
  },
}));

// 3. Mount Primary REST API & OpenAPI Docs (/api/v1, /api/docs)
app.route("/api", restApi);

// 4. Mount Legacy Fallback routes
app.route("/", legacyApi);

// 5. MCP server endpoint for external AI coding tools
const mcpHandler = EmailMCP.serve("/mcp", { binding: "EMAIL_MCP" });
app.all("/mcp", async (c) => mcpHandler.fetch(c.req.raw, c.env, c.executionCtx as ExecutionContext));
app.all("/mcp/*", async (c) => mcpHandler.fetch(c.req.raw, c.env, c.executionCtx as ExecutionContext));

// 6. Agent WebSocket routing
app.all("/agents/*", async (c) => {
  const response = await routeAgentRequest(c.req.raw, c.env);
  if (response) return response;
  return c.text("Agent not found", 404);
});

// 7. React Router catch-all (serves the developer SPA)
app.all("*", (c) => {
  return requestHandler(c.req.raw, {
    cloudflare: { env: c.env, ctx: c.executionCtx as ExecutionContext },
  });
});

export default {
  fetch: app.fetch,

  // Inbound Email Worker Event
  async email(
    event: { raw: ReadableStream; rawSize: number },
    env: Env,
    ctx: ExecutionContext
  ) {
    try {
      await processInboundEmail(event.raw, event.rawSize, env, ctx);
    } catch (err) {
      console.error("Failed to process inbound email:", (err as Error).message);
      // Re-throw so Cloudflare can retry or bounce
      throw err;
    }
  },

  // Queue Consumer (Webhooks & Retries)
  async queue(batch: any, env: Env, ctx: ExecutionContext) {
    await handleQueueMessage(batch, env, ctx);
  },

  // Cron Triggers (Digests, Cleanup, Retention)
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    await handleCronTrigger(event, env, ctx);
  },
};

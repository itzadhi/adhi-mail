// OpenAPI 3.1 Specification & Adhi Mail Branded Interactive API Reference
import { Hono } from "hono";

export const openapiRouter = new Hono();

export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "Adhi Mail API",
    version: "1.0.0",
    description:
      "Developer email productivity REST API powered by Cloudflare Workers, Rust WebAssembly, D1, KV, Queues, and Workers AI.",
    contact: {
      name: "Adhi Mail",
      url: "https://mail.itzadhi.in",
    },
  },
  servers: [
    {
      url: "/api/v1",
      description: "Production Edge API",
    },
  ],
  tags: [
    { name: "Auth", description: "Open registration, OTP verification, and session identity" },
    { name: "Mailboxes", description: "Mailboxes, folders, and settings" },
    { name: "Messages", description: "Read, send, reply, forward, drafts, and KV attachments" },
    { name: "Aliases", description: "Expiring project aliases (project-x@itzadhi.in)" },
    { name: "Rules", description: "Inbound filtering and automation rules" },
    { name: "AI", description: "Workers AI thread summarization and smart drafting" },
    { name: "Developer", description: "Webhooks, scoped API keys, search, users, and audit log" },
  ],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "API Key",
        description: "Personal or scoped API key (adhi_live_... / adhi_user_...)",
      },
      CookieAuth: {
        type: "apiKey",
        in: "cookie",
        name: "adhi_session",
        description: "HMAC signed browser session cookie",
      },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        properties: {
          error: { type: "string" },
          code: { type: "string" },
        },
        required: ["error"],
      },
      User: {
        type: "object",
        properties: {
          id: { type: "string" },
          email: { type: "string", format: "email" },
          username: { type: "string" },
          displayName: { type: "string" },
          role: { type: "string", enum: ["owner", "admin", "member", "viewer", "api_only"] },
          status: { type: "string", enum: ["active", "suspended", "revoked"] },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      Mailbox: {
        type: "object",
        properties: {
          id: { type: "string" },
          email: { type: "string", format: "email" },
          name: { type: "string" },
          description: { type: "string", nullable: true },
          isDefault: { type: "boolean" },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      Message: {
        type: "object",
        properties: {
          id: { type: "string" },
          mailboxId: { type: "string" },
          threadId: { type: "string" },
          sender: { type: "string" },
          recipient: { type: "string" },
          subject: { type: "string" },
          snippet: { type: "string" },
          bodyText: { type: "string", nullable: true },
          bodyHtml: { type: "string", nullable: true },
          bodyTruncated: { type: "boolean" },
          read: { type: "boolean" },
          starred: { type: "boolean" },
          devType: { type: "string", nullable: true },
          date: { type: "string", format: "date-time" },
        },
      },
      Attachment: {
        type: "object",
        properties: {
          id: { type: "string" },
          filename: { type: "string" },
          mimetype: { type: "string" },
          size: { type: "integer" },
          storageType: { type: "string", enum: ["kv", "too_large"] },
          downloadUrl: { type: "string", nullable: true },
          status: { type: "string" },
        },
      },
      Alias: {
        type: "object",
        properties: {
          id: { type: "string" },
          mailboxId: { type: "string" },
          aliasEmail: { type: "string", format: "email" },
          name: { type: "string" },
          expiresAt: { type: "string", format: "date-time", nullable: true },
          isActive: { type: "boolean" },
        },
      },
      Rule: {
        type: "object",
        properties: {
          id: { type: "string" },
          mailboxId: { type: "string" },
          name: { type: "string" },
          priority: { type: "integer" },
          isActive: { type: "boolean" },
          conditions: { type: "array", items: { type: "object" } },
          actions: { type: "array", items: { type: "object" } },
        },
      },
      Webhook: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          url: { type: "string", format: "uri" },
          events: { type: "array", items: { type: "string" } },
          isActive: { type: "boolean" },
        },
      },
      ApiKey: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          prefix: { type: "string" },
          scopes: { type: "array", items: { type: "string" } },
          expiresAt: { type: "string", format: "date-time", nullable: true },
          lastUsedAt: { type: "string", format: "date-time", nullable: true },
        },
      },
    },
  },
  security: [{ BearerAuth: [] }, { CookieAuth: [] }],
  paths: {
    "/health": {
      get: {
        tags: ["Developer"],
        summary: "Rust WASM health check",
        responses: { 200: { description: "Health JSON from rust-wasm" } },
      },
    },
    "/auth/request-otp": {
      post: {
        tags: ["Auth"],
        summary: "Request login or registration OTP code",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  email: { type: "string", format: "email" },
                  displayName: { type: "string" },
                },
                required: ["email"],
              },
            },
          },
        },
        responses: { 200: { description: "Code sent or generated" }, 403: { description: "Account suspended" } },
      },
    },
    "/auth/verify-otp": {
      post: {
        tags: ["Auth"],
        summary: "Verify OTP, auto-register if new, and obtain session cookie",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  email: { type: "string" },
                  code: { type: "string" },
                  displayName: { type: "string" },
                },
                required: ["email", "code"],
              },
            },
          },
        },
        responses: { 200: { description: "Session created" }, 401: { description: "Invalid code" } },
      },
    },
    "/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Get current user profile and role",
        responses: { 200: { description: "Current user profile" } },
      },
    },
    "/mailboxes": {
      get: { tags: ["Mailboxes"], summary: "List mailboxes visible to caller", responses: { 200: { description: "List of mailboxes" } } },
      post: { tags: ["Mailboxes"], summary: "Create new mailbox", responses: { 201: { description: "Mailbox created" } } },
    },
    "/mailboxes/{mailboxId}/folders": {
      get: {
        tags: ["Mailboxes"],
        summary: "List mailbox folders and unread counts",
        parameters: [{ name: "mailboxId", in: "path", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "Folder list" } },
      },
    },
    "/mailboxes/{mailboxId}/emails": {
      get: {
        tags: ["Messages"],
        summary: "List messages with pagination and folder filter",
        parameters: [
          { name: "mailboxId", in: "path", required: true, schema: { type: "string" } },
          { name: "folder", in: "query", schema: { type: "string", default: "inbox" } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 25 } },
        ],
        responses: { 200: { description: "List of emails" } },
      },
      post: {
        tags: ["Messages"],
        summary: "Send email message with attachments",
        parameters: [{ name: "mailboxId", in: "path", required: true, schema: { type: "string" } }],
        responses: { 201: { description: "Message sent and stored" } },
      },
    },
    "/mailboxes/{mailboxId}/emails/{id}": {
      get: { tags: ["Messages"], summary: "Get email message and attachments metadata", responses: { 200: { description: "Message details" } } },
      patch: { tags: ["Messages"], summary: "Update read/starred/folder status", responses: { 200: { description: "Updated" } } },
      delete: { tags: ["Messages"], summary: "Delete message", responses: { 204: { description: "Deleted" } } },
    },
    "/mailboxes/{mailboxId}/emails/{id}/reply": {
      post: { tags: ["Messages"], summary: "Send threaded reply with attachments", responses: { 201: { description: "Reply sent" } } },
    },
    "/mailboxes/{mailboxId}/emails/{id}/forward": {
      post: { tags: ["Messages"], summary: "Forward message with attachments", responses: { 201: { description: "Forwarded" } } },
    },
    "/mailboxes/{mailboxId}/emails/{id}/attachments/{attachmentId}": {
      get: {
        tags: ["Messages"],
        summary: "Download attachment binary from KV (or 410 if > 5MB)",
        responses: { 200: { description: "Attachment binary stream" }, 410: { description: "Attachment exceeds 5MB limit" } },
      },
    },
    "/mailboxes/{mailboxId}/aliases": {
      get: { tags: ["Aliases"], summary: "List project aliases", responses: { 200: { description: "List of aliases" } } },
      post: { tags: ["Aliases"], summary: "Create project alias with expiry", responses: { 201: { description: "Alias created" } } },
    },
    "/mailboxes/{mailboxId}/rules": {
      get: { tags: ["Rules"], summary: "List mailbox rules", responses: { 200: { description: "List of rules" } } },
      post: { tags: ["Rules"], summary: "Create matching rule", responses: { 201: { description: "Rule created" } } },
    },
    "/mailboxes/{mailboxId}/search": {
      get: {
        tags: ["Developer"],
        summary: "Full-text search messages using SQLite FTS5",
        parameters: [
          { name: "mailboxId", in: "path", required: true, schema: { type: "string" } },
          { name: "q", in: "query", required: true, schema: { type: "string" } },
        ],
        responses: { 200: { description: "FTS search results" } },
      },
    },
    "/ai/summarize": {
      post: {
        tags: ["AI"],
        summary: "Summarize an email or thread with Workers AI",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { type: "object", properties: { subject: { type: "string" }, sender: { type: "string" }, body: { type: "string" } }, required: ["body"] } } },
        },
        responses: { 200: { description: "Summary, action items, urgency, and suggested replies" } },
      },
    },
    "/ai/draft": {
      post: {
        tags: ["AI"],
        summary: "Generate or refine an email draft with Workers AI",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { type: "object", properties: { mode: { type: "string", enum: ["new", "reply", "polish", "shorter", "formal"] }, prompt: { type: "string" }, currentDraft: { type: "string" } } } } },
        },
        responses: { 200: { description: "Generated HTML email draft" } },
      },
    },
    "/webhooks": {
      get: { tags: ["Developer"], summary: "List webhooks", responses: { 200: { description: "List of webhooks" } } },
      post: { tags: ["Developer"], summary: "Create webhook with signing secret", responses: { 201: { description: "Webhook created" } } },
    },
    "/api-keys": {
      get: { tags: ["Developer"], summary: "List scoped API keys", responses: { 200: { description: "List of keys" } } },
      post: { tags: ["Developer"], summary: "Generate new scoped API key", responses: { 201: { description: "Key generated" } } },
    },
    "/users": {
      get: { tags: ["Developer"], summary: "List users in workspace (Owner/Admin)", responses: { 200: { description: "List of users" } } },
      post: { tags: ["Developer"], summary: "Create user directly (Owner/Admin)", responses: { 201: { description: "User created" } } },
    },
    "/audit": {
      get: { tags: ["Developer"], summary: "View audit log", responses: { 200: { description: "Audit log entries" } } },
    },
  },
};

openapiRouter.get("/openapi.json", (c) => c.json(openApiSpec));

// Interactive Scalar UI styled cleanly with Adhi Mail's video background & translucent obsidian glass theme
openapiRouter.get("/", (c) => {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <title>API Reference · Adhi Mail</title>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link rel="icon" type="image/png" href="/adhi-logo.png" />
    <style>
      :root {
        --scalar-font: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        --scalar-font-code: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        --scalar-background-1: transparent;
        --scalar-background-2: rgba(10, 10, 15, 0.72);
        --scalar-background-3: rgba(18, 18, 26, 0.84);
        --scalar-background-accent: rgba(139, 92, 246, 0.2);
        --scalar-color-1: #ffffff;
        --scalar-color-2: #e4e4e7;
        --scalar-color-3: #a1a1aa;
        --scalar-color-accent: #a78bfa;
        --scalar-border-color: rgba(255, 255, 255, 0.14);
        --scalar-scrollbar-color: rgba(255, 255, 255, 0.22);
        --scalar-scrollbar-color-active: rgba(255, 255, 255, 0.36);
      }

      * { box-sizing: border-box; }

      html, body {
        margin: 0;
        padding: 0;
        min-height: 100%;
        background: #060609;
        color: #ffffff;
        font-family: var(--scalar-font);
        color-scheme: dark;
      }

      /* Full-bleed looping background video matching /login, /, and /mailbox */
      .adhi-bg-wrap {
        position: fixed;
        inset: 0;
        z-index: 0;
        pointer-events: none;
        overflow: hidden;
        background: #060609;
      }

      .adhi-bg-media {
        width: 100%;
        height: 100%;
        opacity: 0.75;
        object-fit: cover;
        object-position: center;
      }

      .adhi-bg-vignette {
        position: absolute;
        inset: 0;
        background: linear-gradient(to bottom, rgba(9, 9, 11, 0.65), rgba(9, 9, 11, 0.38), rgba(9, 9, 11, 0.78));
      }

      @media (prefers-reduced-motion: reduce) {
        .adhi-bg-video { display: none; }
      }

      /* Brand Top Bar */
      .adhi-topbar {
        position: sticky;
        top: 0;
        z-index: 30;
        height: 60px;
        padding: 0 24px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        background: rgba(10, 10, 15, 0.72);
        border-bottom: 1px solid rgba(255, 255, 255, 0.14);
        backdrop-filter: blur(18px) saturate(130%);
      }

      .adhi-brand {
        display: flex;
        align-items: center;
        gap: 12px;
        text-decoration: none;
        color: #ffffff;
      }

      .adhi-brand img {
        width: 34px;
        height: 34px;
        border-radius: 10px;
        object-fit: cover;
        border: 1px solid rgba(255, 255, 255, 0.2);
      }

      .adhi-brand-title {
        font-weight: 600;
        font-size: 15px;
        letter-spacing: -0.01em;
      }

      .adhi-pill {
        font-family: var(--scalar-font-code);
        font-size: 11px;
        padding: 2px 8px;
        border-radius: 6px;
        background: rgba(139, 92, 246, 0.22);
        border: 1px solid rgba(167, 139, 250, 0.4);
        color: #e9d5ff;
      }

      .adhi-actions {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .adhi-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 7px 14px;
        border-radius: 10px;
        font-size: 12px;
        font-weight: 500;
        color: #ffffff;
        text-decoration: none;
        background: rgba(255, 255, 255, 0.1);
        border: 1px solid rgba(255, 255, 255, 0.18);
        transition: background-color 0.15s ease;
      }

      .adhi-btn:hover {
        background: rgba(255, 255, 255, 0.18);
      }

      .adhi-btn-primary {
        background: #7c3aed;
        border-color: rgba(196, 181, 253, 0.45);
      }

      .adhi-btn-primary:hover {
        background: #6d28d9;
      }

      /* Scalar Glassmorphic Overrides */
      .adhi-docs-shell {
        position: relative;
        z-index: 10;
      }

      .scalar-app,
      .scalar-api-reference,
      .references-layout {
        background: transparent !important;
      }

      .sidebar {
        background: rgba(10, 10, 15, 0.72) !important;
        backdrop-filter: blur(18px) saturate(130%) !important;
        border-right: 1px solid rgba(255, 255, 255, 0.14) !important;
      }

      .section-container,
      .references-rendered {
        background: transparent !important;
      }

      .scalar-card,
      .show-api-client-button,
      .request-body,
      .endpoints-card {
        background: rgba(12, 12, 18, 0.76) !important;
        backdrop-filter: blur(18px) saturate(130%) !important;
        border-color: rgba(255, 255, 255, 0.16) !important;
      }
    </style>
  </head>
  <body class="dark-mode">
    <div class="adhi-bg-wrap" aria-hidden="true">
      <video
        class="adhi-bg-media adhi-bg-video"
        autoplay
        loop
        muted
        playsinline
        preload="auto"
        poster="/media/bg-poster.webp"
      >
        <source src="/media/bg-1080p.webm" type="video/webm" media="(min-width: 1024px)" />
        <source src="/media/bg-1080p.mp4" type="video/mp4" media="(min-width: 1024px)" />
        <source src="/media/bg-720p.webm" type="video/webm" />
        <source src="/media/bg-720p.mp4" type="video/mp4" />
      </video>
      <div class="adhi-bg-vignette"></div>
    </div>

    <header class="adhi-topbar">
      <a href="/" class="adhi-brand">
        <img src="/adhi-logo.png" alt="Adhi Mail" />
        <span class="adhi-brand-title">Adhi Mail</span>
        <span class="adhi-pill">API Docs · v1</span>
      </a>
      <div class="adhi-actions">
        <a href="/api/docs/openapi.json" target="_blank" class="adhi-btn">OpenAPI JSON</a>
        <a href="/" class="adhi-btn adhi-btn-primary">← Back to Workspace</a>
      </div>
    </header>

    <div class="adhi-docs-shell">
      <script
        id="api-reference"
        data-url="/api/docs/openapi.json"
        data-configuration='{"theme":"none","darkMode":true,"forceDarkModeState":"dark","hideDarkModeToggle":true,"layout":"modern"}'></script>
      <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
    </div>
  </body>
</html>`;
  return c.html(html);
});

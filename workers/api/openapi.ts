// OpenAPI 3.1 Specification & Swagger/Scalar Documentation UI for Adhi Mail API
import { Hono } from "hono";

export const openapiRouter = new Hono();

export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "Adhi Mail Developer API",
    version: "1.0.0",
    description: "Professional email productivity platform for developers running 100% on Cloudflare without R2.",
    contact: {
      name: "Adhi Mail Platform",
      url: "https://itzadhi.in",
    },
  },
  servers: [
    {
      url: "/api/v1",
      description: "Current Worker environment",
    },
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
    "/auth/request-otp": {
      post: {
        summary: "Request login or registration OTP code",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { type: "object", properties: { email: { type: "string", format: "email" }, displayName: { type: "string" } }, required: ["email"] } } },
        },
        responses: { 200: { description: "Code sent" }, 403: { description: "Account suspended" } },
      },
    },
    "/auth/verify-otp": {
      post: {
        summary: "Verify code and obtain session",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { type: "object", properties: { email: { type: "string" }, code: { type: "string" } }, required: ["email", "code"] } } },
        },
        responses: { 200: { description: "Session created" }, 401: { description: "Invalid code" } },
      },
    },
    "/auth/me": {
      get: {
        summary: "Get current user profile and role",
        responses: { 200: { description: "Current user profile" } },
      },
    },
    "/users": {
      get: { summary: "List users in workspace (Owner/Admin only)", responses: { 200: { description: "List of users" } } },
    },
    "/users/invite": {
      post: {
        summary: "Invite user with role",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { type: "object", properties: { email: { type: "string" }, role: { type: "string" } }, required: ["email", "role"] } } },
        },
        responses: { 201: { description: "Invite created with one-time token" } },
      },
    },
    "/mailboxes": {
      get: { summary: "List mailboxes visible to caller", responses: { 200: { description: "List of mailboxes" } } },
      post: { summary: "Create new mailbox", responses: { 201: { description: "Mailbox created" } } },
    },
    "/mailboxes/{mailboxId}/messages": {
      get: {
        summary: "List messages with pagination and folder filter",
        parameters: [
          { name: "mailboxId", in: "path", required: true, schema: { type: "string" } },
          { name: "folder", in: "query", schema: { type: "string", default: "inbox" } },
          { name: "limit", in: "query", schema: { type: "integer", default: 50 } },
          { name: "offset", in: "query", schema: { type: "integer", default: 0 } },
        ],
        responses: { 200: { description: "List of messages" } },
      },
      post: {
        summary: "Send email message",
        parameters: [{ name: "mailboxId", in: "path", required: true, schema: { type: "string" } }],
        responses: { 201: { description: "Message sent and stored" } },
      },
    },
    "/mailboxes/{mailboxId}/messages/{id}": {
      get: { summary: "Get email message and attachments metadata", responses: { 200: { description: "Message details" } } },
      patch: { summary: "Update read/starred/folder status", responses: { 200: { description: "Updated" } } },
      delete: { summary: "Delete message", responses: { 204: { description: "Deleted" } } },
    },
    "/mailboxes/{mailboxId}/messages/{id}/attachments/{attachmentId}": {
      get: {
        summary: "Download attachment binary from KV (or 410 if > 5MB)",
        responses: { 200: { description: "Attachment binary stream" }, 410: { description: "Attachment exceeds 5MB limit" } },
      },
    },
    "/mailboxes/{mailboxId}/aliases": {
      get: { summary: "List project aliases", responses: { 200: { description: "List of aliases" } } },
      post: { summary: "Create project alias with expiry", responses: { 201: { description: "Alias created" } } },
    },
    "/mailboxes/{mailboxId}/rules": {
      get: { summary: "List mailbox rules", responses: { 200: { description: "List of rules" } } },
      post: { summary: "Create matching rule", responses: { 201: { description: "Rule created" } } },
    },
    "/mailboxes/{mailboxId}/search": {
      get: {
        summary: "Full-text search messages using SQLite FTS5",
        parameters: [
          { name: "mailboxId", in: "path", required: true, schema: { type: "string" } },
          { name: "query", in: "query", required: true, schema: { type: "string" } },
        ],
        responses: { 200: { description: "FTS search results" } },
      },
    },
    "/webhooks": {
      get: { summary: "List webhooks", responses: { 200: { description: "List of webhooks" } } },
      post: { summary: "Create webhook with signing secret", responses: { 201: { description: "Webhook created" } } },
    },
    "/api-keys": {
      get: { summary: "List scoped API keys", responses: { 200: { description: "List of keys" } } },
      post: { summary: "Generate new scoped API key", responses: { 201: { description: "Key generated" } } },
    },
    "/audit": {
      get: { summary: "View audit log", responses: { 200: { description: "Audit log entries" } } },
    },
    "/ai/summarize": {
      post: {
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
        summary: "Generate or refine an email draft with Workers AI",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { type: "object", properties: { mode: { type: "string", enum: ["new", "reply", "polish", "shorter", "formal"] }, prompt: { type: "string" }, currentDraft: { type: "string" } } } } },
        },
        responses: { 200: { description: "Generated HTML email draft" } },
      },
    },
  },
};

openapiRouter.get("/openapi.json", (c) => c.json(openApiSpec));

// Modern Scalar Interactive API Reference UI
openapiRouter.get("/", (c) => {
  const html = `<!doctype html>
<html>
  <head>
    <title>Adhi Mail API Reference</title>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link rel="icon" type="image/png" href="/adhi-logo.png" />
    <style>
      body { margin: 0; background: #09090b; }
    </style>
  </head>
  <body>
    <script
      id="api-reference"
      data-url="/api/docs/openapi.json"
      data-configuration='{"theme":"purple","layout":"modern"}'></script>
    <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
  </body>
</html>`;
  return c.html(html);
});

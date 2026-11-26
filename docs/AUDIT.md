# Audit Report: Adhi Mail Repository

**Date:** 2026-11-26  
**Auditor:** Principal Full-Stack Engineer & Cloudflare Specialist  
**Repository:** https://github.com/itzadhi/adhi-mail.git  

---

## 1. Executive Summary

Adhi Mail is a Cloudflare Workers-based self-hosted email application originally derived from Cloudflare's `agentic-inbox` project. It currently employs a Durable Object-centric architecture where each mailbox is an isolated SQLite database inside a `MailboxDO` Durable Object, with metadata stored in a `MailboxDirectory` Durable Object.

The platform provides a solid foundation with React 19 / React Router v7 on the frontend and Hono on the Workers runtime. However, it currently lacks multi-tenant hierarchy, structured relational storage (D1), attachment tiered caching (KV), developer productivity engines (rules, notification parsing, aliases, webhooks), OpenAPI documentation, a unified CLI, and production media assets.

---

## 2. Codebase & Directory Structure

```
├── app/                  # React 19 + React Router v7 frontend
│   ├── components/       # Email UI panels, TipTap editor, sidebar, avatar
│   ├── hooks/            # Compose and UI Zustand stores
│   ├── routes/           # Mailbox views, login, search
│   └── services/         # Client-side API fetchers
├── assets/source/        # Source media (107925-678526810.mp4)
├── public/               # Static assets (logo, favicon)
├── shared/               # Shared constants (folders, date formatting)
├── workers/              # Cloudflare Workers backend (Hono + DO)
│   ├── app.ts            # Entrypoint, session/OTP auth, SSR handler
│   ├── index.ts          # Mailbox REST API routes & receiveEmail handler
│   ├── directory/        # MailboxDirectory DO for listing mailboxes
│   ├── durableObject/    # MailboxDO containing per-mailbox SQLite
│   ├── agent/            # AIChatAgent DO for AI drafting
│   └── mcp/              # Model Context Protocol server endpoint
├── wrangler.jsonc        # Worker bindings (DO, Send Email, AI)
└── package.json          # Dependencies & build scripts
```

---

## 3. Existing Architecture & Limitations

### 3.1 Storage
- **Current State:** Mailbox metadata and authentication OTPs/API keys live in `MailboxDirectory` (DO storage). Emails and attachment data live inside per-mailbox SQLite databases in `MailboxDO`.
- **Limitation:** Per-mailbox SQLite prevents cross-mailbox search, global audit logging, workspace-level permissions, and relational integrity. No D1 database is configured. Attachments are stored as binary chunks in DO storage rather than structured KV with TTL.

### 3.2 Authentication & Access Control
- **Current State:**
  - Email OTP login generates an HMAC session cookie (`adhi_session`).
  - Personal API keys are hashed and stored in DO storage.
  - Global `ADHI_API_KEY` provides blanket superuser access.
  - Optional Cloudflare Access JWT validation headers.
- **Deficiencies:**
  - No RBAC or hierarchy (`Workspace > Mailbox > Alias`).
  - No permanent Owner seed (`itz.adhi206`).
  - No roles (`Owner`, `Admin`, `Member`, `Viewer`, `API-only`).
  - No fine-grained permissions, no invite token lifecycle, and no audit trail.

### 3.3 Inbound Email & Outbound Delivery
- **Inbound:** Handled via Cloudflare Email Routing → Worker `email` event → `receiveEmail` → `postal-mime` parsing → direct write to `MailboxDO`.
- **Outbound:** Cloudflare `send_email` binding (`EMAIL`).
- **Deficiencies:** No queue-based asynchronous buffering, no dev-notification parsing, no project alias routing, no 5MB attachment threshold handling, no body truncation guard (~1MB).

### 3.4 Developer Productivity Features
- **Missing entirely:**
  - Automated rules engine (matching sender/subject/body/headers → actions).
  - Dev-notification parser (extracting PRs, build status, stack traces, OTPs, magic links from GitHub, GitLab, Sentry, Vercel, PagerDuty, CI).
  - Project aliases (`project-x@domain`) with auto-expiry.
  - HMAC-signed outgoing webhooks with Queue retries and delivery logs.
  - Daily/weekly digests and snooze reminders.
  - OpenAPI 3.1 auto-generation and Swagger docs.
  - Command-line interface (`adhimail`).

### 3.5 Media & Assets
- Source video `107925-678526810.mp4` (~62 MB) resides in `assets/source/`.
- No optimized web variants (MP4/WebM 1080p/720p muted under 8MB) or WebP poster frames exist in `public/media/`.

---

## 4. Modernization & Migration Roadmap

1. **Batch 1:** Establish D1 schema, versioned migrations via Wrangler, KV namespace bindings, seed `itz.adhi206` as permanent Owner, and build the RBAC policy engine (`Workspace > Mailbox > Alias`).
2. **Batch 2:** Inbound Email Worker with PostalMime, Queue buffering, attachment tiering (KV <= 5MB with 30d TTL; > 5MB metadata-only), body truncation (~1MB limit), and D1-backed message API.
3. **Batch 3:** Rules engine, project aliases, HMAC-signed webhooks with Queue retries, scoped rotatable API keys, and comprehensive audit logging.
4. **Batch 4:** OpenAPI 3.1 specification via `zod-openapi`, `/api/docs` documentation UI, rate limiting (KV/DO), idempotency keys, and security hardening.
5. **Batch 5:** `adhimail` TypeScript CLI with login/logout, whoami, config, and complete resource commands.
6. **Batch 6:** CLI API testing suite (`test run`, `test generate`, `test permissions` matrix runner).
7. **Batch 7:** Developer-grade dark UI, command palette (`Cmd+K`), keyboard shortcuts (`j`/`k`), and background video integration with `prefers-reduced-motion` poster fallback.
8. **Batch 8:** CI/CD GitHub Actions (lint, typecheck, tests, migration check, deploy), deployment documentation, and final QA verification.

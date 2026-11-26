# Architectural Decisions: Adhi Mail

## ADR-001: 100% Cloudflare Architecture Without R2
- **Context:** The product must operate as a developer email productivity platform running entirely on Cloudflare without using R2 or external paid storage.
- **Decision:**
  - **D1 (SQLite at the Edge):** Serves as the primary relational database for workspaces, users, roles, mailboxes, aliases, rules, threads, messages (parsed text + sanitized HTML), attachment metadata, audit logs, and SQLite FTS5 search index.
  - **KV (Key-Value Store):** Stores transient and cache data: user sessions, per-user/per-IP rate limiting counters, and small attachment binaries (<= 5 MB) with a default 30-day expiration TTL (`expirationTtl: 2592000`).
  - **Durable Objects:** Retained for real-time live inbox notifications (WebSocket/SSE) and stateful concurrency where required.
  - **Attachments > 5 MB:** Stored as metadata only with status `not_stored_too_large` in D1 and clearly marked in UI and API responses.
  - **Message Body Limit:** Truncated at 1,000,000 characters (~1 MB) with a `is_truncated = 1` boolean flag.

## ADR-002: Access Control & Hierarchy Model
- **Context:** Access must be strictly restricted. Only `itz.adhi206` has access initially and is the permanent Owner.
- **Decision:**
  - Permanent Owner seeded with username/identifier `itz.adhi206` and email `itz.adhi206@gmail.com`.
  - Immutable Owner rule: Enforcement at the policy layer (`policy.ts`) preventing demotion, suspension, or deletion of `itz.adhi206`.
  - Hierarchy: `Workspace > Mailbox > Alias`. Permissions inherit downward; an explicit deny overrides an inherited allow.
  - Role Matrix:
    - **Owner:** Full system control, billing, workspace deletion, admin management.
    - **Admin:** User invites, mailbox/alias management, rules, webhooks, API keys, audit log.
    - **Member:** Read/send mail in assigned mailboxes, personal rules/labels/aliases/keys, snooze/reminders.
    - **Viewer:** Read-only access to assigned mailboxes/threads, search.
    - **API-only:** Scoped token access without UI session capability.

## ADR-003: Video Asset Encoding & Delivery
- **Context:** High-resolution source background video `assets/source/107925-678526810.mp4` (~62 MB) must be web-ready, muted, without audio tracks, under 8 MB per file, and served via Workers Assets.
- **Decision:**
  - Output variants produced into `public/media/`:
    - `bg-1080p.mp4` (H.264, 1920x1080, muted, crf 28, < 8MB)
    - `bg-720p.mp4` (H.264, 1280x720, muted, crf 28, < 8MB)
    - `bg-1080p.webm` (VP9, 1920x1080, muted, crf 36, < 8MB)
    - `bg-720p.webm` (VP9, 1280x720, muted, crf 36, < 8MB)
    - `bg-poster.webp` (WebP poster image extracted from first keyframe)
  - Served through Workers Assets with `Cache-Control: public, max-age=31536000, immutable`.
  - Client component respects `prefers-reduced-motion` and falls back directly to the poster image.

## ADR-004: Inbound Email Routing & Asynchronous Queueing
- **Context:** Incoming emails must be reliably parsed, filtered, routed, and indexed without timing out Worker invocations.
- **Decision:**
  - `email()` worker event reads stream, parses headers and structure with PostalMime.
  - Enqueues to `EMAIL_QUEUE` for processing: dev-notification classification, rules evaluation, attachment extraction to KV, D1 persistence, and webhook dispatch.
  - Eliminates message drop risk during heavy bursts.

## ADR-005: Developer Productivity Engines
- **Context:** Platform tailored for developers needing deep integration with developer workflows.
- **Decision:**
  - **Dev Notification Parser:** Regex & heuristic extractor for GitHub (PRs, reviews, issues, CI runs), GitLab, Sentry (stack traces, issue IDs), Vercel, PagerDuty, and Cloudflare alerts, plus OTP / magic link detection.
  - **Rules Engine:** Declarative JSON conditions (`sender`, `recipient`, `subject`, `headers`, `body`) executing actions (`label`, `archive`, `forward`, `webhook`, `auto-reply`, `create-issue`).
  - **Project Aliases:** Format `project-x@domain` mapped to mailboxes with auto-expiration dates and alias-specific rules.
  - **Webhooks:** Ed25519 or HMAC-SHA256 signed payloads dispatched through Cloudflare Queues with exponential backoff retries and execution audit logs in D1.

## ADR-006: API-First & CLI Strategy
- **Context:** Complete parity between UI, external consumers, and CLI.
- **Decision:**
  - Single source of truth for schemas: `zod-openapi` generates OpenAPI 3.1 specification served at `/api/docs` via Swagger/Scalar UI.
  - `adhimail` CLI written in TypeScript under `/cli`, supporting `npx adhimail` execution.
  - CLI includes complete API test runner (`adhimail test run`), OpenAPI generator, and permission matrix verification suite.

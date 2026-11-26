# Adhi Mail

<div align="center">
  <img src="./public/adhi-logo.png" alt="Adhi Mail Logo" width="96" height="96" style="border-radius: 20px;" />
  <h3>The Developer Email Productivity Platform</h3>
  <p><em>Running 100% on Cloudflare without R2</em></p>
</div>

---

## 1. Overview

**Adhi Mail** is an email productivity platform engineered specifically for developers, engineering teams, and automated infrastructure. Built from the ground up on Cloudflare Workers, Adhi Mail operates with **zero external paid storage dependencies and strictly no R2 buckets**, leveraging edge-native primitives:

- **Runtime:** Cloudflare Workers (Hono + TypeScript), UI served via Workers Assets.
- **Relational Storage:** Cloudflare D1 (SQLite) with SQLite FTS5 for sub-millisecond search across mailboxes, threads, messages, attachment metadata, audit logs, and rules.
- **Cache & Tiered Storage:** Cloudflare KV for high-throughput sessions, per-user/IP rate limiting, and attachment storage (<= 5 MB with 30-day TTL).
- **Inbound Processing:** Cloudflare Email Routing → Email Worker stream reading via PostalMime → Dev notification classifier → Rules Engine → Cloudflare Queues buffer.
- **Outbound Delivery:** Cloudflare `send_email` binding (`EMAIL`) with full threading headers (`In-Reply-To`, `References`).
- **Async & State:** Cloudflare Queues for webhook retries and message delivery; Cron Triggers for digests and maintenance; Durable Objects for real-time live inbox notifications.
- **Zero-Trust Security:** Strict RBAC hierarchy (`Workspace > Mailbox > Alias`), Cloudflare Access JWT validation, signed session cookies, scoped rotatable API keys, and comprehensive audit logs.

---

## 2. Architecture

```
                    ┌─────────────────────────────────────────┐
                    │       Cloudflare Email Routing          │
                    └───────────────────┬─────────────────────┘
                                        │ (Inbound Email Stream)
                                        ▼
                    ┌─────────────────────────────────────────┐
                    │           Adhi Email Worker             │
                    │   - PostalMime stream parser            │
                    │   - Dev notification extractor          │
                    │   - Body truncation guard (~1MB cap)    │
                    └─────────┬───────────────────┬───────────┘
                              │                   │
                     (<= 5MB) │                   │ (> 5MB Metadata Only)
                              ▼                   ▼
                    ┌──────────────────┐ ┌────────────────────┐
                    │  Cloudflare KV   │ │   Cloudflare D1    │
                    │ - Attachments    │ │ - Users & Roles    │
                    │ - Sessions       │ │ - Mailboxes        │
                    │ - Rate limits    │ │ - Project Aliases  │
                    │ - OTP hashes     │ │ - Messages/Threads │
                    └──────────────────┘ │ - FTS5 Search Index│
                                         │ - Rules & Webhooks │
                                         │ - Audit Trail      │
                                         └────────┬───────────┘
                                                  │
                                                  ▼
                                         ┌────────────────────┐
                                         │  Cloudflare Queue  │
                                         │ - HMAC Webhooks    │
                                         │ - Retry Backoff    │
                                         └────────────────────┘
```

---

## 3. Access Control Hierarchy & Role Matrix

Adhi Mail enforces a strict **Workspace > Mailbox > Alias** hierarchy where permissions inherit downward and an explicit deny overrides an inherited allow.

The permanent, immutable Owner is **`itz.adhi206`** (`itz.adhi206@gmail.com`), seeded directly in D1 migrations. The permanent owner cannot be demoted, suspended, or deleted. All other access is denied by default and granted only through expiring invitation tokens.

| Role | Permissions | Restrictions |
|---|---|---|
| **Owner** (`itz.adhi206` only) | Everything: billing, workspace settings, manage Admins, rotate secrets, view audit logs, delete workspace. | Cannot be demoted, suspended, or deleted. |
| **Admin** | Invite/suspend/revoke Members, Viewers, API-only; manage mailboxes, aliases, rules, webhooks, API keys; view audit log. | Cannot touch the Owner, create/modify other Admins, change workspace settings, or delete workspace. |
| **Member** | Read/send mail in assigned mailboxes; manage personal rules, labels, aliases, personal API keys; snooze/reminders. | Cannot invite or manage users, manage webhooks, view audit log, or access unassigned mailboxes. |
| **Viewer** | Read-only access to assigned mailboxes/threads, full-text search. | Cannot send, delete, edit rules, create keys, or access unassigned mailboxes. |
| **API-only** | Executes strictly within granted scopes (e.g. `mailboxes:read`, `mailboxes:send`). | No UI login capability; cannot manage users or keys. |

---

## 4. Developer Productivity Features

- **Dev-Notification Parser:** Automatically extracts PR numbers, issue IDs, repository links, build statuses, Sentry stack traces, and one-click copy OTP verification codes and magic links from GitHub, GitLab, Sentry, Vercel, Cloudflare, PagerDuty, and JIRA.
- **Rules Engine:** Declarative pattern matching on `sender`, `recipient`, `subject`, `headers`, and `body` with actions: `label`, `archive`, `forward`, `webhook`, `auto-reply`.
- **Project Aliases:** Create isolated `project-x@yourdomain.com` addresses with optional auto-expiration and alias-level rules.
- **HMAC-Signed Webhooks:** Dispatches event payloads (`message.received`, etc.) signed with HMAC-SHA256 headers (`X-Adhi-Signature`), buffered through Cloudflare Queues with exponential retry backoff.
- **Keyboard-First Interface:** Full `Cmd+K` command palette, `j`/`k` email navigation, dark theme, and high-performance looping background video with `prefers-reduced-motion` poster fallback.
- **FTS5 Full-Text Search:** Instant keyword search across message subjects, senders, recipients, and bodies powered by SQLite FTS5.

---

## 5. CLI Tool (`adhimail`)

Adhi Mail includes a TypeScript CLI under `/cli`:

```bash
# Authentication
adhimail login [email]
adhimail logout
adhimail whoami

# Resources
adhimail mailboxes list
adhimail mailboxes create <email> <name>
adhimail messages list <mailboxId>
adhimail send <mailboxId> <to> <subject> <body>
adhimail aliases create <mailboxId> <prefix> [name]
adhimail rules list <mailboxId>
adhimail webhooks create <name> <url> [events...]
adhimail users invite <email> <role>
adhimail keys create <name> [scopes...]
adhimail audit

# Live Stream & Search
adhimail search <mailboxId> <query>
adhimail tail <mailboxId>

# API Testing Suite
adhimail test run tests/fixtures/sample-suite.json
adhimail test generate adhimail-tests.json
adhimail test permissions
```

---

## 6. API Reference (OpenAPI 3.1)

Interactive documentation and the complete OpenAPI 3.1 schema are served directly from the Worker:

- **Swagger/Scalar UI:** `https://mail.itzadhi.in/api/docs`
- **Raw OpenAPI JSON:** `https://mail.itzadhi.in/api/docs/openapi.json`

---

## 7. Media & Background Video

Web-optimized video assets are served via Workers Assets at `/media/*` with long immutable cache headers:

- `public/media/bg-1080p.mp4` (H.264, muted, < 8 MB)
- `public/media/bg-1080p.webm` (VP9, muted, < 8 MB)
- `public/media/bg-720p.mp4` (H.264, muted, < 8 MB)
- `public/media/bg-720p.webm` (VP9, muted, < 8 MB)
- `public/media/bg-poster.webp` (Poster frame with `prefers-reduced-motion` fallback)

---

## 8. Deployment

See [`docs/DEPLOY.md`](docs/DEPLOY.md) for full deployment instructions, Cloudflare dashboard steps, and required secrets.

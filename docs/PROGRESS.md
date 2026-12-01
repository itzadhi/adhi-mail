# Progress Log: Adhi Mail

## Done
- **Batch 1: Audit, Schema, Media, & RBAC Core**
  - Audited repository architecture and documented findings (`docs/AUDIT.md`, `docs/DECISIONS.md`).
  - Encoded background video into 4 web variants (<8MB each) + WebP poster in `public/media/`.
  - Configured Cloudflare bindings (`wrangler.jsonc`) for D1, KV, Queues, Cron, and Workers Assets.
  - Implemented versioned D1 migrations (`migrations/0001_initial_schema.sql`, `migrations/0002_seed_owner.sql`).
  - Seeded permanent Owner `itz.adhi206` (`itz.adhi206@gmail.com`).
  - Auth policy and permission matrix hierarchy (`workers/auth/roles.ts`, `workers/auth/policy.ts`).
- **Batch 2: Inbound Pipeline & Message Storage**
  - Email Worker with PostalMime parsing (`workers/inbound/pipeline.ts`).
  - Storage tiering: KV for attachments <= 5MB (30d TTL); attachments > 5MB stored as metadata only (`storage_type: "too_large"`).
  - Body truncation capped at ~1MB (`body_truncated = 1`).
  - Dev-notifications parser (`workers/inbound/dev-notifications.ts`) for GitHub, GitLab, Sentry, Vercel, Cloudflare, PagerDuty, JIRA, OTP codes, and magic links.
- **Batch 3: Rules Engine, Aliases, Webhooks, & Audit Log**
  - Inbound rules engine (`workers/inbound/rules.ts`) matching sender, subject, body, and headers.
  - Project aliases with auto-assignment and expiration.
  - HMAC-signed webhook delivery dispatcher with exponential backoff retries (`workers/webhooks/dispatcher.ts`).
  - Audit logging for all privileged actions (`workers/db/client.ts`).
- **Batch 4: REST API, OpenAPI 3.1, & Hardening**
  - Modular REST API under `/api/v1` with Zod validation.
  - OpenAPI 3.1 specification and Scalar interactive UI at `/api/docs`.
  - Security headers, KV rate limiting, request IDs, locked-down CORS.
- **Batch 5: CLI Core & Resource Commands**
  - TypeScript CLI (`adhimail`) built with esbuild under `cli/dist/adhimail.js`.
  - Commands: `login`, `logout`, `whoami`, `config`, `mailboxes`, `aliases`, `messages`, `threads`, `rules`, `webhooks`, `users`, `roles`, `keys`, `audit`, `send`, `search`.
- **Batch 6: CLI API-Testing Suite & Permissions Matrix**
  - `adhimail test run`: YAML/JSON collection executor with assertions, retries, and JUnit/JSON/pretty reporters.
  - `adhimail test generate`: Generates test collections from OpenAPI spec.
  - `adhimail test permissions`: 45/45 assertions passed verifying Workspace > Mailbox > Alias hierarchy and immutable Owner.
- **Batch 7: Keyboard-First UI & Video Background**
  - Full-bleed responsive video background component (`app/components/BackgroundVideo.tsx`) with `prefers-reduced-motion` poster fallback.
  - Command palette (`app/components/CommandPalette.tsx`) with `Cmd+K` / `Ctrl+K` hotkey.
  - Integrated into login, mailbox, and home routes.
- **Batch 8: CI/CD & Production Docs**
  - GitHub Actions CI workflow (`.github/workflows/ci.yml`) and deploy workflow (`.github/workflows/deploy.yml`).
  - Deployment and operations guide (`docs/DEPLOY.md`).
  - Environment variable template (`.env.example`).
  - Comprehensive README (`README.md`).
- **Batch 9: Frontend & REST API Integration Hardening**
  - Removed legacy DO router intercepting `/api/v1/mailboxes/*` in `workers/app.ts`.
  - Added folder endpoints (`GET /:mailboxId/folders`) returning accurate folder lists and unread message counts.
  - Aligned data shapes across messages, threads, and search routes with dual-casing (`camelCase` and `snake_case`) and flexible wrappers.
  - Added Cloudflare Access Zero Trust auto-auth integration via `cf-access-authenticated-user-email`.
  - Added automatic 401 redirect to `/login` in UI routes.
  - Added dedicated `/api/v1/health` and `/api/v1/config` endpoints.
  - Live deployed to `mail.itzadhi.in` (Worker version `3c3b7e09-0893-4262-9084-e5e68bb8ac9c`).
- **Batch 10: Developer Control Plane & Video UI Upgrade**
  - Removed legacy `url('/adhi-background.png')` CSS overrides blocking `<BackgroundVideo />`.
  - Upgraded `app/index.css` & `app/components/BackgroundVideo.tsx` with obsidian developer design tokens and subtle blurred looping video background.
  - Transformed `/` (`app/routes/home.tsx`) into a multi-tab Developer Workspace Console (Mailboxes, Aliases, Rules, Webhooks, API Keys, Team & RBAC, Security Audit Log) using modular components under `app/components/console/`.
  - Upgraded `login.tsx`, `CommandPalette.tsx` (context-aware mailbox/workspace navigation), `Sidebar.tsx`, `Header.tsx` (`/` search shortcut), and `email-list.tsx` (`j`/`k`/`c`/`r`/`s` keyboard navigation + dev notification badges).
  - Added `DevNotificationBar` (`app/components/DevNotificationBar.tsx`) for 1-click OTP / magic link copying, PR/CI status badges, and stack trace inspection.
  - Added `authMiddleware` to `/api/v1/auth/me` so UI loads active user role dynamically.
- **Batch 11: Rust WASM API, Unified Video Background, Contrast & Multi-User Access**
  - Built pure-Rust `wasm32-unknown-unknown` API core (`rust-api/` -> `workers/rust/adhi_mail_api.wasm`, 47 KB) handling route dispatch, RBAC policy enforcement, health/config endpoints, SHA-256, and dev-notification parsing (`X-Adhi-Runtime: rust-wasm`).
  - Unified crisp login `<BackgroundVideo />` across all pages (`login`, `home`, `mailbox`, `invite`), removed AI right sidebar, API docs clutter, and extra telemetry cards.
  - Fixed high-contrast dark theme tokens across Kumo controls, `<select>/<option>` dropdowns, dialogs, and sandboxed `EmailIframe`.
  - Fixed multi-user access: loaded `mailbox_members` permissions in `authMiddleware`, exempted `/api/v1/users/invite/preview` & `/invite/accept` from auth, added `/invite` frontend route (`app/routes/invite.tsx`), direct `POST /api/v1/users`, `PUT /api/v1/users/:id/mailboxes`, and `AUTH_ALLOWED_EMAILS` auto-provisioning.
  - Live deployed to `mail.itzadhi.in` (Version `30e97722-78ea-423e-9ea6-23cf2863dbf6`).
- **Batch 12: Open Registration, Seamless Workers AI, Rich Compose & Image Hydration**
  - Opened registration & sign-in on `/login` (`workers/api/routes/auth.ts`, `app/routes/login.tsx`): removed invitation gate so any user can register via OTP and receive an auto-provisioned `@itzadhi.in` mailbox.
  - Restored & expanded OpenAPI 3.1 Docs (`/api/docs`, `workers/api/openapi.ts`) with links across Home, Sidebar, and Command Palette.
  - Fixed email HTML & image rendering (`EmailIframe.tsx`, `EmailAttachmentList.tsx`): authenticated inline attachment hydration (`data:` URIs inside `srcdoc`), Dark/Light reader toggle, and visual image attachment thumbnails.
  - Completed Compose (`ComposePanel.tsx`, `RichTextEditor.tsx`, `useComposeForm.ts`, `workers/api/routes/messages.ts`): full rich-text toolbar (headings, alignment, code, highlight, inline image upload), file attachments (<=5MB in KV + drag-and-drop), alias sender selection, and real outbound delivery for Send, Reply, and Forward.
  - Integrated Workers AI (`workers/api/routes/ai.ts`, `EmailAiInsights.tsx`, `ComposePanel.tsx`, toggleable `AgentSidebar` drawer) for 1-click thread summarization, smart replies, and inline AI draft writing/polishing.
  - Live deployed to `mail.itzadhi.in` (Version `1d400a8d-5fde-4179-a41f-c7bea18dd704`).
- **Batch 13: Branded API Docs Styling**
  - Updated `/api/docs` (`workers/api/openapi.ts`) with the Adhi Mail looping video background (`/media/bg-1080p.webm`, `/media/bg-poster.webp`), translucent glassmorphic Scalar CSS theme, and workspace top navigation bar.
  - Live deployed to `mail.itzadhi.in` (Version `6cf52d6f-3352-4dd3-b6f9-7d43fb1f7f5c`).
- **Batch 14: Workers AI Reliability, D1 Agent Tools, & Strict OTP Parsing**
  - Fixed `500` errors on `/api/v1/ai/summarize` and `/api/v1/ai/draft` (`workers/api/routes/ai.ts`) by handling empty/null/long inputs via `.nullish()` schemas, switching to supported Workers AI model fallback chain (`@cf/meta/llama-3.1-8b-instruct-fast`, `llama-3.1-8b-instruct`, `llama-3.2-3b-instruct`), and adding global Hono `onError` JSON error handling (`workers/api/index.ts`).
  - Fixed `EmailAgent` and shared agent tools (`workers/agent/index.ts`, `workers/lib/tools.ts`, `workers/lib/ai.ts`) to query live D1 mailbox records (`Database(env.DB)`) instead of the legacy `MailboxDO` store and removed unsupported `@cf/moonshotai/kimi-k2.5` / `llama-4-scout` model references.
  - Replaced bare 6-digit regexes with context-aware OTP extraction across TypeScript (`workers/inbound/dev-notifications.ts`), Rust WASM (`rust-api/src/dev_parser.rs`), and message read endpoints (`workers/api/routes/messages.ts`) so non-OTP 6-digit numbers and CSS hex colors (`#123456`) never show an `OTP` badge.
  - Live deployed to `mail.itzadhi.in` (Version `e42b78fb-6bb8-4922-9500-c7abc2501f94`).

## Status: Deployed to Production
- **D1 Database:** `adhi-mail-db` (`0ae8b4a9-1d3b-43c1-bc72-30d0f55d2719`) with migrations `0001` and `0002` applied.
- **KV Namespace:** `KV` (`4b2be9adf030486ca89ffdf429ee1379`).
- **Queues:** `adhi-mail-inbound` and `adhi-mail-webhooks`.
- **Worker:** `agentic-inbox` deployed to `mail.itzadhi.in`.
- **Secrets Configured:** `ADHI_AUTH_SECRET`, `ADHI_API_KEY`, `WEBHOOK_SIGNING_SECRET`, `TEAM_DOMAIN`, `POLICY_AUD`.
- **Assets:** Full UI and video media assets deployed via Workers Assets.

## Next
- Configure Cloudflare Email Routing catch-all to route to the deployed Worker.

## Known Issues / Blockers
- None. All 25 unit/integration tests and 45 permission matrix checks pass cleanly.

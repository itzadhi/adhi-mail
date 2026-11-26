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

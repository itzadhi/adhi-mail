# Lessons Learned: Adhi Mail

### 1. Video Transcoding CRF vs. Bitrate Capping
- **Bug / Failure:** Initial ffmpeg transcode of 1080p and 720p H.264 video exceeded the 8MB Workers Assets target (1080p was ~30.5MB).
- **Root Cause:** Constant Rate Factor (`-crf 26`) without an explicit maxrate allows complex video scenes to balloon file size.
- **Preventive Rule:** For strict asset file-size caps, always combine CRF with average bitrate and peak rate flags (e.g. `-b:v 1400k -maxrate 1600k -bufsize 3200k`).

### 2. OTP Code Regex False Negatives
- **Bug / Failure:** Dev notification parser failed to extract OTP codes from emails formatted as `Use 482910 to verify your login`.
- **Root Cause:** Regex required exact keywords like `code:` or `pin:`, missing conversational sentence prefixes like `use <digits>`.
- **Preventive Rule:** Include conversational action verbs (`(?:use|enter|code|pin|token|otp)`) and trailing word boundaries when matching verification numbers.

### 3. esbuild Shebang Duplication
- **Bug / Failure:** CLI binary failed to execute with syntax error `#!/usr/bin/env node` appearing on line 2.
- **Root Cause:** esbuild `--banner:js="#!/usr/bin/env node"` inserted a shebang into a source file that already declared `#!/usr/bin/env node` on line 1.
- **Preventive Rule:** Only pass `--banner:js` if the entrypoint file does not already have a shebang; let esbuild preserve existing shebangs naturally.

### 4. Client Bundler Missing Transitive Peer Dependencies
- **Bug / Failure:** Vite SSR build failed with `Rollup failed to resolve import "@ai-sdk/react" from @cloudflare/ai-chat`.
- **Root Cause:** `@cloudflare/ai-chat` declares `@ai-sdk/react` as a peer dependency, which is not automatically installed in all npm tree configurations.
- **Preventive Rule:** Check package peer dependencies when bundling client UI libraries and install required peers explicitly.

### 5. ES Module Extensions in Native Node TS Runner
- **Bug / Failure:** Running `node --test tests/*.test.ts` failed when importing local `.ts` files that internally import other `.ts` files without explicit extensions (e.g., `import { ... } from "./roles"` inside `policy.ts`).
- **Root Cause:** Node's built-in type-stripper delegates relative module resolution to the standard ESM loader, which expects exact filenames unless an ESM resolver hook is active.
- **Preventive Rule:** Use `--import jiti/register` with `node --test` to enable transparent TypeScript extensionless ESM path resolution across deep nested project imports without polluting source code with non-standard `.ts` specifiers.

### 6. Legacy DO Directory Interception vs REST Router
- **Bug / Failure:** Frontend requests to `/api/v1/mailboxes/:id/*` returned 404 even though valid mailboxes existed in D1.
- **Root Cause:** `workers/app.ts` mounted `legacyApi` at `/` with middleware that checked the old Durable Object directory for `mailboxId` and rejected non-DO mailboxes.
- **Preventive Rule:** Never mount legacy catch-all routers over top-level API paths; keep the versioned REST API (`/api/v1`) isolated and pure.

### 7. Cloudflare D1 `.first()` TypeScript Typings
- **Bug / Failure:** Calling `.first<any>()` failed TypeScript compilation with TS2347 ("Untyped function calls may not accept type arguments").
- **Root Cause:** In `@cloudflare/workers-types`, `first()` is typed as an unparameterized method returning `Promise<Record<string, unknown> | null>`.
- **Preventive Rule:** Always cast the result with `(await stmt.first()) as T` rather than passing type parameters to `.first()`.

### 8. API Serialization & SPA Contract Alignment
- **Bug / Failure:** Frontend UI components failed to display folders, emails, and unread counts due to payload wrapper and casing discrepancies.
- **Root Cause:** REST API returned `{ messages: [] }` and `{ results: [] }` with snake_case keys, whereas SPA React Query hooks expected `Folder[]` with `unreadCount` and `{ emails: [] }` with camelCase fields.
- **Preventive Rule:** Dual-case serialize REST payloads (providing both snake_case and camelCase) and design frontend service adapters to handle both bare arrays and object-wrapped payloads gracefully.

### 9. Rust WASM `Box<[u8]>` Allocator & Multi-User Invite Routing
- **Bug / Failure:** (a) Calling `Vec::from_raw_parts(ptr, 0, len)` on packed Rust `String` caused `RuntimeError: unreachable` in WASM when `capacity > len`. (b) Invited users hit `401` on `invite/accept` and `403` on mailboxes because `authMiddleware` guarded `/v1/users/*` and never populated `assignedMailboxes` from D1.
- **Root Cause:** (a) Rust `format!()` allocates extra vector capacity beyond `len`. (b) Public invite routes lacked an auth exemption and `mailbox_members` query was omitted from session context hydration.
- **Preventive Rule:** Always convert Rust WASM string buffers via `into_boxed_slice()` / `Box::from_raw` so pointer length equals exact allocation size, and always hydrate resource-level ACLs (`mailbox_members`) during auth middleware.

### 10. Context-Free OTP Regexes & Workers AI Model/D1 Drift
- **Bug / Failure:** (a) Emails containing CSS hex colors (`#123456`), dates, or order numbers displayed `OTP` badges across the inbox. (b) `/api/v1/ai/*` returned `500` on empty/oversized inputs and `EmailAgent` used retired model IDs while querying an empty legacy Durable Object instead of D1.
- **Root Cause:** (a) Bare `/\b([0-9]{6})\b/` matched uncontextualized 6-digit numbers in raw HTML. (b) Hono lacked a global `onError` handler for `ZodError`, while `tools.ts` was never migrated off `MailboxDO`.
- **Preventive Rule:** Always strip HTML tags and require explicit verification keywords near numeric codes (both at ingest and serialization if legacy rows exist), back agent tools directly with D1, and pair Zod schemas with a global JSON `onError` handler and tested Workers AI fallback models.

### 11. D1 Foreign Key Order (`attachments.message_id` & `messages.thread_id`)
- **Bug / Failure:** Sending an email with an attachment (`AI Prac File (1)_merged.pdf`) or saving a draft failed with `D1_ERROR: FOREIGN KEY constraint failed: SQLITE_CONSTRAINT_FOREIGNKEY`.
- **Root Cause:** `attachments` declares `message_id REFERENCES messages(id)` and `messages` declares `thread_id REFERENCES threads(id)` and `folder_id REFERENCES folders(id)`, yet attachment inserts ran before `upsertThread`/`createMessage`, and the draft route skipped `upsertThread` while using raw email slugs instead of `mailbox.id`.
- **Preventive Rule:** Always perform D1 inserts strictly in parent-to-child foreign-key order (`mailbox -> folder -> thread -> message -> attachments`) and resolve canonical `mailbox.id` / `folder.id` before every write.

### 12. Strict TypeScript Buffer & Component Variant Contracts Under `tsc -b`
- **Bug / Failure:** `Uint8Array.from(...)` returned `Uint8Array<ArrayBufferLike>` incompatible with `BufferSource` in strict Workers TypeScript, and `SignatureSettings` / Kumo `Button` variants caused compile errors.
- **Root Cause:** Passing loosely typed buffers to WebCrypto `deriveBits` and assuming settings objects were raw strings or unsupported button variant names (`"danger"` vs `"destructive"`).
- **Preventive Rule:** Allocate WebCrypto inputs via `new Uint8Array(new ArrayBuffer(...))` and reuse generated UI component/schema types (`SignatureSettings`, `"destructive"`) directly.

### 13. Cloudflare KV Minimum `expirationTtl` (60 Seconds)
- **Bug / Failure:** `request-otp` and `register` threw `KV PUT failed: 400 Invalid expiration_ttl of 30. Expiration TTL must be at least 60.`
- **Root Cause:** Cloudflare KV rejects any `expirationTtl` below 60 seconds.
- **Preventive Rule:** Always pass `expirationTtl >= 60` to `env.KV.put()` and store a millisecond timestamp inside the value when enforcing sub-minute cooldowns (like 30s).

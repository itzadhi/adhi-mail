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

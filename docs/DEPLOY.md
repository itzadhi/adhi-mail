# Production Deployment Guide: Adhi Mail

This guide details end-to-end deployment of Adhi Mail to Cloudflare. Adhi Mail runs 100% on Cloudflare without R2, using D1 for relational storage/FTS5 search, KV for sessions/rate limiting/small attachments, Queues for async processing, and Workers Assets for frontend UI & video delivery.

---

## 1. Prerequisites

- A Cloudflare account with a custom domain (e.g., `itzadhi.in`).
- [Cloudflare Email Routing](https://developers.cloudflare.com/email-routing/) enabled on your domain.
- [Cloudflare Email Service](https://developers.cloudflare.com/email-service/) enabled for outbound email sending (`send_email` binding).
- [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/policies/access/) enabled for production security.
- Node.js 20+ and npm installed locally.

---

## 2. Cloudflare Dashboard Steps (Manual)

1. **Enable Email Routing:**
   - In Cloudflare Dashboard, navigate to your domain > **Email Routing**.
   - Create a Catch-All Rule: Action = `Send to a Worker`, Destination Worker = `agentic-inbox` (or your worker name).
2. **Enable Outbound Email Service:**
   - Ensure your domain has SPF, DKIM, and DMARC configured as guided by Cloudflare Email Routing.
   - Authorize Worker sending under **Email Routing > Settings**.
3. **Configure Cloudflare Access:**
   - Under Worker Settings > **Domains & Routes**, enable Cloudflare Access on `mail.itzadhi.in`.
   - Copy the generated `POLICY_AUD` (Audience tag) and `TEAM_DOMAIN` (e.g., `https://your-team.cloudflareaccess.com`).

---

## 3. Provision Cloudflare Storage & Queues

Run the following commands using Wrangler:

```bash
# 1. Create the D1 Relational Database
wrangler d1 create adhi-mail-db
# Copy the database_id into wrangler.jsonc under d1_databases

# 2. Create the KV Namespace
wrangler kv namespace create KV
# Copy the id into wrangler.jsonc under kv_namespaces

# 3. Create Cloudflare Queues
wrangler queues create adhi-mail-emails
wrangler queues create adhi-mail-webhooks
```

---

## 4. Set Worker Secrets

Set all required runtime secrets using `wrangler secret put`:

```bash
# 1. Cloudflare Access Policy Audience Tag
wrangler secret put POLICY_AUD

# 2. Cloudflare Access Team Domain
wrangler secret put TEAM_DOMAIN

# 3. Authentication & Session HMAC Secret (32+ random characters)
wrangler secret put ADHI_AUTH_SECRET

# 4. Superuser System API Key (optional fallback)
wrangler secret put ADHI_API_KEY

# 5. Outbound Webhook HMAC Signing Secret
wrangler secret put WEBHOOK_SIGNING_SECRET
```

---

## 5. Apply D1 Database Migrations

Apply versioned SQL migrations to production D1:

```bash
# Apply schema and seed permanent owner itz.adhi206
wrangler d1 migrations apply adhi-mail-db --remote
```

The migration automatically seeds `itz.adhi206` (`itz.adhi206@gmail.com`) as the permanent, immutable Owner.

---

## 6. Build & Deploy

```bash
# Build web app, assets, and CLI tool
npm run build

# Deploy Worker to Cloudflare
npm run deploy
```

---

## 7. CLI Setup (`adhimail`)

Install or link the CLI locally:

```bash
# Make adhimail executable globally
npm link

# Verify authentication
adhimail login

# Check status
adhimail whoami

# Test permission matrix
adhimail test permissions
```

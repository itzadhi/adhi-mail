// Worker Environment bindings and types for Adhi Mail
import type { Fetcher } from "@cloudflare/workers-types";

export interface Env extends Cloudflare.Env {
  // Secrets configured via wrangler secret put / .dev.vars
  POLICY_AUD: string;
  TEAM_DOMAIN: string;
  ADHI_AUTH_SECRET: string;
  ADHI_API_KEY: string;
  WEBHOOK_SIGNING_SECRET?: string;

  // Assets (Workers Assets)
  ASSETS?: Fetcher;
}

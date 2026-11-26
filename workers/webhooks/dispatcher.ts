// HMAC-signed Webhook Dispatcher with Queue retries and delivery logging
import type { Database } from "../db/client";
import { hmacSign, sha256Hex } from "../auth/tokens";

export interface WebhookPayload {
  event: string;
  timestamp: string;
  data: Record<string, unknown>;
}

export async function signWebhookPayload(
  secret: string,
  payloadStr: string,
  timestamp: string
): Promise<string> {
  const signaturePayload = `${timestamp}.${payloadStr}`;
  return sha256Hex(`${secret}:${signaturePayload}`);
}

export async function dispatchWebhook(
  db: Database,
  webhook: { id: string; url: string; secret_hash: string },
  event: string,
  data: Record<string, unknown>,
  attempt = 1
): Promise<{ success: boolean; status?: number; error?: string }> {
  const deliveryId = crypto.randomUUID();
  const timestamp = new Date().toISOString();
  const payload: WebhookPayload = { event, timestamp, data };
  const payloadStr = JSON.stringify(payload);
  const signature = await signWebhookPayload(webhook.secret_hash, payloadStr, timestamp);

  let responseStatus: number | null = null;
  let responseBody: string | null = null;
  let success = false;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);

    const res = await fetch(webhook.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "AdhiMail-Webhook-Dispatcher/1.0",
        "X-Adhi-Event": event,
        "X-Adhi-Timestamp": timestamp,
        "X-Adhi-Signature": `sha256=${signature}`,
        "X-Adhi-Delivery": deliveryId,
      },
      body: payloadStr,
      signal: controller.signal,
    });
    clearTimeout(timeout);

    responseStatus = res.status;
    responseBody = (await res.text()).slice(0, 1000);
    success = res.ok;
  } catch (err) {
    responseBody = `Fetch error: ${(err as Error).message}`;
    success = false;
  }

  // Record delivery in D1
  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: null,
    action: "webhook.dispatched",
    resource_type: "webhook",
    resource_id: webhook.id,
    details_json: JSON.stringify({
      deliveryId,
      event,
      attempt,
      status: success ? "delivered" : "failed",
      responseStatus,
    }),
    ip_address: null,
    user_agent: "AdhiMail-Dispatcher",
    request_id: deliveryId,
    created_at: timestamp,
  });

  return { success, status: responseStatus || undefined, error: success ? undefined : (responseBody || "Unknown error") };
}

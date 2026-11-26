// Cloudflare Queue Consumer & Cron Trigger Handler
import type { MessageBatch } from "@cloudflare/workers-types";
import type { Env } from "../types";
import { Database } from "../db/client";
import { dispatchWebhook } from "../webhooks/dispatcher";

export async function handleQueueMessage(
  batch: MessageBatch<any>,
  env: Env,
  ctx: ExecutionContext
): Promise<void> {
  const db = new Database(env.DB);

  for (const message of batch.messages) {
    try {
      const payload = message.body;

      if (batch.queue === "adhi-mail-webhooks" || payload.event) {
        // Find active webhooks for this event and mailbox
        const res = await env.DB.prepare(
          "SELECT * FROM webhooks WHERE is_active = 1 AND (mailbox_id IS NULL OR mailbox_id = ?1)"
        )
          .bind(payload.mailboxId || "")
          .all<any>();

        for (const webhook of res.results || []) {
          const events: string[] = JSON.parse(webhook.events_json || "[]");
          if (events.includes("*") || events.includes(payload.event)) {
            const result = await dispatchWebhook(
              db,
              webhook,
              payload.event,
              payload,
              message.attempts
            );

            if (!result.success && message.attempts < 5) {
              // Retry with backoff
              message.retry({ delaySeconds: Math.pow(2, message.attempts) * 10 });
            }
          }
        }
      }

      message.ack();
    } catch (err) {
      if (message.attempts < 5) {
        message.retry({ delaySeconds: 30 });
      } else {
        message.ack(); // Drop after max attempts
      }
    }
  }
}

export async function handleCronTrigger(
  event: ScheduledEvent,
  env: Env,
  ctx: ExecutionContext
): Promise<void> {
  const db = new Database(env.DB);
  const now = new Date().toISOString();

  // 1. Process Snoozed Emails (unsnooze if snoozed_until <= now)
  try {
    await env.DB.prepare(
      "UPDATE messages SET snoozed_until = NULL, folder_id = 'fld_inbox_primary' WHERE snoozed_until IS NOT NULL AND snoozed_until <= ?1"
    )
      .bind(now)
      .run();
  } catch {}

  // 2. Cleanup expired aliases (mark is_active = 0)
  try {
    await env.DB.prepare(
      "UPDATE aliases SET is_active = 0 WHERE expires_at IS NOT NULL AND expires_at <= ?1 AND is_active = 1"
    )
      .bind(now)
      .run();
  } catch {}

  // 3. Record maintenance audit entry
  try {
    await db.recordAudit({
      id: crypto.randomUUID(),
      user_id: null,
      action: "cron.executed",
      resource_type: "cron",
      resource_id: event.cron,
      details_json: JSON.stringify({ scheduledTime: event.scheduledTime }),
      ip_address: null,
      user_agent: "Cloudflare-Cron",
      request_id: crypto.randomUUID(),
      created_at: now,
    });
  } catch {}
}

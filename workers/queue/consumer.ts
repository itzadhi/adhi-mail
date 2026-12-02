// Cloudflare Queue Consumer & Cron Trigger Handler
import type { MessageBatch } from "@cloudflare/workers-types";
import type { Env } from "../types";
import { Database } from "../db/client";
import { dispatchWebhook } from "../webhooks/dispatcher";
import { sendEmail } from "../email-sender";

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

  // 1. Process Scheduled Outbound Emails & Snoozed Inbox Emails (snoozed_until <= now)
  try {
    const due = await env.DB.prepare(
      "SELECT id, mailbox_id FROM messages WHERE snoozed_until IS NOT NULL AND snoozed_until <= ?1"
    )
      .bind(now)
      .all<{ id: string; mailbox_id: string }>();

    for (const row of due.results || []) {
      const schedRaw = env.KV ? await env.KV.get(`sched:${row.id}`) : null;
      if (schedRaw) {
        try {
          const payload = JSON.parse(schedRaw) as any;
          const attachments: any[] = [];
          for (const ref of payload.attachments || []) {
            const bytes = await env.KV.get(ref.kvKey, { type: "arrayBuffer" });
            if (bytes) {
              const u8 = new Uint8Array(bytes);
              let bin = "";
              for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
              attachments.push({
                filename: ref.filename,
                type: ref.mimetype,
                content: btoa(bin),
                disposition: ref.disposition,
                contentId: ref.contentId || undefined,
              });
            }
          }
          if (env.EMAIL) {
            await sendEmail(env.EMAIL, {
              to: payload.to,
              cc: payload.cc,
              bcc: payload.bcc,
              from: payload.from,
              subject: payload.subject,
              text: payload.text,
              html: payload.html,
              attachments,
              headers: payload.headers,
            });
          }
          let sentFolder = await db.getFolderBySlug(row.mailbox_id, "sent");
          if (!sentFolder) {
            sentFolder = {
              id: `fld_sent_${row.mailbox_id}`,
              mailbox_id: row.mailbox_id,
              name: "Sent",
              slug: "sent",
              is_system: 1,
              created_at: now,
            };
            await db.createFolder(sentFolder);
          }
          await env.DB.prepare(
            "UPDATE messages SET snoozed_until = NULL, folder_id = ?1, date = ?2, dev_metadata_json = '{}' WHERE id = ?3"
          )
            .bind(sentFolder.id, now, row.id)
            .run();
          await env.KV.delete(`sched:${row.id}`);
        } catch {
          // Leave scheduled row intact for next cron retry
        }
      } else {
        const inboxFolder = await db.getFolderBySlug(row.mailbox_id, "inbox");
        await env.DB.prepare(
          "UPDATE messages SET snoozed_until = NULL, folder_id = ?1 WHERE id = ?2"
        )
          .bind(inboxFolder?.id || `fld_inbox_${row.mailbox_id}`, row.id)
          .run();
      }
    }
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

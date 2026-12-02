// Public Confidential Envelope Viewer Routes (/api/v1/confidential/:id)
import { Hono } from "hono";
import type { ApiContext } from "../middleware";
import { constantTimeEqual, hmacSign } from "../../auth/tokens";

export const confidentialRouter = new Hono<ApiContext>();

interface ConfidentialPayload {
  subject: string;
  sender: string;
  senderName: string;
  html: string;
  text: string;
  passcodeHash: string | null;
  expiresAt: string;
}

confidentialRouter.get("/:id", async (c) => {
  const id = c.req.param("id");
  const raw = c.env.KV ? await c.env.KV.get(`conf:${id}`) : null;
  if (!raw) {
    return c.json({ error: "This confidential message has expired or does not exist.", code: "EXPIRED" }, 410);
  }
  const data = JSON.parse(raw) as ConfidentialPayload;
  if (new Date(data.expiresAt).getTime() <= Date.now()) {
    return c.json({ error: "This confidential message has expired.", code: "EXPIRED" }, 410);
  }
  if (data.passcodeHash) {
    return c.json({
      locked: true,
      subject: data.subject,
      sender: data.sender,
      senderName: data.senderName,
      expiresAt: data.expiresAt,
    });
  }
  return c.json({
    locked: false,
    subject: data.subject,
    sender: data.sender,
    senderName: data.senderName,
    html: data.html,
    text: data.text,
    expiresAt: data.expiresAt,
  });
});

confidentialRouter.post("/:id/unlock", async (c) => {
  const id = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { passcode?: string };
  const raw = c.env.KV ? await c.env.KV.get(`conf:${id}`) : null;
  if (!raw) {
    return c.json({ error: "This confidential message has expired.", code: "EXPIRED" }, 410);
  }
  const data = JSON.parse(raw) as ConfidentialPayload;
  if (data.passcodeHash) {
    const candidate = await hmacSign(c.env.ADHI_AUTH_SECRET, `conf:${id}:${(body.passcode || "").trim()}`);
    if (!constantTimeEqual(candidate, data.passcodeHash)) {
      return c.json({ error: "Incorrect passcode", code: "INVALID_PASSCODE" }, 401);
    }
  }
  return c.json({
    locked: false,
    subject: data.subject,
    sender: data.sender,
    senderName: data.senderName,
    html: data.html,
    text: data.text,
    expiresAt: data.expiresAt,
  });
});

// Seamless Workers AI Routes: Thread Summarization & Smart Draft Assistant
import { Hono } from "hono";
import { z } from "zod";
import type { ApiContext } from "../middleware";

export const aiRouter = new Hono<ApiContext>();

const SummarizeSchema = z.object({
  subject: z.string().default(""),
  sender: z.string().default(""),
  body: z.string().min(1).max(30000),
});

const DraftSchema = z.object({
  mode: z.enum(["new", "reply", "polish", "shorter", "formal"]).default("reply"),
  prompt: z.string().max(4000).optional(),
  subject: z.string().max(300).optional(),
  currentDraft: z.string().max(20000).optional(),
  contextEmail: z
    .object({
      sender: z.string().optional(),
      subject: z.string().optional(),
      body: z.string().optional(),
    })
    .optional(),
});

function extractTextFallback(body: string): string {
  return body
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

aiRouter.post("/summarize", async (c) => {
  const input = SummarizeSchema.parse(await c.req.json());
  const cleanText = extractTextFallback(input.body).slice(0, 6000);

  if (c.env.AI) {
    try {
      const response = (await (c.env.AI as any).run("@cf/meta/llama-3.1-8b-instruct", {
        messages: [
          {
            role: "system",
            content:
              'You are an executive email triage assistant. Return valid JSON ONLY with keys: "summary" (1-2 crisp sentences), "actionItems" (array of 0-4 short strings), "urgency" ("low"|"medium"|"high"), and "suggestedReplies" (array of 2-3 short 1-sentence reply ideas). No markdown fences.',
          },
          {
            role: "user",
            content: `From: ${input.sender}\nSubject: ${input.subject}\nBody:\n${cleanText}`,
          },
        ],
        max_tokens: 450,
      })) as { response?: string };

      const raw = response?.response?.trim() || "";
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return c.json({
          summary: String(parsed.summary || cleanText.slice(0, 180)),
          actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems.slice(0, 4) : [],
          urgency: ["low", "medium", "high"].includes(parsed.urgency) ? parsed.urgency : "medium",
          suggestedReplies: Array.isArray(parsed.suggestedReplies)
            ? parsed.suggestedReplies.slice(0, 3)
            : [],
          model: "llama-3.1-8b-instruct",
        });
      }
    } catch {
      // Fall through to deterministic summary if Workers AI is unavailable
    }
  }

  return c.json({
    summary: cleanText.slice(0, 220) + (cleanText.length > 220 ? "..." : ""),
    actionItems: [],
    urgency: "medium",
    suggestedReplies: ["Thanks for sharing, I will review and follow up.", "Got it, thank you!"],
    model: "fallback",
  });
});

aiRouter.post("/draft", async (c) => {
  const input = DraftSchema.parse(await c.req.json());

  const contextBlock = input.contextEmail
    ? `Original email from ${input.contextEmail.sender || "sender"} (Subject: ${input.contextEmail.subject || ""}):\n${extractTextFallback(input.contextEmail.body || "").slice(0, 3500)}\n\n`
    : "";

  const draftBlock = input.currentDraft
    ? `Current draft:\n${extractTextFallback(input.currentDraft).slice(0, 3500)}\n\n`
    : "";

  const instructions: Record<string, string> = {
    new: "Write a clear, natural email draft matching the user's request.",
    reply: "Write a polite, helpful email reply to the original email above.",
    polish: "Fix grammar, clarity, and flow in the current draft while keeping the exact meaning.",
    shorter: "Rewrite the current draft to be concise and crisp in half the length.",
    formal: "Rewrite the current draft in a polished, formal business tone.",
  };

  if (c.env.AI) {
    try {
      const response = (await (c.env.AI as any).run("@cf/meta/llama-3.1-8b-instruct", {
        messages: [
          {
            role: "system",
            content:
              "You write clean, ready-to-send email bodies in HTML paragraphs (<p>...</p>). Do NOT include a Subject line, markdown fences, or preamble — return ONLY the email body HTML.",
          },
          {
            role: "user",
            content: `${instructions[input.mode]}\n\n${contextBlock}${draftBlock}${
              input.prompt ? `User instruction: ${input.prompt}` : ""
            }`,
          },
        ],
        max_tokens: 600,
      })) as { response?: string };

      const text = (response?.response || "").trim();
      if (text) {
        const html = text.startsWith("<")
          ? text
          : text
              .split(/\n{2,}/)
              .map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`)
              .join("");
        return c.json({ html, model: "llama-3.1-8b-instruct" });
      }
    } catch {
      // Fall back cleanly below
    }
  }

  const fallbackText =
    input.prompt ||
    (input.mode === "reply"
      ? "Thank you for your email. I will review this and get back to you shortly."
      : "Hi,\n\nSharing a quick update regarding this.");
  return c.json({
    html: `<p>${fallbackText.replace(/\n/g, "<br>")}</p>`,
    model: "fallback",
  });
});

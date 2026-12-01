// Seamless Workers AI Routes: Thread Summarization & Smart Draft Assistant
import { Hono } from "hono";
import { z } from "zod";
import type { ApiContext } from "../middleware";

export const aiRouter = new Hono<ApiContext>();

const SummarizeSchema = z.object({
  subject: z.string().nullish().transform((v) => v ?? ""),
  sender: z.string().nullish().transform((v) => v ?? ""),
  body: z.string().nullish().transform((v) => v ?? ""),
});

const DraftSchema = z.object({
  mode: z.enum(["new", "reply", "polish", "shorter", "formal"]).default("reply"),
  prompt: z.string().nullish().transform((v) => v ?? ""),
  subject: z.string().nullish().transform((v) => v ?? ""),
  currentDraft: z.string().nullish().transform((v) => v ?? ""),
  contextEmail: z
    .object({
      sender: z.string().nullish(),
      subject: z.string().nullish(),
      body: z.string().nullish(),
    })
    .nullish(),
});

function extractTextFallback(body: string): string {
  return body
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function runWorkersAiChat(
  ai: Ai | undefined,
  messages: { role: "system" | "user"; content: string }[],
  maxTokens = 500,
): Promise<{ text: string; model: string } | null> {
  if (!ai) return null;
  const models = [
    "@cf/meta/llama-3.1-8b-instruct-fast",
    "@cf/meta/llama-3.1-8b-instruct",
    "@cf/meta/llama-3.2-3b-instruct",
  ];
  for (const model of models) {
    try {
      const res = (await (ai as any).run(model, {
        messages,
        max_tokens: maxTokens,
      })) as { response?: string };
      const text = res?.response?.trim();
      if (text) return { text, model };
    } catch {
      // Try next Workers AI model
    }
  }
  return null;
}

aiRouter.post("/summarize", async (c) => {
  const raw = await c.req.json().catch(() => ({}));
  const input = SummarizeSchema.parse(raw);
  const cleanText = extractTextFallback(input.body || input.subject).slice(0, 6000);

  if (!cleanText) {
    return c.json({
      summary: "No text content in this message to summarize.",
      actionItems: [],
      urgency: "low",
      suggestedReplies: ["Thanks for sending this over!"],
      model: "fallback",
    });
  }

  const aiResult = await runWorkersAiChat(
    c.env.AI,
    [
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
    450,
  );

  if (aiResult) {
    const jsonMatch = aiResult.text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        return c.json({
          summary: String(parsed.summary || cleanText.slice(0, 180)),
          actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems.slice(0, 4) : [],
          urgency: ["low", "medium", "high"].includes(parsed.urgency) ? parsed.urgency : "medium",
          suggestedReplies: Array.isArray(parsed.suggestedReplies)
            ? parsed.suggestedReplies.slice(0, 3)
            : [],
          model: aiResult.model,
        });
      } catch {
        // Fall through to plain text AI summary
      }
    }
    return c.json({
      summary: aiResult.text.slice(0, 360),
      actionItems: [],
      urgency: "medium",
      suggestedReplies: ["Thanks for sharing, I will review and follow up.", "Got it, thank you!"],
      model: aiResult.model,
    });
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
  const raw = await c.req.json().catch(() => ({}));
  const input = DraftSchema.parse(raw);

  const contextBlock = input.contextEmail
    ? `Original email from ${input.contextEmail.sender || "sender"} (Subject: ${input.contextEmail.subject || ""}):\n${extractTextFallback(input.contextEmail.body || "").slice(0, 3500)}\n\n`
    : "";

  const draftClean = extractTextFallback(input.currentDraft).slice(0, 3500);
  const draftBlock = draftClean ? `Current draft:\n${draftClean}\n\n` : "";

  const instructions: Record<string, string> = {
    new: "Write a clear, natural email draft matching the user's request.",
    reply: "Write a polite, helpful email reply to the original email above.",
    polish: "Fix grammar, clarity, and flow in the current draft while keeping the exact meaning.",
    shorter: "Rewrite the current draft to be concise and crisp in half the length.",
    formal: "Rewrite the current draft in a polished, formal business tone.",
  };

  const aiResult = await runWorkersAiChat(
    c.env.AI,
    [
      {
        role: "system",
        content:
          "You write clean, ready-to-send email bodies in HTML paragraphs (<p>...</p>). Do NOT include a Subject line, markdown fences, or preamble — return ONLY the email body HTML.",
      },
      {
        role: "user",
        content: `${instructions[input.mode]}\n\n${contextBlock}${draftBlock}${
          input.prompt ? `User instruction: ${input.prompt}` : input.subject ? `Subject: ${input.subject}` : ""
        }`,
      },
    ],
    600,
  );

  if (aiResult) {
    const cleaned = aiResult.text.replace(/^```(?:html)?\s*/i, "").replace(/```$/i, "").trim();
    const html = cleaned.startsWith("<")
      ? cleaned
      : cleaned
          .split(/\n{2,}/)
          .map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`)
          .join("");
    return c.json({ html, model: aiResult.model });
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

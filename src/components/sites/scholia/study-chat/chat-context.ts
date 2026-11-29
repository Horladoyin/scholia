import type { ChatContext } from "@/types";

/** The page the chat is on, as plain text for the AI's system prompt (capped to fit Gemini Nano) */
export function contextText(ctx: ChatContext): string {
  const parts = [`Title: ${ctx.title}`, ctx.intro];
  ctx.chunks.forEach((c) => parts.push(`${c.h ? `## ${c.h}\n` : ""}${c.text}`));
  return parts.join("\n\n").slice(0, 6000);
}

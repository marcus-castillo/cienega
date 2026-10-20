import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { DocumentChunk, GeneratedClaim, Site } from "./types";

export function isLlmConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

const ClaimSchema = z.object({
  id: z.string(),
  en: z.string().min(1),
  es: z.string().min(1),
  citationSource: z.string(),
  chunkId: z.string().optional(),
  kind: z.enum(["status", "health", "action", "civic"]).optional(),
});
const ResponseSchema = z.object({ claims: z.array(ClaimSchema) });

const SYSTEM_PROMPT = `You write plain-language groundwater health summaries for residents of Southern Arizona.

Rules you must follow:
- Use ONLY the numbered source excerpts provided. Never use outside knowledge.
- Every claim must include "citationSource": an exact, word-for-word copy of 20+ characters from ONE excerpt. Do not paraphrase the citation.
- Write each claim at a 6th-grade reading level in English ("en") AND natural, community-friendly Spanish ("es") with the same meaning. Keep chemical abbreviations (TCE, PFAS).
- Any number in "en" or "es" must also appear in the citation.
- Do not tell anyone their water is safe or unsafe unless an excerpt says so directly.
- Prefer facts that help someone act: who to contact, whether wells were shut down, what is being treated.
- Output JSON only: {"claims":[{"id","en","es","citationSource","chunkId","kind"}]} where kind is one of status|health|action|civic.`;

/**
 * Asks the model for bilingual claims. The output is untrusted: it MUST go through
 * verifyClaimGrounding() before anything is shown to a user.
 */
export async function generateBilingualClaims(sites: Site[], chunks: DocumentChunk[]): Promise<GeneratedClaim[]> {
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const excerpts = chunks.map((c) => `[${c.id}] ${c.text}`).join("\n\n");
  const siteList = sites.map((s) => `- ${s.name.en} (contaminants: ${s.contaminants.join(", ")})`).join("\n");

  const msg = await anthropic.messages.create({
    model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-5",
    max_tokens: 2500,
    temperature: 0,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `Nearby sites:\n${siteList}\n\nSource excerpts:\n${excerpts}\n\nWrite 4–10 claims.`,
      },
    ],
  });

  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  const parsed = ResponseSchema.safeParse(JSON.parse(json || "{}"));
  if (!parsed.success) return []; // malformed output → show nothing rather than something wrong
  return parsed.data.claims;
}

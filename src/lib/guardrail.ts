import type { DocumentChunk, GeneratedClaim, RejectedClaim, VerificationResult } from "./types";

/**
 * A citation must be long enough to be meaningful. Without this, an empty or
 * one-word "quote" would match almost any document (`"abc".includes("")` is true).
 */
export const MIN_CITATION_LENGTH = 20;

/**
 * Normalizes text so harmless formatting differences (curly vs. straight quotes,
 * line breaks from PDF extraction, non-breaking spaces, dash styles) don't cause
 * a real quote to be rejected. It never changes words or numbers.
 */
export function normalizeForMatch(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”‟″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/-\s*\n\s*/g, "-") // re-join words hyphenated across PDF line breaks
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Pulls every number out of a sentence ("4,500" → "4500", "2.3" → "2.3"). */
export function extractNumbers(text: string): string[] {
  const matches = text.normalize("NFKC").match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  return matches.map((n) => n.replace(/,/g, "").replace(/\.0+$/, ""));
}

const NUMBER_WORDS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8",
  nine: "9", ten: "10", eleven: "11", twelve: "12", thirteen: "13", fourteen: "14",
  fifteen: "15", sixteen: "16", seventeen: "17", eighteen: "18", nineteen: "19", twenty: "20",
};

function numbersIncludingWords(text: string): Set<string> {
  const found = new Set(extractNumbers(text));
  for (const word of normalizeForMatch(text).split(/[^a-z]+/)) {
    if (NUMBER_WORDS[word]) found.add(NUMBER_WORDS[word]);
  }
  return found;
}

/**
 * Check 1 — the quote exists. The citation the AI gives must appear, word for word,
 * in one of the government document chunks that were retrieved for this request.
 */
function citationIsInSource(claim: GeneratedClaim, contextChunks: DocumentChunk[]): boolean {
  const quote = normalizeForMatch(claim.citationSource ?? "");
  if (quote.length < MIN_CITATION_LENGTH) return false;
  return contextChunks.some((chunk) => normalizeForMatch(chunk.text).includes(quote));
}

/**
 * Check 2 — the numbers match. Every number in the plain-language sentence
 * (English and Spanish) must also appear in the quoted evidence. This stops a
 * claim like "PFAS was 120 times the limit" from hiding behind a real quote
 * that actually says "nearly 70 times".
 */
function numbersAreSupported(claim: GeneratedClaim): boolean {
  const evidence = numbersIncludingWords(claim.citationSource ?? "");
  const stated = [...extractNumbers(claim.en), ...extractNumbers(claim.es)];
  return stated.every((n) => evidence.has(n));
}

// Fact Verification Guardrail: Suppresses any unverified AI output
export async function verifyClaimGrounding(
  claims: GeneratedClaim[],
  contextChunks: DocumentChunk[]
): Promise<VerificationResult> {
  const rejected: RejectedClaim[] = [];

  const verifiedClaims = claims.filter((claim) => {
    // Cross-references generated claim with raw government document source
    if (!citationIsInSource(claim, contextChunks)) {
      rejected.push({ claim, reason: "Citation not found word-for-word in the retrieved government documents." });
      return false;
    }
    if (!numbersAreSupported(claim)) {
      rejected.push({ claim, reason: "Summary states a number that does not appear in the cited evidence." });
      return false;
    }
    return true;
  });

  return { claims: verifiedClaims, grounded: verifiedClaims.length === claims.length, rejected };
}

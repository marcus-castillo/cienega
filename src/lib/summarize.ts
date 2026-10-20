import { chunksForSites, getSource, SITES, seedClaimsForSites } from "./corpus";
import { embed, isEmbeddingConfigured } from "./embeddings";
import { normalizeForMatch, verifyClaimGrounding } from "./guardrail";
import { generateBilingualClaims, isLlmConfigured } from "./llm";
import { isSupabaseConfigured, matchChunks } from "./supabase";
import type { DocumentChunk, SourceDocument, VerifiedSummary } from "./types";

export function isLiveMode(): boolean {
  return isSupabaseConfigured() && isEmbeddingConfigured() && isLlmConfigured();
}

/**
 * The full pipeline:
 *   site IDs → retrieve relevant chunks (pgvector) → AI drafts bilingual claims
 *   → verification guardrail → only grounded claims are returned.
 *
 * Offline mode (no keys) runs the same guardrail over the curated seed claims,
 * so the app is usable — and the guardrail is exercised — without any cloud services.
 */
export async function buildVerifiedSummary(siteIds: string[]): Promise<VerifiedSummary> {
  const sites = SITES.filter((s) => siteIds.includes(s.id));
  let chunks: DocumentChunk[];
  let drafts;
  let mode: VerifiedSummary["mode"];

  if (isLiveMode() && sites.length > 0) {
    mode = "live";
    const query = `Groundwater contamination, health risks, wells, and cleanup status for: ${sites
      .map((s) => `${s.name.en} (${s.contaminants.join(", ")})`)
      .join("; ")}`;
    const [queryEmbedding] = await embed([query]);
    chunks = await matchChunks(queryEmbedding, { siteIds, count: 16 });
    drafts = await generateBilingualClaims(sites, chunks);
  } else {
    mode = "offline";
    chunks = chunksForSites(siteIds);
    drafts = seedClaimsForSites(siteIds);
  }

  const result = await verifyClaimGrounding(drafts, chunks);

  // Collect the documents that the surviving claims actually quote.
  const sources = new Map<string, SourceDocument>();
  for (const claim of result.claims) {
    const quote = normalizeForMatch(claim.citationSource);
    const chunk = chunks.find((ch) => normalizeForMatch(ch.text).includes(quote));
    const source = chunk?.source ?? (chunk ? getSource(chunk.documentId) : undefined);
    if (source) sources.set(source.id, source);
  }

  return {
    mode,
    siteIds,
    claims: result.claims,
    rejected: result.rejected ?? [],
    grounded: result.grounded,
    sources: [...sources.values()],
    generatedAt: new Date().toISOString(),
  };
}

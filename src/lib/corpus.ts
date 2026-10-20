import corpusJson from "../../data/corpus.json";
import sitesJson from "../../data/sites.json";
import docsJson from "../../data/generated/corpus_docs.json";
import type { DataPoint, DocumentChunk, GeneratedClaim, Site, SourceDocument } from "./types";

interface CorpusDoc extends SourceDocument {
  excerpts: string[];
}

export const SOURCES: CorpusDoc[] = corpusJson.documents;
export const SITES: Site[] = sitesJson.sites as unknown as Site[];
export const POINTS: DataPoint[] = sitesJson.points as unknown as DataPoint[];
export const BENCHMARKS = sitesJson.benchmarks;

/** Full EPA reports, pre-chunked by scripts/data/build_data.py: [page, text] per passage. */
const DOCS = (docsJson as unknown as { documents: { id: string; title: string; publisher: string; url: string; chunks: [number, string][] }[] }).documents;

export function getSource(id: string): SourceDocument | undefined {
  const d = SOURCES.find((s) => s.id === id);
  if (d) return { id: d.id, title: d.title, publisher: d.publisher, url: d.url, accessed: d.accessed };
  const r = DOCS.find((x) => x.id === id);
  return r && { id: r.id, title: r.title, publisher: r.publisher, url: r.url, accessed: "2026-10-18" };
}

/** Seed corpus as chunks — the same shape that comes back from Supabase. */
export function seedChunks(): DocumentChunk[] {
  const web = SOURCES.flatMap((doc) => doc.excerpts.map((text, i) => ({ id: `${doc.id}#${i}`, documentId: doc.id, text })));
  const reports = DOCS.flatMap((doc) => doc.chunks.map(([page, text], i) => ({ id: `${doc.id}#${i}`, documentId: doc.id, text, page })));
  return [...web, ...reports];
}

/** Curated, plain-language claims for a set of sites (used in offline mode and as few-shot examples). */
export function seedClaimsForSites(siteIds: string[]): GeneratedClaim[] {
  return SITES.filter((s) => siteIds.includes(s.id)).flatMap((site) =>
    site.facts.map((f) => ({
      id: f.id,
      en: f.en,
      es: f.es,
      citationSource: f.quote,
      chunkId: f.sourceId,
      kind: f.kind,
    }))
  );
}

export function chunksForSites(siteIds: string[]): DocumentChunk[] {
  const docIds = new Set(SITES.filter((s) => siteIds.includes(s.id)).flatMap((s) => s.facts.map((f) => f.sourceId)));
  return seedChunks().filter((c) => docIds.has(c.documentId));
}

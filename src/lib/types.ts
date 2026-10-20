export type Lang = "en" | "es";
export type Bilingual = { en: string; es: string };
export type LonLat = [number, number];

/** A searchable slice of a government document, stored in Supabase with a pgvector embedding. */
export interface DocumentChunk {
  id: string;
  documentId: string;
  text: string;
  page?: number | null;
  similarity?: number;
  /** Document metadata, when the database join provides it. */
  source?: SourceDocument;
}

export interface SourceDocument {
  id: string;
  title: string;
  publisher: string;
  url: string;
  accessed: string;
}

/** One sentence the AI wants to show a resident, plus the exact words in the source that back it up. */
export interface GeneratedClaim {
  id: string;
  en: string;
  es: string;
  /** Verbatim text copied from the source chunk. The guardrail requires this to exist in the source. */
  citationSource: string;
  /** Which chunk the model says the quote came from (informational; verification searches all chunks). */
  chunkId?: string;
  kind?: "status" | "health" | "action" | "civic";
}

export interface RejectedClaim {
  claim: GeneratedClaim;
  reason: string;
}

export interface VerificationResult {
  claims: GeneratedClaim[];
  /** True only when every generated claim survived verification. */
  grounded: boolean;
  rejected?: RejectedClaim[];
}

export interface SiteFact {
  id: string;
  kind: "status" | "health" | "action" | "civic";
  sourceId: string;
  quote: string;
  en: string;
  es: string;
}

export interface Site {
  id: string;
  name: Bilingual;
  program: string;
  contaminants: string[];
  boundaryNote?: Bilingual;
  /** Outer ring of the largest official polygon (for simple point-in-polygon checks). */
  polygon: LonLat[];
  /** Official ADEQ/EPA boundary: [[outerRing, ...holes], ...]. */
  polygons?: LonLat[][][];
  parent?: string | null;
  programUrl?: string;
  severity: "high" | "medium" | "low";
  facts: SiteFact[];
}

export interface DataPoint {
  id: string;
  siteId: string;
  kind: "monitoring" | "treatment" | "private";
  lonlat: LonLat | null;
  approximate: boolean;
  label: Bilingual;
  chemical: string;
  value: string;
  sampled: string;
  sourceId: string;
}

export interface VerifiedSummary {
  mode: "live" | "offline";
  siteIds: string[];
  claims: GeneratedClaim[];
  rejected: RejectedClaim[];
  grounded: boolean;
  sources: SourceDocument[];
  generatedAt: string;
}

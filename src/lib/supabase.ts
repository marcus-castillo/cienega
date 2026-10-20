import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { DocumentChunk } from "./types";

let client: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/** Server-side client (service role). Never import this from a client component. */
export function supabaseAdmin(): SupabaseClient {
  if (!isSupabaseConfigured()) throw new Error("Supabase is not configured. See .env.example.");
  client ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
  return client;
}

/** Vector search through the `match_document_chunks` RPC defined in supabase/migrations. */
export async function matchChunks(
  embedding: number[],
  opts: { siteIds?: string[]; count?: number; threshold?: number } = {}
): Promise<DocumentChunk[]> {
  const { data, error } = await supabaseAdmin().rpc("match_document_chunks", {
    query_embedding: embedding,
    match_count: opts.count ?? 12,
    match_threshold: opts.threshold ?? 0.25,
    filter_site_ids: opts.siteIds ?? null,
  });
  if (error) throw error;
  type Row = {
    id: string; document_id: string; content: string; page: number | null; similarity: number;
    title: string; publisher: string; source_url: string; published_on: string | null;
  };
  return ((data ?? []) as Row[]).map((r) => ({
    id: r.id,
    documentId: r.document_id,
    text: r.content,
    page: r.page,
    similarity: r.similarity,
    source: { id: r.document_id, title: r.title, publisher: r.publisher, url: r.source_url, accessed: r.published_on ?? "" },
  }));
}

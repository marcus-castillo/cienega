import { createHash } from "node:crypto";
import pdf from "pdf-parse";
import { chunkPages } from "./chunker";
import { embed } from "./embeddings";
import { supabaseAdmin } from "./supabase";

export interface IngestMeta {
  slug: string;
  title: string;
  publisher: string;
  sourceUrl: string;
  publishedOn?: string;
  siteIds: string[];
}

export interface IngestResult {
  documentId: string;
  chunks: number;
  pages: number;
  skipped: boolean;
}

/** Extracts text page-by-page so each chunk can cite its page number. */
export async function extractPdfPages(buffer: Buffer): Promise<string[]> {
  const pages: string[] = [];
  await pdf(buffer, {
    pagerender: async (pageData: { getTextContent: () => Promise<{ items: { str: string; hasEOL?: boolean }[] }> }) => {
      const content = await pageData.getTextContent();
      const text = content.items.map((i) => i.str + (i.hasEOL ? "\n" : " ")).join("");
      pages.push(text);
      return text;
    },
  });
  return pages;
}

/**
 * PDF → pages → cleaned, overlapping chunks → embeddings → Supabase.
 * Idempotent: the same file (by SHA-256) is only stored once.
 */
export async function ingestPdf(buffer: Buffer, meta: IngestMeta): Promise<IngestResult> {
  const db = supabaseAdmin();
  const sha256 = createHash("sha256").update(buffer).digest("hex");

  const existing = await db.from("documents").select("id").eq("sha256", sha256).maybeSingle();
  if (existing.data) return { documentId: existing.data.id, chunks: 0, pages: 0, skipped: true };

  const pages = await extractPdfPages(buffer);
  const chunks = chunkPages(pages);
  if (chunks.length === 0) throw new Error("No extractable text. Scanned PDFs need OCR first (see README).");

  const { data: doc, error } = await db
    .from("documents")
    .insert({
      slug: meta.slug,
      title: meta.title,
      publisher: meta.publisher,
      source_url: meta.sourceUrl,
      published_on: meta.publishedOn ?? null,
      site_ids: meta.siteIds,
      sha256,
      page_count: pages.length,
    })
    .select("id")
    .single();
  if (error) throw error;

  const embeddings = await embed(chunks.map((c) => c.text));
  const rows = chunks.map((c, i) => ({
    document_id: doc.id,
    chunk_index: c.index,
    page: c.page,
    content: c.text,
    embedding: embeddings[i],
  }));
  for (let i = 0; i < rows.length; i += 200) {
    const { error: e } = await db.from("document_chunks").insert(rows.slice(i, i + 200));
    if (e) throw e;
  }
  return { documentId: doc.id, chunks: rows.length, pages: pages.length, skipped: false };
}

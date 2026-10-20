/**
 * Loads the verified seed corpus (data/corpus.json) into Supabase so live mode
 * works immediately, before any full PDFs are ingested.
 *
 *   npm run seed
 */
import { createHash } from "node:crypto";
import corpus from "../data/corpus.json";
import sites from "../data/sites.json";
import { embed } from "../src/lib/embeddings";
import { supabaseAdmin } from "../src/lib/supabase";

async function main() {
  const db = supabaseAdmin();
  for (const doc of corpus.documents) {
    const siteIds = sites.sites.filter((s) => s.facts.some((f) => f.sourceId === doc.id)).map((s) => s.id);
    const sha256 = createHash("sha256").update(`seed:${doc.id}:${doc.excerpts.join("|")}`).digest("hex");

    const { data: row, error } = await db
      .from("documents")
      .upsert(
        { slug: doc.id, title: doc.title, publisher: doc.publisher, source_url: doc.url, site_ids: siteIds, sha256 },
        { onConflict: "slug" }
      )
      .select("id")
      .single();
    if (error) throw error;

    await db.from("document_chunks").delete().eq("document_id", row.id);
    const vectors = await embed(doc.excerpts);
    const { error: e } = await db.from("document_chunks").insert(
      doc.excerpts.map((content, i) => ({ document_id: row.id, chunk_index: i, content, embedding: vectors[i] }))
    );
    if (e) throw e;
    console.log(`+ ${doc.id} (${doc.excerpts.length} excerpts) → sites: ${siteIds.join(", ")}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

/**
 * Ingest government PDFs into Supabase.
 *
 *   npm run ingest -- ./reports/manifest.json
 *
 * manifest.json:
 * [
 *   { "file": "tiaa-five-year-review-2023.pdf", "slug": "tiaa-5yr-2023",
 *     "title": "Fifth Five-Year Review, TIAA Superfund Site", "publisher": "U.S. EPA Region 9",
 *     "sourceUrl": "https://semspub.epa.gov/...", "publishedOn": "2023-09-01", "siteIds": ["tiaa","tarp"] }
 * ]
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ingestPdf, type IngestMeta } from "../src/lib/ingest";

async function main() {
  const manifestPath = process.argv[2];
  if (!manifestPath) {
    console.error("Usage: npm run ingest -- <manifest.json>");
    process.exit(1);
  }
  const dir = path.dirname(manifestPath);
  const entries: (IngestMeta & { file: string })[] = JSON.parse(await readFile(manifestPath, "utf8"));

  for (const entry of entries) {
    const buffer = await readFile(path.join(dir, entry.file));
    const result = await ingestPdf(buffer, entry);
    console.log(
      result.skipped
        ? `= ${entry.slug}: already ingested`
        : `+ ${entry.slug}: ${result.pages} pages → ${result.chunks} chunks`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

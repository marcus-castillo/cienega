/**
 * Splits extracted PDF text into overlapping chunks for embedding.
 *
 * Regulatory PDFs are long and repetitive, so we:
 *  1. clean up extraction noise (page headers, hyphenated line breaks, runs of spaces),
 *  2. split on sentence boundaries so a quote is never cut in half,
 *  3. pack sentences into ~CHUNK_CHARS windows with OVERLAP_SENTENCES of overlap,
 *     so a fact that straddles two chunks is still found whole in at least one.
 */

export const CHUNK_CHARS = 1200;
export const OVERLAP_SENTENCES = 2;

export interface TextChunk {
  index: number;
  text: string;
  page: number | null;
}

export function cleanExtractedText(raw: string): string {
  return raw
    .replace(/\r/g, "")
    .replace(/(\w)-\n(\w)/g, "$1$2") // "contami-\nnation" → "contamination"
    .replace(/^\s*Page \d+ of \d+\s*$/gim, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function splitSentences(text: string): string[] {
  // Avoid splitting on common abbreviations found in agency reports.
  const protectedText = text.replace(/\b(U\.S|e\.g|i\.e|No|Rd|St|Ave|Blvd|approx|Fig|Sept|Feb|Aug|Jan|Dec|Nov|Oct)\./g, "$1<DOT>");
  return protectedText
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"(])/)
    .map((s) => s.replace(/<DOT>/g, ".").trim())
    .filter(Boolean);
}

/** pages: one string per PDF page (pdf-parse gives page-delimited text). */
export function chunkPages(pages: string[], maxChars = CHUNK_CHARS, overlap = OVERLAP_SENTENCES): TextChunk[] {
  const sentences: { s: string; page: number }[] = [];
  pages.forEach((p, i) => splitSentences(cleanExtractedText(p)).forEach((s) => sentences.push({ s, page: i + 1 })));

  const chunks: TextChunk[] = [];
  let start = 0;
  while (start < sentences.length) {
    let end = start;
    let len = 0;
    while (end < sentences.length && (len === 0 || len + sentences[end].s.length + 1 <= maxChars)) {
      len += sentences[end].s.length + 1;
      end++;
    }
    chunks.push({
      index: chunks.length,
      text: sentences.slice(start, end).map((x) => x.s).join(" "),
      page: sentences[start].page,
    });
    if (end >= sentences.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

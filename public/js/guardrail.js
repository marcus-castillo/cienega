// Browser copy of src/lib/guardrail.ts. Keep the two in sync; tests/guardrail-js.test.ts checks they agree.
export const MIN_CITATION_LENGTH = 20;

export function normalizeForMatch(t) {
  return String(t ?? "").normalize("NFKC")
    .replace(/[‘’‛′]/g, "'").replace(/[“”‟″]/g, '"')
    .replace(/[‐-―−]/g, "-").replace(/-\s*\n\s*/g, "-").replace(/\s+/g, " ").trim().toLowerCase();
}

export function extractNumbers(t) {
  return (String(t ?? "").normalize("NFKC").match(/\d[\d,]*(?:\.\d+)?/g) || []).map((n) => n.replace(/,/g, "").replace(/\.0+$/, ""));
}

const WORDS = { one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12", thirteen: "13", fourteen: "14", fifteen: "15", sixteen: "16", seventeen: "17", eighteen: "18", nineteen: "19", twenty: "20" };

function evidenceNumbers(t) {
  const s = new Set(extractNumbers(t));
  normalizeForMatch(t).split(/[^a-z]+/).forEach((w) => WORDS[w] && s.add(WORDS[w]));
  return s;
}

/** chunks: [{id, documentId, text, norm?, page?}] — norm is a cached normalizeForMatch(text). */
export function verifyClaimGrounding(claims, chunks) {
  const rejected = [];
  const verified = claims.filter((claim) => {
    const q = normalizeForMatch(claim.citationSource);
    const chunk = q.length >= MIN_CITATION_LENGTH ? chunks.find((c) => (c.norm ??= normalizeForMatch(c.text)).includes(q)) : null;
    if (!chunk) { rejected.push({ claim, reason: q.length < MIN_CITATION_LENGTH ? "short" : "citation" }); return false; }
    const ev = evidenceNumbers(claim.citationSource);
    const bad = [...extractNumbers(claim.en), ...extractNumbers(claim.es)].filter((n) => !ev.has(n));
    if (bad.length) { rejected.push({ claim, reason: "number", detail: [...new Set(bad)] }); return false; }
    claim._chunk = chunk;
    return true;
  });
  return { claims: verified, rejected, grounded: verified.length === claims.length };
}

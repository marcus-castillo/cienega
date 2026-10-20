import { describe, expect, it } from "vitest";
import { seedChunks, seedClaimsForSites, SITES } from "@/lib/corpus";
import { normalizeForMatch, verifyClaimGrounding } from "@/lib/guardrail";
import type { DocumentChunk, GeneratedClaim } from "@/lib/types";

const chunks: DocumentChunk[] = [
  { id: "a#0", documentId: "a", text: "All municipal wells in the area that were contaminated with VOCs have been shut down." },
  { id: "b#0", documentId: "b", text: "Another monitoring well contained about 30 times the EPA health advisory level of 70 parts per trillion" },
  { id: "c#0", documentId: "c", text: "nearly 70 times the EPA’s recommended health advisory level" },
];

const claim = (over: Partial<GeneratedClaim>): GeneratedClaim => ({ id: "x", en: "", es: "", citationSource: "", ...over });

describe("verifyClaimGrounding", () => {
  it("keeps a claim whose citation is in the source", async () => {
    const r = await verifyClaimGrounding(
      [claim({ en: "City wells polluted with solvents were shut down.", es: "Se cerraron los pozos.", citationSource: "All municipal wells in the area that were contaminated with VOCs have been shut down." })],
      chunks
    );
    expect(r.claims).toHaveLength(1);
    expect(r.grounded).toBe(true);
  });

  it("removes a claim whose citation was invented", async () => {
    const r = await verifyClaimGrounding(
      [claim({ en: "Tap water in South Tucson is unsafe.", es: "El agua no es segura.", citationSource: "Tap water in South Tucson is currently unsafe to drink." })],
      chunks
    );
    expect(r.claims).toHaveLength(0);
    expect(r.grounded).toBe(false);
    expect(r.rejected?.[0].reason).toMatch(/not found/);
  });

  it("closes the empty-citation loophole", async () => {
    // "anything".includes("") is true, so a naive check would accept this.
    const r = await verifyClaimGrounding([claim({ en: "PFAS is everywhere.", es: "PFAS está en todas partes.", citationSource: "" })], chunks);
    expect(r.claims).toHaveLength(0);
  });

  it("rejects too-short citations that would match by accident", async () => {
    const r = await verifyClaimGrounding([claim({ en: "Wells are bad.", es: "Pozos malos.", citationSource: "wells" })], chunks);
    expect(r.claims).toHaveLength(0);
  });

  it("rejects a real quote attached to a wrong number", async () => {
    const r = await verifyClaimGrounding(
      [claim({ en: "One well had PFAS at 120 times the advisory.", es: "Un pozo tenía PFAS 120 veces el aviso.", citationSource: "Another monitoring well contained about 30 times the EPA health advisory level of 70 parts per trillion" })],
      chunks
    );
    expect(r.claims).toHaveLength(0);
    expect(r.rejected?.[0].reason).toMatch(/number/);
  });

  it("tolerates curly-vs-straight quotes and PDF line breaks", async () => {
    const r = await verifyClaimGrounding(
      [claim({ en: "PFAS was nearly 70 times the advisory.", es: "PFAS casi 70 veces el aviso.", citationSource: "nearly 70 times the EPA's recommended\nhealth advisory level" })],
      chunks
    );
    expect(r.claims).toHaveLength(1);
  });

  it("does not let normalization change words or numbers", () => {
    expect(normalizeForMatch("2.3 µg/L")).not.toBe(normalizeForMatch("2.8 µg/L"));
  });
});

describe("seed corpus", () => {
  it("every curated fact passes the guardrail against the seed corpus", async () => {
    const all = seedClaimsForSites(SITES.map((s) => s.id));
    const r = await verifyClaimGrounding(all, seedChunks());
    expect(r.rejected).toEqual([]);
    expect(r.claims.length).toBe(all.length);
  });

  it("every fact has English and Spanish text", () => {
    for (const s of SITES) for (const f of s.facts) {
      expect(f.en.length).toBeGreaterThan(10);
      expect(f.es.length).toBeGreaterThan(10);
    }
  });
});

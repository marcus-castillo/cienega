import { describe, expect, it } from "vitest";
import { chunkPages, cleanExtractedText, splitSentences } from "@/lib/chunker";
import { buildFormalComment, validateComment } from "@/lib/comment";
import { SITES } from "@/lib/corpus";

describe("chunker", () => {
  it("re-joins words hyphenated across lines", () => {
    expect(cleanExtractedText("ground-\nwater contami-\nnation")).toBe("groundwater contamination");
  });

  it("does not split on street abbreviations", () => {
    expect(splitSentences("The plume is near Irvington Rd. and Nogales Hwy. It moves north.")).toHaveLength(2);
  });

  it("keeps every sentence whole in at least one chunk, with overlap", () => {
    const page = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} talks about TCE levels in well W-${i}.`).join(" ");
    const chunks = chunkPages([page], 400, 2);
    expect(chunks.length).toBeGreaterThan(3);
    for (let i = 0; i < 60; i++) {
      expect(chunks.some((c) => c.text.includes(`Sentence number ${i} talks about TCE levels in well W-${i}.`))).toBe(true);
    }
    expect(chunks.every((c) => c.text.length <= 400)).toBe(true);
  });
});

describe("Say Something", () => {
  const site = SITES.find((s) => s.id === "tiaa")!;
  const base = {
    site, concern: "private-well" as const, requests: ["testing" as const, "written-response" as const],
    evidence: site.facts.slice(0, 2), locationDescription: "near S 6th Ave & Irvington Rd",
    relationship: "I have lived here for 12 years.", personalStatement: "My neighbors still use a well.", lang: "en" as const,
  };

  it("builds a formal comment that cites sources and the responsiveness-summary rule", () => {
    const letter = buildFormalComment(base, new Date("2026-10-18T12:00:00"));
    expect(letter).toContain("Tucson International Airport Area");
    expect(letter).toContain(`Source: "${site.facts[0].quote}"`);
    expect(letter).toContain("R18-16-410");
  });

  it("builds the Spanish version", () => {
    expect(buildFormalComment({ ...base, lang: "es" })).toContain("Peticiones específicas");
  });

  it("warns when a house number is used instead of cross streets", () => {
    expect(validateComment({ ...base, locationDescription: "1234 S 6th Ave" }).join(" ")).toMatch(/cross streets/);
  });

  it("requires evidence and a request", () => {
    expect(validateComment({ ...base, evidence: [], requests: [] })).toHaveLength(2);
  });
});

import { describe, expect, it } from "vitest";
import { buildSummaryRequest, toPrivacyCell } from "@/lib/anonymize";
import { SITES } from "@/lib/corpus";
import { findNearbySites, haversineMeters, pointInPolygon } from "@/lib/geo";

describe("privacy", () => {
  it("two nearby addresses collapse into the same cell", () => {
    const a = toPrivacyCell([-110.9691, 32.1985]);
    const b = toPrivacyCell([-110.9655, 32.1951]);
    expect(a.id).toBe(b.id);
    expect(a.center).toEqual(b.center);
  });

  it("cell center is within ~800 m of the true point", () => {
    const p: [number, number] = [-110.9691, 32.1985];
    expect(haversineMeters(p, toPrivacyCell(p).center)).toBeLessThan(800);
  });

  it("the server payload contains no location at all", () => {
    const body = JSON.stringify(buildSummaryRequest(["tiaa", "tarp", "tiaa"], "es"));
    expect(body).toBe('{"siteIds":["tarp","tiaa"],"lang":"es"}');
    expect(body).not.toMatch(/\d{2}\.\d/);
  });
});

describe("official site boundaries", () => {
  it("every site has a real polygon, not a collapsed ring", () => {
    for (const s of SITES) expect(s.polygon.length).toBeGreaterThan(8);
  });

  it("Tucson International Airport is inside the EPA TIAA boundary", () => {
    const tiaa = SITES.find((s) => s.id === "tiaa")!;
    expect(pointInPolygon([-110.941, 32.116], tiaa.polygon)).toBe(true);
  });

  it("Valencia Rd & Nogales Hwy is inside TIAA and next to the TARP plume", () => {
    const hits = findNearbySites([-110.9615, 32.134], SITES, 3200);
    expect(hits.find((h) => h.site.id === "tiaa")?.inside).toBe(true);
    expect(hits.some((h) => h.site.id === "tarp")).toBe(true);
  });
});

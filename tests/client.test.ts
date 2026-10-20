// Tests for the browser modules in public/js, run against the real generated datasets.
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import * as tsGuard from "@/lib/guardrail";

const pub = path.resolve(__dirname, "../public");
let D: any, geo: any, jsGuard: any, geoMod: any;

beforeAll(async () => {
  (globalThis as any).fetch = async (u: string) => ({ ok: true, json: async () => JSON.parse(readFileSync(path.join(pub, u), "utf8")) });
  const { loadAll } = await import("../public/js/data.js");
  const { Geocoder } = await import("../public/js/geocode.js");
  jsGuard = await import("../public/js/guardrail.js");
  geoMod = await import("../public/js/geo.js");
  D = await loadAll();
  geo = new Geocoder(D.basemap.streets);
}, 60_000);

describe("on-device geocoder (Pima County address ranges)", () => {
  it("finds a house number by interpolating the street segment", () => {
    const r = geo.search("1601 S 6th Ave, South Tucson, AZ 85713");
    expect(r.kind).toBe("address");
    expect(geoMod.haversine(r.lonlat, [-110.9685, 32.2027])).toBeLessThan(150);
  });

  it("finds intersections in English and Spanish", () => {
    expect(geo.search("Valencia Rd & Nogales Hwy").kind).toBe("intersection");
    expect(geo.search("Ajo Way y 6th Ave").kind).toBe("intersection");
  });

  it("returns null for gibberish", () => {
    expect(geo.search("asdf qwerty")).toBeNull();
  });

  it("reverse-geocodes each cleanup site to an address that searches back to the same place", () => {
    for (const site of D.sites) {
      const [x0, y0, x1, y1] = geoMod.bboxOf(site.polygons);
      const at = [(x0 + x1) / 2, (y0 + y1) / 2];
      const rev = geo.reverse(at);
      expect(rev, site.id).not.toBeNull();
      const back = geo.search(rev.query);
      expect(back?.kind, `${site.id}: ${rev.query}`).toBe("address");
      expect(geoMod.haversine(back.lonlat, at), site.id).toBeLessThan(rev.distance + 300);
    }
  });
});

describe("area report: every sentence must rest on its citation", () => {
  let rep: any, ev: any;
  beforeAll(async () => {
    rep = await import("../public/js/report.js");
    const cell = geoMod.toPrivacyCell(geo.search("3601 S 6th Ave").lonlat);
    const nearby = D.sites.map((site: any) => ({ site, d: geoMod.distToPolygons(cell.center, site.polygons) })).filter((n: any) => n.d <= 3219).sort((a: any, b: any) => a.d - b.d);
    const drafts = nearby.flatMap(({ site }: any) => site.facts.map((f: any) => ({ id: f.id, siteId: site.id, en: f.en, es: f.es, citationSource: f.quote })));
    const state = { D, cell, nearby, provider: { name: "Tucson Water", pwsid: D.basemap.tucsonWaterPwsid }, verifiedClaims: jsGuard.verifyClaimGrounding(drafts, D.chunks).claims };
    ev = rep.buildEvidence(state, { ucmrSummary: () => null });
  });

  it("builds numbered evidence with a source for each item", () => {
    expect(ev.items.length).toBeGreaterThan(5);
    ev.items.forEach((it: any, i: number) => { expect(it.n).toBe(i + 1); expect(it.source.url).toMatch(/^https:\/\//); });
    expect(ev.items.some((it: any) => it.kind === "quote")).toBe(true);
  });

  it("the offline report passes its own check, sentence for sentence", () => {
    const paras = rep.composeOffline(ev);
    const flat = paras.flat();
    const { kept, removed } = rep.verifyReport(flat, ev.items);
    expect(removed).toEqual([]);
    expect(kept.length).toBe(flat.length);
  });

  it("removes sentences with invented quotes, wrong numbers, or no citation", () => {
    const wells = ev.items[ev.items.length - 1];
    const ok = { en: "Many registered wells are nearby.", es: "Hay muchos pozos registrados cerca.", cite: [wells.n], support: wells.text.slice(0, 40) };
    const { kept, removed } = rep.verifyReport([
      ok,
      { ...ok, en: "There are 9999 wells nearby.", es: "Hay 9999 pozos cerca." },
      { ...ok, support: "the groundwater here is completely clean" },
      { ...ok, cite: [999] },
    ], ev.items);
    expect(kept.length).toBe(1);
    expect(removed.map((r: any) => r.reason)).toEqual(["number", "support", "cite"]);
  });
});

describe("browser guardrail matches the server guardrail", () => {
  const cases = [
    { id: "a", en: "In 1981, EPA and the City of Tucson found unsafe levels of TCE in several city wells.", es: "",
      citationSource: "EPA began groundwater sampling with the City of Tucson in 1981, finding unsafe levels of trichloroethylene (TCE) in several municipal water wells." },
    { id: "b", en: "PFAS was 120 times the advisory.", es: "", citationSource: "Another monitoring well contained about 30 times the EPA health advisory level of 70 parts per trillion" },
    { id: "c", en: "Tap water is unsafe.", es: "", citationSource: "Tap water in South Tucson is currently unsafe to drink." },
    { id: "d", en: "Anything.", es: "", citationSource: "" },
  ];
  it("gives the same verdict for each case", async () => {
    const js = jsGuard.verifyClaimGrounding(structuredClone(cases), D.chunks);
    const ts = await tsGuard.verifyClaimGrounding(structuredClone(cases), D.chunks);
    expect(js.claims.map((c: any) => c.id)).toEqual(ts.claims.map((c) => c.id));
    expect(js.claims.map((c: any) => c.id)).toEqual(["a"]);
  });

  it("every curated fact in sites.json verifies against the shipped corpus", () => {
    const facts = D.sites.flatMap((s: any) => s.facts.map((f: any) => ({ id: f.id, en: f.en, es: f.es, citationSource: f.quote })));
    const r = jsGuard.verifyClaimGrounding(facts, D.chunks);
    expect(r.rejected).toEqual([]);
    expect(facts.length).toBeGreaterThan(50);
  });
});

describe("datasets", () => {
  it("ship tens of thousands of public records", () => {
    expect(D.counts.total).toBeGreaterThan(70_000);
    expect(D.ucmr.rows.length).toBeGreaterThan(20_000);
    expect(D.wells.rows.length).toBeGreaterThan(9_000);
  });

  it("well records contain no owner names or addresses", () => {
    expect(D.wells.rows.every((r: any[]) => r.length === 7)).toBe(true);
  });
});

// Loads the public datasets that ship with the app and decodes them into plain objects.
// Nothing here talks to a third party: every file is served from Cienega's own origin.

const FILES = {
  basemap: "data/basemap.json",
  sites: "data/sites.json",
  corpus: "data/corpus.json",
  docs: "data/corpus_docs.json",
  ucmr: "data/ucmr.json",
  sdwis: "data/sdwis.json",
  usgs: "data/usgs.json",
  wells: "data/wells.json",
  other: "data/other_sites.json",
  counts: "data/counts.json",
};

function decodeLine(arr, q) {
  const out = new Array(arr.length / 2);
  let x = 0, y = 0;
  for (let i = 0, j = 0; i < arr.length; i += 2, j++) {
    x += arr[i]; y += arr[i + 1];
    out[j] = [x / q, y / q];
  }
  return out;
}

export async function loadAll(onProgress) {
  const entries = Object.entries(FILES);
  let done = 0;
  const results = await Promise.all(entries.map(async ([k, url]) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    const json = await res.json();
    onProgress?.(++done / entries.length);
    return [k, json];
  }));
  const raw = Object.fromEntries(results);
  return decode(raw);
}

function decode(raw) {
  const b = raw.basemap, q = b.q;
  const streets = b.streets.map(([n, c, rng, line]) => ({ name: b.names[n], cat: b.roadCats[c], rng, line: decodeLine(line, q) }));
  const polys = (list) => list.map(([label, rings]) => ({ label, rings: rings.map((r) => decodeLine(r, q)) }));
  const basemap = {
    streets,
    washes: b.washes.map(([name, line]) => ({ name, line: decodeLine(line, q) })),
    parks: polys(b.parks),
    runways: polys(b.runways),
    jurisdictions: polys(b.jurisdictions),
    tucsonWater: polys(b.tucsonWater),
    providers: b.providers.map(([name, pwsid, rings]) => ({ name, pwsid, rings: rings.map((r) => decodeLine(r, q)) })),
    tucsonWaterPwsid: b.tucsonWaterPwsid,
    sources: b.sources,
  };

  // Source chunks the guardrail may match against: agency web excerpts + full EPA report passages.
  const sources = {};
  const chunks = [];
  for (const d of raw.corpus.documents) {
    sources[d.id] = { id: d.id, title: d.title, publisher: d.publisher, url: d.url };
    d.excerpts.forEach((text, i) => chunks.push({ id: `${d.id}#${i}`, documentId: d.id, text }));
  }
  for (const d of raw.docs.documents) {
    sources[d.id] = { id: d.id, title: d.title, publisher: d.publisher, url: d.url, pages: d.pages, passages: d.chunks.length };
    d.chunks.forEach(([page, text], i) => chunks.push({ id: `${d.id}#${i}`, documentId: d.id, page, text }));
  }

  const u = raw.ucmr;
  const ucmr = {
    systems: u.systems.map(([pwsid, name, size]) => ({ pwsid, name, size })),
    facilities: u.facilities.map(([system, name, type]) => ({ system, name, type })),
    contaminants: u.contaminants.map(([name, unit]) => ({ name, unit })),
    rows: u.rows, totals: u.totals, sources: u.sources,
  };

  const s = raw.sdwis;
  const usgs = raw.usgs;
  return {
    basemap,
    sites: raw.sites.sites,
    points: raw.sites.points,
    benchmarks: raw.sites.benchmarks,
    sources, chunks,
    ucmr,
    sdwis: { systems: s.systems, violations: s.violations, lcr: s.lcr, names: s.contaminantNames, categories: s.categories, sources: s.sources },
    usgs: { stations: usgs.stations.map(([id, name, lon, lat, type]) => ({ id, name, lon, lat, type })), rows: usgs.rows, sources: usgs.sources },
    wells: { rows: raw.wells.rows, note: raw.wells.note, sources: raw.wells.sources },
    other: { rows: raw.other.rows, sources: raw.other.sources },
    counts: raw.counts,
    docMeta: raw.docs.documents.map((d) => ({ id: d.id, title: d.title, publisher: d.publisher, url: d.url, pages: d.pages, passages: d.chunks.length })),
  };
}

// UCMR PFAS analytes (results are reported in µg/L; Cienega shows PFAS in ng/L = parts per trillion).
export const PFAS = new Set(["PFOS", "PFOA", "PFHpA", "PFHxS", "PFNA", "PFBS", "PFHpS", "PFBA", "6:2 FTS", "4:2 FTS", "8:2 FTS", "ADONA", "HFPO-DA",
  "PFMPA", "PFPeA", "PFMBA", "PFEESA", "PFPeS", "NFDHA", "NMeFOSAA", "9Cl-PF3ONS", "PFTA", "NEtFOSAA", "PFDA", "PFDoA", "PFHxA", "PFUnA", "11Cl-PF3OUdS", "PFTrDA"]);

export const ROUND_YEARS = { 3: "2013–2015", 4: "2018–2020", 5: "2023–2025" };

/** Benchmarks (µg/L unless noted) used to flag USGS groundwater results. */
export const LIMITS = {
  TCE: { v: 5, unit: "µg/L", label: "EPA MCL" }, PCE: { v: 5, unit: "µg/L", label: "EPA MCL" },
  "1,4-Dioxane": { v: 0.35, unit: "µg/L", label: "EPA screening (10⁻⁶ cancer risk)" }, Arsenic: { v: 10, unit: "µg/L", label: "EPA MCL" },
  Nitrate: { v: 10, unit: "mg/L", label: "EPA MCL (as N)" }, Chromium: { v: 100, unit: "µg/L", label: "EPA MCL (total)" },
  Fluoride: { v: 4, unit: "mg/L", label: "EPA MCL" }, Uranium: { v: 30, unit: "µg/L", label: "EPA MCL" },
  PFOS: { v: 4, unit: "ng/L", label: "EPA 2024 MCL" }, PFOA: { v: 4, unit: "ng/L", label: "EPA 2024 MCL" },
};

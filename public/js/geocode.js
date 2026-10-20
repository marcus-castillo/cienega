// On-device address search using Pima County's street centerlines and their address ranges.
// The typed address is never sent anywhere: matching happens here, then the point is rounded to a 1 km cell.
import { haversine, pointAlong } from "./geo.js";
import { prettyStreet as titleCase } from "./util.js";

const TYPE = {
  AVENUE: "AV", AVE: "AV", AV: "AV", STREET: "ST", ST: "ST", ROAD: "RD", RD: "RD", BOULEVARD: "BL", BLVD: "BL", BL: "BL",
  DRIVE: "DR", DR: "DR", HIGHWAY: "HY", HWY: "HY", HY: "HY", WAY: "WY", WY: "WY", PLACE: "PL", PL: "PL", LANE: "LN", LN: "LN",
  COURT: "CT", CT: "CT", CIRCLE: "CI", CIR: "CI", CI: "CI", PARKWAY: "PW", PKWY: "PW", PW: "PW", TRAIL: "TR", TRL: "TR", TR: "TR",
  LOOP: "LP", LP: "LP", TERRACE: "TE", TER: "TE",
};
const DIR = { N: "N", S: "S", E: "E", W: "W", NORTH: "N", SOUTH: "S", EAST: "E", WEST: "W" };
const ORD = { FIRST: "1ST", SECOND: "2ND", THIRD: "3RD", FOURTH: "4TH", FIFTH: "5TH", SIXTH: "6TH", SEVENTH: "7TH", EIGHTH: "8TH", NINTH: "9TH", TENTH: "10TH", TWELFTH: "12TH" };

export const LANDMARKS = [
  { q: ["south tucson city hall"], label: "South Tucson City Hall · 1601 S 6th Ave", addr: "1601 S 6th Ave" },
  { q: ["el pueblo neighborhood center", "el pueblo"], label: "El Pueblo Neighborhood Center · 101 W Irvington Rd", addr: "101 W Irvington Rd" },
  { q: ["salpointe"], label: "Salpointe Catholic High School · 1545 E Copper St", addr: "1545 E Copper St" },
  { q: ["university of arizona", "u of a"], label: "University of Arizona · 1200 E University Blvd", addr: "1200 E University Bl" },
  { q: ["tucson international airport", "airport"], label: "Tucson International Airport · 7250 S Tucson Blvd", addr: "7250 S Tucson Bl" },
];

function tokens(s) {
  return s.toUpperCase().replace(/[.,#]/g, " ").replace(/\b(TUCSON|SOUTH TUCSON|AZ|ARIZONA|USA|85\d{3})\b/g, " ").split(/\s+/).filter(Boolean)
    .map((t) => ORD[t] || t);
}

/** "S 6th Ave" → {dir:"S", core:"6TH", type:"AV"} */
function parseStreet(words) {
  let dir = null, type = null;
  const w = [...words];
  if (w.length > 1 && DIR[w[0]]) dir = DIR[w.shift()];
  if (w.length > 1 && TYPE[w[w.length - 1]]) type = TYPE[w.pop()];
  return { dir, core: w.join(" "), type };
}

export class Geocoder {
  constructor(streets) {
    this.byCore = new Map();
    for (const s of streets) {
      const parts = s.name.split(" ");
      const dir = DIR[parts[0]] && parts.length > 1 ? parts.shift() : null;
      const type = parts.length > 1 && TYPE[parts[parts.length - 1]] ? parts.pop() : null;
      const core = parts.join(" ");
      const rec = { ...s, dir, type, core };
      if (!this.byCore.has(core)) this.byCore.set(core, []);
      this.byCore.get(core).push(rec);
    }
    this.cores = [...this.byCore.keys()];
  }

  candidates({ dir, core, type }) {
    const list = this.byCore.get(core) || [];
    return list.filter((s) => (!dir || s.dir === dir) && (!type || s.type === type || (type === "HY" && s.type === "HY")));
  }

  /** Address-range interpolation along the matching street segment. */
  address(num, street) {
    const cands = this.candidates(street);
    let best = null;
    for (const s of cands) {
      const [lf, lt, rf, rt] = s.rng;
      for (const [from, to] of [[lf, lt], [rf, rt]]) {
        if (!from && !to) continue;
        const lo = Math.min(from, to), hi = Math.max(from, to);
        const parityOk = (from % 2) === (num % 2);
        if (num >= lo && num <= hi && parityOk) {
          const t = to === from ? 0.5 : (num - from) / (to - from);
          return { lonlat: pointAlong(s.line, t), street: s, exact: true };
        }
        const gap = num < lo ? lo - num : num - hi;
        if (!best || gap < best.gap) best = { gap, s, t: num < lo ? (from <= to ? 0 : 1) : (from <= to ? 1 : 0) };
      }
    }
    if (best && best.gap <= 400) return { lonlat: pointAlong(best.s.line, best.t), street: best.s, exact: false };
    return null;
  }

  /** Closest pair of vertices between two streets (within ~60 m). */
  intersection(a, b) {
    const A = this.candidates(a).length ? this.candidates(a) : this.byCore.get(a.core) || [];
    const B = this.candidates(b).length ? this.candidates(b) : this.byCore.get(b.core) || [];
    let best = null;
    for (const sa of A) for (const pa of [sa.line[0], sa.line[sa.line.length - 1]])
      for (const sb of B) for (const pb of [sb.line[0], sb.line[sb.line.length - 1]]) {
        if (Math.abs(pa[0] - pb[0]) > 0.002 || Math.abs(pa[1] - pb[1]) > 0.002) continue;
        const d = haversine(pa, pb);
        if (!best || d < best.d) best = { d, p: pa, sa, sb };
      }
    return best && best.d < 60 ? { lonlat: best.p, a: best.sa, b: best.sb } : null;
  }

  /**
   * Nearest addressable point on the street network: "2100 E Valencia Rd".
   * Interpolates the segment's own address range, so the result geocodes straight back.
   */
  reverse([lon, lat], maxM = 2500) {
    const k = Math.cos((lat * Math.PI) / 180), M = 111320;
    let best = null;
    for (const list of this.byCore.values()) for (const s of list) {
      const [lf, lt, rf, rt] = s.rng;
      if (!lf && !lt && !rf && !rt) continue;
      const L = s.line;
      for (let i = 1; i < L.length; i++) {
        const ax = (L[i - 1][0] - lon) * k * M, ay = (L[i - 1][1] - lat) * M, bx = (L[i][0] - lon) * k * M, by = (L[i][1] - lat) * M;
        const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(ax + t * dx, ay + t * dy);
        if (d <= maxM && (!best || d < best.d)) best = { d, s, i, t };
      }
    }
    if (!best) return null;
    const { s, i, t } = best;
    let along = 0, total = 0;
    for (let j = 1; j < s.line.length; j++) { const seg = haversine(s.line[j - 1], s.line[j]); if (j < i) along += seg; if (j === i) along += seg * t; total += seg; }
    const f = total ? along / total : 0.5;
    const [lf, lt, rf, rt] = s.rng;
    const [from, to] = lf || lt ? [lf, lt] : [rf, rt];
    let n = Math.round(from + (to - from) * f);
    if ((n % 2) !== (from % 2)) n += to >= from ? 1 : -1;
    n = Math.max(Math.min(from, to), Math.min(Math.max(from, to), n));
    return { query: `${n} ${titleCase(s.name)}`, distance: best.d };
  }

  search(input) {
    const raw = input.trim();
    if (!raw) return null;
    const low = raw.toLowerCase();
    const coords = raw.match(/(-?\d{2}\.\d+)\s*,\s*(-?\d{2,3}\.\d+)/);
    if (coords) {
      const a = +coords[1], b = +coords[2];
      const lonlat = a < 0 ? [a, b] : [b, a];
      return { lonlat, label: `${lonlat[1].toFixed(4)}, ${lonlat[0].toFixed(4)}`, kind: "coordinates" };
    }
    const lm = LANDMARKS.find((l) => l.q.some((q) => low.includes(q)));
    if (lm) {
      const r = this.search(lm.addr);
      if (r) return { ...r, label: lm.label, kind: "landmark" };
    }
    const parts = raw.split(/\s+(?:&|and|y|at)\s+|\s*[&/@]\s*/i);
    if (parts.length === 2) {
      const r = this.intersection(parseStreet(tokens(parts[0])), parseStreet(tokens(parts[1])));
      if (r) return { lonlat: r.lonlat, label: `${titleCase(r.a.name)} & ${titleCase(r.b.name)}`, kind: "intersection" };
    }
    const w = tokens(raw);
    if (/^\d+$/.test(w[0] || "") && w.length > 1) {
      const num = parseInt(w[0], 10);
      const st = parseStreet(w.slice(1));
      const r = this.address(num, st) || (st.type ? this.address(num, { ...st, type: null }) : null);
      if (r) return { lonlat: r.lonlat, label: `${num} ${titleCase(r.street.name)}`, kind: r.exact ? "address" : "nearest" };
    }
    // Street name only: the middle of its longest segment.
    const st = parseStreet(w);
    const list = this.candidates(st);
    if (list.length) {
      const s = list.reduce((a, b) => (b.line.length > a.line.length ? b : a));
      return { lonlat: pointAlong(s.line, 0.5), label: titleCase(s.name), kind: "street" };
    }
    return null;
  }

  suggest(input, limit = 6) {
    const w = tokens(input);
    if (!w.length) return [];
    const hasNum = /^\d+$/.test(w[0]);
    const st = parseStreet(hasNum ? w.slice(1) : w);
    if (!st.core) return [];
    const out = new Set();
    for (const core of this.cores) {
      if (!core.startsWith(st.core)) continue;
      for (const s of this.byCore.get(core)) {
        if (st.dir && s.dir !== st.dir) continue;
        out.add((hasNum ? w[0] + " " : "") + titleCase(s.name));
        if (out.size >= limit) return [...out];
      }
    }
    return [...out];
  }
}

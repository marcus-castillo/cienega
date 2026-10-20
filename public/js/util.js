export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmt = (n) => (n == null ? "—" : Number(n).toLocaleString("en-US"));
export const fmtNum = (v, digits = 3) => {
  if (v == null) return "—";
  if (v === 0) return "0";
  const a = Math.abs(v);
  return a >= 100 ? Math.round(v).toLocaleString("en-US") : a >= 1 ? (+v.toFixed(2)).toString() : (+v.toPrecision(digits)).toString();
};
export const ymd = (n) => { if (!n) return "—"; const s = String(n); return s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : s; };
export const titleCase = (s) => String(s || "").toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Ii|Iii|Iv)\b/g, (m) => m.toUpperCase());

const TYPES = { AV: "Ave", BL: "Blvd", HY: "Hwy", WY: "Way", RD: "Rd", ST: "St", DR: "Dr", PL: "Pl", LN: "Ln", CT: "Ct", CI: "Cir", PW: "Pkwy", TR: "Trl", LP: "Loop", TE: "Ter" };
/** "S 6TH AV" → "S 6th Ave" */
export const prettyStreet = (s) => String(s || "").split(" ").map((w, i, a) => (i === a.length - 1 && TYPES[w] ? TYPES[w] : /^\d+(ST|ND|RD|TH)$/.test(w) ? w.toLowerCase() : w.length <= 1 ? w : w[0] + w.slice(1).toLowerCase())).join(" ");

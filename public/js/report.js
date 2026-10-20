// Area report: a short plain-language summary of the place you looked up, where every sentence
// carries numbered in-text citations [n] to the public record it came from.
//
//  1. buildEvidence() turns what Cienega already knows about the 1 km square into numbered evidence
//     items: site records, verified quotes from EPA/ADEQ documents, and figures from the datasets.
//  2. Claude (the artifact's `sample` capability, on the viewer's own account) writes the report from
//     those items only, in English and Spanish, citing items by number and copying a supporting quote.
//  3. verifyReport() checks every sentence before it is shown: real citation numbers, a verbatim
//     supporting quote from a cited item, and no number that the cited items don't contain.
//     Failing sentences are removed and listed.
// Without Claude (static hosting, consent declined) the same evidence is composed into a report
// by fixed templates, so the section always works.
import { normalizeForMatch, extractNumbers, MIN_CITATION_LENGTH } from "./guardrail.js";
import { L, getLang } from "./i18n.js";
import { $, esc, fmt, fmtNum, ymd } from "./util.js";
import { haversine } from "./geo.js";
import { PFAS, LIMITS } from "./data.js";
import { AsciiWaves } from "./ascii-waves.js";

const MILE = 1609.34, NEAR_M = 3219;
const WORDS = { one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", uno: "1", una: "1", dos: "2", tres: "3", cuatro: "4", cinco: "5", seis: "6", siete: "7", ocho: "8", nueve: "9", diez: "10" };
const numbersIn = (t) => { const s = new Set(extractNumbers(t)); normalizeForMatch(t).split(/[^a-záéíóúñ]+/).forEach((w) => WORDS[w] && s.add(WORDS[w])); return s; };
const miles = (m) => (m / MILE).toFixed(1), km = (m) => (m / 1000).toFixed(1);
const publisherOf = (url) => (/epa\.gov/.test(url) ? "U.S. EPA" : /azdeq\.gov/.test(url) ? "ADEQ" : /usgs\.gov/.test(url) ? "USGS" : /azwater\.gov/.test(url) ? "Arizona DWR" : /pima\.gov|pimamaps/.test(url) ? "Pima County" : /tucsonaz\.gov/.test(url) ? "City of Tucson" : "");

/* ------------------------------------------------------------------ evidence ---- */

/** @returns {{items: {n:number, kind:string, text:string, source:{title:string, publisher:string, url:string, page?:number}}[], ctx:object}} */
export function buildEvidence(state, { ucmrSummary }) {
  const D = state.D, p = state.cell.center, items = [];
  const add = (kind, text, source, extra = {}) => { const it = { ...extra, n: items.length + 1, kind, text, source }; items.push(it); return it; };
  const near = state.nearby.slice(0, 4);
  const siteSrc = { title: "Superfund, WQARF and DoD site boundaries (GIS)", publisher: "ADEQ · EPA", url: "https://services.arcgis.com/SzoH1oFM2apCSkx3/arcgis/rest/services/SUPERFUND_AGOL/FeatureServer/1" };
  const ctx = { sites: [], facts: [] };

  ctx.count = add("record", `Cleanup sites with an official boundary within 2 miles of this 1 km square: ${state.nearby.length}${state.nearby.length ? ` (${state.nearby.map((n) => n.site.name.en).join("; ")})` : ""}.`, siteSrc, { count: state.nearby.length });
  for (const { site, d } of near) {
    const where = d === 0 ? "This 1 km square is inside the site boundary." : `Distance from this 1 km square: ${miles(d)} miles (${km(d)} km).`;
    const it = add("record", `${site.name.en}: ${site.program}. ${where} Contaminants of concern listed for the site: ${site.contaminants.join(", ")}.`,
      { title: `${site.name.en} — program page`, publisher: publisherOf(site.programUrl) || "ADEQ", url: site.programUrl });
    ctx.sites.push({ site, d, item: it });
  }
  // Quotes already verified word for word against the source documents.
  const ids = new Set(near.map((n) => n.site.id));
  const perSite = {};
  for (const c of state.verifiedClaims || []) {
    if (!ids.has(c.siteId) || (perSite[c.siteId] = (perSite[c.siteId] || 0) + 1) > 3 || ctx.facts.length >= 8) continue;
    const src = D.sources[c._chunk.documentId];
    const it = add("quote", c.citationSource.replace(/\s+/g, " ").trim(), { title: src.title, publisher: src.publisher, url: src.url, page: c._chunk.page });
    ctx.facts.push({ claim: c, item: it });
  }

  const prov = state.provider;
  if (prov) {
    // Tucson Water comes from the city's obligated service area; other providers from Pima County's layer.
    const tw = prov.pwsid === D.basemap.tucsonWaterPwsid;
    const svc = D.basemap.sources.find((s) => (tw ? /Tucson Water Obligated/ : /Water Provider Service Areas/).test(s.name)) || D.basemap.sources[0];
    ctx.prov = add("record", `Likely water provider for this 1 km square, from mapped service areas: ${prov.name}${prov.pwsid ? ` (public water system ${prov.pwsid})` : ""}.`,
      { title: svc.name.replace(/^(Pima County GIS|City of Tucson) — /, ""), publisher: tw ? "City of Tucson" : "Pima County", url: svc.url });
    const s = prov.pwsid ? ucmrSummary(prov.pwsid) : null;
    if (s) {
      const total = s.list.reduce((a, e) => a + e.n, 0), det = s.list.reduce((a, e) => a + e.det, 0);
      const pf = s.list.filter((e) => e.pfas), pfN = pf.reduce((a, e) => a + e.n, 0), pfDet = pf.reduce((a, e) => a + e.det, 0);
      const top = pf.filter((e) => e.max != null).sort((a, b) => b.max - a.max)[0];
      ctx.ucmr = add("record", `EPA Unregulated Contaminant Monitoring Rule tests of treated water at ${s.system.name} entry points: ${fmt(total)} results, ${fmt(det)} detections. PFAS: ${fmt(pfN)} results, ${fmt(pfDet)} detections${top ? `; highest PFAS result ${fmtNum(top.max * 1000)} ng/L (${top.name}, ${ymd(top.maxDate)})` : ""}.`,
        { title: "Unregulated Contaminant Monitoring Rule (UCMR 3, 4, 5) occurrence data", publisher: "U.S. EPA", url: D.ucmr.sources[0].url },
        { total, det, pfN, pfDet, top, system: s.system.name });
    }
    const S = D.sdwis;
    if (prov.pwsid && S.systems[prov.pwsid]) {
      const all = S.violations.filter((v) => v[0] === prov.pwsid), recent = all.filter((v) => (v[4] || "") >= "2015"), health = recent.filter((v) => v[3] === 1);
      ctx.sdwis = add("record", `EPA Safe Drinking Water Act records for ${S.systems[prov.pwsid][0]}: ${fmt(all.length)} violations on record, ${fmt(recent.length)} since 2015, ${fmt(health.length)} of them health-based.`,
        { title: "Safe Drinking Water Information System (SDWIS) via Envirofacts", publisher: "U.S. EPA", url: D.sdwis.sources[0].url },
        { all: all.length, recent: recent.length, health: health.length });
    }
  }

  const wells = D.wells.rows.filter(([lon, lat]) => haversine(p, [lon, lat]) <= MILE);
  const dom = wells.filter((w) => w[3] === "Domestic").length, mon = wells.filter((w) => /Monitoring/.test(w[3])).length;
  ctx.wells = add("record", `Arizona Well Registry: ${fmt(wells.length)} registered wells within 1 mile of this 1 km square, including ${fmt(dom)} domestic (household) wells and ${fmt(mon)} monitoring wells.`,
    { title: "Well Registry (Wells 55)", publisher: "Arizona DWR", url: D.wells.sources[0].url }, { count: wells.length, dom, mon });

  const U = D.usgs, st = new Set(U.stations.map((s, i) => (haversine(p, [s.lon, s.lat]) <= NEAR_M ? i : -1)).filter((i) => i >= 0));
  const by = new Map();
  for (const r of U.rows) {
    if (!st.has(r[0]) || !LIMITS[r[1]]) continue;
    const e = by.get(r[1]) || { chem: r[1], n: 0, det: 0, max: null, unit: r[4] };
    e.n++;
    if (r[3] != null) { e.det++; if (e.max == null || r[3] > e.max) { e.max = r[3]; e.unit = r[4]; } }
    by.set(r[1], e);
  }
  const chems = [...by.values()].filter((e) => e.det).map((e) => ({ ...e, over: LIMITS[e.chem].unit === e.unit && e.max > LIMITS[e.chem].v }))
    .sort((a, b) => b.over - a.over || b.det - a.det).slice(0, 3);
  if (st.size) {
    ctx.usgs = add("record", `USGS samples of untreated groundwater (not tap water) from ${fmt(st.size)} wells within 2 miles${chems.length ? ": " + chems.map((e) => `${e.chem} detected in ${fmt(e.det)} of ${fmt(e.n)} samples, highest ${fmtNum(e.max)} ${e.unit} (EPA limit ${LIMITS[e.chem].v} ${LIMITS[e.chem].unit})`).join("; ") : "; none of the chemicals with an EPA limit were detected"}.`,
      { title: "USGS water-quality samples, greater Tucson", publisher: "USGS", url: U.sources[0].url }, { wells: st.size, chems });
  }
  return { items, ctx };
}

/* ----------------------------------------------------------------- verification ---- */

/**
 * sentences: [{en, es, cite:number[], support:string}] — support is words copied from a cited item.
 * A sentence is kept only if (1) it cites real items, (2) its support is at least 20 characters and
 * appears word for word in one of them, and (3) every number in both languages is in the cited items.
 */
export function verifyReport(sentences, items) {
  const byN = new Map(items.map((it) => [it.n, it]));
  const kept = [], removed = [];
  for (const s of sentences) {
    const cite = [...new Set((Array.isArray(s?.cite) ? s.cite : [s?.cite]).map(Number).filter((n) => byN.has(n)))];
    if (!s || typeof s.en !== "string" || typeof s.es !== "string" || !s.en.trim()) { removed.push({ s, reason: "format" }); continue; }
    if (!cite.length) { removed.push({ s, reason: "cite" }); continue; }
    const sup = normalizeForMatch(s.support || "");
    if (sup.length < MIN_CITATION_LENGTH || !cite.some((n) => normalizeForMatch(byN.get(n).text).includes(sup))) { removed.push({ s, reason: "support" }); continue; }
    const ok = new Set(cite.flatMap((n) => [...numbersIn(byN.get(n).text)]));
    const bad = [...new Set([...extractNumbers(s.en), ...extractNumbers(s.es)].filter((x) => !ok.has(x)))];
    if (bad.length) { removed.push({ s, reason: "number", detail: bad }); continue; }
    kept.push({ ...s, cite });
  }
  return { kept, removed };
}

/* ------------------------------------------------------------ offline report ---- */

/** The same evidence composed by fixed templates: used without Claude, and shown while Claude writes. */
export function composeOffline({ items, ctx }) {
  const out = [];
  const say = (en, es, it, support = it.text) => out.push({ en, es, cite: [it.n], support });
  const total = ctx.count.count;
  if (!total) say("No mapped cleanup site has a boundary within 2 miles of this area.", "Ningún sitio de limpieza mapeado tiene un límite a menos de 2 millas de esta área.", ctx.count);
  else say(`${total === 1 ? "There is 1 mapped cleanup site" : `There are ${total} mapped cleanup sites`} within 2 miles of this area.`,
    `${total === 1 ? "Hay 1 sitio de limpieza mapeado" : `Hay ${total} sitios de limpieza mapeados`} a menos de 2 millas de esta área.`, ctx.count);
  for (const { site, d, item } of ctx.sites.slice(0, 2)) {
    const chem = site.contaminants.slice(0, 3).join(", ");
    say(d === 0 ? `This area is inside ${site.name.en}, a site listed for ${chem}.` : `${site.name.en} is about ${miles(d)} miles away and is listed for ${chem}.`,
      d === 0 ? `Esta área está dentro de ${site.name.es || site.name.en}, un sitio con ${chem}.` : `${site.name.es || site.name.en} está a unos ${km(d)} km y tiene ${chem}.`, item);
  }
  for (const { claim, item } of ctx.facts.slice(0, 3)) out.push({ en: claim.en, es: claim.es, cite: [item.n], support: item.text });
  if (ctx.prov) say(`Homes here are most likely served by ${ctx.prov.text.match(/: (.+?)( \(public|\.$)/)?.[1] || "a public water system"}.`,
    `Lo más probable es que las casas aquí reciban agua de ${ctx.prov.text.match(/: (.+?)( \(public|\.$)/)?.[1] || "un sistema público"}.`, ctx.prov);
  if (ctx.ucmr) say(`EPA tests of the system's treated water found PFAS in ${fmt(ctx.ucmr.pfDet)} of ${fmt(ctx.ucmr.pfN)} results.`,
    `Las pruebas de la EPA del agua tratada del sistema encontraron PFAS en ${fmt(ctx.ucmr.pfDet)} de ${fmt(ctx.ucmr.pfN)} resultados.`, ctx.ucmr);
  if (ctx.sdwis) say(`Since 2015 the system has ${fmt(ctx.sdwis.health)} health-based Safe Drinking Water Act violations on record.`,
    `Desde 2015 el sistema tiene ${fmt(ctx.sdwis.health)} violaciones de la Ley de Agua Potable Segura relacionadas con la salud.`, ctx.sdwis);
  if (ctx.usgs?.chems?.length) {
    const e = ctx.usgs.chems[0];
    say(`In untreated groundwater nearby, USGS found ${e.chem} in ${fmt(e.det)} of ${fmt(e.n)} samples; this is not tap water.`,
      `En el agua subterránea sin tratar cercana, el USGS encontró ${e.chem} en ${fmt(e.det)} de ${fmt(e.n)} muestras; no es agua de la llave.`, ctx.usgs);
  }
  if (ctx.wells) say(`${fmt(ctx.wells.count)} registered wells are within 1 mile, including ${fmt(ctx.wells.dom)} household wells; if you drink from a private well, have it tested.`,
    `Hay ${fmt(ctx.wells.count)} pozos registrados a menos de 1 milla, incluidos ${fmt(ctx.wells.dom)} pozos domésticos; si toma agua de un pozo privado, hágalo analizar.`, ctx.wells);
  // Paragraphs: the place, what the documents say, the water you drink.
  const a = 1 + Math.min(2, ctx.sites.length), b = a + Math.min(3, ctx.facts.length);
  return [out.slice(0, a), out.slice(a, b), out.slice(b)].filter((p) => p.length);
}

/* ------------------------------------------------------------------- Claude ---- */

function prompt(items) {
  return `You are writing a short area report for residents of Tucson, Arizona, about groundwater contamination and drinking water near where they live. Use ONLY the numbered evidence below. Do not use outside knowledge.

EVIDENCE
${items.map((it) => `[${it.n}] ${it.text}\n    source: ${it.source.publisher}, ${it.source.title}`).join("\n")}

WRITE
- 6 to 9 sentences in 2 or 3 short paragraphs: (1) what is near this area, (2) what the agencies' documents say about the contamination and the cleanup, (3) what this means for tap water and private wells, ending with one practical step from the evidence.
- Plain language, about an 8th-grade reading level. Calm and factual: do not say the water is safe or unsafe unless an evidence item says so. No medical advice.
- Every sentence cites one to three evidence numbers in "cite".
- "support": copy 20 to 120 characters WORD FOR WORD from one of the cited items, the words that back the sentence.
- Every number you write must appear in the cited items, written with digits and a period for decimals in both languages.
- "es": the same sentence in natural Spanish as spoken in southern Arizona and Mexico, same facts and numbers.

Reply with only JSON in this shape:
{"paragraphs":[[{"en":"...","es":"...","cite":[1,2],"support":"..."}]]}`;
}

/* ----------------------------------------------------------------- rendering ---- */

// status: idle (nothing written; Claude is only called when the viewer presses the button) → writing →
// ai | fallback (Claude's draft failed the check) | offline (Claude unavailable: template version).
const R = { key: null, ev: null, offline: null, ai: null, removed: [], status: "idle", ctl: null, sample: undefined };

const COPY = {
  en: {
    eyebrow: "AI-generated · Area report", title: "What the records say about this area", sources: "Sources", removedT: "Sentences removed by the check",
    idle: "Not written yet. Claude writes this report only when you ask, using your own Claude usage. Everything else on this page is direct data.",
    writing: "Claude is writing the report from these sources…", aiOk: (k, n) => `Written by Claude from ${n} sources · ${k} sentences, each checked against its citation`,
    offline: "Claude isn't available on this page right now, so this version is written from the records by fixed templates", fallback: "Claude's draft didn't pass the check, so this version is written from the records by fixed templates",
    regen: "Rewrite", stop: "Stop", aiBtn: "Write AI report", again: "Try Claude again",
    why: { cite: "no valid citation", support: "the quoted words are not in the cited source", number: "a number is not in the cited source:", format: "malformed" },
    note: "A short plain-language summary of this area. Each sentence ends with numbered citations; select a number to see the exact words it rests on.", page: "p.",
  },
  es: {
    eyebrow: "Generado por IA · Informe del área", title: "Lo que dicen los registros sobre esta área", sources: "Fuentes", removedT: "Oraciones eliminadas por la verificación",
    idle: "Aún no se ha escrito. Claude escribe este informe solo cuando usted lo pide, con su propio uso de Claude. Todo lo demás en esta página son datos directos.",
    writing: "Claude está escribiendo el informe con estas fuentes…", aiOk: (k, n) => `Escrito por Claude con ${n} fuentes · ${k} oraciones, cada una verificada contra su cita`,
    offline: "Claude no está disponible en esta página ahora; esta versión está escrita con los registros mediante plantillas fijas", fallback: "El borrador de Claude no pasó la verificación; esta versión está escrita con plantillas fijas",
    regen: "Reescribir", stop: "Detener", aiBtn: "Escribir informe con IA", again: "Intentar con Claude de nuevo",
    why: { cite: "sin cita válida", support: "las palabras citadas no están en la fuente", number: "un número no está en la fuente citada:", format: "formato inválido" },
    note: "Un resumen breve en lenguaje sencillo de esta área. Cada oración termina con citas numeradas; seleccione un número para ver las palabras exactas en que se basa.", page: "p.",
  },
};

function paint() {
  const el = $("report");
  if (!el || !R.ev) return;
  const lang = getLang(), C = COPY[lang], items = R.ev.items, st = R.status;
  el.querySelectorAll("[data-i-report]").forEach((n) => (n.textContent = C[n.dataset.iReport]));
  const paras = st === "idle" ? [] : st === "writing" ? (R.ai || []) : R.ai || R.offline;
  // Number sources in order of first use, so the citations read 1, 2, 3… down the report.
  const used = [...new Set(paras.flat().flatMap((s) => s.cite))];
  const shown = used.map((n) => items[n - 1]);
  const order = new Map(shown.map((it, i) => [it.n, i + 1]));
  const cite = (n) => { const it = items[n - 1]; return `<a class="cite" href="#ref-${order.get(n)}" data-ref="${order.get(n)}" title="${esc(`${it.source.publisher}: "${it.text.slice(0, 160)}${it.text.length > 160 ? "…" : ""}"`)}">${order.get(n)}</a>`; };
  $("report-body").innerHTML = paras.map((p) => `<p>${p.map((s) => `<span class="rs">${esc(s[lang] || s.en)}<sup class="cites">[${s.cite.map(cite).join(", ")}]</sup></span>`).join(" ")}</p>`).join("");
  $("report-body").hidden = !paras.length;
  $("report-refs-h").hidden = !shown.length;
  $("report-refs").hidden = !shown.length;
  $("report-refs").innerHTML = shown.map((it) => `<li id="ref-${order.get(it.n)}"><span class="rn">${order.get(it.n)}</span><div><a href="${esc(it.source.url)}${it.source.page ? `#page=${it.source.page}` : ""}" target="_blank" rel="noopener">${esc(it.source.title)}</a> <span class="muted">· ${esc(it.source.publisher)}${it.source.page ? ` · ${C.page} ${it.source.page}` : ""}</span>
    <q class="${it.kind === "quote" ? "verbatim" : "record"}">${esc(it.text)}</q></div></li>`).join("");
  $("report-status").textContent = st === "idle" ? C.idle : st === "writing" ? C.writing : st === "ai" ? C.aiOk(paras.flat().length, shown.length) : st === "fallback" ? C.fallback : C.offline;
  $("report-status").classList.toggle("busy", st === "writing");
  const btn = $("report-ai");
  btn.hidden = st === "offline" && R.sample === null;
  btn.querySelector(".text").textContent = st === "writing" ? C.stop : st === "ai" ? C.regen : st === "fallback" ? C.again : C.aiBtn;
  btn.classList.toggle("writing", st === "writing");
  el.classList.toggle("is-writing", st === "writing");
  // The waves behind the heading pick up while Claude writes, then settle.
  if (R.waves) Object.assign(R.waves.o, st === "writing" ? { speed: 2.4, intensity: 1.15 } : { speed: 0.8, intensity: 1 });
  $("report-log").hidden = !R.removed.length || st === "idle";
  $("report-removed").innerHTML = R.removed.map(({ s, reason, detail }) => `<div class="rej"><s>${esc(s?.[lang] || s?.en || "")}</s><div class="why">✕ ${C.why[reason]}${detail ? " " + esc(detail.join(", ")) : ""}</div></div>`).join("");
}

async function writeWithClaude({ fresh = false } = {}) {
  if (!R.ev) return;
  if (R.sample === undefined) R.sample = window.claude?.use ? await window.claude.use("sample").catch(() => null) : null;
  if (!R.sample) { R.status = "offline"; paint(); return; }
  R.ctl?.abort();
  const ctl = (R.ctl = new AbortController()), key = R.key;
  R.status = "writing"; paint();
  try {
    // Repeating the same area within an hour replays the saved answer instead of asking again.
    const res = await R.sample.json(prompt(R.ev.items), { signal: ctl.signal, cache: fresh ? false : { gcTime: 3600_000 } });
    if (key !== R.key) return;
    const flat = (Array.isArray(res?.paragraphs) ? res.paragraphs : []).map((p) => (Array.isArray(p) ? p : [p]));
    const checked = flat.map((p) => verifyReport(p, R.ev.items));
    R.removed = checked.flatMap((c) => c.removed);
    const paras = checked.map((c) => c.kept).filter((p) => p.length);
    if (paras.flat().length >= 3) { R.ai = paras; R.status = "ai"; } else { R.ai = null; R.status = "fallback"; }
  } catch (e) {
    if (key !== R.key) return;
    if (["not_granted", "sampling_disabled", "not_declared", "capability_disabled", "capability_removed"].includes(e?.code)) R.sample = null;
    R.status = e?.code === "cancelled" ? (R.ai ? "ai" : "idle") : R.ai ? "ai" : "offline";
  } finally {
    if (R.ctl === ctl) R.ctl = null;
    if (key === R.key) paint();
  }
}

let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  // The hero's ASCII waves, quieter, behind the report's heading: marks this box as the generated part.
  const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  R.waves = new AsciiWaves($("report-waves"), {
    color: "#c9d4d6", hasCursorInteraction: false, elementSize: 12, speed: 0.8,
    mask: (x, y) => (innerWidth < 760 ? 0.05 + 0.4 * smooth(0.35, 1, x) : 0.05 + 0.55 * smooth(0.3, 0.85, x)) * (1 - smooth(0.55, 1, y)),
  });
  $("report-ai").addEventListener("click", () => { if (R.status === "writing") R.ctl?.abort(); else writeWithClaude({ fresh: R.status === "ai" }); });
  $("report-body").addEventListener("click", (e) => {
    const a = e.target.closest("a.cite");
    if (!a) return;
    e.preventDefault();
    const li = $("ref-" + a.dataset.ref);
    li?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    li?.classList.remove("flash"); void li?.offsetWidth; li?.classList.add("flash");
  });
}

/** Called after each lookup and on language change. Never calls Claude: only the button does. */
export function renderReport(state, helpers) {
  if (!$("report") || !state.cell) return;
  wire();
  const key = `${state.cell.id}|${state.nearby.map((n) => n.site.id).join(",")}`;
  if (key !== R.key) {
    R.ctl?.abort();
    R.key = key;
    R.ev = buildEvidence(state, helpers);
    R.offline = composeOffline(R.ev);
    R.ai = null; R.removed = []; R.status = "idle";
  }
  paint();
}

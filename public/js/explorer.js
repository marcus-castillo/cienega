// Data explorer: every record behind the app, filterable, with a link back to the source.
import { PFAS, ROUND_YEARS, LIMITS } from "./data.js";
import { normalizeForMatch } from "./guardrail.js";
import { T, L, getLang } from "./i18n.js";
import { $, esc, fmt, fmtNum, ymd } from "./util.js";
import { DataTable } from "./datatable.js";
import { columns, bars, setChartSource, setChartLabels } from "./charts.js";
import { AsciiWaves } from "./ascii-waves.js";

const PAGE = 25;
let S = null;
let dt = null;
const ui = { tab: "all", limit: PAGE, f: {} };

const TABS = [["all", "tabAll"], ["ucmr", "tabUcmr"], ["viol", "tabViol"], ["usgs", "tabUsgs"], ["wells", "tabWells"], ["sites", "tabSites"], ["docs", "tabDocs"]];

export function initData(state) {
  S = state;
  dt = new DataTable($("data-table"));
  dataWaves();
  $("data-more").addEventListener("click", () => { ui.limit += PAGE; draw(); });
  window.addEventListener("hashchange", () => { if (location.hash === "#data" && S.dataPreset) { applyPreset(); renderData(S); } });
  renderData(state);
}

function applyPreset() {
  const p = S.dataPreset; S.dataPreset = null;
  ui.tab = p.tab; ui.f = { system: p.system }; ui.limit = PAGE;
}

export function renderData(state) {
  S = state;
  if (!S?.D) return;
  const D = S.D, es = getLang() === "es", K = COPY[es ? "es" : "en"];
  const counts = { all: D.counts.total, ucmr: D.ucmr.rows.length, viol: D.sdwis.violations.length, usgs: D.usgs.rows.length, wells: D.wells.rows.length, sites: D.sites.length + D.other.rows.length, docs: D.chunks.length };
  // Dataset tiles double as tabs: plain name, how many records, and one line on what it is.
  $("data-tabs").innerHTML = TABS.map(([k, label], i) => `<button role="tab" data-t="${k}" aria-selected="${ui.tab === k}">
    <span class="dt-k">${String(i + 1).padStart(2, "0")}</span><span class="dt-n">${fmt(counts[k])}</span><span class="dt-name">${T(label)}</span><span class="dt-short">${esc(K[k].short)}</span></button>`).join("");
  $("data-tabs").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { ui.tab = b.dataset.t; ui.f = {}; ui.limit = PAGE; renderData(S); }));
  const info = K[ui.tab], tech = info.tech(D);
  const heading = ui.tab === "all" ? `<span class="ds-hero">${fmt(D.counts.total)}</span> ${esc(info.hero)}` : T(TABS.find((t) => t[0] === ui.tab)[1]);
  $("ds-intro").innerHTML = `<div class="ds-about"><p class="eyebrow">${K.what}</p><h2>${heading}</h2><p>${esc(info.about)}</p></div>
    <details class="ds-tech" ${matchMedia("(min-width: 900px)").matches ? "open" : ""}><summary>${K.tech}</summary><dl>${tech.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join("")}</dl></details>`;
  // Search results live in the records table, so that section opens for the document search.
  if (ui.tab === "docs") { const rf = $("records-fold"); rf.dataset.open = "true"; rf.querySelector(".fold-h").setAttribute("aria-expanded", "true"); }
  $("ds-records-h").textContent = ui.tab === "docs" ? K.passages : ui.tab === "all" ? K.datasetsT : K.records;
  filtersUI();
  draw();
}

let wavesOn = false;
export function dataWaves() {
  if (wavesOn || !$("data-waves")) return;
  wavesOn = true;
  // The waves sit low across the band, under the dataset tiles, so the headline stays clear.
  const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  new AsciiWaves($("data-waves"), { color: "#dfe7e8", hasCursorInteraction: false, elementSize: 12, speed: 0.75, waveTension: 0.65,
    mask: (x, y) => (innerWidth < 760 ? 0.03 + 0.35 * smooth(0.5, 1, x) * (1 - smooth(0.1, 0.35, y)) : (0.04 + 0.9 * smooth(0.45, 0.95, x)) * (1 - 0.75 * smooth(0.55, 0.95, y))) });
}

const opt = (v, label, sel) => `<option value="${esc(v)}" ${String(sel ?? "") === String(v) ? "selected" : ""}>${esc(label)}</option>`;
const sel = (key, label, options) => `<label>${label}<select data-f="${key}">${options}</select></label>`;
const chk = (key, label) => `<label class="check"><input type="checkbox" data-f="${key}" ${ui.f[key] ? "checked" : ""}> ${label}</label>`;

function filtersUI() {
  const D = S.D, f = ui.f;
  let h = "";
  if (ui.tab === "all") { $("data-filters").innerHTML = ""; return; }
  if (ui.tab === "ucmr") {
    h += sel("system", T("filterSystem"), opt("", T("all"), f.system) + D.ucmr.systems.map((s) => opt(s.pwsid, s.name, f.system)).join(""));
    const names = [...new Set(D.ucmr.contaminants.map((c) => c.name))].sort((a, b) => a.localeCompare(b));
    h += sel("chem", T("filterChem"), opt("", T("all"), f.chem) + opt("__PFAS", "PFAS (all)", f.chem) + names.map((n) => opt(n, n, f.chem)).join(""));
    h += sel("round", T("filterRound"), opt("", T("all"), f.round) + Object.entries(ROUND_YEARS).map(([k, v]) => opt(k, `UCMR ${k} (${v})`, f.round)).join(""));
    h += chk("det", T("filterDetected"));
  } else if (ui.tab === "viol") {
    const sys = Object.entries(D.sdwis.systems).filter(([id]) => D.sdwis.violations.some((v) => v[0] === id)).sort((a, b) => (b[1][2] || 0) - (a[1][2] || 0));
    h += sel("system", T("filterSystem"), opt("", T("all"), f.system) + sys.slice(0, 300).map(([id, s]) => opt(id, `${s[0]} (${id})`, f.system)).join(""));
    h += sel("cat", T("filterCat"), opt("", T("all"), f.cat) + Object.entries(D.sdwis.categories).map(([k, v]) => opt(k, v, f.cat)).join(""));
    h += chk("health", T("filterHealth"));
  } else if (ui.tab === "usgs") {
    const chems = [...new Set(D.usgs.rows.map((r) => r[1]))].sort();
    h += sel("chem", T("filterChem"), opt("", T("all"), f.chem) + chems.map((c) => opt(c, c, f.chem)).join(""));
    h += chk("det", T("filterDetected"));
  } else if (ui.tab === "wells") {
    const uses = [...new Set(D.wells.rows.map((r) => r[3]))].sort();
    h += sel("use", T("filterUse"), opt("", T("all"), f.use) + uses.map((u) => opt(u, u, f.use)).join(""));
  } else if (ui.tab === "sites") {
    const kinds = ["Cleanup site (ADEQ/EPA)", ...new Set(D.other.rows.map((r) => r[0]))];
    h += sel("kind", T("filterKind"), opt("", T("all"), f.kind) + kinds.map((k) => opt(k, k, f.kind)).join(""));
  } else if (ui.tab === "docs") {
    h += `<label style="flex:1">${T("tabDocs")}<input type="search" data-f="q" value="${esc(f.q || "")}" placeholder="${esc(T("docsPh"))}"></label>`;
  }
  $("data-filters").innerHTML = h;
  $("data-filters").querySelectorAll("[data-f]").forEach((el) => {
    const ev = el.type === "search" ? "input" : "change";
    el.addEventListener(ev, () => { ui.f[el.dataset.f] = el.type === "checkbox" ? el.checked : el.value; ui.limit = PAGE; if (el.type !== "search") filtersUI(); draw(); });
  });
}

/** Render the tab's rows into the sortable, reorderable table; returns the filtered row count. */
function table(columns, rows, sort) {
  $("data-table").parentElement.classList.add("dt");
  return dt.render({ id: ui.tab, columns, rows, limit: ui.limit, sort });
}
const col = (key, label, get, html, cls) => ({ key, label, get, html, cls });

function count(shown, total) {
  $("data-count").textContent = `${fmt(shown)} ${T("of")} ${fmt(total)} ${T("rowsShown")}`;
  $("data-more").hidden = shown >= total;
}

function draw() {
  const D = S.D, f = ui.f, es = getLang() === "es";
  $("data-chart").innerHTML = "";
  lastViz = null;
  setChartLabels(es ? { table: "Tabla", zoom: "Ampliar", close: "Cerrar", total: "total" } : { table: "Table", zoom: "Zoom", close: "Close", total: "total" });
  setChartSource({ all: "EPA · ADEQ · USGS · Arizona DWR · Pima County · City of Tucson", ucmr: "U.S. EPA, Unregulated Contaminant Monitoring Rule (UCMR 3–5)", viol: "U.S. EPA, SDWIS via Envirofacts",
    usgs: "USGS Samples Data; limits: U.S. EPA drinking-water standards", wells: "Arizona Department of Water Resources, Well Registry (Wells 55)", sites: "ADEQ · U.S. EPA", docs: "" }[ui.tab] + ` · ${es ? "obtenido" : "retrieved"} ${D.counts.builtAt}`);
  if (ui.tab === "all") {
    viz(() => vizAll());
    const rows = datasetRows(D, es);
    table([
      col("name", es ? "Conjunto de datos" : "Dataset", (r) => r.name, (r) => esc(r.name), "strong"),
      col("n", es ? "Registros" : "Records", (r) => r.n, (r) => fmt(r.n), "num"),
      col("what", es ? "Qué es" : "What it is", (r) => r.what, (r) => esc(r.what), "wrap-ok small"),
      col("src", es ? "Fuente" : "Source", (r) => r.url, (r) => `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(new URL(r.url).hostname)} ↗</a>`, "small"),
    ], rows, { key: "n", dir: "desc" });
    count(rows.length, rows.length);
    return;
  }
  if (ui.tab === "ucmr") {
    const sysIdx = f.system ? D.ucmr.systems.findIndex((s) => s.pwsid === f.system) : -1;
    const rows = D.ucmr.rows.filter((r) => {
      const c = D.ucmr.contaminants[r[3]].name;
      return (sysIdx < 0 || r[1] === sysIdx) && (!f.round || r[0] === +f.round) && (!f.det || r[5] != null)
        && (!f.chem || (f.chem === "__PFAS" ? PFAS.has(c) : c === f.chem));
    });
    viz(() => vizUcmr(rows));
    const chem = (r) => D.ucmr.contaminants[r[3]];
    const amt = (r, v) => { const c = chem(r), pf = PFAS.has(c.name); return `${fmtNum(v * (pf ? 1000 : 1))} ${esc(pf ? "ng/L" : c.unit)}`; };
    count(Math.min(ui.limit, rows.length), table([
      col("date", T("colDate"), (r) => r[4], (r) => ymd(r[4]), "num"),
      col("system", T("colSystem"), (r) => D.ucmr.systems[r[1]].name, (r) => esc(D.ucmr.systems[r[1]].name)),
      col("facility", T("colFacility"), (r) => D.ucmr.facilities[r[2]].name, (r) => esc(D.ucmr.facilities[r[2]].name)),
      col("chem", T("filterChem"), (r) => chem(r).name, (r) => esc(chem(r).name)),
      col("value", T("colValue"), (r) => r[5], (r) => (r[5] == null ? "&lt; MRL" : amt(r, r[5])), (r) => `num ${r[5] != null ? "strong" : "muted"}`),
      col("mrl", T("colMrl"), (r) => r[6], (r) => (r[6] == null ? "—" : amt(r, r[6])), "num muted"),
      col("round", "UCMR", (r) => r[0], (r) => String(r[0]), "num"),
    ], rows, { key: "date", dir: "desc" }));
  } else if (ui.tab === "viol") {
    const rows = D.sdwis.violations.filter((v) => (!f.system || v[0] === f.system) && (!f.cat || v[2] === f.cat) && (!f.health || v[3] === 1));
    viz(() => vizViol(rows));
    const sysName = (v) => D.sdwis.systems[v[0]]?.[0] || v[0];
    const vName = (v) => D.sdwis.names[v[1]] || `Code ${v[1]}`;
    const cat = (v) => D.sdwis.categories[v[2]] || v[2];
    count(Math.min(ui.limit, rows.length), table([
      col("period", T("colPeriod"), (v) => v[4], (v) => esc(v[4]), "num"),
      col("system", T("colSystem"), sysName, (v) => `${esc(sysName(v))} <span class="muted mono small">${v[0]}</span>`),
      col("violation", T("colViolation"), vName, (v) => esc(vName(v))),
      col("category", T("colCategory"), cat, (v) => esc(cat(v))),
      col("health", T("healthBased"), (v) => (v[3] ? 1 : 0), (v) => (v[3] ? T("yes") : T("no"))),
      col("resolved", T("colResolved"), (v) => v[5], (v) => esc(v[5] || "—"), "num"),
    ], rows, { key: "period", dir: "desc" }));
  } else if (ui.tab === "usgs") {
    const rows = D.usgs.rows.filter((r) => (!f.chem || r[1] === f.chem) && (!f.det || r[3] != null));
    viz(() => vizUsgs(rows));
    const st = (r) => D.usgs.stations[r[0]];
    const over = (r) => { const lim = LIMITS[r[1]]; return lim && r[3] != null && lim.unit === r[4] && r[3] > lim.v; };
    count(Math.min(ui.limit, rows.length), table([
      col("date", T("colDate"), (r) => r[2], (r) => ymd(r[2]), "num"),
      col("well", T("colWell"), (r) => st(r).name, (r) => `${esc(st(r).name)} <span class="muted mono small">${esc(st(r).id)}</span>`),
      col("chem", T("filterChem"), (r) => r[1], (r) => esc(r[1])),
      col("value", T("colValue"), (r) => r[3], (r) => `${r[3] == null ? T("nd") : `${fmtNum(r[3])} ${esc(r[4])}`}${over(r) ? " ▲" : ""}`, (r) => `num ${over(r) ? "over" : r[3] == null ? "muted" : ""}`),
      col("limit", T("limit"), (r) => LIMITS[r[1]]?.v, (r) => { const lim = LIMITS[r[1]]; return lim ? `${lim.v} ${lim.unit}` : "—"; }, "small muted"),
    ], rows, { key: "date", dir: "desc" }));
  } else if (ui.tab === "wells") {
    const rows = D.wells.rows.filter((r) => !f.use || r[3] === f.use);
    viz(() => vizWells(rows));
    const status = (r) => (r[6] ? (es ? "cancelado" : "cancelled") : (es ? "activo" : "active"));
    count(Math.min(ui.limit, rows.length), table([
      col("use", T("colUse"), (r) => r[3], (r) => esc(r[3])),
      col("kind", T("filterKind"), (r) => r[2], (r) => esc(r[2])),
      col("installed", T("colInstalled"), (r) => r[4] || null, (r) => String(r[4] || "—"), "num"),
      col("depth", T("colDepth"), (r) => r[5] || null, (r) => (r[5] ? fmt(r[5]) : "—"), "num"),
      col("loc", es ? "Ubicación (aprox.)" : "Location (approx.)", (r) => r[1], (r) => `${r[1].toFixed(3)}, ${r[0].toFixed(3)}`, "num"),
      col("status", es ? "Estado" : "Status", status, (r) => status(r)),
    ], rows, { key: "installed", dir: "desc" }));
  } else if (ui.tab === "sites") {
    const cleanup = D.sites.map((s) => ["Cleanup site (ADEQ/EPA)", L(s.name), `${s.program}${s.listed ? ` · listed ${s.listed}` : ""} · ${s.contaminants.join(", ")}`, s.programUrl]);
    const other = D.other.rows.map((r) => [r[0], r[1], r[4], r[5]]);
    const rows = [...cleanup, ...other].filter((r) => !f.kind || r[0] === f.kind);
    viz(() => vizSites(rows));
    count(Math.min(ui.limit, rows.length), table([
      col("kind", T("filterKind"), (r) => r[0], (r) => esc(r[0])),
      col("name", T("colName"), (r) => r[1], (r) => esc(r[1]), "strong"),
      col("detail", T("colDetail"), (r) => r[2], (r) => esc(r[2]), "wrap-ok small"),
      col("link", es ? "Fuente" : "Source", null, (r) => (r[3] ? `<a href="${esc(r[3])}" target="_blank" rel="noopener" aria-label="${esc(r[1])}">↗</a>` : "")),
    ], rows));
  } else if (ui.tab === "docs") {
    const q = normalizeForMatch(f.q || "");
    const terms = q.split(/\s+/).filter((t) => t.length > 1);
    $("data-chart").innerHTML = `<p class="small muted">${T("docsHint")}</p>`;
    $("data-table").parentElement.classList.remove("dt");
    $("data-table").classList.remove("dt-table");
    if (!terms.length) { $("data-table").innerHTML = ""; count(0, 0); $("data-count").textContent = ""; return; }
    const hits = [];
    for (const c of D.chunks) {
      const n = (c.norm ??= normalizeForMatch(c.text));
      let score = 0;
      for (const t of terms) { const i = n.indexOf(t); if (i < 0) { score = -1; break; } score += 1 + (n.split(t).length - 1) * 0.1; }
      if (score > 0) hits.push({ c, score: score + (n.includes(q) ? 5 : 0) });
    }
    hits.sort((a, b) => b.score - a.score);
    $("data-table").innerHTML = `<tbody><tr><td>${hits.slice(0, ui.limit).map(({ c }) => {
      const src = D.sources[c.documentId];
      const flat = c.text.replace(/\s+/g, " ");
      let html = esc(flat.length > 700 ? flat.slice(0, 700) + "…" : flat);
      for (const t of terms) html = html.replace(new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), (m) => `<mark>${m}</mark>`);
      return `<div class="doc-hit"><div class="meta"><a href="${esc(src.url)}${c.page ? `#page=${c.page}` : ""}" target="_blank" rel="noopener">${esc(src.title)}</a>${c.page ? ` · ${T("page")} ${c.page}` : ""}</div><p>${html}</p></div>`;
    }).join("")}</td></tr></tbody>`;
    $("data-count").textContent = `${fmt(hits.length)} ${T("matches")}`;
    $("data-more").hidden = hits.length <= ui.limit;
  }
}

/* ------------------------------------------------------------------ charts ---- */

let lastViz = null, ro = null;
function viz(fn) {
  lastViz = fn;
  fn();
  // Redraw only when the width changes; opening a chart's table changes the height, which must not redraw it.
  if (!ro) { let t = 0, w = 0; ro = new ResizeObserver(([e]) => { const nw = Math.round(e.contentRect.width); if (nw === w) return; w = nw; clearTimeout(t); t = setTimeout(() => lastViz?.(), 150); }); ro.observe($("data-chart")); }
}
function slots(n) {
  $("data-chart").innerHTML = `<div class="viz-grid${n === 1 ? " one" : ""}">${Array.from({ length: n }, (_, i) => `<div class="viz-slot" id="viz-${i}"></div>`).join("")}</div>`;
  return Array.from({ length: n }, (_, i) => $(`viz-${i}`));
}
const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(a / b < 0.1 ? 1 : 0)}%` : "0%");
const yearOf = (d) => Math.floor(+d / 10000);
/** Count rows per year from first to last year, with no gaps so time reads evenly. */
function byYear(rows, dateOf, split) {
  const m = new Map();
  for (const r of rows) { const d = dateOf(r); if (!d) continue; const y = yearOf(d); const e = m.get(y) || [0, 0]; e[split(r) ? 0 : 1]++; m.set(y, e); }
  if (!m.size) return [];
  const ys = [...m.keys()], y0 = Math.min(...ys), y1 = Math.max(...ys), out = [];
  for (let y = y0; y <= y1; y++) out.push({ label: String(y), v: m.get(y) || [0, 0] });
  return out;
}
const L2 = (en, es) => (getLang() === "es" ? es : en);
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

function vizUcmr(rows) {
  const D = S.D, [a, b] = slots(2);
  const det = rows.filter((r) => r[5] != null).length;
  const bins = byYear(rows, (r) => r[4], (r) => r[5] != null);
  columns(a, { id: "v-ucmr-y", title: L2("Test results by year", "Resultados por año"),
    desc: esc(L2(`${fmt(det)} of ${fmt(rows.length)} results (${pct(det, rows.length)}) found the chemical at or above the reporting limit. Testing happens in rounds, so most years have none.`,
      `${fmt(det)} de ${fmt(rows.length)} resultados (${pct(det, rows.length)}) encontraron el químico en o sobre el límite de reporte. Las pruebas se hacen por rondas, así que la mayoría de los años no tienen.`)),
    series: [{ label: L2("detected", "detectado") }, { label: L2("not detected", "no detectado") }], bins, tableHead: L2("Year", "Año") });
  const by = new Map();
  for (const r of rows) { const c = D.ucmr.contaminants[r[3]].name; const e = by.get(c) || { n: 0, d: 0 }; e.n++; if (r[5] != null) e.d++; by.set(c, e); }
  const top = [...by.entries()].filter(([, e]) => e.n >= 10 && e.d).map(([c, e]) => ({ c, ...e, r: e.d / e.n })).sort((x, y) => y.d - x.d || y.r - x.r).slice(0, 10);
  const most = Math.max(...top.map((e) => e.d), 1);
  bars(b, { id: "v-ucmr-c", title: L2("Which chemicals were found most often", "Qué químicos se encontraron más seguido"),
    desc: esc(top.length ? L2(`Number of tests that detected each chemical, with the share of its tests in brackets. ${cap(top[0].c)} was found ${fmt(top[0].d)} times, in ${pct(top[0].d, top[0].n)} of its tests. Many of these are metals that occur naturally in Arizona groundwater.`,
      `Número de pruebas que detectaron cada químico, con el porcentaje de sus pruebas entre paréntesis. ${cap(top[0].c)} se encontró ${fmt(top[0].d)} veces, en ${pct(top[0].d, top[0].n)} de sus pruebas. Muchos son metales que ocurren naturalmente en el agua subterránea de Arizona.`) : L2("None of these tests detected a chemical.", "Ninguna de estas pruebas detectó un químico.")),
    rows: top.map((e) => ({ label: e.c, sub: PFAS.has(e.c) ? "PFAS" : "", value: e.d, text: `${fmt(e.d)} (${pct(e.d, e.n)})`, flag: PFAS.has(e.c) })), max: most, tableHead: [L2("Chemical", "Químico"), L2("Detected", "Detectado")] });
}

function vizViol(rows) {
  const D = S.D, [a, b] = slots(2);
  const health = rows.filter((v) => v[3] === 1).length;
  const bins = byYear(rows, (v) => (v[4] ? v[4].replace(/-/g, "").slice(0, 8) : null), (v) => v[3] === 1);
  columns(a, { id: "v-viol-y", title: L2("Violations by year they began", "Violaciones por año de inicio"),
    desc: esc(L2(`${fmt(rows.length)} violations; ${fmt(health)} (${pct(health, rows.length)}) were health-based, meaning water exceeded a standard or treatment fell short. The rest are missed or late tests and reports.`,
      `${fmt(rows.length)} violaciones; ${fmt(health)} (${pct(health, rows.length)}) fueron relacionadas con la salud: el agua superó un estándar o el tratamiento falló. Las demás son pruebas o reportes atrasados o faltantes.`)),
    series: [{ label: L2("health-based", "de salud") }, { label: L2("monitoring & reporting, other", "monitoreo y reportes, otras") }], bins, tableHead: L2("Year", "Año") });
  const by = new Map();
  for (const v of rows) { const k = D.sdwis.categories[v[2]] || v[2]; by.set(k, (by.get(k) || 0) + 1); }
  const list = [...by.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8);
  bars(b, { id: "v-viol-c", title: L2("What kind of violation", "Qué tipo de violación"),
    desc: esc(list.length ? L2(`The most common category is “${list[0][0]}”, with ${fmt(list[0][1])} records.`, `La categoría más común es “${list[0][0]}”, con ${fmt(list[0][1])} registros.`) : ""),
    rows: list.map(([k, n]) => ({ label: k, value: n, text: fmt(n) })), tableHead: [L2("Category", "Categoría"), L2("Violations", "Violaciones")] });
}

function vizUsgs(rows) {
  const [a, b] = slots(2);
  const det = rows.filter((r) => r[3] != null).length;
  const bins = byYear(rows, (r) => r[2], (r) => r[3] != null);
  const wells = new Set(rows.map((r) => r[0])).size;
  columns(a, { id: "v-usgs-y", title: L2("Groundwater samples by year", "Muestras de agua subterránea por año"),
    desc: esc(L2(`${fmt(rows.length)} results from ${fmt(wells)} wells; ${fmt(det)} (${pct(det, rows.length)}) detected the chemical. This is untreated water from the aquifer, not tap water.`,
      `${fmt(rows.length)} resultados de ${fmt(wells)} pozos; ${fmt(det)} (${pct(det, rows.length)}) detectaron el químico. Es agua sin tratar del acuífero, no agua de la llave.`)),
    series: [{ label: L2("detected", "detectado") }, { label: L2("not detected", "no detectado") }], bins, tableHead: L2("Year", "Año") });
  // Highest result for each chemical with an EPA limit, as a multiple of that limit.
  const by = new Map();
  for (const r of rows) {
    const lim = LIMITS[r[1]];
    if (!lim || r[3] == null || lim.unit !== r[4]) continue;
    const e = by.get(r[1]) || { max: 0, n: 0, over: 0, unit: r[4], lim };
    e.n++; if (r[3] > lim.v) e.over++; if (r[3] > e.max) e.max = r[3];
    by.set(r[1], e);
  }
  const list = [...by.entries()].map(([c, e]) => ({ c, ...e, x: e.max / e.lim.v })).sort((x, y) => y.x - x.x).slice(0, 10);
  const top = Math.max(2, ...list.map((e) => e.x));
  bars(b, { id: "v-usgs-l", title: L2("Highest result compared with the EPA limit", "Resultado más alto comparado con el límite de la EPA"),
    desc: esc(list.length ? L2(`Bars past the line went over the EPA drinking-water limit at least once. ${cap(list[0].c)} peaked at ${fmtNum(list[0].max)} ${list[0].unit}, ${list[0].x.toFixed(1)}× its limit of ${list[0].lim.v} ${list[0].unit}.`,
      `Las barras que pasan la línea superaron el límite de agua potable de la EPA al menos una vez. ${cap(list[0].c)} llegó a ${fmtNum(list[0].max)} ${list[0].unit}, ${list[0].x.toFixed(1)}× su límite de ${list[0].lim.v} ${list[0].unit}.`) : L2("No detections of chemicals that have an EPA limit.", "No hay detecciones de químicos con límite de la EPA.")),
    rows: list.map((e) => ({ label: e.c, sub: L2(`${fmt(e.over)} of ${fmt(e.n)} detections over`, `${fmt(e.over)} de ${fmt(e.n)} detecciones sobre el límite`), value: Math.min(e.x, top), text: `${e.x >= 10 ? e.x.toFixed(0) : e.x.toFixed(1)}× · ${fmtNum(e.max)} ${e.unit}`, flag: e.x > 1 })),
    max: top, ref: { value: 1, label: L2("EPA limit", "Límite EPA") }, tableHead: [L2("Chemical", "Químico"), L2("Highest vs limit", "Máximo vs límite")] });
}

function vizWells(rows) {
  const [a, b] = slots(2);
  const dated = rows.filter((r) => r[4]);
  const m = new Map();
  for (const r of dated) { const d = Math.floor(r[4] / 10) * 10; const e = m.get(d) || [0, 0]; e[r[3] === "Domestic" ? 0 : 1]++; m.set(d, e); }
  const ds = [...m.keys()].sort((x, y) => x - y), bins = [];
  for (let d = ds[0]; d <= ds[ds.length - 1]; d += 10) bins.push({ label: `${d}s`, v: m.get(d) || [0, 0] });
  const dom = rows.filter((r) => r[3] === "Domestic").length;
  columns(a, { id: "v-wells-d", title: L2("Wells drilled by decade", "Pozos perforados por década"),
    desc: esc(L2(`${fmt(dated.length)} of ${fmt(rows.length)} wells have a recorded install year. ${fmt(dom)} wells (${pct(dom, rows.length)}) are household (domestic) wells.`,
      `${fmt(dated.length)} de ${fmt(rows.length)} pozos tienen año de instalación. ${fmt(dom)} pozos (${pct(dom, rows.length)}) son domésticos.`)),
    series: [{ label: L2("domestic", "doméstico") }, { label: L2("all other uses", "otros usos") }], bins, tableHead: L2("Decade", "Década") });
  const edges = [0, 100, 200, 300, 400, 500, 700, 1000];
  const depth = rows.filter((r) => r[5]);
  const hist = edges.map((lo, i) => {
    const hi = edges[i + 1];
    return { label: hi ? `${lo}–${hi}` : `${lo}+`, v: [depth.filter((r) => r[5] >= lo && (!hi || r[5] < hi)).length] };
  });
  const sorted = depth.map((r) => r[5]).sort((x, y) => x - y), med = sorted[Math.floor(sorted.length / 2)] || 0;
  columns(b, { id: "v-wells-h", title: L2("How deep the wells go (feet)", "Qué tan profundos son los pozos (pies)"),
    desc: esc(L2(`Half of the ${fmt(depth.length)} wells with a recorded depth are shallower than ${fmt(med)} ft.`, `La mitad de los ${fmt(depth.length)} pozos con profundidad registrada miden menos de ${fmt(med)} pies.`)),
    series: [{ label: L2("wells", "pozos") }], bins: hist, tableHead: L2("Depth (ft)", "Profundidad (pies)") });
}

function vizSites(rows) {
  const [a] = slots(1);
  const by = new Map();
  rows.forEach((r) => by.set(r[0], (by.get(r[0]) || 0) + 1));
  const list = [...by.entries()].sort((x, y) => y[1] - x[1]);
  bars(a, { id: "v-sites", title: L2("Kinds of sites and facilities", "Tipos de sitios e instalaciones"),
    desc: esc(L2(`${fmt(rows.length)} records. Official cleanup sites have mapped boundaries; the others are points from ADEQ and EPA programs.`, `${fmt(rows.length)} registros. Los sitios de limpieza oficiales tienen límites mapeados; los demás son puntos de programas de ADEQ y la EPA.`)),
    rows: list.map(([k, n]) => ({ label: k, value: n, text: fmt(n) })), tableHead: [L2("Type", "Tipo"), L2("Records", "Registros")] });
}

/* ------------------------------------------------------------------ copy ---- */

const yrs = (dates) => { const ys = dates.filter(Boolean).map((d) => Math.floor(+d / 10000)); return ys.length ? `${Math.min(...ys)}–${Math.max(...ys)}` : "—"; };
const link = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t || new URL(u).hostname)} ↗</a>`;
const COPY = {
  en: {
    what: "What this is", tech: "Technical details", records: "Records", passages: "Matching passages", datasetsT: "Datasets",
    all: { short: "Everything, by dataset", hero: "public records",
      about: "Every number, map and sentence in Cienega comes from these public records: eight datasets from EPA, ADEQ, USGS, Arizona DWR, Pima County and the City of Tucson. Pick a dataset above to explore it.",
      tech: (D) => [["Datasets", "8"], ["Agencies", "U.S. EPA · ADEQ · USGS · Arizona DWR · Pima County · City of Tucson"], ["Retrieved", esc(D.counts.builtAt || "")], ["Rebuild", "<code>npm run data:fetch && npm run data:build</code>"]] },
    ucmr: { short: "Treated water, tested by EPA rule",
      about: "Water utilities must test the water they deliver for chemicals EPA is studying but doesn't regulate yet, like PFAS. These are those results for Tucson-area systems, measured where treated water enters the pipes.",
      tech: (D) => [["Source", `EPA Unregulated Contaminant Monitoring Rule, rounds 3–5 · ${link(D.ucmr.sources[0].url)}`], ["Coverage", `${fmt(D.ucmr.systems.length)} water systems · ${yrs(D.ucmr.rows.map((r) => r[4]))}`], ["Fields", "date · system · entry point · contaminant · result · minimum reporting level (MRL) · round"], ["Reading it", "“&lt; MRL” means not detected at or above the minimum reporting level. PFAS results are shown in ng/L (parts per trillion), others in µg/L."]] },
    viol: { short: "Safe Drinking Water Act records",
      about: "When a water system misses a required test, reports late, or delivers water over a limit, EPA records a violation. Most are paperwork; health-based ones mean the water itself exceeded a standard or treatment fell short.",
      tech: (D) => [["Source", `EPA SDWIS via Envirofacts · ${link(D.sdwis.sources[0].url)}`], ["Coverage", `${fmt(Object.keys(D.sdwis.systems).length)} Pima County water systems`], ["Fields", "period start · system (PWSID) · violation code · category · health-based flag · resolved date"], ["Categories", Object.entries(D.sdwis.categories).map(([k, v]) => `${esc(k)} = ${esc(v)}`).join(" · ")]] },
    usgs: { short: "Untreated groundwater samples",
      about: "USGS scientists sample wells to understand the aquifer itself. This is raw groundwater, before any treatment. It shows where chemicals are in the ground, not what comes out of your tap.",
      tech: (D) => [["Source", `USGS Samples Data (Water Quality Portal) · ${link(D.usgs.sources[0].url)}`], ["Coverage", `${fmt(D.usgs.stations.length)} wells · ${yrs(D.usgs.rows.map((r) => r[2]))}`], ["Fields", "sample date · well (site ID) · chemical · result · unit"], ["Limits", "EPA drinking-water limits are shown for scale. They legally apply to tap water, not to untreated groundwater."]] },
    wells: { short: "Every registered well in the county",
      about: "Every well drilled in Arizona has to be registered with the Department of Water Resources. This shows what each well is used for, when it was drilled, and how deep it goes. Locations are rounded and owners are left out.",
      tech: (D) => [["Source", `ADWR Well Registry (Wells 55) · ${link(D.wells.sources[0].url)}`], ["Fields", "use · registration type · install year · depth (ft) · location (rounded to ~100 m) · status"], ["Note", esc(D.wells.note)]] },
    sites: { short: "Cleanup sites and other facilities",
      about: "Official cleanup sites (Superfund, the state WQARF program, and Defense sites) plus other environmental records around Tucson: leaking underground fuel tanks, voluntary cleanups, brownfields, and plants that report toxic releases.",
      tech: (D) => [["Sources", `ADEQ & EPA site boundaries · ${link(D.other.sources[0].url)}`], ["Fields", "type · name · program, status and contaminants · link to the agency page"]] },
    docs: { short: "Search inside EPA & ADEQ reports",
      about: "The full text of the agency reports Cienega relies on, split into short passages. This is the same search the AI summary uses: it may only quote passages like these.",
      tech: (D) => [["Documents", `${fmt(Object.keys(D.sources).length)} reports and pages`], ["Passages", `${fmt(D.chunks.length)}`], ["Matching", "Every word you type must appear in the passage; exact phrases rank first."]] },
  },
  es: {
    what: "Qué es", tech: "Detalles técnicos", records: "Registros", passages: "Pasajes encontrados", datasetsT: "Conjuntos de datos",
    all: { short: "Todo, por conjunto de datos", hero: "registros públicos",
      about: "Cada número, mapa y oración en Cienega viene de estos registros públicos: ocho conjuntos de datos de la EPA, ADEQ, USGS, ADWR, el Condado Pima y la Ciudad de Tucson. Elija uno arriba para explorarlo.",
      tech: (D) => [["Conjuntos", "8"], ["Agencias", "EPA · ADEQ · USGS · ADWR · Condado Pima · Ciudad de Tucson"], ["Obtenidos", esc(D.counts.builtAt || "")], ["Reconstruir", "<code>npm run data:fetch && npm run data:build</code>"]] },
    ucmr: { short: "Agua tratada, analizada por regla de la EPA",
      about: "Las empresas de agua deben analizar el agua que entregan para químicos que la EPA estudia pero aún no regula, como los PFAS. Estos son esos resultados para sistemas del área de Tucson, medidos donde el agua tratada entra a la tubería.",
      tech: (D) => [["Fuente", `Regla de Monitoreo de Contaminantes No Regulados de la EPA, rondas 3–5 · ${link(D.ucmr.sources[0].url)}`], ["Cobertura", `${fmt(D.ucmr.systems.length)} sistemas de agua · ${yrs(D.ucmr.rows.map((r) => r[4]))}`], ["Campos", "fecha · sistema · punto de entrada · contaminante · resultado · límite mínimo de reporte (MRL) · ronda"], ["Cómo leerlo", "“&lt; MRL” significa no detectado en o sobre el límite mínimo de reporte. Los PFAS se muestran en ng/L (partes por billón), los demás en µg/L."]] },
    viol: { short: "Registros de la Ley de Agua Potable Segura",
      about: "Cuando un sistema de agua no hace una prueba requerida, reporta tarde o entrega agua sobre un límite, la EPA registra una violación. La mayoría son trámites; las relacionadas con la salud significan que el agua superó un estándar o el tratamiento falló.",
      tech: (D) => [["Fuente", `EPA SDWIS vía Envirofacts · ${link(D.sdwis.sources[0].url)}`], ["Cobertura", `${fmt(Object.keys(D.sdwis.systems).length)} sistemas de agua del Condado Pima`], ["Campos", "inicio del periodo · sistema (PWSID) · código · categoría · marca de salud · fecha de resolución"], ["Categorías", Object.entries(D.sdwis.categories).map(([k, v]) => `${esc(k)} = ${esc(v)}`).join(" · ")]] },
    usgs: { short: "Muestras de agua subterránea sin tratar",
      about: "Científicos del USGS toman muestras de pozos para entender el acuífero. Es agua subterránea cruda, antes de cualquier tratamiento. Muestra dónde hay químicos en el suelo, no lo que sale de su llave.",
      tech: (D) => [["Fuente", `Datos de muestras del USGS (Portal de Calidad del Agua) · ${link(D.usgs.sources[0].url)}`], ["Cobertura", `${fmt(D.usgs.stations.length)} pozos · ${yrs(D.usgs.rows.map((r) => r[2]))}`], ["Campos", "fecha · pozo (ID) · químico · resultado · unidad"], ["Límites", "Los límites de agua potable de la EPA se muestran como referencia. Legalmente aplican al agua de la llave, no al agua subterránea sin tratar."]] },
    wells: { short: "Cada pozo registrado en el condado",
      about: "Cada pozo perforado en Arizona debe registrarse con el Departamento de Recursos Hídricos. Aquí se ve para qué se usa cada pozo, cuándo se perforó y qué tan profundo es. Las ubicaciones están redondeadas y no se incluyen dueños.",
      tech: (D) => [["Fuente", `Registro de Pozos de ADWR (Wells 55) · ${link(D.wells.sources[0].url)}`], ["Campos", "uso · tipo de registro · año de instalación · profundidad (pies) · ubicación (redondeada a ~100 m) · estado"], ["Nota", esc(D.wells.note)]] },
    sites: { short: "Sitios de limpieza y otras instalaciones",
      about: "Sitios oficiales de limpieza (Superfund, el programa estatal WQARF y sitios de Defensa) y otros registros ambientales alrededor de Tucson: tanques de combustible con fugas, limpiezas voluntarias, terrenos contaminados y plantas que reportan emisiones tóxicas.",
      tech: (D) => [["Fuentes", `Límites de sitios de ADEQ y la EPA · ${link(D.other.sources[0].url)}`], ["Campos", "tipo · nombre · programa, estado y contaminantes · enlace a la página de la agencia"]] },
    docs: { short: "Buscar dentro de informes de la EPA y ADEQ",
      about: "El texto completo de los informes que usa Cienega, dividido en pasajes cortos. Es la misma búsqueda que usa el resumen de IA: solo puede citar pasajes como estos.",
      tech: (D) => [["Documentos", `${fmt(Object.keys(D.sources).length)} informes y páginas`], ["Pasajes", `${fmt(D.chunks.length)}`], ["Coincidencia", "Cada palabra que escriba debe aparecer en el pasaje; las frases exactas aparecen primero."]] },
  },
};

/** The datasets behind the 77,671 records — shared with the Sources page. */
export function datasetRows(D, es) {
  const c = D.counts;
  return [
    { id: "streets", n: c.streetSegments, name: es ? "Calles con rangos de direcciones" : "Street segments with address ranges", what: es ? "El mapa que encuentra su dirección en su dispositivo" : "The map that finds your address on your device", url: D.basemap.sources[0].url, pub: "Pima County GIS" },
    { id: "ucmr", n: c.ucmrResults, name: es ? "Pruebas de agua potable (UCMR)" : "Drinking-water tests (UCMR)", what: es ? "Agua tratada analizada para químicos no regulados" : "Treated water tested for unregulated chemicals", url: D.ucmr.sources[0].url, pub: "U.S. EPA" },
    { id: "wells", n: c.registeredWells, name: es ? "Pozos registrados" : "Registered wells", what: es ? "Uso, año y profundidad de cada pozo" : "Use, year and depth of every well", url: D.wells.sources[0].url, pub: "Arizona DWR" },
    { id: "sdwis", n: c.sdwisRecords, name: es ? "Sistemas de agua y violaciones (SDWIS)" : "Water systems & violations (SDWIS)", what: es ? "Registros de la Ley de Agua Potable Segura" : "Safe Drinking Water Act records", url: D.sdwis.sources[0].url, pub: "U.S. EPA" },
    { id: "usgs", n: c.usgsResults, name: es ? "Muestras de agua subterránea (USGS)" : "Groundwater samples (USGS)", what: es ? "Agua del acuífero sin tratar" : "Untreated water from the aquifer", url: D.usgs.sources[0].url, pub: "USGS" },
    { id: "docs", n: c.documentChunks, name: es ? "Pasajes de informes de la EPA y ADEQ" : "Passages from EPA & ADEQ reports", what: es ? "Lo único que la IA puede citar" : "The only text the AI may quote", url: "https://semspub.epa.gov/src/search", pub: "U.S. EPA · ADEQ" },
    { id: "other", n: c.otherSites, name: es ? "Otros registros ambientales" : "Other environmental records", what: es ? "Tanques con fugas, limpiezas voluntarias, emisiones tóxicas" : "Leaking tanks, voluntary cleanups, toxic releases", url: D.other.sources[0].url, pub: "ADEQ · EPA" },
    { id: "sites", n: c.siteBoundaries, name: es ? "Límites de sitios de limpieza" : "Cleanup-site boundaries", what: es ? "Superfund, WQARF y Defensa" : "Superfund, WQARF and Defense sites", url: "https://services.arcgis.com/SzoH1oFM2apCSkx3/arcgis/rest/services/SUPERFUND_AGOL/FeatureServer/1", pub: "ADEQ · EPA" },
  ];
}

function vizAll() {
  const D = S.D, es = getLang() === "es";
  $("data-chart").innerHTML = `<div class="viz-grid one"><div class="viz-slot" id="viz-0"></div></div><p class="viz-group-h">${esc(L2("When the records are from", "De cuándo son los registros"))}<span>${esc(L2("Each chart has its own scale. Records before 1960 are counted in 1960.", "Cada gráfica tiene su propia escala. Los registros anteriores a 1960 se cuentan en 1960."))}</span></p><div class="viz-grid four">${[1, 2, 3, 4].map((i) => `<div class="viz-slot" id="viz-${i}"></div>`).join("")}</div>`;
  const rows = datasetRows(D, es), total = D.counts.total;
  bars($("viz-0"), { id: "v-all", title: L2(`What makes up the ${fmt(total)} records`, `Qué forma los ${fmt(total)} registros`),
    desc: esc(L2(`Eight public datasets. The largest is the street map (${fmt(rows[0].n)} segments, ${pct(rows[0].n, total)}), which lets Cienega find addresses without sending them anywhere.`,
      `Ocho conjuntos de datos públicos. El más grande es el mapa de calles (${fmt(rows[0].n)} segmentos, ${pct(rows[0].n, total)}), que permite ubicar direcciones sin enviarlas a ningún lado.`)),
    rows: rows.map((r) => ({ label: r.name, sub: r.pub, value: r.n, text: `${fmt(r.n)} · ${pct(r.n, total)}` })), tableHead: [L2("Dataset", "Conjunto"), L2("Records", "Registros")] });
  const now = new Date().getFullYear();
  const years = (dates, name, i, note) => {
    const m = new Map();
    for (const d of dates) { if (!d) continue; const y = Math.max(1960, d); m.set(y, (m.get(y) || 0) + 1); }
    const bins = []; for (let y = 1960; y <= now; y++) bins.push({ label: y === 1960 ? "≤1960" : String(y), v: [m.get(y) || 0] });
    // The busiest single year, leaving out the "1960 and earlier" bucket.
    const peak = bins.slice(1).reduce((a, b) => (b.v[0] > a.v[0] ? b : a), bins[1]);
    columns($(`viz-${i}`), { id: `v-all-${i}`, title: name, height: 160, series: [{ label: L2("records", "registros") }], bins, tableHead: L2("Year", "Año"),
      desc: esc(L2(`${fmt(dates.filter(Boolean).length)} dated records; the busiest year was ${peak.label} (${fmt(peak.v[0])}). ${note[0]}`, `${fmt(dates.filter(Boolean).length)} registros con fecha; el año con más fue ${peak.label} (${fmt(peak.v[0])}). ${note[1]}`)) });
  };
  years(D.ucmr.rows.map((r) => yearOf(r[4])), T("tabUcmr"), 1, ["Tests come in EPA rounds.", "Las pruebas vienen en rondas de la EPA."]);
  years(D.sdwis.violations.map((v) => (v[4] ? +v[4].slice(0, 4) : null)), T("tabViol"), 2, ["By the year each violation began.", "Por el año en que empezó cada violación."]);
  years(D.usgs.rows.map((r) => yearOf(r[2])), T("tabUsgs"), 3, ["Sampling surged in the 1970s and again after 2005.", "El muestreo aumentó en los años 70 y otra vez después de 2005."]);
  years(D.wells.rows.map((r) => r[4]), T("tabWells"), 4, ["By the year each well was drilled.", "Por el año en que se perforó cada pozo."]);
}

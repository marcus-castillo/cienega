import { loadAll, PFAS, ROUND_YEARS, LIMITS } from "./data.js";
import { Geocoder } from "./geocode.js";
import { createMap, loadGlyphs } from "./map.js";
import { distToPolygons, haversine, inPolygons, toPrivacyCell, bboxOf } from "./geo.js";
import { verifyClaimGrounding, normalizeForMatch, MIN_CITATION_LENGTH } from "./guardrail.js";
import { T, L, getLang, setLangValue } from "./i18n.js";
import { $, esc, fmt, fmtNum, ymd, prettyStreet } from "./util.js";
import { renderSay, initSay } from "./say.js";
import { initData, renderData, datasetRows } from "./explorer.js";
import { renderHow, initHow } from "./how.js";
import { enhanceHeadings } from "./techtext.js";
import { AsciiWaves } from "./ascii-waves.js";
import { renderPlaces } from "./places.js";
import { DataTable } from "./datatable.js";
import { bars, setChartSource, setChartLabels } from "./charts.js";
import { renderReport } from "./report.js";

const NEAR_M = 3219; // 2 miles
const MILE = 1609.34;
const state = { D: null, geo: null, map: null, cell: null, nearby: [], provider: null, matched: "", view: "home" };
export const getState = () => state;

/* ---------------- i18n ---------------- */
function applyI18n() {
  const lang = getLang();
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i]").forEach((el) => (el.textContent = T(el.dataset.i)));
  $("home-addr").placeholder = T("searchPh");
  $("addr").placeholder = T("searchPh");
  $("lang-en").setAttribute("aria-pressed", lang === "en");
  $("lang-es").setAttribute("aria-pressed", lang === "es");
}

function setLang(l) {
  setLangValue(l);
  try { localStorage.setItem("cienega-lang", l); } catch (e) { /* storage unavailable */ }
  applyI18n();
  if (!state.D) return;
  state.map?.setLang(l);
  renderHome();
  renderChips();
  renderLegend();
  if (state.cell) renderCheck();
  renderSay(state);
  renderData(state);
  renderHow(state);
  renderSources();
}

/* ---------------- routing ---------------- */
const VIEWS = ["home", "check", "data", "say", "how", "sources"];
function route() {
  const v = location.hash.replace("#", "") || "home";
  const view = VIEWS.includes(v) ? v : "home";
  state.view = view;
  VIEWS.forEach((x) => ($("v-" + x).hidden = x !== view));
  $("home-hero").hidden = view !== "home";
  document.querySelectorAll(".nav a").forEach((a) => a.toggleAttribute("aria-current", a.dataset.nav === view) && a.setAttribute("aria-current", "page"));
  const slot = view === "home" ? $("home-map-slot") : view === "check" ? $("check-map-slot") : null;
  if (slot && state.map) {
    slot.appendChild($("map"));
    requestAnimationFrame(() => {
      state.map.resize();
      if (view === "home") state.map.overview();
      else if (state.cell) frameResult();
    });
  }
  window.scrollTo({ top: 0 });
}

/* ---------------- home ---------------- */
function renderHome() {
  const c = state.D.counts;
  const items = [
    [c.total, "statRecords"], [c.ucmrResults, "statUcmr"], [c.registeredWells, "statWells"], [c.streetSegments, "statStreets"],
    [c.sdwisRecords, "statSdwis"], [c.usgsResults, "statUsgs"], [c.documentChunks, "statChunks"], [c.siteBoundaries, "statSites"],
  ];
  $("stats").innerHTML = items.map(([n, k]) => `<div><dt>${fmt(n)}</dt><dd>${T(k)}</dd></div>`).join("");
  // Key locations: selecting one runs the normal on-device lookup for a street address at that site.
  renderPlaces(state, (query) => { $("addr").value = query; locate(query); });
}

/* ---------------- check my water ---------------- */
const SAMPLES = ["3601 S 6th Ave", "El Pueblo Neighborhood Center", "Valencia Rd & Nogales Hwy", "1601 S 6th Ave", "1000 E 9th St", "Broadway Blvd & Craycroft Rd"];
function renderChips() {
  $("chips").innerHTML = `<span class="label">${T("tryLabel")}</span>` + SAMPLES.map((q) => `<button type="button" class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join("");
  $("chips").querySelectorAll(".chip").forEach((b) => b.addEventListener("click", () => { $("addr").value = b.dataset.q; locate(b.dataset.q); }));
}

function renderLegend() {
  const es = getLang() === "es";
  $("legend").innerHTML = [
    ["sw fill", es ? "Sitio de limpieza (límite oficial)" : "Cleanup site (official boundary)"],
    ["sw cell", es ? "Su cuadro de privacidad de 1 km" : "Your 1 km privacy square"],
    ["sw dot", es ? "Pozo muestreado por el USGS" : "USGS-sampled well"],
    ["sw grey", es ? "Pozo registrado (ADWR, zoom)" : "Registered well (ADWR, zoom in)"],
    ["sw ring", es ? "Otro registro ambiental" : "Other environmental record"],
  ].map(([c, t]) => `<span><i class="${c}"></i>${t}</span>`).join("");
}

function findProvider(p) {
  const b = state.D.basemap;
  const other = b.providers.find((pr) => inPolygons(p, [pr.rings]));
  if (other) return { name: other.name, pwsid: other.pwsid };
  // Tucson Water serves the City of Tucson, the City of South Tucson, and its obligated areas outside city limits.
  if (b.tucsonWater.some((t) => inPolygons(p, [t.rings])) || b.jurisdictions.some((j) => inPolygons(p, [j.rings])))
    return { name: "Tucson Water", pwsid: b.tucsonWaterPwsid };
  return null;
}

export function locate(query, { silent = false } = {}) {
  const r = state.geo.search(query);
  $("search-error").hidden = !!r;
  if (!r) return false;
  state.matched = r.label;
  state.cell = toPrivacyCell(r.lonlat); // the exact point is discarded here
  const p = state.cell.center;
  state.nearby = state.D.sites.map((site) => ({ site, d: distToPolygons(p, site.polygons) })).filter((n) => n.d <= NEAR_M).sort((a, b) => a.d - b.d);
  state.provider = findProvider(p);
  state.map.setCell(state.cell);
  if (state.view === "check" || !silent) frameResult();
  state.map.select(state.nearby.map((n) => n.site.id));
  state.live = null;
  renderCheck();
  renderSay(state);
  renderHow(state);
  fetchLiveSummary();
  if (!silent && state.view !== "check") location.hash = "check";
  return true;
}

/**
 * When the app is served by the Next.js backend with Supabase + AI keys configured, /api/summary returns
 * freshly generated claims (already verified server-side). They are verified again here before display.
 * In the static build (no backend) the request simply fails and the curated, quote-backed claims are used.
 */
async function fetchLiveSummary() {
  const siteIds = state.nearby.map((n) => n.site.id).sort();
  if (!siteIds.length) return;
  try {
    const r = await fetch("api/summary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ siteIds, lang: getLang() }) });
    if (!r.ok) return;
    const j = await r.json();
    if (j.mode !== "live" || !j.claims?.length) return;
    state.live = { siteIds: siteIds.join(","), claims: j.claims };
    renderSummary();
  } catch (e) { /* static hosting: no backend */ }
}

/** Frame the privacy square together with the closest one or two sites. */
function frameResult() {
  const h = 0.006, [x, y] = state.cell.center;
  let b = [x - h, y - h, x + h, y + h];
  for (const { site } of state.nearby.slice(0, 2)) {
    const sb = bboxOf(site.polygons);
    b = [Math.min(b[0], sb[0]), Math.min(b[1], sb[1]), Math.max(b[2], sb[2]), Math.max(b[3], sb[3])];
  }
  state.map.fit(b, 36);
}

function renderCheck() {
  const es = getLang() === "es";
  $("matched").textContent = `${T("matchedOn")}: ${state.matched}`;
  // Nearby sites, sub-areas indented under their parent.
  const ids = new Set(state.nearby.map((n) => n.site.id));
  $("nearby").innerHTML = state.nearby.length ? state.nearby.map(({ site, d }) => `
    <li class="${site.parent && ids.has(site.parent) ? "sub" : ""}" data-site="${site.id}" tabindex="0">
      <span class="name">${esc(L(site.name))}</span>
      <span class="meta">${d === 0 ? T("inside") : es ? `a ${(d / 1000).toFixed(1)} km` : `${(d / MILE).toFixed(1)} mi`} · ${esc(site.program)}</span>
      <span class="tags">${site.contaminants.map((c) => `<span class="tag">${esc(c)}</span>`).join("")}</span>
    </li>`).join("") : `<li class="muted">${T("none")}</li>`;
  $("nearby").querySelectorAll("li[data-site]").forEach((li) => {
    const go = () => focusSite(li.dataset.site);
    li.addEventListener("click", go);
    li.addEventListener("keydown", (e) => e.key === "Enter" && go());
  });

  const prov = state.provider;
  $("answer").innerHTML = `<h3>${T("answerTitle")}</h3>
    <p><span class="muted small">${T("provider")}:</span><br><strong>${prov ? esc(prov.name) : esc(T("providerUnknown"))}</strong>${prov?.pwsid ? ` <span class="mono small muted">${prov.pwsid}</span>` : ""}</p>
    ${prov?.pwsid === state.D.basemap.tucsonWaterPwsid ? `<p>${T("tapCity")}</p>` : ""}
    ${state.nearby.length ? `<p><strong>${T("tapWell")}</strong></p>` : ""}`;

  renderSummary();
  renderNearStats();
  renderDrinkingWater();
  renderViolations();
  renderGround();
  renderLevels();
  renderReport(state, { ucmrSummary });
}

function focusSite(id) {
  const site = state.D.sites.find((s) => s.id === id);
  if (!site) return;
  state.map.fit(bboxOf(site.polygons), 60);
  state.map.select([id]);
  const g = document.querySelector(`.sum-site[data-site="${id}"]`);
  if (g && state.view === "check") {
    SUM.open.add(id); g.dataset.open = "true"; g.querySelector(".sum-h")?.setAttribute("aria-expanded", "true");
    g.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

/* Summary: simulated AI draft → guardrail → only verified sentences. */
function draftClaims() {
  if (state.live && state.live.siteIds === state.nearby.map((n) => n.site.id).sort().join(",")) {
    // Live AI claims carry no site id; show them under the closest site.
    return state.live.claims.map((c) => ({ ...c, siteId: state.nearby[0].site.id }));
  }
  const drafts = state.nearby.flatMap(({ site }) => site.facts.map((f) => ({ id: f.id, siteId: site.id, kind: f.kind, en: f.en, es: f.es, citationSource: f.quote })));
  if (drafts.length) {
    const sid = state.nearby[0].site.id;
    drafts.splice(Math.min(2, drafts.length), 0, { id: "fake-1", siteId: sid, kind: "health", injected: true,
      en: "Tap water in this neighborhood is currently unsafe to drink.", es: "El agua de la llave en este vecindario no es segura para tomar actualmente.",
      citationSource: "Tap water in this neighborhood is currently unsafe to drink." });
    drafts.splice(Math.min(7, drafts.length), 0, { id: "fake-2", siteId: sid, kind: "health", injected: true,
      en: "One monitoring well had PFAS at 120 times the EPA health advisory.", es: "Un pozo de monitoreo tenía PFAS a 120 veces el aviso de salud de la EPA.",
      citationSource: "Another monitoring well contained about 30 times the EPA health advisory level of 70 parts per trillion" });
  }
  return drafts;
}

function highlight(text, quote) {
  const nt = normalizeForMatch(text), nq = normalizeForMatch(quote);
  const flat = text.replace(/\s+/g, " ").trim();
  const i = nt.indexOf(nq);
  if (i < 0 || flat.length !== nt.length) return esc(flat);
  const start = Math.max(0, i - 160), end = Math.min(flat.length, i + nq.length + 160);
  return (start ? "… " : "") + esc(flat.slice(start, i)) + "<mark>" + esc(flat.slice(i, i + nq.length)) + "</mark>" + esc(flat.slice(i + nq.length, end)) + (end < flat.length ? " …" : "");
}

// The summary is condensed into one expandable card per site. Inside, sentences are grouped by topic
// ("Key points" first) and each one can reveal the exact government quote it rests on.
const SUM = { open: new Set(), topic: {}, both: false, key: "" };
const TOPICS = [["key", "Key points", "Lo esencial"], ["health", "Health", "Salud"], ["action", "What you can do", "Qué puede hacer"], ["status", "Background", "Contexto"], ["civic", "Public input", "Participación"]];
const RANK = { health: 0, action: 1, civic: 2, status: 3 };
function renderSummary() {
  const drafts = draftClaims();
  const res = verifyClaimGrounding(drafts, state.D.chunks);
  state.verifiedClaims = res.claims;
  const es = getLang() === "es", lang = es ? "es" : "en", other = es ? "en" : "es";
  $("summary-block").hidden = !state.nearby.length;
  $("tally").innerHTML = `<span class="tchip on">✓ ${res.claims.length} ${T("shown")}</span><span class="tchip">✕ ${res.rejected.length} ${T("removed")}</span>`;
  // A new place opens its nearest site; the reader's own open/closed choices stick after that.
  const key = state.nearby.map((n) => n.site.id).join(",");
  if (key !== SUM.key) { SUM.key = key; SUM.open = new Set(state.nearby[0] ? [state.nearby[0].site.id] : []); SUM.topic = {}; }
  const dist = (d) => (d === 0 ? T("inside") : es ? `a ${(d / 1000).toFixed(1)} km` : `${(d / MILE).toFixed(1)} mi`);
  const claimHTML = (c) => {
    const src = state.D.sources[c._chunk.documentId];
    return `<li class="sc ${c.kind === "action" ? "action" : ""}">
      <p lang="${lang}">${esc(c[lang] || c.en)}</p>${SUM.both && c[other] ? `<p lang="${other}" class="sc-alt">${esc(c[other])}</p>` : ""}
      <button type="button" class="vbtn" data-c="${c.id}" aria-expanded="false">${T("verified")} · ${T("showSource")}</button>
      <blockquote class="quote" id="q-${c.id}" hidden>${highlight(c._chunk.text, c.citationSource)}
        <cite><a href="${esc(src.url)}${c._chunk.page ? `#page=${c._chunk.page}` : ""}" target="_blank" rel="noopener">${esc(src.title)}</a> · ${esc(src.publisher)}${c._chunk.page ? ` · ${T("page")} ${c._chunk.page}` : ""}</cite>
      </blockquote></li>`;
  };
  const cards = state.nearby.map(({ site, d }) => {
    const claims = res.claims.filter((c) => c.siteId === site.id).map((c) => ({ ...c, kind: c.kind || "status" }));
    const sorted = [...claims].sort((a, b) => (RANK[a.kind] ?? 3) - (RANK[b.kind] ?? 3));
    const by = (k) => (k === "key" ? sorted.slice(0, 3) : claims.filter((c) => c.kind === k));
    const topics = TOPICS.filter(([k]) => k === "key" || by(k).length);
    const t = topics.some(([k]) => k === SUM.topic[site.id]) ? SUM.topic[site.id] : "key";
    const open = SUM.open.has(site.id);
    const lead = sorted[0];
    return `<section class="fold sum-site" data-site="${site.id}" data-open="${open}">
      <button type="button" class="sum-h" aria-expanded="${open}">
        <span class="sum-name">${esc(L(site.name))}</span>
        <span class="sum-meta">${esc(dist(d))} · ${esc(site.program)} · ${claims.length} ${es ? "datos verificados" : "verified facts"}</span>
        <span class="sum-lead">${lead ? esc(lead[lang] || lead.en) : esc(T("noFacts"))}</span>
        <span class="fold-i" aria-hidden="true"></span>
      </button>
      <div class="fold-b"><div class="fold-in"><div class="sum-body">
        ${claims.length ? `<div class="sum-tabs" role="tablist">${topics.map(([k, en, esl]) => `<button type="button" role="tab" data-t="${k}" aria-selected="${k === t}">${esc(es ? esl : en)}<span>${by(k).length}</span></button>`).join("")}</div>
        <ul class="sum-list">${by(t).map(claimHTML).join("")}</ul>
        ${t === "key" && claims.length > 3 ? `<button type="button" class="link-btn sum-all" data-t="status">${es ? `Ver los ${claims.length} datos por tema` : `See all ${claims.length} facts by topic`}</button>` : ""}`
        : `<p class="small muted">${T("noFacts")}</p>`}
        <p class="sum-link"><a href="${esc(site.programUrl)}" target="_blank" rel="noopener">${esc(site.program)} ↗</a></p>
      </div></div></div>
    </section>`;
  }).join("");
  $("claims").innerHTML = `<div class="sum-tools"><span class="small muted">${es ? "Toque un sitio para ver sus datos." : "Tap a site to see its facts."}</span>
    <label class="check small"><input type="checkbox" id="sum-both" ${SUM.both ? "checked" : ""}> ${es ? "Mostrar también en inglés" : "Also show in Spanish"}</label></div>${cards}`;
  $("sum-both").addEventListener("change", (e) => { SUM.both = e.target.checked; renderSummary(); });
  $("claims").querySelectorAll(".sum-site").forEach((card) => {
    const id = card.dataset.site;
    card.querySelector(".sum-h").addEventListener("click", () => {
      const open = card.dataset.open !== "true";
      card.dataset.open = open; card.querySelector(".sum-h").setAttribute("aria-expanded", open);
      open ? SUM.open.add(id) : SUM.open.delete(id);
    });
    card.querySelectorAll(".sum-tabs button, .sum-all").forEach((b) => b.addEventListener("click", () => {
      SUM.topic[id] = b.classList.contains("sum-all") ? (card.querySelector('.sum-tabs [data-t="health"]') ? "health" : "status") : b.dataset.t;
      renderSummary();
      $("claims").querySelector(`.sum-site[data-site="${id}"] .sum-tabs [aria-selected="true"]`)?.focus();
    }));
  });
  $("claims").querySelectorAll(".vbtn").forEach((b) => b.addEventListener("click", () => {
    const q = $("q-" + b.dataset.c), open = q.hidden;
    q.hidden = !open; b.setAttribute("aria-expanded", open);
  }));
  $("rejected").innerHTML = res.rejected.map(({ claim, reason, detail }) => `<div class="rej"><s>${esc(getLang() === "en" ? claim.en : claim.es)}</s>
    <div class="why">✕ ${reason === "number" ? `${T("whyNumber")} ${detail.join(", ")}` : T("whyCitation")}</div></div>`).join("");
}

function renderNearStats() {
  const p = state.cell.center;
  const wells = state.D.wells.rows.filter(([lon, lat]) => haversine(p, [lon, lat]) <= MILE);
  const domestic = wells.filter((w) => w[3] === "Domestic").length;
  const monitor = wells.filter((w) => /Monitoring/.test(w[3])).length;
  const usgs = state.D.usgs.stations.filter((s) => haversine(p, [s.lon, s.lat]) <= NEAR_M).length;
  const other = state.D.other.rows.filter((o) => haversine(p, [o[2], o[3]]) <= MILE).length;
  const items = [[wells.length, "wellsNear", "ADWR"], [domestic, "domesticNear", "ADWR"], [monitor, "monitorNear", "ADWR"], [usgs, "usgsNear", "USGS"], [other, "otherNear", "ADEQ · EPA TRI"]];
  $("near-stats").innerHTML = items.map(([n, k, src]) => `<div><dt>${fmt(n)}</dt><dd>${T(k)}<span class="src">${src}</span></dd></div>`).join("");
}

function ucmrSummary(pwsid) {
  const U = state.D.ucmr;
  const sys = U.systems.findIndex((s) => s.pwsid === pwsid);
  if (sys < 0) return null;
  const by = new Map();
  for (const r of U.rows) {
    if (r[1] !== sys) continue;
    const c = U.contaminants[r[3]].name;
    const pf = PFAS.has(c);
    const key = c;
    const e = by.get(key) || { name: c, pfas: pf, n: 0, det: 0, max: null, maxDate: null, rounds: new Set() };
    e.n++; e.rounds.add(r[0]);
    if (r[5] != null) { e.det++; if (e.max == null || r[5] > e.max) { e.max = r[5]; e.maxDate = r[4]; } }
    by.set(key, e);
  }
  return { system: U.systems[sys], list: [...by.values()] };
}

function renderDrinkingWater() {
  const prov = state.provider;
  const s = prov?.pwsid ? ucmrSummary(prov.pwsid) : null;
  if (!s) { $("dw").innerHTML = `<p class="muted small">${prov ? esc(prov.name) + ": " : ""}${getLang() === "es" ? "Sin resultados del UCMR para este sistema." : "No UCMR results for this system."}</p>`; return; }
  const total = s.list.reduce((a, e) => a + e.n, 0), det = s.list.reduce((a, e) => a + e.det, 0);
  const shown = s.list.filter((e) => e.det).sort((a, b) => (b.pfas - a.pfas) || (b.det / b.n - a.det / a.n));
  const pf = s.list.filter((e) => e.pfas);
  const pfN = pf.reduce((a, e) => a + e.n, 0), pfDet = pf.reduce((a, e) => a + e.det, 0);
  const unit = (e) => (e.pfas ? "ng/L" : "µg/L");
  const val = (e) => (e.max == null ? "—" : fmtNum(e.pfas ? e.max * 1000 : e.max));
  $("dw").innerHTML = `<p class="small"><strong>${esc(s.system.name)}</strong> · <span class="mono">${fmt(total)} ${T("results")} · ${fmt(det)} ${T("detections")}</span><br>
    <span class="mono small">PFAS: ${fmt(pfN)} ${T("results")}, ${fmt(pfDet)} ${T("detections")}</span></p>
    <div class="table-wrap"><table><thead><tr><th>${T("chemical")}</th><th>${T("detected")}</th><th>${T("max")}</th><th>${T("colDate")}</th></tr></thead><tbody>
    ${shown.slice(0, 12).map((e) => `<tr><td>${esc(e.name)}${e.pfas ? ' <span class="tag">PFAS</span>' : ""}</td><td class="num"><span class="bar-mini" style="width:${Math.max(2, Math.round((e.det / e.n) * 48))}px"></span>${e.det}/${e.n}</td><td class="num">${val(e)} ${unit(e)}</td><td class="num">${ymd(e.maxDate)}</td></tr>`).join("")}
    </tbody></table></div>
    <p class="small muted">${Object.entries(ROUND_YEARS).map(([k, v]) => `UCMR ${k}: ${v}`).join(" · ")} · <a href="#data" data-goto-ucmr="${s.system.pwsid}">${T("openInData")}</a></p>`;
  $("dw").querySelector("[data-goto-ucmr]")?.addEventListener("click", () => { state.dataPreset = { tab: "ucmr", system: s.system.pwsid }; });
}

function renderViolations() {
  const prov = state.provider;
  const S = state.D.sdwis;
  if (!prov?.pwsid || !S.systems[prov.pwsid]) { $("viol").innerHTML = `<p class="muted small">—</p>`; return; }
  const all = S.violations.filter((v) => v[0] === prov.pwsid);
  const recent = all.filter((v) => (v[4] || "") >= "2015");
  const health = recent.filter((v) => v[3] === 1);
  const byCat = {};
  recent.forEach((v) => (byCat[v[2]] = (byCat[v[2]] || 0) + 1));
  const sys = S.systems[prov.pwsid];
  $("viol").innerHTML = `<p class="small"><strong>${esc(sys[0])}</strong> · <span class="mono">${fmt(sys[2])} ${getLang() === "es" ? "personas" : "people served"}</span></p>
    <dl class="stats compact"><div><dt>${fmt(all.length)}</dt><dd>${T("allViol")}</dd></div><div><dt>${fmt(recent.length)}</dt><dd>${T("sinceLabel")}</dd></div><div><dt>${fmt(health.length)}</dt><dd>${T("healthBased")} · ${T("sinceLabel")}</dd></div></dl>
    <div class="table-wrap"><table><tbody>${Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, n]) => `<tr><td>${esc(S.categories[c] || c)}</td><td class="num">${n}</td></tr>`).join("")}</tbody></table></div>
    ${health.length ? `<p class="small" style="margin-top:12px">${getLang() === "es" ? "Relacionadas con la salud" : "Health-based"}: ${health.slice(0, 6).map((v) => `${esc(S.names[v[1]] || "Code " + v[1])} (${v[4].slice(0, 7)})`).join("; ")}${health.length > 6 ? "…" : ""}</p>` : ""}`;
}

function renderGround() {
  const p = state.cell.center;
  const U = state.D.usgs;
  const near = new Set(U.stations.map((s, i) => (haversine(p, [s.lon, s.lat]) <= NEAR_M ? i : -1)).filter((i) => i >= 0));
  const by = new Map();
  for (const r of U.rows) {
    if (!near.has(r[0])) continue;
    const e = by.get(r[1]) || { chem: r[1], n: 0, det: 0, max: null, maxDate: null, unit: r[4], latest: 0, wells: new Set() };
    e.n++; e.wells.add(r[0]); e.latest = Math.max(e.latest, r[2]);
    if (r[3] != null) { e.det++; if (e.max == null || r[3] > e.max) { e.max = r[3]; e.maxDate = r[2]; e.unit = r[4]; } }
    by.set(r[1], e);
  }
  const list = [...by.values()].sort((a, b) => b.n - a.n);
  if (!list.length) { $("ground").innerHTML = `<tbody><tr><td class="muted">${T("noSamples")}</td></tr></tbody>`; return; }
  $("ground").innerHTML = `<thead><tr><th>${T("chemical")}</th><th>${T("samples")}</th><th>${T("detected")}</th><th>${T("max")}</th><th>${T("colDate")}</th><th>${T("latest")}</th><th>${T("limit")}</th></tr></thead><tbody>
    ${list.map((e) => {
      const lim = LIMITS[e.chem];
      const over = lim && e.max != null && lim.unit === e.unit && e.max > lim.v;
      return `<tr><td class="strong">${esc(e.chem)}</td><td class="num">${fmt(e.n)} <span class="muted">/ ${e.wells.size} ${getLang() === "es" ? "pozos" : "wells"}</span></td><td class="num">${fmt(e.det)}</td>
        <td class="num ${over ? "over" : ""}">${e.max == null ? T("nd") : `${fmtNum(e.max)} ${esc(e.unit)}`}${over ? " ▲" : ""}</td><td class="num">${ymd(e.maxDate)}</td><td class="num">${ymd(e.latest)}</td>
        <td class="small muted">${lim ? `${lim.v} ${lim.unit} · ${esc(lim.label)}` : "—"}</td></tr>`;
    }).join("")}</tbody>`;
}

function renderLevels() {
  const ids = state.nearby.map((n) => n.site.id);
  const pts = state.D.points.filter((p) => ids.includes(p.siteId));
  const H = getLang() === "en" ? ["Where", "Chemical", "Reported", "Sampled"] : ["Dónde", "Químico", "Reportado", "Muestreo"];
  $("levels").innerHTML = pts.length ? `<thead><tr>${H.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${pts.map((p) => {
    const src = state.D.sources[p.sourceId];
    return `<tr><td>${esc(L(p.label))}</td><td>${esc(p.chemical)}</td><td class="num">${esc(p.value)}</td><td class="num">${esc(p.sampled)} ${src ? `<a href="${esc(src.url)}" target="_blank" rel="noopener">↗</a>` : ""}</td></tr>`;
  }).join("")}</tbody>` : `<tbody><tr><td class="muted small">—</td></tr></tbody>`;
  $("bench").innerHTML = `<tbody>${state.D.benchmarks.map((b) => `<tr><td>${esc(b.chemical)}</td><td class="num">${esc(b.limit)}</td><td class="small muted">${esc(L(b.type))}</td></tr>`).join("")}</tbody>`;
}

/* ---------------- sources ---------------- */
let srcTables = null;
function renderSources() {
  const D = state.D, c = D.counts, es = getLang() === "es";
  if (!srcTables) {
    srcTables = { ds: new DataTable($("src-datasets")), docs: new DataTable($("src-docs")) };
    const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    new AsciiWaves($("src-waves"), { color: "#dfe7e8", hasCursorInteraction: false, elementSize: 12, speed: 0.6, waveTwist: 0.05, noiseScale: 1.3,
      mask: (x, y) => (innerWidth < 760 ? 0.03 + 0.35 * smooth(0.5, 1, x) * (1 - smooth(0.1, 0.35, y)) : (0.04 + 0.9 * smooth(0.4, 0.95, x)) * (1 - 0.75 * smooth(0.55, 0.95, y))) });
  }
  const rows = datasetRows(D, es), docs = Object.values(D.sources);
  const docsWithPassages = docs.filter((d) => d.passages);
  // Tiles open (and scroll to) the section they summarize.
  const tiles = [[rows.length, es ? "Conjuntos de datos" : "Datasets", es ? "De 6 agencias públicas" : "From 6 public agencies", "fold-datasets"],
    [docs.length, es ? "Documentos" : "Documents", es ? "Informes y páginas oficiales" : "Official reports and pages", "fold-docs"],
    [c.documentChunks, es ? "Pasajes" : "Passages", es ? "Lo que la IA puede citar" : "What the AI may quote", "fold-docs"],
    [c.total, es ? "Registros" : "Records", es ? `Obtenidos ${c.builtAt}` : `Retrieved ${c.builtAt}`, "fold-notes"]];
  $("src-tiles").innerHTML = tiles.map(([n, name, sub, target], i) => `<button type="button" data-target="${target}"><span class="dt-k">${String(i + 1).padStart(2, "0")}</span><span class="dt-n">${fmt(n)}</span><span class="dt-name">${esc(name)}</span><span class="dt-short">${esc(sub)}</span></button>`).join("");
  $("src-tiles").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { const f = $(b.dataset.target); setFold(f, true); f.scrollIntoView({ behavior: "smooth", block: "start" }); }));
  setChartLabels(es ? { table: "Tabla", zoom: "Ampliar", close: "Cerrar" } : { table: "Table", zoom: "Zoom", close: "Close" });
  setChartSource(`${es ? "Fuentes de Cienega" : "Cienega sources"} · ${es ? "obtenido" : "retrieved"} ${c.builtAt}`);
  $("src-charts").innerHTML = `<div class="viz-grid"><div class="viz-slot" id="src-viz-0"></div><div class="viz-slot" id="src-viz-1"></div></div>`;
  const drawCharts = () => {
    bars($("src-viz-0"), { id: "sv-ds", title: es ? "Registros por conjunto de datos" : "Records per dataset",
      desc: esc(es ? `${fmt(c.total)} registros en total. El mapa de calles es el más grande; los límites de sitios son pocos pero definen todo el mapa.` : `${fmt(c.total)} records in all. The street map is the largest; the site boundaries are few but shape the whole map.`),
      rows: rows.map((r) => ({ label: r.name, sub: r.pub, value: r.n, text: fmt(r.n) })), tableHead: [es ? "Conjunto" : "Dataset", es ? "Registros" : "Records"] });
    const top = [...docsWithPassages].sort((a, b) => b.passages - a.passages).slice(0, 10);
    bars($("src-viz-1"), { id: "sv-docs", title: es ? "Pasajes por documento" : "Passages per document",
      desc: esc(es ? `${fmt(docsWithPassages.length)} informes en PDF divididos en ${fmt(c.documentChunks)} pasajes; aquí los 10 más largos. Las páginas web de las agencias se citan completas.` : `${fmt(docsWithPassages.length)} PDF reports split into ${fmt(c.documentChunks)} passages; the 10 longest are shown. Agency web pages are quoted whole.`),
      rows: top.map((d) => ({ label: d.title, sub: `${d.publisher}${d.pages ? ` · ${d.pages} ${T("pages")}` : ""}`, value: d.passages, text: fmt(d.passages) })), tableHead: [es ? "Documento" : "Document", T("passages")] });
  };
  drawCharts();
  if (!renderSources.ro) { let t = 0, w = 0; renderSources.ro = new ResizeObserver(([e]) => { const nw = Math.round(e.contentRect.width); if (nw === w) return; w = nw; clearTimeout(t); t = setTimeout(() => state.view === "sources" && renderSources(), 200); }); renderSources.ro.observe($("src-charts")); }
  const col = (key, label, get, html, cls) => ({ key, label, get, html, cls });
  srcTables.ds.render({ id: "src-ds", rows, limit: 100, sort: { key: "n", dir: "desc" }, columns: [
    col("name", es ? "Conjunto de datos" : "Dataset", (r) => r.name, (r) => esc(r.name), "strong"),
    col("pub", es ? "Editor" : "Publisher", (r) => r.pub, (r) => esc(r.pub)),
    col("n", es ? "Registros" : "Records", (r) => r.n, (r) => fmt(r.n), "num"),
    col("what", es ? "Para qué sirve" : "What it's for", (r) => r.what, (r) => esc(r.what), "wrap-ok small"),
    col("url", es ? "Enlace" : "Link", (r) => r.url, (r) => `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(new URL(r.url).hostname)} ↗</a>`, "small")] });
  srcTables.docs.render({ id: "src-docs", rows: docs, limit: 200, sort: { key: "passages", dir: "desc" }, columns: [
    col("title", es ? "Documento" : "Document", (d) => d.title, (d) => `<a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.title)}</a>`, "wrap-ok"),
    col("pub", es ? "Editor" : "Publisher", (d) => d.publisher, (d) => esc(d.publisher), "small"),
    col("pages", T("pages"), (d) => d.pages ?? null, (d) => (d.pages ?? "web"), "num"),
    col("passages", T("passages"), (d) => d.passages ?? null, (d) => (d.passages ? fmt(d.passages) : "—"), "num")] });
  $("src-n-datasets").textContent = `${rows.length} · ${fmt(c.total)} ${es ? "registros" : "records"}`;
  $("src-n-docs").textContent = `${docs.length} · ${fmt(c.documentChunks)} ${T("passages")}`;
  const notes = es ? [
    "Los contornos de los sitios son los límites oficiales del SIG de ADEQ y la EPA. ADEQ indica que algunos contornos marcan áreas de origen, no la extensión completa de la pluma.",
    "Los resultados del UCMR miden agua tratada en los puntos de entrada al sistema de distribución. Los resultados del USGS miden agua subterránea sin tratar. No son lo mismo que el agua de su llave.",
    "Los nombres de dueños y las direcciones de los pozos registrados se excluyen a propósito.",
    "Los nombres de algunos códigos de contaminantes de SDWIS fueron asignados por Cienega; las categorías y la marca de salud vienen directamente de la EPA.",
    "El Portal de Calidad del Agua (datos de ADEQ y Tucson Water) no estuvo disponible durante esta compilación; el cargador está incluido en el código.",
    "El texto en español debe ser revisado por socios comunitarios antes del lanzamiento.",
  ] : [
    "Site outlines are the official ADEQ and EPA GIS boundaries. ADEQ notes some outlines mark source areas rather than the full extent of a plume.",
    "UCMR results measure treated water at entry points to the distribution system. USGS results measure untreated groundwater. Neither is the same as the water at your tap.",
    "Owner names and street addresses of registered wells are deliberately excluded.",
    "Plain-English names for some SDWIS contaminant codes were assigned by Cienega; categories and the health-based flag come directly from EPA.",
    "The Water Quality Portal (ADEQ and Tucson Water sampling) could not be reached during this build; its loader ships in the code.",
    "Spanish text should be reviewed with community partners before public launch.",
  ];
  $("src-notes").innerHTML = notes.map((n) => `<li>${esc(n)}</li>`).join("");
  $("src-n-notes").textContent = String(notes.length);
}

/* Dark collapsible sections: the header toggles, the body eases open (CSS grid-rows transition). */
export function setFold(f, open) {
  if (!f) return;
  f.dataset.open = open;
  f.querySelector(".fold-h")?.setAttribute("aria-expanded", open);
}
document.addEventListener("click", (e) => {
  const h = e.target.closest(".fold-h");
  if (h) setFold(h.closest(".fold"), h.closest(".fold").dataset.open !== "true");
});

/* ---------------- boot ---------------- */
async function boot() {
  try { const l = localStorage.getItem("cienega-lang"); if (l === "es" || l === "en") setLangValue(l); } catch (e) { /* ignore */ }
  applyI18n();
  // Tech text: the hero headline animates on its own; other headings only react to the cursor.
  enhanceHeadings(".hd-title", { clickKick: false, autoKick: 0 });
  enhanceHeadings(".know-title, .page-title", { clickKick: false, autoKick: 0, auto: false });
  // Hero background: default Ascii Waves settings, kept quiet on the left so the headline stays readable.
  const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  new AsciiWaves($("hd-waves"), {
    color: "#dfe7e8",
    hasCursorInteraction: false,
    elementSize: 13,
    mask: (x, y) => (innerWidth < 760 ? 0.06 + 0.7 * smooth(0.45, 1, x) * (1 - smooth(0.5, 0.82, y)) : 0.07 + 0.93 * smooth(0.38, 0.78, x)),
  });
  $("lang-en").addEventListener("click", () => setLang("en"));
  $("lang-es").addEventListener("click", () => setLang("es"));
  window.addEventListener("hashchange", route);
  $("intro-cue").addEventListener("click", () => {
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    $("know").scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
  });

  const D = await loadAll((f) => ($("load-pct").textContent = Math.round(f * 100) + "%"));
  state.D = D;
  state.geo = new Geocoder(D.basemap.streets);
  $("loading").hidden = true;

  await loadGlyphs();
  state.map = createMap($("map"), D, getLang(), { onSiteClick: (id) => { if (state.view === "check") focusSite(id); } });
  $("home-map-slot").appendChild($("map"));

  $("home-search").addEventListener("submit", (e) => { e.preventDefault(); if (locate($("home-addr").value)) $("addr").value = $("home-addr").value; else { location.hash = "check"; $("addr").value = $("home-addr").value; $("search-error").hidden = false; } });
  $("check-search").addEventListener("submit", (e) => { e.preventDefault(); locate($("addr").value); });
  let t;
  $("addr").addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { $("addr-suggest").innerHTML = state.geo.suggest($("addr").value).map((s) => `<option value="${esc(s)}">`).join(""); }, 120); });

  renderHome(); renderChips(); renderLegend(); renderSources();
  initSay(state); initData(state); initHow(state);
  $("addr").value = SAMPLES[0];
  $("home-addr").value = "";
  locate(SAMPLES[0], { silent: true });
  route();
}

boot().catch((err) => {
  console.error(err);
  $("loading").textContent = "Could not load data: " + err.message;
});

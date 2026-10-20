// Small chart kit for the Data and Sources pages: monochrome (ink + one gray), hairline axes, values
// at the extremes, hover/focus tooltips, a table view, a full-screen zoom, and high-resolution
// downloads (PNG at 2x of a 1600px-wide layout, or vector SVG) for every chart.
import { esc, fmt } from "./util.js";

const INK = "#0d1417", GRAY = "#c3cacc", GRID = "#ececec";
const FONT = "'IBM Plex Sans', 'Helvetica Neue', Arial, sans-serif", MONO = "'IBM Plex Mono', Menlo, monospace";
const compact = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K` : String(n));
function niceMax(v, ticks = 4) {
  if (v <= 0) return { max: 1, step: 1 };
  const raw = v / ticks, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  const step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
  return { max: Math.ceil(v / step) * step, step };
}
const plain = (html) => { const d = document.createElement("div"); d.innerHTML = html; return d.textContent; };

/** Source line printed on downloaded charts; pages set it before drawing. */
let SOURCE = "";
export const setChartSource = (s) => { SOURCE = s; };
let LABELS = { table: "Table", zoom: "Zoom", png: "PNG", svg: "SVG", close: "Close", total: "total" };
export const setChartLabels = (l) => { LABELS = { ...LABELS, ...l }; };

const ICON = {
  zoom: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
  dl: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0-5-5m5 5 5-5M4 21h16"/></svg>',
};

// Tables a reader opened stay open when a chart is redrawn (resize, language switch).
const openTables = new Set();
function card({ title, desc, legend, body, table, id, zoomed }) {
  const open = openTables.has(id);
  return `<figure class="viz${zoomed ? " zoomed" : ""}" id="${id}" data-open="${open}">
    <figcaption class="viz-head"><div><h3>${esc(title)}</h3><p>${desc}</p></div>
      <div class="viz-tools">${zoomed ? "" : `<button type="button" class="viz-btn" data-act="zoom" aria-label="${esc(LABELS.zoom)}: ${esc(title)}" title="${esc(LABELS.zoom)}">${ICON.zoom}</button>`}
        <button type="button" class="viz-btn" data-act="png" aria-label="${esc(LABELS.png)}: ${esc(title)}" title="${esc(LABELS.png)}">${ICON.dl}<span>${esc(LABELS.png)}</span></button>
        <button type="button" class="viz-toggle" aria-expanded="${open}"><span>${esc(LABELS.table)}</span><i aria-hidden="true"></i></button></div></figcaption>
    ${legend ? `<div class="viz-legend">${legend}</div>` : ""}
    <div class="viz-plot">${body}<div class="viz-tip" hidden></div></div>
    <div class="viz-table fold-b"><div class="fold-in"><div class="viz-table-in">${table}</div></div></div>
  </figure>`;
}
const key = (cls, label) => `<span class="lk"><i class="${cls}"></i>${esc(label)}</span>`;

/* ------------------------------------------------------------- geometry ---- */

function columnsSVG(o, W, H, { big = false } = {}) {
  const fs = big ? 15 : 10.5, L = big ? 70 : 44, R = 8, T = big ? 34 : 22, B = big ? 40 : 28;
  const pw = W - L - R, ph = H - T - B, n = o.bins.length || 1, band = pw / n;
  const bw = Math.max(2, Math.min(big ? 40 : 24, band * 0.72));
  const totals = o.bins.map((b) => b.v.reduce((a, x) => a + x, 0));
  const { max, step } = niceMax(Math.max(...totals, 1));
  const y = (v) => T + ph - (v / max) * ph;
  const every = Math.max(1, Math.ceil(n / Math.floor(pw / (big ? 64 : 46))));
  const peak = totals.indexOf(Math.max(...totals));
  let g = "";
  for (let t = 0; t <= max + 1e-9; t += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="${t ? GRID : "#bfc5c7"}" stroke-width="1"/><text x="${L - 8}" y="${y(t) + fs * 0.38}" text-anchor="end" class="tick" font-size="${fs}">${compact(t)}</text>`;
  o.bins.forEach((b, i) => {
    const x = L + i * band + (band - bw) / 2;
    let acc = 0;
    const segs = [];
    b.v.forEach((v, s) => { if (!v) return; const y0 = y(acc), y1 = y(acc + v), gap = acc ? 2 : 0; segs.push({ s, y1, h: Math.max(0, y0 - y1 - gap) }); acc += v; });
    g += `<g class="col" style="--i:${i}">${segs.map((sg) => `<rect x="${x}" y="${sg.y1}" width="${bw}" height="${sg.h}" class="s${sg.s}" fill="${sg.s ? GRAY : INK}"/>`).join("")}</g>`;
    if (i % every === 0 || i === n - 1) g += `<text x="${L + i * band + band / 2}" y="${H - (big ? 12 : 8)}" text-anchor="middle" class="tick" font-size="${fs}">${esc(b.label)}</text>`;
    if (i === peak && totals[i]) g += `<text x="${x + bw / 2}" y="${y(totals[i]) - 7}" text-anchor="middle" class="peak" font-size="${fs + 0.5}">${fmt(totals[i])}</text>`;
    if (!o.export) g += `<rect class="hit" x="${L + i * band}" y="${T}" width="${band}" height="${ph}" tabindex="0" data-i="${i}" aria-label="${esc(`${b.label}: ${b.v.map((v, s) => `${fmt(v)} ${o.series[s].label}`).join(", ")}`)}"/>`;
  });
  return { g, totals };
}

function barsSVG(o, W, x0 = 0, y0 = 0) {
  const top = o.max ?? Math.max(...o.rows.map((r) => r.value), o.ref?.value || 0, 1e-9);
  const lw = Math.round(W * 0.32), tw = W - lw - 150, rh = 46;
  let g = "";
  o.rows.forEach((r, i) => {
    const y = y0 + i * rh, w = Math.max(1, (Math.min(r.value, top) / top) * tw);
    g += `<text x="${x0}" y="${y + 20}" font-size="17" fill="${INK}">${esc(r.label)}</text>`;
    if (r.sub) g += `<text x="${x0}" y="${y + 38}" font-size="13" fill="#7a8487">${esc(r.sub)}</text>`;
    g += `<rect x="${x0 + lw}" y="${y + 12}" width="${w}" height="16" fill="${r.flag ? INK : GRAY}"/>`;
    g += `<text x="${x0 + lw + w + 10}" y="${y + 25}" font-size="15" font-family="${MONO}" fill="${INK}">${esc(r.text)}</text>`;
  });
  if (o.ref) {
    const x = x0 + lw + (o.ref.value / top) * tw, h = o.rows.length * rh;
    g += `<line x1="${x}" x2="${x}" y1="${y0}" y2="${y0 + h}" stroke="${INK}" stroke-width="1.5"/><text x="${x}" y="${y0 + h + 22}" text-anchor="middle" font-size="14" font-family="${MONO}" fill="${INK}">${esc(o.ref.label)}</text>`;
  }
  return { g, h: o.rows.length * rh + (o.ref ? 34 : 6) };
}

/* -------------------------------------------------------------- charts ---- */

/**
 * Stacked columns, one per bin (years, decades). series: [{label}] (bottom first); bins: [{label, v:[n0, n1]}].
 * The tallest column is labeled; everything else is in the tooltip and table.
 */
export function columns(el, o) {
  o = { unit: "", height: 230, ...o, kind: "columns", source: o.source ?? SOURCE };
  const W = Math.max(280, el.clientWidth || 600), H = o.height;
  const { g, totals } = columnsSVG(o, W, H, { big: !!o.zoomed });
  const svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(o.title)}">${g}</svg>`;
  const table = `<table><thead><tr><th>${esc(o.tableHead || "")}</th>${o.series.map((s) => `<th>${esc(s.label)}</th>`).join("")}<th>Total</th></tr></thead><tbody>${o.bins.map((b, i) => `<tr><td>${esc(b.label)}</td>${b.v.map((v) => `<td class="num">${fmt(v)}</td>`).join("")}<td class="num">${fmt(totals[i])}</td></tr>`).join("")}</tbody></table>`;
  el.innerHTML = card({ id: o.id, title: o.title, desc: o.desc, legend: o.series.length > 1 ? o.series.map((s, i) => key(`k s${i}`, s.label)).join("") : "", body: svg, table, zoomed: o.zoomed });
  wire(el, o, (i) => {
    const b = o.bins[+i];
    return `<strong>${esc(b.label)}</strong>${b.v.map((v, s) => `<div class="tr"><i class="lk-line s${s}"></i><b>${fmt(v)}${o.unit}</b> ${esc(o.series[s].label)}</div>`).join("")}${o.series.length > 1 ? `<div class="tr muted">${fmt(totals[+i])} ${esc(LABELS.total)}</div>` : ""}`;
  });
}

/**
 * Horizontal bars with the value at the tip. rows: [{label, value, text, sub?, flag?}].
 * ref: optional {value, label} drawn as a vertical rule (e.g. "EPA limit").
 */
export function bars(el, o) {
  o = { tableHead: ["", ""], ...o, kind: "bars", source: o.source ?? SOURCE };
  const top = o.max ?? Math.max(...o.rows.map((r) => r.value), o.ref?.value || 0, 1e-9);
  const pct = (v) => Math.max(0, Math.min(100, (v / top) * 100));
  const body = `<div class="hb">${o.rows.map((r, i) => `<div class="hb-row" tabindex="0" style="--i:${i}" aria-label="${esc(`${r.label}: ${r.text}`)}">
      <div class="hb-label"><span>${esc(r.label)}</span>${r.sub ? `<small>${esc(r.sub)}</small>` : ""}</div>
      <div class="hb-track"><span class="hb-bar${r.flag ? " flag" : ""}" style="--w:${pct(r.value)}%"></span><span class="hb-val${pct(r.value) > 72 ? ` in${r.flag ? " on-ink" : ""}` : ""}" style="--w:${pct(r.value)}%">${esc(r.text)}</span>
      ${o.ref ? `<span class="hb-ref" style="left:${pct(o.ref.value)}%"></span>` : ""}</div></div>`).join("")}
    ${o.ref ? `<div class="hb-reflabel" style="--x:${pct(o.ref.value)}%"><span>${esc(o.ref.label)}</span></div>` : ""}</div>`;
  const table = `<table><thead><tr><th>${esc(o.tableHead[0])}</th><th>${esc(o.tableHead[1])}</th></tr></thead><tbody>${o.rows.map((r) => `<tr><td>${esc(r.label)}</td><td class="num">${esc(r.text)}</td></tr>`).join("")}</tbody></table>`;
  el.innerHTML = card({ id: o.id, title: o.title, desc: o.desc, body, table, zoomed: o.zoomed });
  wire(el, o, null);
}

/* ------------------------------------------------------- zoom & export ---- */

/** A standalone SVG of the chart: title, description, legend, plot and source, 1600px wide. */
export function chartSVG(o) {
  const W = 1600, P = 64, inner = W - P * 2;
  const words = plain(o.desc).split(/\s+/), lines = [];
  let line = "";
  for (const w of words) { if ((line + " " + w).length > 118) { lines.push(line); line = w; } else line = line ? `${line} ${w}` : w; }
  if (line) lines.push(line);
  let y = P + 34, out = `<text x="${P}" y="${y}" font-size="34" font-weight="600" fill="${INK}">${esc(o.title)}</text>`;
  y += 18;
  lines.forEach((l) => { y += 30; out += `<text x="${P}" y="${y}" font-size="20" fill="#5b6669">${esc(l)}</text>`; });
  if (o.kind === "columns" && o.series.length > 1) {
    y += 40; let x = P;
    o.series.forEach((s, i) => { out += `<rect x="${x}" y="${y - 14}" width="16" height="16" fill="${i ? GRAY : INK}"/><text x="${x + 24}" y="${y}" font-size="17" fill="${INK}">${esc(s.label)}</text>`; x += 40 + s.label.length * 9.5; });
  }
  y += 36;
  let plotH;
  if (o.kind === "columns") {
    plotH = 560;
    const { g } = columnsSVG({ ...o, export: true }, inner, plotH, { big: true });
    out += `<g transform="translate(${P},${y})">${g}</g>`;
  } else {
    const r = barsSVG(o, inner, P, y);
    out += r.g; plotH = r.h;
  }
  y += plotH + 40;
  out += `<line x1="${P}" x2="${W - P}" y1="${y}" y2="${y}" stroke="${GRID}"/><text x="${P}" y="${y + 30}" font-size="15" fill="#7a8487">${esc(`Cienega · ${o.source || "public records"}`)}</text>`;
  const H = y + 30 + P - 20;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}"><style>.tick{font-family:${MONO};fill:#7a8487}.peak{font-weight:600;fill:${INK}}</style><rect width="${W}" height="${H}" fill="#ffffff"/>${out}</svg>`;
}

const slug = (t) => t.toLowerCase().normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "chart";

async function save(filename, blob) {
  // Inside claude.ai the viewer confirms the save; elsewhere a normal browser download.
  const dl = window.claude?.use ? await window.claude.use("downloads").catch(() => null) : null;
  if (dl) { try { await dl.save({ filename, data: blob }); return; } catch (e) { if (e?.code === "declined") return; } }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export async function downloadChart(o, type = "png") {
  const svg = chartSVG(o), name = `cienega-${slug(o.title)}`;
  if (type === "svg") return save(`${name}.svg`, new Blob([svg], { type: "image/svg+xml" }));
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const scale = 2, c = document.createElement("canvas");
  c.width = img.naturalWidth * scale; c.height = img.naturalHeight * scale;
  const ctx = c.getContext("2d");
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0);
  const blob = await new Promise((r) => c.toBlob(r, "image/png"));
  return save(`${name}.png`, blob);
}

let zoomEl = null;
function openZoom(o) {
  zoomEl?.remove();
  zoomEl = document.createElement("div");
  zoomEl.className = "viz-zoom";
  zoomEl.setAttribute("role", "dialog");
  zoomEl.setAttribute("aria-modal", "true");
  zoomEl.setAttribute("aria-label", o.title);
  zoomEl.innerHTML = `<div class="vz-panel"><div class="vz-bar"><span class="vz-k">${esc(LABELS.zoom)}</span>
    <button type="button" class="viz-btn" data-act="svg">${ICON.dl}<span>${esc(LABELS.svg)}</span></button>
    <button type="button" class="vz-close" aria-label="${esc(LABELS.close)}">${esc(LABELS.close)} ✕</button></div><div class="vz-body"></div></div>`;
  document.body.appendChild(zoomEl);
  const body = zoomEl.querySelector(".vz-body");
  const draw = () => (o.kind === "columns" ? columns : bars)(body, { ...o, id: `${o.id}-zoom`, zoomed: true, height: Math.max(360, Math.min(620, innerHeight - 320)) });
  draw();
  const prevFocus = document.activeElement;
  const close = () => { zoomEl?.remove(); zoomEl = null; removeEventListener("keydown", onKey); removeEventListener("resize", draw); prevFocus?.focus?.(); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  addEventListener("keydown", onKey);
  addEventListener("resize", draw);
  zoomEl.addEventListener("click", (e) => { if (e.target === zoomEl) close(); });
  zoomEl.querySelector(".vz-close").addEventListener("click", close);
  zoomEl.querySelector('[data-act="svg"]').addEventListener("click", () => downloadChart(o, "svg"));
  requestAnimationFrame(() => zoomEl?.classList.add("in"));
  zoomEl.querySelector(".vz-close").focus();
}

function wire(el, o, tipFor) {
  const fig = el.querySelector("figure"), tip = fig.querySelector(".viz-tip"), plot = fig.querySelector(".viz-plot");
  // The table opens below the chart in a dark panel; the chart stays put.
  fig.querySelector(".viz-toggle").addEventListener("click", (e) => {
    const on = e.currentTarget.getAttribute("aria-expanded") !== "true";
    e.currentTarget.setAttribute("aria-expanded", on);
    fig.dataset.open = on;
    on ? openTables.add(fig.id) : openTables.delete(fig.id);
  });
  fig.querySelector('[data-act="zoom"]')?.addEventListener("click", () => openZoom(o));
  fig.querySelector('[data-act="png"]').addEventListener("click", async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try { await downloadChart(o, "png"); } finally { b.disabled = false; }
  });
  if (!tipFor) return;
  const show = (hit, cx) => {
    fig.querySelectorAll(".col.on").forEach((c) => c.classList.remove("on"));
    fig.querySelectorAll(".col")[+hit.dataset.i]?.classList.add("on");
    tip.innerHTML = tipFor(hit.dataset.i);
    tip.hidden = false;
    const pr = plot.getBoundingClientRect(), hr = hit.getBoundingClientRect();
    const x = cx ?? hr.left + hr.width / 2;
    const left = Math.min(pr.width - tip.offsetWidth - 4, Math.max(4, x - pr.left + 12));
    tip.style.left = `${left}px`; tip.style.top = `8px`;
  };
  const hide = () => { tip.hidden = true; fig.querySelectorAll(".col.on").forEach((c) => c.classList.remove("on")); };
  fig.querySelectorAll(".hit").forEach((h) => {
    h.addEventListener("pointermove", (e) => show(h, e.clientX));
    h.addEventListener("focus", () => show(h));
    h.addEventListener("pointerleave", hide);
    h.addEventListener("blur", hide);
  });
}

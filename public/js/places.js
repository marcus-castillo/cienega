// "Key locations": a dark grid of cleanup sites, each drawn as a dot-matrix (halftone) picture of its
// official boundary over the surrounding streets and washes. Selecting one opens the map at a real
// street address near the site, through the same on-device lookup as typing it.
import { T, L } from "./i18n.js";
import { $, esc } from "./util.js";
import { bboxOf, inPolygons } from "./geo.js";

const KEY_SITES = ["tiaa", "tarp", "afp44", "dmafb", "park-euclid", "seventh-arizona", "broadway-pantano", "miracle-mile", "shannon", "silverbell", "los-reales", "stone-grant"];
const SP = 4; // dot pitch in CSS px
const INK = [168, 184, 189];

const hash = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be59b, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; };
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** A point inside the site to look up: the bbox center if it falls inside, else the inside grid point nearest it. */
function anchor(site) {
  const [x0, y0, x1, y1] = bboxOf(site.polygons), c = [(x0 + x1) / 2, (y0 + y1) / 2];
  if (inPolygons(c, site.polygons)) return c;
  let best = null;
  for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) {
    const p = [x0 + ((x1 - x0) * i) / 16, y0 + ((y1 - y0) * j) / 16];
    if (!inPolygons(p, site.polygons)) continue;
    const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2;
    if (!best || d < best.d) best = { p, d };
  }
  return best ? best.p : c;
}

class Plate {
  constructor(canvas, site, children, D) {
    Object.assign(this, { canvas, site, children, D });
    this.ctx = canvas.getContext("2d");
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.hover = null;
    this.reveal = this.reduced ? 1 : 0;
  }

  /** Rasterize streets, washes and the site boundary at one sample per dot. */
  build() {
    const r = this.canvas.parentElement.getBoundingClientRect();
    const W = Math.max(40, Math.round(r.width)), H = Math.max(40, Math.round(r.height));
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = W * this.dpr; this.canvas.height = H * this.dpr;
    this.canvas.style.width = `${W}px`; this.canvas.style.height = `${H}px`;
    const gw = Math.ceil(W / SP), gh = Math.ceil(H / SP);
    Object.assign(this, { W, H, gw, gh });

    // Fit the site into the lower-right picture area; the street texture runs to the edges.
    const [x0, y0, x1, y1] = bboxOf(this.site.polygons);
    const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
    const sw = (x1 - x0) * k || 1e-4, sh = y1 - y0 || 1e-4;
    const area = { x: gw * 0.1, y: gh * 0.4, w: gw * 0.86, h: gh * 0.56 };
    const s = Math.min(area.w / sw, area.h / sh) * 0.82;
    const ox = area.x + area.w / 2 - (((x0 + x1) / 2 - x0) * k) * s, oy = area.y + area.h / 2 + (((y0 + y1) / 2 - y0) * s);
    const P = ([lon, lat]) => [ox + (lon - x0) * k * s, oy - (lat - y0) * s];
    const lonMin = x0 - (ox / s) / k, lonMax = lonMin + gw / s / k, latMax = y0 + oy / s, latMin = latMax - gh / s;
    const inView = (line) => line.some(([lon, lat]) => lon > lonMin && lon < lonMax && lat > latMin && lat < latMax);

    const off = document.createElement("canvas");
    off.width = gw; off.height = gh;
    const c = off.getContext("2d", { willReadFrequently: true });
    const path = (line) => { c.beginPath(); line.forEach((p, i) => { const [x, y] = P(p); i ? c.lineTo(x, y) : c.moveTo(x, y); }); };
    const fillPolys = (polys, style) => {
      c.fillStyle = style; c.beginPath();
      for (const poly of polys) for (const ring of poly) ring.forEach((p, i) => { const [x, y] = P(p); i ? c.lineTo(x, y) : c.moveTo(x, y); });
      c.fill("evenodd");
    };
    c.lineCap = "round"; c.lineJoin = "round";
    // Washes as soft wide bands, streets as fine lines (arterials a little heavier).
    c.strokeStyle = "rgba(255,0,0,0.5)"; c.lineWidth = 2.2;
    for (const w of this.D.basemap.washes) if (inView(w.line)) { path(w.line); c.stroke(); }
    for (const st of this.D.basemap.streets) {
      if (!inView(st.line)) continue;
      const major = /MAJOR|INTERSTATE|STATE ROUTE|FRONTAGE/.test(st.cat || "");
      c.strokeStyle = major ? "rgba(255,0,0,0.75)" : "rgba(255,0,0,0.42)"; c.lineWidth = major ? 1.15 : 0.8;
      path(st.line); c.stroke();
    }
    // Site boundary (green channel), sub-areas brighter (blue channel).
    fillPolys(this.site.polygons, "rgb(0,255,0)");
    c.globalCompositeOperation = "lighter";
    for (const ch of this.children) fillPolys(ch.polygons, "rgb(0,0,255)");
    c.globalCompositeOperation = "source-over";

    const px = c.getImageData(0, 0, gw, gh).data;
    const base = new Float32Array(gw * gh), kind = new Uint8Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const i = y * gw + x, a = px[i * 4 + 3] / 255;
      if (a < 0.05) continue;
      const street = px[i * 4] / 255, site = px[i * 4 + 1] / 255, sub = px[i * 4 + 2] / 255;
      const fade = smooth(0.26, 0.55, y / gh) * (0.55 + 0.45 * smooth(0, 0.6, x / gw)); // keep the text corner clean
      let v;
      if (site > 0.3 || sub > 0.3) {
        // Halftone shading: lit from the upper left, with a little grain.
        const light = 0.62 + 0.38 * (1 - (x / gw) * 0.5 - (y / gh) * 0.5);
        v = (0.62 + 0.26 * Math.max(site, sub) + (sub > 0.3 ? 0.12 : 0)) * light * (0.84 + 0.16 * hash(x, y));
        kind[i] = 2;
      } else {
        v = street * 0.2;
        kind[i] = 1;
      }
      base[i] = Math.min(1, v * a) * (kind[i] === 2 ? Math.max(0.55, fade) : fade);
    }
    this.base = base;
    this.kind = kind;
    this.delay = new Float32Array(gw * gh).map((_, i) => hash(i, 7) * 0.55 + ((i % gw) / gw) * 0.35);
    this.siteIdx = [], this.streetIdx = [];
    for (let i = 0; i < gw * gh; i++) if (base[i] > 0.02) (kind[i] === 2 ? this.siteIdx : this.streetIdx).push(i);
    this.phase = new Float32Array(gw * gh).map((_, i) => hash(i, 3) * 6.283);
    // Street dots never change once revealed, so keep them as a bitmap.
    this.streets = document.createElement("canvas");
    this.streets.width = this.canvas.width; this.streets.height = this.canvas.height;
    const sc = this.streets.getContext("2d");
    sc.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.dots(sc, this.streetIdx, (i) => base[i]);
    this.draw(this.clock || 0);
  }

  dots(ctx, list, alpha) {
    const gw = this.gw, d = SP * 0.6;
    ctx.fillStyle = `rgb(${INK.join(",")})`;
    for (const i of list) {
      const v = alpha(i);
      if (v <= 0.02) continue;
      ctx.globalAlpha = Math.min(1, v);
      ctx.fillRect((i % gw) * SP, Math.floor(i / gw) * SP, d, d);
    }
    ctx.globalAlpha = 1;
  }

  /** One frame: static streets, then the site with a slow flow wave, a little twinkle, and the hover light. */
  draw(t) {
    const { ctx, gw, base, dpr } = this;
    if (!base) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    const rev = this.reveal, h = this.hover && this.hover.e > 0.01 ? this.hover : null;
    const shown = (i) => (rev >= 1 ? 1 : Math.max(0, Math.min(1, (rev - this.delay[i]) / 0.25)));
    const glow = (i) => { const dx = (i % gw) - h.x, dy = Math.floor(i / gw) - h.y; return Math.exp(-(dx * dx + dy * dy) / (h.r * h.r)); };
    if (rev >= 1) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(this.streets, 0, 0); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    else this.dots(ctx, this.streetIdx, (i) => base[i] * shown(i));
    if (h) this.dots(ctx, this.streetIdx, (i) => base[i] * h.e * 0.3 + glow(i) * h.e * 0.18);
    const still = this.reduced;
    this.dots(ctx, this.siteIdx, (i) => {
      const x = i % gw, y = (i / gw) | 0;
      // Crests drift toward the northwest, the general direction groundwater moves under Tucson.
      const wave = still ? 1 : 0.84 + 0.16 * Math.sin((x + y) * 0.32 + t * 1.5);
      const tw = still ? 1 : 0.94 + 0.06 * Math.sin(t * 2.3 + this.phase[i]);
      let v = base[i] * wave * tw * shown(i);
      if (h) v = v * (1 + h.e * 0.55) + glow(i) * h.e * 0.35;
      return v;
    });
  }

  tick(t, dt) {
    this.clock = t;
    if (this.introOn && this.reveal < 1.15) this.reveal = Math.min(1.15, this.reveal + dt / 1.15);
    if (this.hover) {
      const target = this.hover.leaving ? 0 : 1;
      this.hover.e += (target - this.hover.e) * Math.min(1, dt * 7);
      if (this.hover.leaving && this.hover.e < 0.01) this.hover = null;
    }
    this.draw(t);
  }

  intro() { this.introOn = true; if (this.reduced) { this.reveal = 1.15; this.draw(0); } }

  point(e) {
    const r = this.canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / SP, y = (e.clientY - r.top) / SP;
    if (!this.hover) this.hover = { x, y, r: 18, e: 0 };
    Object.assign(this.hover, { x, y, leaving: false });
    if (this.reduced) { this.hover.e = 1; this.draw(0); }
  }

  leave() {
    if (!this.hover) return;
    this.hover.leaving = true;
    if (this.reduced) { this.hover = null; this.draw(0); }
  }
}

/** One shared clock for every plate on screen (about 30 frames a second). */
const ticker = {
  live: new Set(), raf: 0, last: 0, acc: 0,
  add(p) { this.live.add(p); this.start(); },
  remove(p) { this.live.delete(p); },
  start() {
    if (this.raf || !this.live.size || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    this.last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.acc += dt; this.last = now;
      if (this.acc >= 1 / 30) { const t = now / 1000; this.live.forEach((p) => p.tick(t, this.acc)); this.acc = 0; }
      this.raf = this.live.size ? requestAnimationFrame(step) : 0;
    };
    this.raf = requestAnimationFrame(step);
  },
};

let built = null;

/** Builds the grid once; later calls (language switch) only refresh the text. */
export function renderPlaces(state, onOpen) {
  const grid = $("places-grid");
  if (!grid || !state.D) return;
  const D = state.D;
  if (!built) {
    // Viewport width without the scrollbar, for the full-bleed section.
    const vw = () => document.documentElement.style.setProperty("--vw", `${document.documentElement.clientWidth}px`);
    vw(); addEventListener("resize", vw);
    const sites = KEY_SITES.map((id) => D.sites.find((s) => s.id === id)).filter(Boolean);
    built = sites.map((site) => {
      const at = anchor(site);
      const rev = state.geo.reverse(at);
      // Use the street address only if it resolves back near the site; otherwise the coordinates.
      const back = rev && state.geo.search(rev.query);
      const ok = back && Math.hypot((back.lonlat[0] - at[0]) * 0.85, back.lonlat[1] - at[1]) < 0.02;
      return { site, query: ok ? rev.query : `${at[1].toFixed(4)}, ${at[0].toFixed(4)}`, children: D.sites.filter((s) => s.parent === site.id) };
    });
    grid.innerHTML = built.map((b, i) => `
      <button type="button" class="place" data-idx="${i}">
        <canvas aria-hidden="true"></canvas>
        <span class="place-text"><span class="place-name"></span><span class="place-sub"></span></span>
        <span class="place-addr mono"><span class="lbl"></span><span class="q">${esc(b.query)}</span><span class="arr" aria-hidden="true">→</span></span>
      </button>`).join("");
    const plates = [...grid.querySelectorAll(".place")].map((el, i) => {
      const b = built[i], plate = new Plate(el.querySelector("canvas"), b.site, b.children, D);
      b.plate = plate; b.el = el;
      el.addEventListener("click", () => onOpen(b.query, b.site.id));
      el.addEventListener("pointermove", (e) => plate.point(e));
      el.addEventListener("pointerleave", () => plate.leave());
      return plate;
    });
    const buildAll = () => plates.forEach((p) => p.build());
    let t = 0;
    new ResizeObserver(() => { clearTimeout(t); t = setTimeout(buildAll, 120); }).observe(grid);
    buildAll();
    // Each plate animates only while it is on screen; the dots fade in the first time it appears.
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      const p = plates[+e.target.dataset.idx];
      if (e.isIntersecting) { if (!p.introOn) setTimeout(() => p.intro(), (+e.target.dataset.idx % 4) * 90); ticker.add(p); }
      else ticker.remove(p);
    }), { threshold: 0.1 });
    grid.querySelectorAll(".place").forEach((el) => io.observe(el));
  }
  for (const b of built) {
    const s = b.site, chem = s.contaminants.slice(0, 3).join(", ");
    b.el.querySelector(".place-name").textContent = L(s.name).replace(/\s*\((Superfund|WQARF|TIAA|PFAS)\)$/, "");
    b.el.querySelector(".place-sub").textContent = `${s.program} · ${chem}`;
    b.el.querySelector(".lbl").textContent = T("placesNear");
    b.el.setAttribute("aria-label", `${L(s.name)}. ${T("placesOpen")} ${b.query}`);
  }
}

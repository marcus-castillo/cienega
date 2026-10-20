// ASCII waves: an animated field of characters driven by simplex noise, with cursor ripples.
// Written for Cienega (vanilla JS, canvas 2D). Options mirror the React Bits Pro "Ascii Waves"
// props (characters, color, waveTension, waveTwist, invert, noiseScale, elementSize, speed,
// hasCursorInteraction, intensity, interactionIntensity) so it can be swapped for that
// component in a React port; the implementation here is original.

const DEFAULTS = {
  characters: " .:-+*=%@#",
  color: "#ffffff",
  waveTension: 0.5,
  waveTwist: 0.1,
  invert: false,
  noiseScale: 1.0,
  elementSize: 16.0,
  speed: 1.0,
  hasCursorInteraction: true,
  intensity: 1.0,
  interactionIntensity: 1.0,
  /** Optional per-cell opacity mask (x, y in 0..1) — used to keep the left side quiet behind text. */
  mask: null,
  /** Optional overlay ({prepare, frame, dim, sample, chars}) drawn into the same character grid. */
  layer: null,
};

/* ---------- 3D simplex noise (after Stefan Gustavson's public-domain reference) ---------- */
const GRAD3 = new Float32Array([1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1]);
function makeNoise(seed = 7) {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  let s = seed >>> 0;
  for (let i = 255; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    [p[i], p[j]] = [p[j], p[i]];
  }
  const perm = new Uint8Array(512), mod12 = new Uint8Array(512);
  for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; mod12[i] = perm[i] % 12; }
  const F3 = 1 / 3, G3 = 1 / 6;
  return (x, y, z) => {
    const s0 = (x + y + z) * F3;
    const i = Math.floor(x + s0), j = Math.floor(y + s0), k = Math.floor(z + s0);
    const t = (i + j + k) * G3;
    const x0 = x - (i - t), y0 = y - (j - t), z0 = z - (k - t);
    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
    } else {
      if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
      else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
      else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
    }
    const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3;
    const x3 = x0 - 1 + 0.5, y3 = y0 - 1 + 0.5, z3 = z0 - 1 + 0.5;
    const ii = i & 255, jj = j & 255, kk = k & 255;
    let n = 0;
    const corner = (gi, cx, cy, cz) => {
      let tt = 0.6 - cx * cx - cy * cy - cz * cz;
      if (tt < 0) return 0;
      tt *= tt;
      const g = gi * 3;
      return tt * tt * (GRAD3[g] * cx + GRAD3[g + 1] * cy + GRAD3[g + 2] * cz);
    };
    n += corner(mod12[ii + perm[jj + perm[kk]]], x0, y0, z0);
    n += corner(mod12[ii + i1 + perm[jj + j1 + perm[kk + k1]]], x1, y1, z1);
    n += corner(mod12[ii + i2 + perm[jj + j2 + perm[kk + k2]]], x2, y2, z2);
    n += corner(mod12[ii + 1 + perm[jj + 1 + perm[kk + 1]]], x3, y3, z3);
    return 32 * n; // ~[-1, 1]
  };
}

export class AsciiWaves {
  constructor(container, options = {}) {
    this.el = container;
    this.o = { ...DEFAULTS, ...options };
    this.noise = makeNoise(11);
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "ascii-waves";
    this.canvas.setAttribute("aria-hidden", "true");
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d");
    this.t = 0;
    this.last = performance.now();
    this.visible = false;
    this.raf = 0;
    this.pointer = { x: -1e4, y: -1e4, energy: 0 };
    this.ripples = [];
    this.bind();
    this.resize();
  }

  /** Pre-render each character once; frames then just blit glyphs. */
  buildAtlas() {
    const size = this.o.elementSize, dpr = this.dpr;
    const chars = [...new Set(this.o.characters + (this.o.layer?.chars || ""))].join("");
    this.glyph = new Map([...chars].map((ch, i) => [ch, i]));
    const atlas = document.createElement("canvas");
    atlas.width = Math.ceil(size * dpr) * chars.length;
    atlas.height = Math.ceil(size * dpr);
    const c = atlas.getContext("2d");
    c.scale(dpr, dpr);
    c.fillStyle = this.o.color;
    c.font = `500 ${Math.round(size * 0.82)}px 'IBM Plex Mono', ui-monospace, Menlo, monospace`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    for (let i = 0; i < chars.length; i++) c.fillText(chars[i], i * Math.ceil(size * dpr) / dpr + size / 2, size / 2 + 0.5);
    this.atlas = atlas;
    this.cellPx = Math.ceil(size * dpr);
  }

  resize() {
    const r = this.el.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    this.cols = Math.ceil(this.w / this.o.elementSize);
    this.rows = Math.ceil(this.h / this.o.elementSize);
    this.buildAtlas();
    this.o.layer?.prepare(this.cols, this.rows, this.o.elementSize);
    this.draw(0);
  }

  field(cx, cy, t) {
    const o = this.o;
    // Normalized coordinates so the pattern keeps its shape at any size.
    const s = 0.035 * o.noiseScale * (o.elementSize / 16);
    const x = cx * s, y = cy * s;
    const angle = 0.6 + o.waveTwist * Math.sin(y * 0.9 + t * 0.2) * 3.2;
    const along = x * Math.cos(angle) + y * Math.sin(angle);
    const warp = this.noise(x * 0.55, y * 0.55, t * 0.12) * (o.waveTension * 6);
    const fine = this.noise(x * 1.9, y * 1.9, t * 0.3) * 0.35;
    let v = 0.5 + 0.5 * Math.sin(along * 2.2 + warp + t * 0.9);
    v = v * 0.8 + 0.2 * (0.5 + 0.5 * fine);
    return Math.pow(v, 1.6) * o.intensity;
  }

  draw(dt) {
    const o = this.o, ctx = this.ctx, size = o.elementSize, chars = o.characters, n = chars.length;
    this.t += dt * o.speed;
    const t = this.t;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // Cursor influence fades in/out smoothly; clicks/taps leave expanding ripples.
    const p = this.pointer;
    p.energy += ((p.inside ? 1 : 0) - p.energy) * Math.min(1, dt * 6);
    const R = 140, R2 = R * R;
    this.ripples = this.ripples.filter((r) => t - r.t0 < 2.4);

    const cp = this.cellPx, dpr = this.dpr, layer = o.layer, glyph = this.glyph;
    layer?.frame(t, dt);
    for (let row = 0; row < this.rows; row++) {
      const py = row * size + size / 2;
      for (let col = 0; col < this.cols; col++) {
        const px = col * size + size / 2;
        const dx0 = Math.round(col * size * dpr), dy0 = Math.round(row * size * dpr);
        if (layer) {
          const sc = layer.sample(col, row);
          if (sc) {
            const gi = glyph.get(sc.ch);
            if (gi !== undefined) { ctx.globalAlpha = sc.a; ctx.drawImage(this.atlas, gi * cp, 0, cp, cp, dx0, dy0, cp, cp); }
            continue;
          }
        }
        let m = 1;
        if (o.mask) m = o.mask(px / this.w, py / this.h);
        if (layer) m *= layer.dim(col, row);
        if (m <= 0.01) continue;
        let v = this.field(col, row, t);
        if (o.hasCursorInteraction && p.energy > 0.01) {
          const dx = px - p.x, dy = py - p.y, d2 = dx * dx + dy * dy;
          if (d2 < R2 * 4) {
            const fall = Math.exp(-d2 / R2);
            v += fall * 0.75 * o.interactionIntensity * p.energy * (0.6 + 0.4 * Math.sin(Math.sqrt(d2) * 0.08 - t * 5));
          }
        }
        for (const r of this.ripples) {
          const age = (t - r.t0) * o.speed;
          const ring = Math.abs(Math.hypot(px - r.x, py - r.y) - age * 420);
          if (ring < 46) v += (1 - ring / 46) * (1 - age / 2.4) * 0.9 * o.interactionIntensity;
        }
        v = Math.max(0, Math.min(0.999, v));
        let idx = Math.floor(v * n);
        if (o.invert) idx = n - 1 - idx;
        if (chars[idx] === " ") continue;
        ctx.globalAlpha = m * (0.35 + 0.65 * v);
        ctx.drawImage(this.atlas, glyph.get(chars[idx]) * cp, 0, cp, cp, dx0, dy0, cp, cp);
      }
    }
    ctx.globalAlpha = 1;
  }

  loop(now) {
    this.raf = 0;
    const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
    this.last = now;
    this.draw(dt);
    if (this.visible && !this.reduced) this.raf = requestAnimationFrame((t) => this.loop(t));
  }

  start() {
    if (this.raf || !this.visible || this.reduced) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame((t) => this.loop(t));
  }

  bind() {
    const el = this.el;
    const locate = (e) => { const r = el.getBoundingClientRect(); this.pointer.x = e.clientX - r.left; this.pointer.y = e.clientY - r.top; };
    if (this.o.hasCursorInteraction) {
      el.addEventListener("pointermove", (e) => { locate(e); this.pointer.inside = true; }, { passive: true });
      el.addEventListener("pointerleave", () => { this.pointer.inside = false; }, { passive: true });
      el.addEventListener("pointerdown", (e) => { locate(e); this.ripples.push({ x: this.pointer.x, y: this.pointer.y, t0: this.t }); }, { passive: true });
    }
    new ResizeObserver(() => this.resize()).observe(el);
    new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting; if (this.visible) this.start(); }).observe(el);
    document.fonts?.ready.then(() => { this.buildAtlas(); this.draw(0); });
  }
}

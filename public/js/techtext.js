// TechText for plain DOM headings.
//
// Adapted from "TechText" by David Haz, React Bits (https://reactbits.dev),
// MIT + Commons Clause License. Ported from React to vanilla JS for Cienega, with
// multi-line support (glyph positions come from the browser's own text layout)
// and an automatic, random "idle" mode that hands control to the cursor on hover.
//
// Behavior: one letter at a time turns into a dashed outline inside a selection frame
// with small "specks" orbiting it. Idle: a random letter is picked every ~1–2 s and
// sometimes kicked. Hover: the letter under the cursor is selected. Drag: pull a letter
// and it springs back. Click: kick it, and the kick ripples to its neighbors.

const LABEL_FONT = "10px 'IBM Plex Mono', ui-monospace, Menlo, Consolas, monospace";
const SPRING = 320;
const KICK_DECAY = 0.62;

const approach = (current, target, dt, seconds) => current + (target - current) * (1 - Math.exp(-dt / seconds));
const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));
const noise = (...values) => {
  let h = 2166136261;
  for (const value of values) {
    h = Math.imul(h ^ (value | 0), 16777619);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
  }
  return (h >>> 0) / 4294967296;
};
const signed = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0");

const DEFAULTS = {
  dashLength: 4, dashGap: 2, strokeWidth: 1.5, specks: 15, labels: true, selection: true,
  draggable: true, bounce: 0.4, clickKick: true, auto: true, autoKick: 0.22, pad: 56,
};

export class TechText {
  constructor(el, options = {}) {
    this.el = el;
    this.o = { ...DEFAULTS, ...options };
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.glyphs = [];
    this.kicks = [];
    this.pointer = { x: 0, y: 0, inside: false };
    this.grab = { x: 0, y: 0 };
    this.lens = { x: 0, y: 0 };
    this.frame = { x1: 0, y1: 0, x2: 0, y2: 0, alpha: 0, index: -1 };
    this.press = { x: 0, y: 0, time: 0, index: -1 };
    this.auto = { index: -1, next: 0 };
    this.dragging = -1;
    this.pulse = 0;
    this.visible = false;
    this.raf = 0;
    this.last = performance.now();
    this.cursor = "";
    this.dirty = true;

    el.classList.add("tt");
    this.canvas = document.createElement("canvas");
    this.canvas.className = "tt-canvas";
    this.canvas.setAttribute("aria-hidden", "true");
    el.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d");

    this.bind();
  }

  /* ---------- layout: read glyph positions from the browser's own text layout ---------- */
  layout() {
    this.dirty = false;
    const el = this.el;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) { this.glyphs = []; return; }
    const fs = parseFloat(getComputedStyle(el).fontSize) || 32;
    const pad = (this.padPx = Math.round(Math.max(this.o.pad, fs * 0.6)));
    // Never extend past the right edge of the page (that would create a horizontal scrollbar).
    const padR = Math.max(0, Math.min(pad, document.documentElement.clientWidth - rect.right));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = rect.width + pad + padR;
    this.height = rect.height + pad * 2;
    this.canvas.style.left = `${-pad}px`;
    this.canvas.style.top = `${-pad}px`;
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);

    const cs = getComputedStyle(el);
    this.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    this.fontSize = parseFloat(cs.fontSize);
    this.spacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
    this.ink = cs.getPropertyValue("--tt-ink").trim() || "#000";
    const probe = this.ctx;
    probe.font = this.font;
    const fm = probe.measureText("Hg");
    const ascent = fm.fontBoundingBoxAscent ?? this.fontSize * 0.9;

    const previous = this.glyphs;
    const glyphs = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let node, index = 0;
    while ((node = walker.nextNode())) {
      const text = node.textContent;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (!ch.trim()) { index++; continue; }
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getClientRects()[0];
        if (!r) continue;
        const x = r.left - rect.left + pad;
        const baseline = r.top - rect.top + pad + ascent;
        const m = probe.measureText(ch);
        const box = { x1: x - m.actualBoundingBoxLeft, y1: baseline - m.actualBoundingBoxAscent, x2: x + m.actualBoundingBoxRight, y2: baseline + m.actualBoundingBoxDescent };
        const kept = previous[glyphs.length];
        glyphs.push({
          char: ch, x, baseline, box, index: index++,
          offset: kept?.char === ch ? kept.offset : { x: 0, y: 0 }, velocity: { x: 0, y: 0 }, outline: 0,
          fill: this.sprite(ch, x, baseline, box, false), dashes: this.sprite(ch, x, baseline, box, true),
        });
      }
    }
    this.glyphs = glyphs;
    this.dragging = -1;
    this.frame.index = -1;
    this.auto.index = -1;
    this.auto.next = 0;
  }

  sprite(char, x, baseline, box, stroke) {
    const o = this.o, dpr = this.dpr;
    const pad = Math.ceil(o.strokeWidth * 2 + 4);
    const left = box.x1 - pad, top = box.y1 - pad;
    const w = box.x2 - box.x1 + pad * 2, h = box.y2 - box.y1 + pad * 2;
    const image = document.createElement("canvas");
    image.width = Math.max(1, Math.ceil(w * dpr));
    image.height = Math.max(1, Math.ceil(h * dpr));
    const c = image.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, -left * dpr, -top * dpr);
    c.font = this.font;
    c.direction = "ltr";
    c.textBaseline = "alphabetic";
    if (stroke) {
      c.lineJoin = "round";
      c.lineWidth = o.strokeWidth * 2;
      c.strokeStyle = this.ink;
      c.setLineDash([Math.max(1, o.dashLength), Math.max(1, o.dashGap)]);
      c.strokeText(char, x, baseline);
      c.setLineDash([]);
      c.globalCompositeOperation = "destination-out";
      c.fillText(char, x, baseline);
      c.globalCompositeOperation = "source-over";
    } else {
      c.fillStyle = this.ink;
      c.fillText(char, x, baseline);
    }
    return { image, left, top };
  }

  /* ---------- hit testing ---------- */
  glyphAt(x, y) {
    let best = -1, bestD = Infinity;
    this.glyphs.forEach((g, i) => {
      const x1 = g.box.x1 + g.offset.x, x2 = g.box.x2 + g.offset.x;
      const y1 = g.box.y1 + g.offset.y - 8, y2 = g.box.y2 + g.offset.y + 8;
      const dx = x < x1 ? x1 - x : x > x2 ? x - x2 : 0;
      const dy = y < y1 ? y1 - y : y > y2 ? y - y2 : 0;
      const d = Math.hypot(dx, dy * 2);
      if (d < bestD) { bestD = d; best = i; }
    });
    return bestD < 28 ? best : -1;
  }

  kick(index) {
    const strength = Math.min(this.fontSize * 11, this.padPx * 26);
    this.kicks.push({ index, at: this.pulse, velocity: strength });
    for (let d = 1; d < this.glyphs.length; d++) {
      const velocity = strength * Math.pow(KICK_DECAY, d);
      if (velocity < 30) break;
      for (const j of [index - d, index + d]) if (j >= 0 && j < this.glyphs.length) this.kicks.push({ index: j, at: this.pulse + d * 0.055, velocity });
    }
    this.wake();
  }

  /* ---------- drawing ---------- */
  blit(art, dx, dy) {
    this.ctx.drawImage(art.image, Math.round((art.left + dx) * this.dpr), Math.round((art.top + dy) * this.dpr));
  }

  crisp(v) { return (Math.round(v * this.dpr) + 0.5) / this.dpr; }

  perimeterPoint(distance, w, h) {
    const f = this.frame;
    let d = ((distance % (2 * (w + h))) + 2 * (w + h)) % (2 * (w + h));
    if (d < w) return [f.x1 + d, f.y1, 0, -1];
    d -= w;
    if (d < h) return [f.x2, f.y1 + d, 1, 0];
    d -= h;
    if (d < w) return [f.x2 - d, f.y2, 0, 1];
    d -= w;
    return [f.x1, f.y2 - d, -1, 0];
  }

  drawSpecks(a) {
    const ctx = this.ctx, f = this.frame;
    const w = f.x2 - f.x1, h = f.y2 - f.y1;
    if (w < 2 || h < 2) return;
    const perimeter = 2 * (w + h), seed = f.index + 1, grid = 3;
    ctx.fillStyle = this.ink;
    ctx.strokeStyle = this.ink;
    for (let k = 0; k < this.o.specks; k++) {
      const period = 0.5 + noise(seed, k, 11) * 1.2;
      const t = this.pulse / period + noise(seed, k, 17);
      const cycle = Math.floor(t), life = t - cycle;
      if (life > 0.7) continue;
      const [px, py, nx, ny] = this.perimeterPoint(noise(seed, k, cycle) * perimeter, w, h);
      const pick = noise(seed, k, cycle, 2);
      const size = pick < 0.46 ? 2 : pick < 0.7 ? 3 : pick < 0.84 ? 5 : pick < 0.94 ? 8 : 11;
      const large = size >= 8;
      const out = (large ? 9 : 4) + Math.floor(noise(seed, k, cycle, 1) * 5) * grid;
      const x = f.x1 + Math.round((px + nx * out - f.x1) / grid) * grid;
      const y = f.y1 + Math.round((py + ny * out - f.y1) / grid) * grid;
      const tone = noise(seed, k, cycle, 3);
      const blink = life < 0.06 || (life > 0.32 && life < 0.36) ? 0.35 : 1;
      ctx.globalAlpha = a * (large ? 0.3 + 0.4 * tone : 0.3 + 0.6 * tone) * blink;
      const left = Math.round(x - size / 2), top = Math.round(y - size / 2);
      if (tone < 0.26 || (large && tone < 0.78)) {
        ctx.strokeRect(left + 0.5, top + 0.5, size, size);
        if (large && tone > 0.5) ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
      } else ctx.fillRect(left, top, size, size);
    }
    for (let j = 0; j < 2; j++) {
      const head = (this.pulse * 0.42 + j * 0.5) * perimeter;
      for (let i = 0; i < 4; i++) {
        const [x, y] = this.perimeterPoint(head - i * 6, w, h);
        const size = i === 0 ? 3 : 2;
        ctx.globalAlpha = a * [0.95, 0.55, 0.32, 0.16][i];
        ctx.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
      }
    }
    ctx.globalAlpha = 1;
  }

  drawFrame() {
    const ctx = this.ctx, f = this.frame, g = this.glyphs[f.index];
    if (!g || f.alpha < 0.01) return;
    const a = f.alpha;
    const x1 = this.crisp(f.x1), y1 = this.crisp(f.y1), x2 = this.crisp(f.x2), y2 = this.crisp(f.y2);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = this.ink;
    ctx.strokeStyle = this.ink;
    ctx.lineWidth = 1;
    const moved = Math.hypot(g.offset.x, g.offset.y);
    if (moved > 1) {
      const hx = (g.box.x1 + g.box.x2) / 2, hy = (g.box.y1 + g.box.y2) / 2;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + g.offset.x, hy + g.offset.y);
      ctx.setLineDash([3, 4]); ctx.globalAlpha = 0.45 * a; ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.rect(Math.round(hx) - 2, Math.round(hy) - 2, 4, 4); ctx.globalAlpha = 0.7 * a; ctx.fill();
    }
    ctx.beginPath(); ctx.rect(x1, y1, x2 - x1, y2 - y1); ctx.globalAlpha = 0.5 * a; ctx.stroke();
    ctx.beginPath();
    for (const [cx, cy] of [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]) ctx.rect(Math.round(cx) - 2, Math.round(cy) - 2, 5, 5);
    ctx.globalAlpha = 0.95 * a; ctx.fill(); ctx.globalAlpha = 1;
    if (this.o.specks > 0) this.drawSpecks(a);
    if (this.o.labels) {
      ctx.font = LABEL_FONT; ctx.textAlign = "left"; ctx.textBaseline = "bottom"; ctx.direction = "ltr"; if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
      ctx.fillStyle = this.ink; ctx.globalAlpha = 0.62 * a;
      const label = moved > 1 ? `${signed(Math.round(g.offset.x))}, ${signed(Math.round(-g.offset.y))}` : `${g.char}  ${Math.round(g.box.x2 - g.box.x1)} × ${Math.round(g.box.y2 - g.box.y1)}`;
      ctx.fillText(label, Math.round(f.x1), Math.round(f.y1) - 7);
      ctx.globalAlpha = 1;
    }
  }

  /* ---------- loop ---------- */
  tick(now) {
    this.raf = 0;
    if (this.dirty) this.layout();
    const glyphs = this.glyphs;
    if (!glyphs.length) return;
    const o = this.o, ctx = this.ctx, f = this.frame;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    this.pulse += dt;
    const damping = 2 * Math.sqrt(SPRING) * (1 - clamp01(o.bounce) * 0.96);

    // Idle: wander between random letters until the cursor takes over.
    const idle = o.auto && !this.reduced && !this.pointer.inside && this.dragging < 0;
    if (idle && this.pulse >= this.auto.next) {
      let i = Math.floor(Math.random() * glyphs.length);
      if (glyphs.length > 1 && i === this.auto.index) i = (i + 1 + Math.floor(Math.random() * (glyphs.length - 1))) % glyphs.length;
      this.auto.index = i;
      this.auto.next = this.pulse + 0.9 + Math.random() * 1.1;
      if (o.clickKick && Math.random() < o.autoKick) {
        const target = i;
        setTimeout(() => this.auto.index === target && !this.pointer.inside && this.kick(target), 380);
      }
    }
    let targetX = this.pointer.x, targetY = this.pointer.y;
    if (idle && this.auto.index >= 0) {
      const g = glyphs[this.auto.index];
      targetX = (g.box.x1 + g.box.x2) / 2 + g.offset.x;
      targetY = (g.box.y1 + g.box.y2) / 2 + g.offset.y;
    }
    const active = this.pointer.inside || this.dragging >= 0 || idle;
    if (active && !this.placed) { this.lens.x = targetX; this.lens.y = targetY; }
    if (active) {
      const lag = this.pointer.inside ? 0.05 : 0.18;
      this.lens.x = approach(this.lens.x, targetX, dt, lag);
      this.lens.y = approach(this.lens.y, targetY, dt, lag);
    }
    this.placed = active;

    for (let k = this.kicks.length - 1; k >= 0; k--) {
      if (this.kicks[k].at > this.pulse) continue;
      const g = glyphs[this.kicks[k].index];
      if (g) g.velocity.y -= this.kicks[k].velocity;
      this.kicks.splice(k, 1);
    }

    let moving = false;
    glyphs.forEach((g, i) => {
      if (i === this.dragging) {
        g.offset.x = approach(g.offset.x, this.pointer.x - this.grab.x, dt, 0.03);
        g.offset.y = approach(g.offset.y, this.pointer.y - this.grab.y, dt, 0.03);
        g.velocity.x = g.velocity.y = 0;
        moving = true;
        return;
      }
      const { offset: p, velocity: v } = g;
      if (Math.abs(p.x) < 0.05 && Math.abs(p.y) < 0.05 && Math.hypot(v.x, v.y) < 0.5) { p.x = p.y = v.x = v.y = 0; return; }
      v.x += (-SPRING * p.x - damping * v.x) * dt;
      v.y += (-SPRING * p.y - damping * v.y) * dt;
      p.x += v.x * dt;
      p.y += v.y * dt;
      moving = true;
    });

    const focus = this.dragging >= 0 ? this.dragging : idle ? this.auto.index : active ? this.glyphAt(this.lens.x, this.lens.y) : -1;
    if (focus >= 0 && o.selection) {
      const g = glyphs[focus];
      const bx1 = g.box.x1 + g.offset.x - 6, by1 = g.box.y1 + g.offset.y - 6, bx2 = g.box.x2 + g.offset.x + 6, by2 = g.box.y2 + g.offset.y + 6;
      if (f.index < 0 || f.alpha < 0.02) { f.x1 = bx1; f.y1 = by1; f.x2 = bx2; f.y2 = by2; }
      const glide = focus === this.dragging ? 0.02 : 0.08;
      f.x1 = approach(f.x1, bx1, dt, glide); f.y1 = approach(f.y1, by1, dt, glide);
      f.x2 = approach(f.x2, bx2, dt, glide); f.y2 = approach(f.y2, by2, dt, glide);
      f.index = focus;
    }
    f.alpha = approach(f.alpha, focus >= 0 && o.selection ? 1 : 0, dt, 0.1);

    glyphs.forEach((g, i) => {
      const target = i === focus && i !== this.dragging ? 1 : 0;
      g.outline = approach(g.outline, target, dt, 0.09);
      if (Math.abs(g.outline - target) > 0.002) moving = true; else g.outline = target;
    });

    const hovering = focus >= 0 && this.pointer.inside;
    const nextCursor = this.dragging >= 0 ? "grabbing" : hovering && o.draggable ? "grab" : hovering && o.clickKick ? "pointer" : "";
    if (nextCursor !== this.cursor) { this.cursor = nextCursor; this.el.style.cursor = nextCursor; }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (const g of glyphs) {
      const moved = Math.hypot(g.offset.x, g.offset.y);
      if (moved > 1) { ctx.globalAlpha = Math.min(1, moved / 24) * 0.55; this.blit(g.dashes, 0, 0); ctx.globalAlpha = 1; }
    }
    for (const g of glyphs) {
      if (g.outline < 0.999) { ctx.globalAlpha = 1 - g.outline; this.blit(g.fill, g.offset.x, g.offset.y); }
      if (g.outline > 0.001) { ctx.globalAlpha = g.outline; this.blit(g.dashes, g.offset.x, g.offset.y); }
      ctx.globalAlpha = 1;
    }
    this.drawFrame();

    const settling = moving || this.kicks.length > 0 || (f.alpha > 0.01 && f.alpha < 0.99);
    if ((active || settling) && this.visible) this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  wake() {
    if (this.raf || !this.visible) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  relayout() { this.dirty = true; this.wake(); }

  /* ---------- events ---------- */
  bind() {
    const el = this.el;
    const locate = (e) => {
      const r = el.getBoundingClientRect();
      this.pointer.x = e.clientX - r.left + (this.padPx ?? this.o.pad);
      this.pointer.y = e.clientY - r.top + (this.padPx ?? this.o.pad);
    };
    // The cursor only takes over when it is actually over the word, not the empty part of the heading's box.
    const onMove = (e) => {
      locate(e);
      const over = this.dragging >= 0 || this.glyphAt(this.pointer.x, this.pointer.y) >= 0;
      if (this.pointer.inside && !over) this.auto.next = this.pulse + 0.6;
      this.pointer.inside = over;
      this.wake();
    };
    const onLeave = () => { if (this.dragging >= 0) return; this.pointer.inside = false; this.auto.next = this.pulse + 0.6; this.wake(); };
    const onDown = (e) => {
      locate(e);
      const primary = e.pointerType !== "mouse" || e.button === 0;
      const index = primary ? this.glyphAt(this.pointer.x, this.pointer.y) : -1;
      Object.assign(this.press, { x: this.pointer.x, y: this.pointer.y, time: performance.now(), index });
      if (index >= 0) this.pointer.inside = true;
      if (this.o.draggable && index >= 0) {
        this.dragging = index;
        this.grab.x = this.pointer.x - this.glyphs[index].offset.x;
        this.grab.y = this.pointer.y - this.glyphs[index].offset.y;
        el.setPointerCapture?.(e.pointerId);
        e.preventDefault();
      }
      this.wake();
    };
    const onUp = (e) => {
      if (this.dragging >= 0) {
        this.dragging = -1;
        el.releasePointerCapture?.(e.pointerId);
        this.pointer.inside = this.glyphAt(this.pointer.x, this.pointer.y) >= 0;
      }
      if (e.type === "pointerup" && this.press.index >= 0 && this.o.clickKick && !this.reduced && performance.now() - this.press.time < 450) {
        if (Math.hypot(this.pointer.x - this.press.x, this.pointer.y - this.press.y) < 6) this.kick(this.press.index);
      }
      this.press.index = -1;
      this.wake();
    };
    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerenter", onMove, { passive: true });
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp, { passive: true });
    el.addEventListener("pointercancel", onUp, { passive: true });
    el.addEventListener("pointerleave", onLeave, { passive: true });

    new ResizeObserver(() => this.relayout()).observe(el);
    new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting; if (this.visible) this.relayout(); }).observe(el);
    // Language switches replace the heading text; re-read the layout when that happens.
    new MutationObserver(() => {
      if (!el.contains(this.canvas)) el.appendChild(this.canvas);
      this.relayout();
    }).observe(el, { childList: true, characterData: true, subtree: true });
    document.fonts?.ready.then(() => this.relayout());
  }
}

/** Upgrade every matching heading on the page. */
export function enhanceHeadings(selector, options) {
  if (!document.createElement("canvas").getContext) return [];
  return [...document.querySelectorAll(selector)].map((el) => new TechText(el, options));
}

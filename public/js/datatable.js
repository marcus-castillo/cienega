// Sortable table with drag-to-reorder columns — a vanilla port of the "data-table-08" pattern
// (shadcn/base-ui table + dnd-kit sortable headers): grip handle to drag a column sideways,
// chevron button to sort, rounded bordered shell, muted header row, hover rows.
//
// Columns: { key, label, get(row) -> sortable value, html(row) -> cell HTML, cls?: string | (row) => string }
// Column order and sort are remembered per table id for the session.

const ICON = {
  grip: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/></svg>',
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
};

const escAttr = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function compare(a, b) {
  const an = a == null || a === "", bn = b == null || b === "";
  if (an || bn) return an && bn ? 0 : an ? 1 : -1; // empty values always sink to the bottom
  return typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

export class DataTable {
  /** @param {HTMLTableElement} table */
  constructor(table) {
    this.table = table;
    this.memory = new Map(); // id -> { order: string[], sort: { key, dir } }
    this.spec = null;
  }

  /**
   * @param {{ id: string, columns: any[], rows: any[], limit: number, sort?: { key: string, dir: "asc" | "desc" } }} spec
   * @returns {number} rows after filtering (all of them — the table shows the first `limit`)
   */
  render(spec) {
    this.spec = spec;
    const keys = spec.columns.map((c) => c.key);
    let m = this.memory.get(spec.id);
    if (!m || m.order.length !== keys.length || !m.order.every((k) => keys.includes(k))) {
      m = { order: keys, sort: spec.sort || { key: keys[0], dir: "asc" } };
      this.memory.set(spec.id, m);
    }
    this.state = m;
    const cols = m.order.map((k) => spec.columns.find((c) => c.key === k));
    const sc = cols.find((c) => c.key === m.sort.key);
    let rows = spec.rows;
    if (sc?.get) {
      const sign = m.sort.dir === "asc" ? 1 : -1;
      const keyed = rows.map((r) => [sc.get(r), r]);
      keyed.sort((x, y) => {
        const empty = (v) => v == null || v === "";
        if (empty(x[0]) || empty(y[0])) return compare(x[0], y[0]); // empties last in both directions
        return sign * compare(x[0], y[0]);
      });
      rows = keyed.map((k) => k[1]);
    }

    const head = cols.map((c) => {
      const dir = m.sort.key === c.key ? m.sort.dir : null;
      const aria = dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none";
      const label = escAttr(c.label);
      return `<th data-k="${escAttr(c.key)}" aria-sort="${aria}"${c.get ? "" : ' class="dt-nosort"'}>
        <div class="dt-h"><div class="dt-hl">
          <button type="button" class="dt-grip" aria-label="Drag to reorder ${label}" title="Drag to reorder">${ICON.grip}</button>
          <span class="dt-label">${label}</span></div>
          ${c.get ? `<button type="button" class="dt-sort${dir ? " on" : ""}" aria-label="Sort by ${label}">${dir === "desc" ? ICON.down : ICON.up}</button>` : ""}
        </div></th>`;
    }).join("");
    const body = rows.slice(0, spec.limit).map((r) => `<tr>${cols.map((c) => {
      const cls = typeof c.cls === "function" ? c.cls(r) : c.cls || "";
      return `<td${cls ? ` class="${cls}"` : ""}>${c.html(r)}</td>`;
    }).join("")}</tr>`).join("");
    this.table.classList.add("dt-table");
    this.table.innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body}</tbody>`;
    this.bind();
    return rows.length;
  }

  rerender(focus) {
    this.render(this.spec);
    if (focus) this.table.querySelector(`th[data-k="${CSS.escape(focus.key)}"] .${focus.cls}`)?.focus();
  }

  toggleSort(key) {
    const s = this.state.sort;
    this.state.sort = s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" };
    this.rerender({ key, cls: "dt-sort" });
  }

  move(key, to) {
    const order = this.state.order, from = order.indexOf(key);
    if (from < 0 || to < 0 || to >= order.length || from === to) return;
    order.splice(to, 0, order.splice(from, 1)[0]);
    this.rerender({ key, cls: "dt-grip" });
  }

  bind() {
    const ths = [...this.table.querySelectorAll("thead th")];
    ths.forEach((th) => {
      const key = th.dataset.k;
      th.querySelector(".dt-sort")?.addEventListener("click", () => this.toggleSort(key));
      const grip = th.querySelector(".dt-grip");
      // Keyboard: arrows move the focused column one step.
      grip.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        this.move(key, this.state.order.indexOf(key) + (e.key === "ArrowLeft" ? -1 : 1));
      });
      // Pointer: drag along the header row only; neighbours slide out of the way.
      grip.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        grip.setPointerCapture(e.pointerId);
        const rects = ths.map((h) => h.getBoundingClientRect());
        const from = ths.indexOf(th), w = rects[from].width, x0 = e.clientX;
        let to = from, moved = false;
        th.classList.add("dragging");
        const onMove = (ev) => {
          const dx = ev.clientX - x0;
          if (Math.abs(dx) > 3) moved = true;
          th.style.transform = `translateX(${dx}px)`;
          const cx = rects[from].left + w / 2 + dx;
          to = rects.reduce((best, r, i) => (Math.abs(r.left + r.width / 2 - cx) < Math.abs(rects[best].left + rects[best].width / 2 - cx) ? i : best), from);
          ths.forEach((h, i) => {
            if (i === from) return;
            const shift = from < to && i > from && i <= to ? -w : from > to && i < from && i >= to ? w : 0;
            h.style.transform = shift ? `translateX(${shift}px)` : "";
          });
        };
        const onUp = () => {
          grip.removeEventListener("pointermove", onMove);
          grip.removeEventListener("pointerup", onUp);
          grip.removeEventListener("pointercancel", onUp);
          th.classList.remove("dragging");
          ths.forEach((h) => (h.style.transform = ""));
          if (moved && to !== from) this.move(key, to);
        };
        grip.addEventListener("pointermove", onMove);
        grip.addEventListener("pointerup", onUp);
        grip.addEventListener("pointercancel", onUp);
      });
    });
  }
}

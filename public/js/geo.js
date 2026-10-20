// Geometry helpers. Coordinates are [lon, lat].
const toRad = (d) => (d * Math.PI) / 180;

export function haversine([lon1, lat1], [lon2, lat2]) {
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}

export function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** polygons: [[outerRing, hole, ...], ...] */
export function inPolygons(p, polygons) {
  return polygons.some(([outer, ...holes]) => inRing(p, outer) && !holes.some((h) => inRing(p, h)));
}

function segDist(p, a, b) {
  const k = Math.cos(toRad(p[1]));
  const ax = a[0] * k, ay = a[1], dx = b[0] * k - ax, dy = b[1] - ay, px = p[0] * k, py = p[1];
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1e-18)));
  return haversine(p, [(ax + t * dx) / k, ay + t * dy]);
}

export function distToPolygons(p, polygons) {
  if (inPolygons(p, polygons)) return 0;
  let best = Infinity;
  for (const poly of polygons) for (const ring of poly) for (let i = 0; i < ring.length - 1; i++) best = Math.min(best, segDist(p, ring[i], ring[i + 1]));
  return best;
}

export function lineLength(line) {
  let d = 0;
  for (let i = 1; i < line.length; i++) d += haversine(line[i - 1], line[i]);
  return d;
}

export function pointAlong(line, t) {
  const total = lineLength(line);
  let target = total * Math.max(0, Math.min(1, t));
  for (let i = 1; i < line.length; i++) {
    const seg = haversine(line[i - 1], line[i]);
    if (target <= seg || i === line.length - 1) {
      const f = seg ? target / seg : 0;
      return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * f, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * f];
    }
    target -= seg;
  }
  return line[0];
}

export function bboxOf(polygons) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const poly of polygons) for (const ring of poly) for (const [x, y] of ring) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [x0, y0, x1, y1];
}

/** Privacy: snap a point to the center of a 0.01° (~1 km) grid cell. */
export const CELL = 0.01;
export function toPrivacyCell([lon, lat]) {
  const cx = Math.floor(lon / CELL), cy = Math.floor(lat / CELL);
  return { id: `c${cy}:${cx}`, center: [+((cx + 0.5) * CELL).toFixed(4), +((cy + 0.5) * CELL).toFixed(4)] };
}
export function cellRing(cell) {
  const h = CELL / 2, [x, y] = cell.center;
  return [[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h], [x - h, y - h]];
}

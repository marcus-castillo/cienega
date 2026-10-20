import type { LonLat, Site } from "./types";

const EARTH_RADIUS_M = 6_371_000;
const toRad = (d: number) => (d * Math.PI) / 180;

export function haversineMeters([lon1, lat1]: LonLat, [lon2, lat2]: LonLat): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

/** Ray-casting point-in-polygon test (polygon is a list of [lon, lat]). */
export function pointInPolygon([x, y]: LonLat, polygon: LonLat[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const crosses = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

/** Closest point on segment AB to P, in a local flat projection (fine at neighborhood scale). */
function closestOnSegment(p: LonLat, a: LonLat, b: LonLat): LonLat {
  const k = Math.cos(toRad(p[1]));
  const ax = a[0] * k, ay = a[1], bx = b[0] * k, by = b[1], px = p[0] * k, py = p[1];
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1e-12;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return [(ax + t * dx) / k, ay + t * dy];
}

/** Distance in meters from a point to a polygon (0 if inside). */
export function distanceToPolygonMeters(p: LonLat, polygon: LonLat[]): number {
  if (pointInPolygon(p, polygon)) return 0;
  let best = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    best = Math.min(best, haversineMeters(p, closestOnSegment(p, a, b)));
  }
  return best;
}

export interface NearbySite {
  site: Site;
  distanceMeters: number;
  inside: boolean;
}

/** Sites within `radiusMeters` of a point, nearest first. */
export function findNearbySites(p: LonLat, sites: Site[], radiusMeters = 3000): NearbySite[] {
  return sites
    .map((site) => {
      const distanceMeters = distanceToPolygonMeters(p, site.polygon);
      return { site, distanceMeters, inside: distanceMeters === 0 };
    })
    .filter((s) => s.distanceMeters <= radiusMeters)
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export function formatDistance(meters: number, lang: "en" | "es"): string {
  if (meters === 0) return lang === "en" ? "You are inside this site" : "Usted está dentro de este sitio";
  const miles = meters / 1609.344;
  const km = meters / 1000;
  return lang === "en" ? `${miles.toFixed(1)} mi away` : `a ${km.toFixed(1)} km`;
}

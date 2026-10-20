import type { LonLat } from "./types";

/**
 * Privacy-first location handling. This module runs in the browser.
 *
 * The exact address a resident types (or their GPS fix) never leaves the device.
 * We snap it to the center of a ~1 km grid cell, and only that coarse cell is used
 * for anything that could be logged. Site matching itself happens in the browser
 * against public site outlines, so the server only ever learns which public site
 * IDs to summarize — never where someone lives.
 */

/** 0.01° ≈ 1.1 km north–south and ≈ 0.94 km east–west in Tucson. */
export const CELL_SIZE_DEG = 0.01;

export interface PrivacyCell {
  /** Stable, non-reversible label for the cell, e.g. "c3219:-11097". */
  id: string;
  /** Center of the cell — the only coordinate other code should use. */
  center: LonLat;
  sizeMeters: number;
}

export function toPrivacyCell([lon, lat]: LonLat, cellSize = CELL_SIZE_DEG): PrivacyCell {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) throw new Error("Invalid coordinates");
  const cx = Math.floor(lon / cellSize);
  const cy = Math.floor(lat / cellSize);
  const center: LonLat = [
    Number(((cx + 0.5) * cellSize).toFixed(4)),
    Number(((cy + 0.5) * cellSize).toFixed(4)),
  ];
  return { id: `c${cy}:${cx}`, center, sizeMeters: Math.round(cellSize * 111_000) };
}

/**
 * Builds the exact payload the browser sends to /api/summary.
 * Note what's NOT here: no address, no coordinates, no cell, no user ID.
 */
export function buildSummaryRequest(siteIds: string[], lang: "en" | "es") {
  return { siteIds: [...new Set(siteIds)].sort(), lang };
}

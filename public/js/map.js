// A real map of Tucson drawn from Pima County GIS street centerlines, washes, parks and boundaries,
// with the official ADEQ/EPA cleanup-site polygons on top. Rendered by MapLibre GL; no tile server needed.
import { cellRing } from "./geo.js";
import { prettyStreet } from "./util.js";

const MAJOR = new Set(["MAJOR LOCAL ROAD", "FRONTAGE ROAD", "MAJOR ROAD RAMP"]);
const HIGHWAY = new Set(["INTERSTATE HIGHWAY", "STATE ROUTE", "INTERSTATE RAMP", "STATE ROUTE RAMP"]);

const fc = (features) => ({ type: "FeatureCollection", features });
const line = (coords, props) => ({ type: "Feature", properties: props, geometry: { type: "LineString", coordinates: coords } });
const poly = (rings, props) => ({ type: "Feature", properties: props, geometry: { type: "Polygon", coordinates: rings } });
const pt = (coords, props) => ({ type: "Feature", properties: props, geometry: { type: "Point", coordinates: coords } });

function centroid(rings) {
  const r = rings[0];
  let a = 0, x = 0, y = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
    a += f; x += (r[j][0] + r[i][0]) * f; y += (r[j][1] + r[i][1]) * f;
  }
  return a ? [x / (3 * a), y / (3 * a)] : r[0];
}

// Map label fonts ship as base64 inside data/glyphs.json (static hosts don't all serve .pbf),
// and are handed to MapLibre through a custom "cienega://" protocol.
let glyphPack = null;
export async function loadGlyphs() {
  if (glyphPack) return;
  glyphPack = await (await fetch("data/glyphs.json")).json();
  window.maplibregl.addProtocol("cienega", async (params) => {
    const key = decodeURIComponent(params.url.replace("cienega://glyphs/", "").replace(/\.pbf$/, ""));
    const b64 = glyphPack[key];
    if (!b64) throw new Error("missing glyphs " + key);
    const bin = atob(b64), buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    return { data: buf.buffer };
  });
}

function glyphUrl() {
  return "cienega://glyphs/{fontstack}/{range}.pbf";
}

export function buildSources(D, lang) {
  const b = D.basemap;
  const streets = [];
  for (const s of b.streets) {
    const cls = HIGHWAY.has(s.cat) ? "highway" : MAJOR.has(s.cat) ? "major" : "minor";
    streets.push(line(s.line, { cls, name: prettyStreet(s.name) }));
  }
  const sites = [], siteLabels = [];
  for (const s of D.sites) {
    for (const rings of s.polygons) sites.push(poly(rings, { id: s.id, parent: s.parent ? 1 : 0, dashed: s.id === "dmafb" ? 1 : 0 }));
    const big = s.polygons.reduce((a, p) => (p[0].length > a[0].length ? p : a));
    siteLabels.push(pt(centroid(big), { id: s.id, name: s.name[lang].replace(/ \((Superfund|WQARF|TIAA|PFAS)\)$/, ""), parent: s.parent ? 1 : 0 }));
  }
  const wells = D.wells.rows.map(([lon, lat, group, use, yr, depth, cancelled]) => pt([lon, lat], { use, yr: yr || "", depth: depth || "", cancelled }));
  const usgs = D.usgs.stations.map((s, i) => pt([s.lon, s.lat], { i, name: s.name, id: s.id }));
  const other = D.other.rows.map(([kind, name, lon, lat, detail, url], i) => pt([lon, lat], { i, kind, name }));
  const approx = D.points.filter((p) => p.lonlat).map((p) => pt(p.lonlat, { label: p.label[lang], value: `${p.chemical} ${p.value}` }));
  const juris = b.jurisdictions.map((j) => poly(j.rings, { name: j.label === "SOUTH TUCSON" ? "City of South Tucson" : "City of Tucson" }));
  return {
    streets: fc(streets),
    washes: fc(b.washes.map((w) => line(w.line, { name: w.name ? w.name.replace(/\b\w+/g, (m) => m[0] + m.slice(1).toLowerCase()) : "" }))),
    parks: fc(b.parks.map((p) => poly(p.rings, { name: p.label }))),
    runways: fc(b.runways.map((p) => poly(p.rings, {}))),
    juris: fc(juris),
    sites: fc(sites), siteLabels: fc(siteLabels),
    wells: fc(wells), usgs: fc(usgs), other: fc(other), approx: fc(approx),
    cell: fc([]),
  };
}

export function createMap(container, D, lang, { onSiteClick, interactive = true } = {}) {
  const maplibregl = window.maplibregl;
  maplibregl.setWorkerUrl("vendor/maplibre-gl-csp-worker.js");
  const src = buildSources(D, lang);
  const ink = "#000000", grey = (v) => `rgb(${v},${v},${v})`;
  const style = {
    version: 8,
    glyphs: glyphUrl(),
    sources: Object.fromEntries(Object.entries(src).map(([k, data]) => [k, { type: "geojson", data, tolerance: 0.3, generateId: k === "sites" }])),
    layers: [
      { id: "bg", type: "background", paint: { "background-color": "#ffffff" } },
      { id: "parks", type: "fill", source: "parks", paint: { "fill-color": grey(244) } },
      { id: "runways", type: "fill", source: "runways", paint: { "fill-color": grey(228) } },
      { id: "washes", type: "line", source: "washes", paint: { "line-color": grey(196), "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.6, 15, 2], "line-dasharray": [3, 2] } },
      { id: "streets-minor", type: "line", source: "streets", filter: ["==", ["get", "cls"], "minor"], minzoom: 11.5,
        paint: { "line-color": grey(222), "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.4, 16, 3] } },
      { id: "streets-major", type: "line", source: "streets", filter: ["==", ["get", "cls"], "major"],
        paint: { "line-color": grey(178), "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.5, 13, 1.4, 16, 5] } },
      { id: "streets-hwy", type: "line", source: "streets", filter: ["==", ["get", "cls"], "highway"],
        paint: { "line-color": grey(110), "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1, 13, 2.4, 16, 7] } },
      { id: "juris-line", type: "line", source: "juris", paint: { "line-color": grey(120), "line-width": 1, "line-dasharray": [1, 2.5] } },
      { id: "sites-fill", type: "fill", source: "sites", paint: { "fill-color": ink, "fill-opacity": ["case", ["==", ["get", "parent"], 1], 0.16, 0.08] } },
      { id: "sites-line", type: "line", source: "sites", filter: ["==", ["get", "dashed"], 0],
        paint: { "line-color": ink, "line-width": ["case", ["==", ["get", "parent"], 1], 0.9, 1.5] } },
      { id: "sites-line-dashed", type: "line", source: "sites", filter: ["==", ["get", "dashed"], 1],
        paint: { "line-color": ink, "line-width": 1.5, "line-dasharray": [4, 2] } },
      { id: "wells", type: "circle", source: "wells", minzoom: 12.5, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 13, 1.3, 16, 3], "circle-color": grey(150), "circle-opacity": 0.8 } },
      { id: "other", type: "circle", source: "other", minzoom: 12.5, paint: { "circle-radius": 3.2, "circle-color": "#fff", "circle-stroke-color": grey(70), "circle-stroke-width": 1.2 } },
      { id: "usgs", type: "circle", source: "usgs", minzoom: 12, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 2.4, 15, 4.5], "circle-color": ink, "circle-stroke-color": "#fff", "circle-stroke-width": 1 } },
      { id: "approx", type: "circle", source: "approx", paint: { "circle-radius": 6, "circle-color": "#fff", "circle-stroke-color": ink, "circle-stroke-width": 2 } },
      { id: "site-dots", type: "circle", source: "siteLabels", maxzoom: 12.5, filter: ["==", ["get", "parent"], 0],
        paint: { "circle-radius": 3.5, "circle-color": ink, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } },
      { id: "cell-fill", type: "fill", source: "cell", paint: { "fill-color": ink, "fill-opacity": 0.08 } },
      { id: "cell-line", type: "line", source: "cell", paint: { "line-color": ink, "line-width": 2.2 } },
      { id: "street-labels-major", type: "symbol", source: "streets", filter: ["!=", ["get", "cls"], "minor"], minzoom: 11.5,
        layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": ["NotoSansRegular"], "text-size": ["interpolate", ["linear"], ["zoom"], 12, 10, 16, 13], "symbol-spacing": 320, "text-max-angle": 30 },
        paint: { "text-color": grey(85), "text-halo-color": "#fff", "text-halo-width": 1.6 } },
      { id: "street-labels-minor", type: "symbol", source: "streets", filter: ["==", ["get", "cls"], "minor"], minzoom: 15,
        layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": ["NotoSansRegular"], "text-size": 11, "symbol-spacing": 260 },
        paint: { "text-color": grey(120), "text-halo-color": "#fff", "text-halo-width": 1.4 } },
      { id: "wash-labels", type: "symbol", source: "washes", minzoom: 12.5,
        layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": ["NotoSansItalic"], "text-size": 11, "symbol-spacing": 400 },
        paint: { "text-color": grey(130), "text-halo-color": "#fff", "text-halo-width": 1.4 } },
      { id: "site-labels", type: "symbol", source: "siteLabels", filter: ["==", ["get", "parent"], 0],
        layout: { "text-field": ["get", "name"], "text-font": ["NotoSansMedium"], "text-size": ["interpolate", ["linear"], ["zoom"], 10, 10.5, 14, 13], "text-max-width": 9, "text-padding": 4,
          "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": 0.7, "text-justify": "auto" },
        paint: { "text-color": ink, "text-halo-color": "#fff", "text-halo-width": 2 } },
      { id: "site-labels-sub", type: "symbol", source: "siteLabels", filter: ["==", ["get", "parent"], 1], minzoom: 12.5,
        layout: { "text-field": ["get", "name"], "text-font": ["NotoSansRegular"], "text-size": 11, "text-max-width": 8 },
        paint: { "text-color": ink, "text-halo-color": "#fff", "text-halo-width": 2 } },
    ],
  };

  const map = new maplibregl.Map({
    container, style, center: [-110.94, 32.19], zoom: 10.6, minZoom: 9, maxZoom: 17.5,
    maxBounds: [[-111.3, 31.9], [-110.55, 32.5]], attributionControl: false, interactive, dragRotate: false, pitchWithRotate: false,
  });
  if (interactive) {
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.scrollZoom.setWheelZoomRate(1 / 300);
  }
  map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: "Pima County GIS · City of Tucson · ADEQ · EPA · ADWR · USGS" }));

  const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, maxWidth: "280px", className: "cn-popup" });
  const hover = (layer, html) => {
    map.on("mousemove", layer, (e) => { map.getCanvas().style.cursor = "pointer"; popup.setLngLat(e.lngLat).setHTML(html(e.features[0])).addTo(map); });
    map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; popup.remove(); });
  };
  const api = {
    map,
    ready: new Promise((res) => map.on("load", res)),
    setCell(cell) {
      const apply = () => map.getSource("cell")?.setData(fc(cell ? [poly([cellRing(cell)], {})] : []));
      map.getSource("cell") ? apply() : map.once("load", apply);
    },
    flyTo(lonlat, zoom = 13.6) { map.flyTo({ center: lonlat, zoom, duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900 }); },
    fit(bbox, padding = 40) { map.fitBounds([[bbox[0], bbox[1]], [bbox[2], bbox[3]]], { padding, duration: 700, maxZoom: 15 }); },
    select(ids) {
      if (!map.getSource("sites")) { map.once("load", () => api.select(ids)); return; }
      const sel = ["in", ["get", "id"], ["literal", ids]];
      map.setPaintProperty("sites-fill", "fill-opacity", ["case", sel, 0.2, ["==", ["get", "parent"], 1], 0.13, 0.05]);
      map.setPaintProperty("sites-line", "line-width", ["case", sel, 2.4, ["==", ["get", "parent"], 1], 0.9, 1.3]);
    },
    setLang(l) {
      const s2 = buildSources(D, l);
      map.getSource("siteLabels")?.setData(s2.siteLabels);
      map.getSource("approx")?.setData(s2.approx);
    },
    resize() { map.resize(); },
    overview() { map.jumpTo({ center: [-110.925, 32.18], zoom: 10.55 }); },
    hover,
  };
  map.on("load", () => {
    if (onSiteClick) map.on("click", "sites-fill", (e) => onSiteClick(e.features[0].properties.id));
    map.on("mouseenter", "sites-fill", () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", "sites-fill", () => (map.getCanvas().style.cursor = ""));
  });
  return api;
}

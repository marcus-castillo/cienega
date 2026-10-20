"""Tiny ArcGIS REST downloader: pages through a layer's /query endpoint and writes one GeoJSON file."""
import json, sys, time, urllib.parse, urllib.request

BBOX = "-111.10,32.05,-110.76,32.34"  # greater Tucson


def fetch_layer(url, out_path, out_fields="*", where="1=1", bbox=BBOX, precision=5, page=1000, offset_tol=None):
    feats, off = [], 0
    while True:
        q = dict(where=where, outFields=out_fields, outSR=4326, geometryPrecision=precision,
                 resultOffset=off, resultRecordCount=page, f="geojson")
        if bbox:
            q.update(geometry=bbox, geometryType="esriGeometryEnvelope", inSR=4326, spatialRel="esriSpatialRelIntersects")
        if offset_tol:
            q["maxAllowableOffset"] = offset_tol
        full = url.rstrip("/") + "/query?" + urllib.parse.urlencode(q)
        for attempt in range(4):
            try:
                req = urllib.request.Request(full, headers={"User-Agent": "Cienega/1.0 (open-source civic app)"})
                d = json.load(urllib.request.urlopen(req, timeout=180))
                break
            except Exception as e:  # noqa: BLE001
                if attempt == 3:
                    raise
                time.sleep(2 + attempt * 3)
        batch = d.get("features", [])
        feats += batch
        if len(batch) < page and not d.get("exceededTransferLimit") and not d.get("properties", {}).get("exceededTransferLimit"):
            break
        if not batch:
            break
        off += len(batch)
    json.dump({"type": "FeatureCollection", "source": url, "features": feats}, open(out_path, "w"))
    return len(feats)


if __name__ == "__main__":
    print(fetch_layer(sys.argv[1], sys.argv[2]))

"""
Normalize the raw public datasets in data/raw/ into compact JSON for the app (data/generated/).

Run the download step first (scripts/data/fetch_all.sh), then:
    python3 scripts/data/build_data.py

Every output keeps a `sources` block so each number in the app traces back to a public dataset.
"""
import collections, csv, datetime as dt, glob, json, math, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, "data", "raw")
OUT = os.path.join(ROOT, "data", "generated")
os.makedirs(OUT, exist_ok=True)
BBOX = (-111.10, 32.05, -110.76, 32.34)
Q = 1e5  # coordinate quantization: 1e-5 degrees ≈ 1.1 m


def load(name):
    with open(os.path.join(RAW, name)) as f:
        return json.load(f)


def save(name, obj):
    path = os.path.join(OUT, name)
    with open(path, "w") as f:
        json.dump(obj, f, separators=(",", ":"), ensure_ascii=False)
    print(f"  wrote {name}: {os.path.getsize(path)/1e6:.2f} MB")


def in_bbox(lon, lat, pad=0.0):
    return BBOX[0] - pad <= lon <= BBOX[2] + pad and BBOX[1] - pad <= lat <= BBOX[3] + pad


# ---------- geometry helpers ----------
def rdp(pts, eps):
    """Ramer–Douglas–Peucker simplification on [lon, lat] lists."""
    if len(pts) < 3:
        return pts
    (x1, y1), (x2, y2) = pts[0], pts[-1]
    dx, dy = x2 - x1, y2 - y1
    norm = math.hypot(dx, dy) or 1e-12
    dmax, idx = 0, 0
    for i in range(1, len(pts) - 1):
        x0, y0 = pts[i]
        d = abs(dy * x0 - dx * y0 + x2 * y1 - y2 * x1) / norm
        if d > dmax:
            dmax, idx = d, i
    if dmax > eps:
        return rdp(pts[: idx + 1], eps)[:-1] + rdp(pts[idx:], eps)
    return [pts[0], pts[-1]]


def rdp_ring(ring, eps):
    """RDP for closed rings: split at the vertex farthest from the start so the
    degenerate first==last chord doesn't collapse the polygon."""
    if len(ring) < 5:
        return ring
    x0, y0 = ring[0]
    far = max(range(len(ring)), key=lambda i: (ring[i][0] - x0) ** 2 + (ring[i][1] - y0) ** 2)
    a = rdp(ring[: far + 1], eps)
    b = rdp(ring[far:], eps)
    out = a[:-1] + b
    return out if len(out) >= 4 else ring


def enc(pts):
    """Delta-encode a line as integers: [x0, y0, dx1, dy1, ...] at 1e-5 degrees."""
    out, px, py = [], 0, 0
    for lon, lat in pts:
        x, y = round(lon * Q), round(lat * Q)
        out += [x - px, y - py]
        px, py = x, y
    return out


def lines_of(geom):
    t = geom["type"]
    if t == "LineString":
        return [geom["coordinates"]]
    if t == "MultiLineString":
        return geom["coordinates"]
    if t == "Polygon":
        return geom["coordinates"]
    if t == "MultiPolygon":
        return [ring for poly in geom["coordinates"] for ring in poly]
    return []


def polys_of(geom):
    if geom["type"] == "Polygon":
        return [geom["coordinates"]]
    if geom["type"] == "MultiPolygon":
        return geom["coordinates"]
    return []


def round_poly(poly, eps):
    return [[[round(x, 5), round(y, 5)] for x, y in rdp_ring(ring, eps)] for ring in poly]


PROVIDER_PWSID = {
    "FLOWING WELLS ID": "AZ0410051", "METRO HUB": "AZ0410060", "METRO MAIN": "AZ0410076", "U of A": "AZ0420423",
    "DMAFB WATER SYSTEM": "AZ0420549", "VOYAGER WATER COMPANY": "AZ0410035", "RAY WATER COMPANY": "AZ0410095",
    "RED ROCK UTILITIES LLC": "AZ0411160", "TOWN OF MARANA": "AZ0410150", "ARIZONA STATE PRISON": "AZ0420557",
}
TUCSON_WATER_PWSID = "AZ0410112"

# ---------- 1. basemap (Pima County GIS) ----------
def build_basemap():
    print("basemap")
    names, name_idx = [], {}
    streets = []
    cls_map = {}
    for path in sorted(glob.glob(os.path.join(RAW, "streets", "p*.json"))):
        for f in json.load(open(path))["features"]:
            p, g = f["properties"], f.get("geometry")
            if not g:
                continue
            label = " ".join(x for x in [p.get("PRE_DIR"), p.get("STR_NAME"), p.get("STR_TYPE"), p.get("SUF_DIR")] if x).strip()
            label = re.sub(r"\s+", " ", label).upper()
            if label not in name_idx:
                name_idx[label] = len(names)
                names.append(label)
            cat = (p.get("ROADCAT_DS") or "").upper()
            cls_map[cat] = cls_map.get(cat, 0) + 1
            rng = [int(p.get(k) or 0) for k in ("L_ADD_FROM", "L_ADD_TO", "R_ADD_FROM", "R_ADD_TO")]
            for line in lines_of(g):
                streets.append([name_idx[label], cat, rng, enc(rdp(line, 0.00002))])
    cats = sorted(cls_map, key=lambda c: -cls_map[c])
    cat_idx = {c: i for i, c in enumerate(cats)}
    for s in streets:
        s[1] = cat_idx[s[1]]
    print("   road categories:", cls_map)

    def simple_lines(name, eps, prop=None):
        out = []
        for f in load(name)["features"]:
            if not f.get("geometry"):
                continue
            for line in lines_of(f["geometry"]):
                out.append([(f["properties"].get(prop) or "") if prop else "", enc(rdp(line, eps))])
        return out

    def simple_polys(name, eps, prop=None, keep=None):
        out = []
        for f in load(name)["features"]:
            if not f.get("geometry"):
                continue
            label = (f["properties"].get(prop) or "") if prop else ""
            if keep and not keep(f["properties"]):
                continue
            for poly in polys_of(f["geometry"]):
                out.append([label, [enc(rdp_ring(r, eps)) for r in poly]])
        return out

    juris = simple_polys("jurisdictions.json", 0.00008, "NAME", keep=lambda p: p["NAME"] in ("TUCSON", "SOUTH TUCSON"))
    basemap = {
        "q": Q,
        "tucsonWaterPwsid": TUCSON_WATER_PWSID,
        "names": names,
        "roadCats": cats,
        "streets": streets,
        "washes": simple_lines("washes.json", 0.00005, "WASH_NAME"),
        "parks": simple_polys("parks.json", 0.00004, "NAME"),
        "runways": simple_polys("runways.json", 0.00002),
        "jurisdictions": juris,
        "tucsonWater": simple_polys("tucson_water_area.json", 0.0001),
        # Other water providers' service areas, joined to their EPA SDWIS system IDs where the match is unambiguous.
        "providers": [[name, PROVIDER_PWSID.get(name), rings] for name, rings in simple_polys("providers.json", 0.0001, "WATERCO")],
        "sources": [
            {"name": "Pima County GIS — Street Network", "url": "https://gisdata.pima.gov/arcgis1/rest/services/GISOpenData/Transportation/MapServer/11"},
            {"name": "Pima County GIS — Wash Network (Major)", "url": "https://gisdata.pima.gov/arcgis1/rest/services/GISOpenData/FloodControl/MapServer/4"},
            {"name": "Pima County GIS — Parks and Recreational Areas", "url": "https://gisdata.pima.gov/arcgis1/rest/services/GISOpenData/Community2/MapServer/11"},
            {"name": "Pima County GIS — Airport Runways", "url": "https://gisdata.pima.gov/arcgis1/rest/services/GISOpenData/Transportation/MapServer/14"},
            {"name": "Pima County GIS — Jurisdictional Boundaries", "url": "https://gisdata.pima.gov/arcgis1/rest/services/GISOpenData/Boundaries/MapServer/11"},
            {"name": "Pima County GIS — Water Provider Service Areas (except Tucson Water)", "url": "https://gisdata.pima.gov/arcgis1/rest/services/GISOpenData/Environmental/MapServer/5"},
            {"name": "City of Tucson — Tucson Water Obligated Service Area", "url": "https://services3.arcgis.com/9coHY2fvuFjG9HQX/arcgis/rest/services/TW_OBLIGATEDSERVICEAREA/FeatureServer/0"},
        ],
    }
    print(f"   {len(streets)} street segments, {len(names)} street names")
    save("basemap.json", basemap)
    return len(streets)


# ---------- 2. cleanup site boundaries (ADEQ + EPA) ----------
def build_site_shapes():
    print("site shapes")
    shapes = {}
    for f in load("adeq_sites.json")["features"]:
        p = f["properties"]
        shapes[p["NAME"].strip()] = {
            "name": re.sub(r"\s+", " ", p["NAME"]).strip(), "type": p["TYPE"], "url": p.get("URL"), "areaKm2": p.get("AREA_KM"),
            "listed": dt.datetime.fromtimestamp(p["DATELISTED"] / 1000, dt.timezone.utc).strftime("%Y-%m-%d") if p.get("DATELISTED") else None,
            "polys": [round_poly(poly, 0.00002) for poly in polys_of(f["geometry"])] if f.get("geometry") else [],
            "source": "ADEQ Superfund/WQARF site boundaries (SUPERFUND_AGOL)",
        }
    for f in load("superfund_az.json")["features"]:
        p = f["properties"]
        if p["EPA_ID"] == "AZD980737530":
            shapes["TIAA (EPA NPL boundary)"] = {
                "name": "TUCSON INTERNATIONAL AIRPORT AREA", "type": "EPA NPL", "url": p["URL_ALIAS_TXT"],
                "areaMi2": p["GIS_AREA"], "polys": [round_poly(poly, 0.00002) for poly in polys_of(f["geometry"])],
                "source": "EPA National NPL Superfund Site Boundaries",
            }
    save("site_shapes.json", {"shapes": shapes, "sources": [
        {"name": "ADEQ — Superfund & WQARF site boundaries", "url": "https://services.arcgis.com/SzoH1oFM2apCSkx3/arcgis/rest/services/SUPERFUND_AGOL/FeatureServer/1"},
        {"name": "EPA — National NPL Superfund Site Boundaries", "url": "https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0"},
    ]})
    print("  ", sorted(shapes))
    return len(shapes)


# ---------- 3. UCMR drinking-water monitoring (EPA) ----------
def build_ucmr():
    print("ucmr")
    systems, sys_idx, conts, cont_idx, facs, fac_idx, rows = [], {}, [], {}, [], {}, []
    totals = {}
    for z in (3, 4, 5):
        zips = collections.defaultdict(set)
        with open(os.path.join(RAW, f"UCMR{z}_ZIPCodes.txt"), encoding="latin-1") as f:
            for r in csv.DictReader(f, delimiter="\t"):
                zips[r["PWSID"]].add(r["ZIPCODE"])
        n = 0
        with open(os.path.join(RAW, f"UCMR{z}_All_Tribes_AK_LA.txt"), encoding="latin-1") as f:
            for r in csv.DictReader(f, delimiter="\t"):
                if r["State"] != "AZ":
                    continue
                z857 = any(zz.startswith("857") for zz in zips.get(r["PWSID"], ()))
                if not (z857 or "TUCSON" in r["PWSName"].upper()):
                    continue
                key = r["PWSID"]
                if key not in sys_idx:
                    sys_idx[key] = len(systems)
                    systems.append([key, r["PWSName"].strip().title().replace("Dwid", "DWID").replace("Of ", "of "), r["Size"]])
                c = r["Contaminant"].strip()
                if c not in cont_idx:
                    cont_idx[c] = len(conts)
                    conts.append([c, r["Units"].replace("�", "µ").replace("�", "µ").replace("\xb5", "µ")])
                fk = (key, r["FacilityName"].strip())
                if fk not in fac_idx:
                    fac_idx[fk] = len(facs)
                    facs.append([sys_idx[key], r["FacilityName"].strip(), r["FacilityWaterType"]])
                m, d, y = r["CollectionDate"].split("/")
                date = int(f"{y}{int(m):02d}{int(d):02d}")
                val = float(r["AnalyticalResultValue"]) if r["AnalyticalResultsSign"] == "=" and r["AnalyticalResultValue"] else None
                mrl = float(r["MRL"]) if r["MRL"] else None
                rows.append([z, sys_idx[key], fac_idx[fk], cont_idx[c], date, val, mrl])
                n += 1
        totals[f"UCMR{z}"] = n
    print("  ", totals, len(systems), "systems")
    save("ucmr.json", {
        "columns": ["round", "system", "facility", "contaminant", "date", "value(null=not detected)", "mrl"],
        "systems": systems, "facilities": facs, "contaminants": conts, "rows": rows, "totals": totals,
        "sources": [{"name": "EPA Unregulated Contaminant Monitoring Rule (UCMR 3, 4, 5) occurrence data", "url": "https://www.epa.gov/dwucmr/occurrence-data-unregulated-contaminant-monitoring-rule"}],
    })
    return len(rows)


# ---------- 4. SDWIS drinking-water systems, violations, lead & copper (EPA) ----------
CONTAMINANT_NAMES = {
    "7000": "Public notice", "5000": "Lead and Copper Rule", "8000": "Revised Total Coliform Rule", "3100": "Total coliform",
    "3014": "E. coli", "0999": "Chlorine (disinfectant residual)", "1040": "Nitrate", "1041": "Nitrite", "1038": "Nitrate-nitrite",
    "7500": "Consumer Confidence Report", "2456": "Haloacetic acids (HAA5)", "2950": "Total trihalomethanes (TTHM)",
    "1005": "Arsenic", "1025": "Fluoride", "1020": "Chromium", "1015": "Cadmium", "1035": "Mercury", "1010": "Barium",
    "1045": "Selenium", "1074": "Antimony", "1075": "Beryllium", "1085": "Thallium", "1024": "Cyanide",
    "4000": "Gross alpha", "4006": "Combined uranium", "4010": "Combined radium", "4100": "Gross beta",
    "2984": "Trichloroethylene (TCE)", "2987": "Tetrachloroethylene (PCE)", "2976": "Vinyl chloride", "2990": "Benzene",
    "2380": "cis-1,2-Dichloroethylene", "2979": "trans-1,2-Dichloroethylene", "2981": "1,1,1-Trichloroethane",
    "2977": "1,1-Dichloroethylene", "2980": "1,2-Dichloroethane", "2378": "1,2,4-Trichlorobenzene", "2955": "Xylenes (total)",
    "2964": "Dichloromethane", "2968": "o-Dichlorobenzene", "2969": "p-Dichlorobenzene", "2982": "Carbon tetrachloride",
    "2983": "1,2-Dichloropropane", "2985": "1,1,2-Trichloroethane", "2989": "Chlorobenzene", "2991": "Toluene",
    "2992": "Ethylbenzene", "2996": "Styrene", "2039": "Di(2-ethylhexyl) phthalate",
}
VIOLATION_CATEGORIES = {"MCL": "Exceeded a health limit (MCL)", "TT": "Treatment technique", "MR": "Monitoring & reporting",
                        "MON": "Monitoring", "RPT": "Reporting", "Other": "Other (e.g. public notice)", "MRDL": "Disinfectant level"}


def build_sdwis():
    print("sdwis")
    geo = load("sdwis_geo.json")
    pima = {r["pwsid"] for r in geo}
    ws = {r["pwsid"]: r for r in load("ws_az04.json") if r["pwsid"] in pima}
    systems = {pid: [(r["pws_name"] or pid).title(), r["pws_type_code"], r["population_served_count"], r["pws_activity_code"], r["primary_source_code"], r.get("service_connections_count")]
               for pid, r in ws.items()}
    viol = [v for v in load("viol_AZ0410.json") + load("viol_AZ0420.json") if v["pwsid"] in pima]
    vrows = []
    for v in viol:
        b = (v.get("compl_per_begin_date") or "")[:10]
        vrows.append([v["pwsid"], v["contaminant_code"], v["violation_category_code"], 1 if v.get("is_health_based_ind") == "Y" else 0,
                      b, (v.get("rtc_date") or "")[:10] or None, v.get("viol_measure"), v.get("unit_of_measure")])
    lcr = [r for r in load("lcr_AZ0410.json") + load("lcr_AZ0420.json") if r["pwsid"] in pima]
    lrows = [[r["pwsid"], r["contaminant_code"], r["sample_measure"], r["unit_of_measure"]] for r in lcr]
    print(f"   {len(systems)} systems, {len(vrows)} violations, {len(lrows)} lead/copper results")
    save("sdwis.json", {
        "systemColumns": ["name", "type", "population", "activity", "source", "connections"],
        "systems": systems,
        "violationColumns": ["pwsid", "contaminant", "category", "healthBased", "periodBegin", "returnedToCompliance", "measure", "unit"],
        "violations": vrows, "contaminantNames": CONTAMINANT_NAMES, "categories": VIOLATION_CATEGORIES,
        "lcrColumns": ["pwsid", "code(PB90=lead 90th pct, CU90=copper 90th pct)", "value", "unit"], "lcr": lrows,
        "sources": [
            {"name": "EPA SDWIS via Envirofacts — WATER_SYSTEM, GEOGRAPHIC_AREA", "url": "https://data.epa.gov/efservice/SDWIS.GEOGRAPHIC_AREA/primacy_agency_code/equals/AZ/county_served/equals/Pima/JSON"},
            {"name": "EPA SDWIS via Envirofacts — VIOLATION", "url": "https://data.epa.gov/efservice/SDWIS.VIOLATION/pwsid/beginsWith/AZ0410/JSON"},
            {"name": "EPA SDWIS via Envirofacts — LCR_SAMPLE_RESULT", "url": "https://data.epa.gov/efservice/SDWIS.LCR_SAMPLE_RESULT/pwsid/beginsWith/AZ0410/JSON"},
        ],
    })
    return len(systems) + len(vrows) + len(lrows)


# ---------- 5. USGS groundwater samples ----------
CHEM_ALIASES = {
    "Trichloroethylene": "TCE", "Tetrachloroethylene": "PCE", "1,4-Dioxane": "1,4-Dioxane", "Arsenic": "Arsenic",
    "Nitrate": "Nitrate", "Chromium": "Chromium", "Chromium(VI)": "Chromium (VI)", "Fluoride": "Fluoride", "Uranium": "Uranium",
    "Perfluorooctanesulfonate": "PFOS", "Perfluorooctanesulfonate (PFOS)": "PFOS", "Perfluorooctanoate (anionic form)": "PFOA", "PFOA ion": "PFOA",
}


def build_usgs():
    print("usgs")
    stations, st_idx, rows, seen = [], {}, [], set()
    for path in sorted(glob.glob(os.path.join(RAW, "usgs", "*.csv"))):
        with open(path, newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                if r.get("Activity_MediaSubdivision") not in ("Groundwater", "") and r.get("Location_Type") != "Well":
                    continue
                try:
                    lat, lon = float(r["Location_Latitude"]), float(r["Location_Longitude"])
                except (TypeError, ValueError):
                    continue
                chem = CHEM_ALIASES.get(r["Result_Characteristic"])
                if not chem:
                    continue
                sid = r["Location_Identifier"]
                if sid not in st_idx:
                    st_idx[sid] = len(stations)
                    stations.append([sid, r["Location_Name"], round(lon, 5), round(lat, 5), r["Location_Type"]])
                nd = (r.get("Result_ResultDetectionCondition") or "").lower()
                try:
                    val = None if "not detected" in nd or "below" in nd else float(r["Result_Measure"])
                except (TypeError, ValueError):
                    val = None
                unit = r.get("Result_MeasureUnit") or r.get("DetectionLimit_MeasureUnitA") or ""
                if unit == "mg/L" and chem in ("TCE", "PCE", "1,4-Dioxane", "Arsenic", "Chromium", "Chromium (VI)", "Uranium") and val is not None:
                    val, unit = val * 1000, "ug/L"
                if unit == "mg/L as N":
                    unit = "mg/L"
                key = (sid, chem, r["Activity_StartDate"], val)
                if key in seen:
                    continue
                seen.add(key)
                dl = r.get("DetectionLimit_MeasureA")
                rows.append([st_idx[sid], chem, int(r["Activity_StartDate"].replace("-", "")), val, unit.replace("ug/L", "µg/L"), float(dl) if dl else None])
    # Water Quality Portal (ADEQ, Tucson Water, USGS legacy) — merged when fetch_all.py wqp has been run.
    wqp_st, wqp_res = os.path.join(RAW, "wqp_stations.csv"), os.path.join(RAW, "wqp_results.csv")
    if os.path.exists(wqp_st) and os.path.exists(wqp_res):
        loc = {}
        with open(wqp_st, newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                try:
                    loc[r["MonitoringLocationIdentifier"]] = (r["MonitoringLocationName"], float(r["LongitudeMeasure"]), float(r["LatitudeMeasure"]), r["MonitoringLocationTypeName"])
                except (KeyError, ValueError):
                    pass
        wq_alias = {"Trichloroethene (TCE)": "TCE", "Trichloroethylene": "TCE", "Tetrachloroethene": "PCE", "Tetrachloroethylene": "PCE", "1,4-Dioxane": "1,4-Dioxane",
                    "Perfluorooctanoic acid": "PFOA", "Perfluorooctanesulfonate": "PFOS", "Perfluorooctane sulfonic acid": "PFOS", "Chromium": "Chromium",
                    "Chromium(VI)": "Chromium (VI)", "Arsenic": "Arsenic", "Nitrate": "Nitrate"}
        with open(wqp_res, newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                sid, chem = r.get("MonitoringLocationIdentifier"), wq_alias.get(r.get("CharacteristicName", ""))
                if not chem or sid not in loc or not in_bbox(loc[sid][1], loc[sid][2]):
                    continue
                if sid not in st_idx:
                    st_idx[sid] = len(stations)
                    stations.append([sid, loc[sid][0], round(loc[sid][1], 5), round(loc[sid][2], 5), loc[sid][3]])
                try:
                    val = None if "not detected" in (r.get("ResultDetectionConditionText") or "").lower() else float(r["ResultMeasureValue"])
                except (TypeError, ValueError):
                    val = None
                unit = (r.get("ResultMeasure/MeasureUnitCode") or "").replace("ug/l", "µg/L").replace("ug/L", "µg/L").replace("mg/l", "mg/L").replace("ng/l", "ng/L")
                d = (r.get("ActivityStartDate") or "").replace("-", "")
                if not d.isdigit():
                    continue
                key = (sid, chem, d, val)
                if key in seen:
                    continue
                seen.add(key)
                rows.append([st_idx[sid], chem, int(d), val, unit, None])
    print(f"   {len(stations)} wells, {len(rows)} results")
    save("usgs.json", {"stationColumns": ["id", "name", "lon", "lat", "type"], "stations": stations,
                       "columns": ["station", "chemical", "date", "value(null=not detected)", "unit", "detectionLimit"], "rows": rows,
                       "sources": [{"name": "USGS Samples Data API (water-quality results)", "url": "https://api.waterdata.usgs.gov/samples-data/docs"}]})
    return len(rows)


# ---------- 6. ADWR registered wells ----------
def build_wells():
    print("wells")
    rows = []
    types = collections.Counter()
    for f in load("adwr_wells.json")["features"]:
        g, p = f.get("geometry"), f["properties"]
        if not g:
            continue
        lon, lat = g["coordinates"]
        yr = dt.datetime.fromtimestamp(p["INSTALLED"] / 1000, dt.timezone.utc).year if p.get("INSTALLED") else None
        use = (p.get("WATER_USE") or "UNKNOWN").title()
        types[use] += 1
        rows.append([round(lon, 4), round(lat, 4), p.get("WELL_TYPE_GROUP") or "", use, yr, p.get("WELL_DEPTH") or None, 1 if p.get("WELL_CANCELLED") == "Y" else 0])
    print(f"   {len(rows)} wells", types.most_common(6))
    save("wells.json", {"columns": ["lon", "lat", "group", "use", "installed", "depthFt", "cancelled"], "rows": rows,
                        "note": "Owner names and street addresses are deliberately excluded. Coordinates are rounded to ~10 m (ADWR locates most wells to a 10-acre quarter section).",
                        "sources": [{"name": "Arizona Department of Water Resources — Well Registry (Wells 55)", "url": "https://services.arcgis.com/C34zQ7veRS0V1t04/arcgis/rest/services/Well_Registry_2024/FeatureServer/0"}]})
    return len(rows)


# ---------- 7. other environmental sites ----------
def build_other():
    print("other sites")
    out = []

    def add(kind, name, lon, lat, detail, url):
        if lon is None or lat is None:
            return
        if lon > 0:
            lon = -lon
        if in_bbox(lon, lat, 0.05):
            out.append([kind, name.strip().title() if name.isupper() else name.strip(), round(lon, 5), round(lat, 5), detail, url])

    for f in load("adeq_ust.json")["features"]:
        p = f["properties"]
        add("Leaking underground storage tank", p["Site"], p.get("Longitude"), p.get("Latitude"), f"Media affected: {p.get('Media_Affe') or 'n/a'}; last activity: {p.get('Last_Activ') or 'n/a'}", "https://azdeq.gov/USTProgram")
    for f in load("adeq_vrp.json")["features"]:
        p = f["properties"]
        add("Voluntary Remediation Program", p["SITE_NAME"], p.get("LONGITUDE"), p.get("LATITUDE"), f"Status: {p.get('SITE_STATUS')}; contaminants: {p.get('COCS') or 'n/a'}; media: {p.get('MEDIA') or 'n/a'}", "https://azdeq.gov/VRP")
    for f in load("adeq_deur.json")["features"]:
        p = f["properties"]
        add("Land-use restriction (DEUR/VEMUR)", p["SITE_NAME"], p.get("LONGITUDE"), p.get("LATITUDE"), f"{p.get('USE_RESTRICTION')}; {p.get('LND_USE_RESTRICTION') or ''}".strip("; "), p.get("REM_DOCUMENT_LINK") or "https://azdeq.gov")
    for f in load("adeq_brownfields.json")["features"]:
        p = f["properties"]
        g = f.get("geometry")
        if g:
            ring = polys_of(g)[0][0]
            lon = sum(x for x, _ in ring) / len(ring)
            lat = sum(y for _, y in ring) / len(ring)
            add("Brownfield", p["SITE_NAME"], lon, lat, p.get("CONTAMINATION_TYPE") or "", "https://azdeq.gov/brownfields")
    for r in load("tri_fac.json"):
        lat, lon = r.get("pref_latitude"), r.get("pref_longitude")
        add("Toxics Release Inventory facility", r["facility_name"], lon, lat, f"{r.get('street_address') or ''}, {r.get('city_name') or ''} · {'closed' if r.get('fac_closed_ind') == '1' else 'open'}",
            f"https://enviro.epa.gov/facts/tri/ef-facilities/#/Facility/{r['tri_facility_id']}")
    kinds = collections.Counter(o[0] for o in out)
    print("  ", kinds)
    save("other_sites.json", {"columns": ["kind", "name", "lon", "lat", "detail", "url"], "rows": out, "sources": [
        {"name": "ADEQ — Active Underground Storage Tanks / LUST", "url": "https://services.arcgis.com/SzoH1oFM2apCSkx3/arcgis/rest/services/UST_AGOL/FeatureServer/0"},
        {"name": "ADEQ — Voluntary Remediation Program", "url": "https://services.arcgis.com/SzoH1oFM2apCSkx3/arcgis/rest/services/VOLUNTARY_REMEDIATION_AGOL/FeatureServer/0"},
        {"name": "ADEQ — DEUR/VEMUR land-use restrictions", "url": "https://services.arcgis.com/SzoH1oFM2apCSkx3/arcgis/rest/services/DEUR_VEMUR_AGOL/FeatureServer/2"},
        {"name": "ADEQ — Brownfields", "url": "https://services.arcgis.com/SzoH1oFM2apCSkx3/arcgis/rest/services/BROWNFIELDS_AGOL/FeatureServer/8"},
        {"name": "EPA Toxics Release Inventory (TRI) facilities, Pima County", "url": "https://data.epa.gov/efservice/TRI.TRI_FACILITY/state_abbr/equals/AZ/county_name/equals/PIMA/JSON"},
    ]})
    return len(out)


# ---------- 8. document corpus (EPA/ADEQ/ADHS reports) ----------
DOCS = [
    ("epa-tiaa-irod-2023", "09_100032393.pdf", "Interim Record of Decision Amendment, TIAA Superfund Site, Area A North of Los Reales Road (March 2023)", "U.S. EPA Region 9", "https://semspub.epa.gov/work/09/100032393.pdf"),
    ("epa-tiaa-fyr2", "100010552.pdf", "Second Five-Year Review Report, Tucson International Airport Area Superfund Site", "U.S. EPA Region 9", "https://semspub.epa.gov/work/09/100010552.pdf"),
    ("epa-tiaa-fyr1", "HQ_181023.pdf", "First Five-Year Review Report, Tucson International Airport Area Superfund Site", "U.S. EPA Region 9", "https://semspub.epa.gov/work/HQ/181023.pdf"),
    ("epa-tiaa-rod-1997", "HQ_188424.pdf", "Record of Decision, TIAA Superfund Site, OU 02 (Sept. 30, 1997)", "U.S. EPA", "https://semspub.epa.gov/work/HQ/188424.pdf"),
    ("epa-tiaa-reuse-2016", "1164550.pdf", "Reuse and the Benefit to Community: Tucson International Airport Area Superfund Site (July 2016)", "U.S. EPA", "https://semspub.epa.gov/work/09/1164550.pdf"),
    ("epa-tiaa-pfas-ar-2024", "09_100038938.pdf", "TIAA Superfund Site — PFAS Administrative Order on Consent, Administrative Record Index (Nov. 2024)", "U.S. EPA Region 9", "https://semspub.epa.gov/work/09/100038938.pdf"),
    ("epa-tiaa-protectiveness", "09_100034820.pdf", "EPA protectiveness determination on the draft final five-year review, TIAA", "U.S. EPA Region 9", "https://semspub.epa.gov/work/09/100034820.pdf"),
    ("epa-tiaa-qa-2016", "2379941.pdf", "TIAA annual quality assurance report transmittal (2016)", "U.S. EPA Region 9", "https://semspub.epa.gov/work/09/2379941.pdf"),
]


def clean_text(t):
    t = t.replace("\r", "")
    t = re.sub(r"(\w)-\n(\w)", r"\1\2", t)
    t = re.sub(r"[ \t]+", " ", t)
    t = re.sub(r"\n{2,}", "\n\n", t)
    return t


def build_corpus():
    import subprocess
    print("corpus")
    docs = []
    total_chunks = 0
    for doc_id, fn, title, publisher, url in DOCS:
        path = os.path.join(RAW, "docs", fn)
        if not os.path.exists(path):
            continue
        pages = subprocess.run(["pdftotext", path, "-"], capture_output=True, text=True).stdout.split("\f")
        chunks = []
        for pno, page in enumerate(pages, 1):
            text = re.sub(r"\s+", " ", clean_text(page).replace("\ufffd", "")).strip()
            if len(text) < 80:
                continue
            sents = re.split(r"(?<=[.!?])\s+(?=[A-Z0-9(])", text)
            buf = ""
            for s in sents:
                if len(buf) + len(s) > 900 and buf:
                    chunks.append([pno, buf.strip()])
                    buf = buf[-200:] if len(buf) > 200 else ""
                buf += " " + s
            if buf.strip():
                chunks.append([pno, buf.strip()])
        total_chunks += len(chunks)
        docs.append({"id": doc_id, "title": title, "publisher": publisher, "url": url, "pages": len(pages), "chunks": chunks})
        print(f"   {doc_id}: {len(pages)} pages → {len(chunks)} chunks")
    save("corpus_docs.json", {"documents": docs})
    return total_chunks


if __name__ == "__main__":
    counts = {
        "streetSegments": build_basemap(),
        "siteBoundaries": build_site_shapes(),
        "ucmrResults": build_ucmr(),
        "sdwisRecords": build_sdwis(),
        "usgsResults": build_usgs(),
        "registeredWells": build_wells(),
        "otherSites": build_other(),
        "documentChunks": build_corpus(),
    }
    counts["total"] = sum(counts.values())
    counts["builtAt"] = dt.date.today().isoformat()
    save("counts.json", counts)
    print(json.dumps(counts, indent=1))

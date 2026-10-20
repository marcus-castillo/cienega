"""
Downloads every public dataset Cienega uses into data/raw/. Then run build_data.py and build_sites.py.

    python3 scripts/data/fetch_all.py            # everything
    python3 scripts/data/fetch_all.py wqp        # just one source

All sources are free, public, and need no API key.
"""
import concurrent.futures as cf
import os
import sys
import urllib.parse
import urllib.request
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from arcgis import fetch_layer  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, "data", "raw")
os.makedirs(RAW, exist_ok=True)
UA = {"User-Agent": "Cienega/1.0 (open-source civic app)"}
BBOX = "-111.10,32.05,-110.76,32.34"


def get(url, path, timeout=600):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r, open(path, "wb") as f:
        while chunk := r.read(1 << 20):
            f.write(chunk)
    print(f"  {os.path.basename(path)}: {os.path.getsize(path)/1e6:.1f} MB")


def pima():
    """Basemap + boundaries from Pima County GIS and the City of Tucson."""
    P = "https://gisdata.pima.gov/arcgis1/rest/services/GISOpenData"
    os.makedirs(os.path.join(RAW, "streets"), exist_ok=True)
    print("  streets:", fetch_layer(f"{P}/Transportation/MapServer/11", os.path.join(RAW, "streets", "p000000.json"),
                                    out_fields="ROADCAT_CD,ROADCAT_DS,PRE_DIR,STR_NAME,STR_TYPE,SUF_DIR,L_ADD_FROM,L_ADD_TO,R_ADD_FROM,R_ADD_TO,STREET", page=2000))
    for name, url in {
        "washes.json": f"{P}/FloodControl/MapServer/4", "parks.json": f"{P}/Community2/MapServer/11",
        "runways.json": f"{P}/Transportation/MapServer/14", "jurisdictions.json": f"{P}/Boundaries/MapServer/11",
        "providers.json": f"{P}/Environmental/MapServer/5",
        "tucson_water_area.json": "https://services3.arcgis.com/9coHY2fvuFjG9HQX/arcgis/rest/services/TW_OBLIGATEDSERVICEAREA/FeatureServer/0",
    }.items():
        print(f"  {name}:", fetch_layer(url, os.path.join(RAW, name), offset_tol=0.00003))


def sites():
    """Official cleanup-site polygons (ADEQ, EPA) and other ADEQ program sites."""
    A = "https://services.arcgis.com/SzoH1oFM2apCSkx3/arcgis/rest/services"
    print("  adeq_sites:", fetch_layer(f"{A}/SUPERFUND_AGOL/FeatureServer/1", os.path.join(RAW, "adeq_sites.json"), where="COUNTY='PIMA'", bbox=None))
    print("  superfund_az:", fetch_layer("https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0",
                                         os.path.join(RAW, "superfund_az.json"), where="STATE_CODE='AZ'", bbox=None))
    for name, url in {"adeq_ust.json": f"{A}/UST_AGOL/FeatureServer/0", "adeq_vrp.json": f"{A}/VOLUNTARY_REMEDIATION_AGOL/FeatureServer/0",
                      "adeq_deur.json": f"{A}/DEUR_VEMUR_AGOL/FeatureServer/2", "adeq_brownfields.json": f"{A}/BROWNFIELDS_AGOL/FeatureServer/8"}.items():
        print(f"  {name}:", fetch_layer(url, os.path.join(RAW, name)))


def wells():
    """ADWR well registry. Owner names and street addresses are not requested."""
    print("  adwr_wells:", fetch_layer("https://services.arcgis.com/C34zQ7veRS0V1t04/arcgis/rest/services/Well_Registry_2024/FeatureServer/0",
                                       os.path.join(RAW, "adwr_wells.json"),
                                       out_fields="REGISTRY_ID,WELLTYPE,WELL_TYPE_GROUP,INSTALLED,WELL_DEPTH,WATER_LEVEL,WATER_USE,SITE_USE,WELL_CANCELLED,PROGRAM"))


def ucmr():
    """EPA UCMR 3/4/5 occurrence data (Arizona is in the AK–LA file)."""
    for z, folder in ((5, "2023-08"), (4, "2024-04"), (3, "2024-04")):
        zp = os.path.join(RAW, f"ucmr{z}-occurrence-data-by-state.zip")
        get(f"https://www.epa.gov/system/files/other-files/{folder}/ucmr{z}-occurrence-data-by-state.zip", zp)
        with zipfile.ZipFile(zp) as zf:
            for member in (f"UCMR{z}_All_Tribes_AK_LA.txt", f"UCMR{z}_ZIPCodes.txt"):
                zf.extract(member, RAW)


def sdwis():
    """EPA SDWIS via Envirofacts: Pima County systems, violations, lead & copper."""
    E = "https://data.epa.gov/efservice"
    get(f"{E}/SDWIS.GEOGRAPHIC_AREA/primacy_agency_code/equals/AZ/county_served/equals/Pima/JSON", os.path.join(RAW, "sdwis_geo.json"))
    get(f"{E}/SDWIS.WATER_SYSTEM/primacy_agency_code/equals/AZ/pwsid/beginsWith/AZ04/JSON", os.path.join(RAW, "ws_az04.json"))
    for p in ("AZ0410", "AZ0420"):
        get(f"{E}/SDWIS.VIOLATION/pwsid/beginsWith/{p}/JSON", os.path.join(RAW, f"viol_{p}.json"))
        get(f"{E}/SDWIS.LCR_SAMPLE_RESULT/pwsid/beginsWith/{p}/JSON", os.path.join(RAW, f"lcr_{p}.json"))
    get(f"{E}/TRI.TRI_FACILITY/state_abbr/equals/AZ/county_name/equals/PIMA/JSON", os.path.join(RAW, "tri_fac.json"))


USGS_CHEMS = ["Trichloroethylene", "Tetrachloroethylene", "1,4-Dioxane", "Arsenic", "Nitrate", "Chromium", "Chromium(VI)", "Fluoride", "Uranium",
              "Perfluorooctanesulfonate", "Perfluorooctanoate (anionic form)", "PFOA ion", "Perfluorooctanesulfonate (PFOS)"]


def usgs():
    """USGS Samples Data API: groundwater results in greater Tucson."""
    os.makedirs(os.path.join(RAW, "usgs"), exist_ok=True)

    def one(c):
        q = urllib.parse.urlencode({"mimeType": "text/csv", "boundingBox": BBOX, "activityMediaName": "Water", "characteristic": c})
        get(f"https://api.waterdata.usgs.gov/samples-data/results/narrow?{q}", os.path.join(RAW, "usgs", "".join(ch if ch.isalnum() else "_" for ch in c) + ".csv"))

    with cf.ThreadPoolExecutor(3) as ex:
        list(ex.map(one, USGS_CHEMS))


WQP_CHEMS = ["Trichloroethene (TCE)", "Trichloroethylene", "Tetrachloroethene", "Tetrachloroethylene", "1,4-Dioxane", "Perfluorooctanoic acid",
             "Perfluorooctanesulfonate", "Perfluorooctane sulfonic acid", "Chromium", "Chromium(VI)", "Arsenic", "Nitrate"]


def wqp():
    """Water Quality Portal (EPA + USGS + state agencies, including ADEQ). Not reachable during the Oct 2026 build;
    build_data.py will pick these files up automatically once they exist."""
    base = {"countycode": "US:04:019", "siteType": "Well", "mimeType": "csv", "zip": "no"}
    params = list(base.items()) + [("characteristicName", c) for c in WQP_CHEMS]
    get("https://www.waterqualityportal.org/data/Station/search?" + urllib.parse.urlencode(params), os.path.join(RAW, "wqp_stations.csv"))
    get("https://www.waterqualityportal.org/data/Result/search?" + urllib.parse.urlencode(params + [("dataProfile", "narrowResult")]), os.path.join(RAW, "wqp_results.csv"), timeout=1800)


DOCS = {
    "09_100032393.pdf": "https://semspub.epa.gov/work/09/100032393.pdf", "100010552.pdf": "https://semspub.epa.gov/work/09/100010552.pdf",
    "HQ_181023.pdf": "https://semspub.epa.gov/work/HQ/181023.pdf", "HQ_188424.pdf": "https://semspub.epa.gov/work/HQ/188424.pdf",
    "1164550.pdf": "https://semspub.epa.gov/work/09/1164550.pdf", "09_100038938.pdf": "https://semspub.epa.gov/work/09/100038938.pdf",
    "09_100034820.pdf": "https://semspub.epa.gov/work/09/100034820.pdf", "2379941.pdf": "https://semspub.epa.gov/work/09/2379941.pdf",
}


def docs():
    """EPA Superfund reports for the TIAA site (text is extracted by build_data.py with pdftotext)."""
    os.makedirs(os.path.join(RAW, "docs"), exist_ok=True)
    for fn, url in DOCS.items():
        get(url, os.path.join(RAW, "docs", fn))


STEPS = {"pima": pima, "sites": sites, "wells": wells, "ucmr": ucmr, "sdwis": sdwis, "usgs": usgs, "docs": docs, "wqp": wqp}

if __name__ == "__main__":
    for name in sys.argv[1:] or STEPS:
        print(f"== {name}")
        try:
            STEPS[name]()
        except Exception as e:  # keep going so one outage doesn't block the rest
            print(f"  FAILED: {e}")

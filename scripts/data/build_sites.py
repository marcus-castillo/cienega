"""
Builds data/sites.json: curated, bilingual, quote-backed facts for each cleanup site,
joined to the official ADEQ / EPA boundary polygons in data/generated/site_shapes.json.

Every fact's `quote` must appear word-for-word in data/corpus.json (agency web pages) or in
data/generated/corpus_docs.json (full EPA reports). tests/guardrail.test.ts enforces this.
"""
import json, os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
shapes = json.load(open(os.path.join(ROOT, "data", "generated", "site_shapes.json")))["shapes"]
BASE = json.load(open(os.path.join(ROOT, "scripts", "data", "base_facts.json")))
old = {k: {**v, "facts": []} for k, v in BASE["meta"].items()}


def F(id, kind, src, quote, en, es):
    return {"id": id, "kind": kind, "sourceId": src, "quote": quote, "en": en, "es": es}


def ids(*fact_ids):
    return [BASE["facts"][i] for i in fact_ids]


SITES = [
    {
        "id": "tiaa", "shape": "TIAA (EPA NPL boundary)", "parent": None, "severity": "high",
        "name": {"en": "Tucson International Airport Area (Superfund)", "es": "Área del Aeropuerto Internacional de Tucson (Superfund)"},
        "program": "EPA Superfund (NPL, 1983)", "programUrl": "https://www.epa.gov/superfund/tucsonairport",
        "contaminants": ["TCE", "DCE", "Chloroform", "Chromium", "1,4-Dioxane", "PFAS"],
        "facts": ids("tiaa-1", "tiaa-2", "tiaa-3", "tiaa-4", "tiaa-7", "tiaa-8", "tiaa-9") + [
            F("tiaa-h1", "status", "epa-tiaa-reuse-2016", "The site includes the TIA, part of the Tohono O'odham Indian Reservation (San Xavier District), residential areas of Tucson and South Tucson",
              "The Superfund site covers the airport, part of the Tohono O'odham Nation's San Xavier District, and homes in Tucson and South Tucson.",
              "El sitio Superfund abarca el aeropuerto, parte del Distrito San Xavier de la Nación Tohono O'odham y viviendas en Tucson y South Tucson."),
            F("tiaa-h2", "status", "epa-tiaa-reuse-2016", "In the early 1950s, the City of Tucson detected groundwater contamination in a municipal supply well near AFP44.",
              "Tucson first found polluted groundwater in a city well near Air Force Plant 44 in the early 1950s.",
              "Tucson encontró por primera vez agua subterránea contaminada en un pozo de la ciudad cerca de la Planta 44 de la Fuerza Aérea a principios de los años 1950."),
            F("tiaa-h3", "status", "epa-tiaa-reuse-2016", "EPA began groundwater sampling with the City of Tucson in 1981, finding unsafe levels of trichloroethylene (TCE) in several municipal water wells.",
              "In 1981, EPA and the City of Tucson found unsafe levels of TCE in several city drinking water wells.",
              "En 1981, la EPA y la Ciudad de Tucson encontraron niveles peligrosos de TCE en varios pozos de agua potable de la ciudad."),
            F("tiaa-h4", "health", "epa-tiaa-rod-1997", "Starting in 1981, the City of Tucson closed the contaminated wells to ensure that water served to the public would meet drinking water standards.",
              "Starting in 1981, the city closed the contaminated wells so that the water served to the public would meet drinking water standards.",
              "A partir de 1981, la ciudad cerró los pozos contaminados para que el agua servida al público cumpliera con las normas de agua potable."),
            F("tiaa-h5", "status", "epa-tiaa-rod-1997", "The area of the plume was approximately 4 miles long and 3,000 feet wide.",
              "At the time, the underground plume of polluted water was about 4 miles long and 3,000 feet wide.",
              "En ese momento, la pluma subterránea de agua contaminada medía unas 4 millas de largo y 3,000 pies de ancho."),
            F("tiaa-h6", "health", "epa-tiaa-fyr2", "numerous production wells and private wells located within the vicinity of the Site contained groundwater that exceeded the TCE maximum contaminant level (MCL) of 5 micrograms per liter",
              "Early testing found many supply wells and private wells near the site above the TCE drinking water limit of 5 micrograms per liter.",
              "Las primeras pruebas encontraron muchos pozos de suministro y pozos privados cerca del sitio por encima del límite de TCE para agua potable de 5 microgramos por litro."),
            F("tiaa-h7", "status", "epa-tiaa-reuse-2016", "Over the last 30 years, EPA has treated more than 6.6 billion gallons of groundwater and removed 130,000 pounds of volatile organic compounds (VOCs)",
              "Over 30 years, cleanup has treated more than 6.6 billion gallons of groundwater and removed 130,000 pounds of solvents (VOCs).",
              "En 30 años, la limpieza ha tratado más de 6.6 mil millones de galones de agua subterránea y eliminado 130,000 libras de solventes (VOC)."),
            F("tiaa-h8", "status", "epa-tiaa-reuse-2016", "Treated groundwater provides approximately 6.3 million gallons of clean water to the City of Tucson per day.",
              "Treated groundwater gives Tucson about 6.3 million gallons of clean water every day.",
              "El agua subterránea tratada le da a Tucson unos 6.3 millones de galones de agua limpia cada día."),
            F("tiaa-h9", "status", "epa-tiaa-fyr2", "from the initial operation of the groundwater extraction and treatment plant in 1986, overall, the VOC plume is decreasing in width and in length.",
              "Since pumping and treatment began in 1986, the solvent plume has been shrinking in width and length.",
              "Desde que comenzó el bombeo y tratamiento en 1986, la pluma de solventes se ha ido reduciendo en ancho y largo."),
        ],
    },
    {
        "id": "tarp", "shape": "TIAA TUCSON AIRPORT REMEDIATION PROJECT", "parent": "tiaa", "severity": "high",
        "name": {"en": "Tucson Airport Remediation Project (TARP)", "es": "Proyecto de Remediación del Aeropuerto de Tucson (TARP)"},
        "program": "TIAA Superfund · Tucson Water treatment", "programUrl": "https://azdeq.gov/superfund-site-tucson-airport-remediation-project",
        "contaminants": ["TCE", "1,4-Dioxane", "PFAS"],
        "facts": ids("tarp-1", "tarp-2", "tarp-3", "tarp-4", "tarp-5") + [
            F("tarp-r1", "health", "epa-tiaa-irod-2023", "Figure 4-3 shows the concentrations of TCE are between 5 μg/L and 80 μg/L in the area north of Los Reales Road.",
              "North of Los Reales Road, TCE in the groundwater measures between 5 and 80 µg/L.",
              "Al norte de Los Reales Road, el TCE en el agua subterránea mide entre 5 y 80 µg/L."),
            F("tarp-r2", "status", "epa-tiaa-irod-2023", "proposed installation of a new remediation well south of Irvington Road and west of 12th Avenue in the portion of the plume with the highest current levels of chemical contamination.",
              "The most contaminated part of the plume today is south of Irvington Road and west of 12th Avenue, where a new cleanup well was proposed.",
              "La parte más contaminada de la pluma hoy está al sur de Irvington Road y al oeste de la Avenida 12, donde se propuso un nuevo pozo de limpieza."),
            F("tarp-r3", "health", "epa-tiaa-irod-2023", "The UV-AOP system reduces 1,4-dioxane and TCE concentrations to non-detect at a detection limits of 0.10 µg/L and 0.5 µg/L",
              "The treatment plant lowers 1,4-dioxane and TCE to levels too low to detect (below 0.10 and 0.5 µg/L).",
              "La planta de tratamiento reduce el 1,4-dioxano y el TCE a niveles tan bajos que no se detectan (menos de 0.10 y 0.5 µg/L)."),
            F("tarp-r4", "health", "epa-tiaa-irod-2023", "Results indicated that 1,4-dioxane concentration in served water was less than 0.35 µg/L.",
              "Tests showed 1,4-dioxane in the water served to customers was below 0.35 µg/L.",
              "Las pruebas mostraron que el 1,4-dioxano en el agua servida a los clientes estaba por debajo de 0.35 µg/L."),
            F("tarp-r5", "health", "epa-tiaa-irod-2023", "The UFHHRA found potential risk due to 1,4-dioxane and TCE exposure exceeding the 1 in 10,000 excess lifetime cancer risk",
              "A risk study found that exposure to the 1,4-dioxane and TCE in this groundwater would exceed EPA's 1-in-10,000 lifetime cancer risk level.",
              "Un estudio de riesgo encontró que la exposición al 1,4-dioxano y al TCE en esta agua subterránea superaría el nivel de riesgo de cáncer de por vida de 1 en 10,000 de la EPA."),
        ],
    },
    {
        "id": "aang", "shape": "TIAA 162ND ARIZONA AIR NATIONAL GUARD", "parent": "tiaa", "severity": "high",
        "name": {"en": "162nd Wing, Arizona Air National Guard (TIAA)", "es": "Ala 162, Guardia Nacional Aérea de Arizona (TIAA)"},
        "program": "TIAA Superfund project area", "programUrl": "https://azdeq.gov/superfund-site-162nd-fighter-wing-arizona-air-national-guard",
        "contaminants": ["TCE", "PFAS"],
        "facts": ids("tiaa-5", "tiaa-6") + [
            F("aang-1", "health", "star-aang-pfas", "Another monitoring well contained about 30 times the EPA health advisory level of 70 parts per trillion",
              "A second monitoring well had about 30 times the EPA's former PFAS health advisory of 70 parts per trillion.",
              "Un segundo pozo de monitoreo tenía unas 30 veces el antiguo aviso de salud de la EPA para PFAS de 70 partes por billón."),
            F("aang-2", "status", "star-aang-pfas", "the nearest city wells, lying 1.5 to 2.7 miles northwest of the base",
              "The nearest city wells are 1.5 to 2.7 miles northwest of the base.",
              "Los pozos de la ciudad más cercanos están a entre 1.5 y 2.7 millas al noroeste de la base."),
        ],
    },
    {
        "id": "afp44", "shape": "TIAA AIR FORCE PLANT #44 RAYTHEON", "parent": "tiaa", "severity": "high",
        "name": {"en": "Air Force Plant 44 / Raytheon (TIAA)", "es": "Planta 44 de la Fuerza Aérea / Raytheon (TIAA)"},
        "program": "TIAA Superfund project area", "programUrl": "https://azdeq.gov/superfund-site-us-air-force-plant-44",
        "contaminants": ["TCE", "1,4-Dioxane", "Chromium", "PFAS"],
        "facts": [
            F("afp-1", "status", "epa-tiaa-reuse-2016", "At the AFP44 site, groundwater treatment began in 1987; the original system has since been replaced by one that uses AOP to address 1,4-dioxane.",
              "Groundwater treatment at Air Force Plant 44 began in 1987 and was later upgraded to remove 1,4-dioxane.",
              "El tratamiento del agua subterránea en la Planta 44 comenzó en 1987 y luego se mejoró para eliminar el 1,4-dioxano."),
            F("afp-2", "status", "epa-tiaa-irod-2023", "The 1,4-dioxane groundwater plume extends from AFP44 to the TARP northern well field at concentrations greater than 3 μg/L",
              "A 1,4-dioxane plume above 3 µg/L stretches from Air Force Plant 44 north to the TARP well field.",
              "Una pluma de 1,4-dioxano por encima de 3 µg/L se extiende desde la Planta 44 hacia el norte hasta el campo de pozos TARP."),
        ],
    },
    {
        "id": "airport-e", "shape": "TIAA  AIRPORT PROPERTY ZONE E", "parent": "tiaa", "severity": "high",
        "name": {"en": "Airport Property, Zone E (TIAA)", "es": "Propiedad del Aeropuerto, Zona E (TIAA)"},
        "program": "TIAA Superfund project area", "programUrl": "https://azdeq.gov/superfund-site-airport-property",
        "contaminants": ["TCE", "1,4-Dioxane", "PFAS"],
        "facts": [
            F("ape-1", "health", "epa-tiaa-irod-2023", "In 2002, 1,4-dioxane was detected in the regional aquifer monitoring wells at the airport property site at concentrations up to approximately 12 µg/L.",
              "In 2002, monitoring wells at the airport property found 1,4-dioxane up to about 12 µg/L.",
              "En 2002, los pozos de monitoreo en la propiedad del aeropuerto encontraron 1,4-dioxano de hasta unos 12 µg/L."),
        ],
    },
    {"id": "texas-instruments", "shape": "TIAA TEXAS INSTRUMENTS", "parent": "tiaa", "severity": "medium",
     "name": {"en": "Texas Instruments (former Burr-Brown) (TIAA)", "es": "Texas Instruments (antes Burr-Brown) (TIAA)"},
     "program": "TIAA Superfund project area", "programUrl": "https://azdeq.gov/superfund-site-texas-instruments", "contaminants": ["TCE"], "facts": []},
    {"id": "west-cap", "shape": "TIAA WEST CAP", "parent": "tiaa", "severity": "medium",
     "name": {"en": "Former West-Cap property (TIAA)", "es": "Antigua propiedad West-Cap (TIAA)"},
     "program": "TIAA Superfund project area", "programUrl": "https://azdeq.gov/superfund-site-west-cap", "contaminants": ["TCE"], "facts": []},
    {"id": "west-plume-b", "shape": "TIAA WEST PLUME B", "parent": "tiaa", "severity": "medium",
     "name": {"en": "West Plume B (TIAA)", "es": "Pluma Oeste B (TIAA)"},
     "program": "TIAA Superfund project area", "programUrl": "https://azdeq.gov/superfund-site-west-plume-b", "contaminants": ["TCE", "PFAS"], "facts": []},
    {
        "id": "dmafb", "shape": "DAVIS MONTHAN AIR FORCE BASE", "parent": None, "severity": "medium",
        "name": {"en": "Davis-Monthan Air Force Base (PFAS)", "es": "Base de la Fuerza Aérea Davis-Monthan (PFAS)"},
        "program": "Department of Defense · ADEQ Central Tucson PFAS Project", "programUrl": "https://azdeq.gov/davis-monthan-air-force-base",
        "contaminants": ["PFAS"],
        "facts": ids("ctpp-1", "ctpp-2", "ctpp-3", "ctpp-4"),
    },
    {"id": "park-euclid", "shape": "PARK-EUCLID", "parent": None, "severity": "medium", "name": old["park-euclid"]["name"],
     "program": "ADEQ WQARF", "programUrl": "https://azdeq.gov/park-euclid", "contaminants": old["park-euclid"]["contaminants"], "facts": ids("pe-1", "pe-2", "pe-3", "pe-4")},
    {"id": "seventh-arizona", "shape": "7TH STREET AND ARIZONA AVENUE", "parent": None, "severity": "medium", "name": old["seventh-arizona"]["name"],
     "program": "ADEQ WQARF", "programUrl": "https://azdeq.gov/7th-arizona", "contaminants": old["seventh-arizona"]["contaminants"], "facts": ids("sa-1", "sa-2", "sa-3")},
    {"id": "broadway-pantano", "shape": "BROADWAY-PANTANO", "parent": None, "severity": "medium", "name": old["broadway-pantano"]["name"],
     "program": "ADEQ WQARF", "programUrl": "https://azdeq.gov/broadway-pantano", "contaminants": old["broadway-pantano"]["contaminants"], "facts": ids("bp-1", "bp-2", "bp-3")},
    {"id": "miracle-mile", "shape": "MIRACLE MILE", "parent": None, "severity": "medium", "name": old["miracle-mile"]["name"],
     "program": "ADEQ WQARF", "programUrl": "https://azdeq.gov/miracle-mile", "contaminants": old["miracle-mile"]["contaminants"], "facts": ids("mm-1", "mm-2")},
    {
        "id": "shannon", "shape": "SHANNON ROAD/EL CAMINO DEL CERRO", "parent": None, "severity": "medium",
        "name": {"en": "Shannon Road / El Camino del Cerro (WQARF)", "es": "Shannon Road / El Camino del Cerro (WQARF)"},
        "program": "ADEQ WQARF", "programUrl": "https://azdeq.gov/shannon-elcaminodelcerro", "contaminants": ["PCE", "TCE", "cis-1,2-DCE"],
        "facts": [
            F("sh-1", "status", "adeq-shannon", "bounded by West Orange Grove Road to the north, West El Camino del Cerro Road to the South",
              "This state cleanup site runs from Orange Grove Road south to El Camino del Cerro Road.",
              "Este sitio estatal de limpieza va de Orange Grove Road hacia el sur hasta El Camino del Cerro Road."),
            F("sh-2", "status", "adeq-shannon", "Tetrachloroethene (PCE), trichloroethene (TCE) and cis-1,2-dichloroethene (cis-1,2-DCE)",
              "The chemicals of concern are the solvents PCE, TCE, and cis-1,2-DCE.",
              "Los químicos de preocupación son los solventes PCE, TCE y cis-1,2-DCE."),
            F("sh-3", "civic", "adeq-shannon", "ADEQ is currently drafting a Record of Decision for the site.",
              "ADEQ is drafting the final cleanup decision (Record of Decision) for this site.",
              "ADEQ está redactando la decisión final de limpieza (Registro de Decisión) para este sitio."),
            F("sh-4", "action", "adeq-shannon", "If you own a private well, live in or near the site boundaries, and have not had your well tested",
              "If you own a private well in or near this site and it has not been tested, contact ADEQ.",
              "Si tiene un pozo privado dentro o cerca de este sitio y no ha sido analizado, comuníquese con ADEQ."),
        ],
    },
    {
        "id": "silverbell", "shape": "SILVERBELL LANDFILL", "parent": None, "severity": "medium",
        "name": {"en": "Silverbell Landfill (WQARF)", "es": "Relleno Sanitario Silverbell (WQARF)"},
        "program": "ADEQ WQARF", "programUrl": "https://azdeq.gov/silverbell-landfill", "contaminants": ["PCE", "TCE", "cis-1,2-DCE", "Vinyl chloride"],
        "facts": [
            F("sb-1", "status", "adeq-silverbell", "The Silverbell Golf Course at 3200 N. Silverbell Road in northwest Tucson.",
              "The site is the Silverbell Golf Course at 3200 N. Silverbell Road in northwest Tucson, a former landfill.",
              "El sitio es el campo de golf Silverbell en 3200 N. Silverbell Road, en el noroeste de Tucson, un antiguo relleno sanitario."),
            F("sb-2", "status", "adeq-silverbell", "Tetrachloroethene (PCE), trichloroethene (TCE), cis-1,2-dichloroethene (cis-1,2-DCE) and vinyl chloride",
              "The chemicals of concern are PCE, TCE, cis-1,2-DCE, and vinyl chloride.",
              "Los químicos de preocupación son PCE, TCE, cis-1,2-DCE y cloruro de vinilo."),
            F("sb-3", "status", "adeq-silverbell", "The Groundwater Extraction and Treatment System (GETS) began full-time operation in April 2020.",
              "A groundwater pump-and-treat system has run full time since April 2020.",
              "Un sistema de extracción y tratamiento de agua subterránea funciona a tiempo completo desde abril de 2020."),
            F("sb-4", "action", "adeq-silverbell", "If you own a private well, live in or near the site boundaries, and have not had your well tested, please contact ADEQ.",
              "If you own a private well in or near this site and it has not been tested, contact ADEQ.",
              "Si tiene un pozo privado dentro o cerca de este sitio y no ha sido analizado, comuníquese con ADEQ."),
        ],
    },
    {
        "id": "los-reales", "shape": "LOS REALES LANDFILL", "parent": None, "severity": "medium",
        "name": {"en": "Los Reales Landfill (WQARF)", "es": "Relleno Sanitario Los Reales (WQARF)"},
        "program": "ADEQ WQARF", "programUrl": "https://azdeq.gov/los-reales-landfill", "contaminants": ["PCE", "TCE"],
        "facts": [
            F("lr-1", "status", "adeq-los-reales", "An active municipal solid waste landfill (approximately 283-acre waste footprint) in southeast Tucson",
              "This is an active city landfill in southeast Tucson with a waste area of about 283 acres.",
              "Este es un relleno sanitario municipal activo en el sureste de Tucson con un área de desechos de unos 283 acres."),
            F("lr-2", "status", "adeq-los-reales", "Tetrachloroethene (PCE) and trichloroethene (TCE)",
              "The chemicals of concern are PCE and TCE.", "Los químicos de preocupación son PCE y TCE."),
            F("lr-3", "action", "adeq-los-reales", "please contact City of Tucson Environmental Services at 520-791-3175",
              "Questions about this site go to City of Tucson Environmental Services at 520-791-3175.",
              "Las preguntas sobre este sitio van a Servicios Ambientales de la Ciudad de Tucson al 520-791-3175."),
        ],
    },
    {
        "id": "stone-grant", "shape": "STONE AVENUE AND GRANT ROAD", "parent": None, "severity": "medium",
        "name": {"en": "Stone Avenue & Grant Road (WQARF)", "es": "Stone Avenue y Grant Road (WQARF)"},
        "program": "ADEQ WQARF", "programUrl": "https://azdeq.gov/stone-grant", "contaminants": ["PCE"],
        "facts": [
            F("sg-1", "status", "adeq-stone-grant", "Tetrachloroethene (PCE) in soil",
              "The chemical of concern is PCE (a dry-cleaning solvent) in soil.", "El químico de preocupación es PCE (un solvente de tintorería) en el suelo."),
            F("sg-2", "status", "adeq-stone-grant", "The Final Remedy has been implemented at the Site.",
              "The final cleanup remedy has been carried out at this site.", "El remedio final de limpieza ya se llevó a cabo en este sitio."),
            F("sg-3", "action", "adeq-stone-grant", "If you own a private well, live in or near the site boundaries, and have not had your well tested, please contact ADEQ.",
              "If you own a private well in or near this site and it has not been tested, contact ADEQ.",
              "Si tiene un pozo privado dentro o cerca de este sitio y no ha sido analizado, comuníquese con ADEQ."),
        ],
    },
]

out = []
for s in SITES:
    shp = shapes[s["shape"]]
    s = dict(s)
    s["polygons"] = shp["polys"]
    s["boundarySource"] = shp["source"]
    s["listed"] = shp.get("listed")
    # Single outer ring kept for simple point-in-polygon consumers.
    s["polygon"] = max((p[0] for p in shp["polys"]), key=len)
    out.append(s)

doc = {"points": BASE["points"], "benchmarks": BASE["benchmarks"]}
doc["_note"] = ("Site outlines are the official ADEQ and EPA GIS boundaries. Every fact cites a verbatim quote found in "
                "data/corpus.json or data/generated/corpus_docs.json.")
doc["sites"] = out
json.dump(doc, open(os.path.join(ROOT, "data", "sites.json"), "w"), indent=1, ensure_ascii=False)
print(len(out), "sites,", sum(len(s["facts"]) for s in out), "facts")

# Cienega

**Open-source, bilingual groundwater information and civic engagement for Southern Arizona.**

Cienega takes state and federal groundwater records and gives any Tucson address a short, verified
summary in **English and Spanish**. It shows nearby cleanup sites on a real map of Tucson and helps
residents write **formal public comments** that cite the agencies' own records.

## What's inside

| | |
|---|---|
| **Landing page** | ASCII-wave hero, live record counts, an overview map, and "Key locations": 12 cleanup sites drawn as dot-matrix plates from their official boundaries; each opens the map at a real street address on the site |
| **Check my water** | On-device address search, nearby sites, likely water provider, a verified EN/ES summary, nearby wells and groundwater samples, drinking-water tests and violations for your provider |
| **Data** | An overview of all 77,671 records plus one tab per dataset: plain-language explainer, technical details, two descriptive charts each (zoom, table view, high-res PNG/SVG download), a collapsible sortable records table, and full-text search across 2,514 report passages |
| **Say Something** | A five-step guided flow (site → concern & cited facts → requests → your words → review) that produces a formal EN/ES public comment |
| **How it works** | Four chapters: the pipeline diagram, the guardrail rules and code, a live "try to fool it" playground, and exactly what leaves the device |
| **Sources** | Every dataset and document with charts, record counts and links, in collapsible sortable tables |

## The data (77,671 public records)

| Dataset | Records | Source |
|---|---:|---|
| Street centerlines with address ranges (the basemap and the geocoder) | 35,454 | Pima County GIS |
| UCMR 3/4/5 drinking-water test results, Tucson-area systems | 20,312 | U.S. EPA |
| Registered wells (owner names and addresses excluded) | 9,453 | Arizona Dept. of Water Resources |
| Water systems, SDWA violations, lead & copper results | 7,179 | U.S. EPA SDWIS (Envirofacts) |
| Groundwater sample results (TCE, PCE, 1,4-dioxane, PFAS, arsenic…) | 2,577 | USGS Samples Data API |
| Passages from 8 EPA Superfund reports (~1,000 pages) | 2,514 | EPA SEMS |
| LUST, Voluntary Remediation, DEUR/VEMUR, Brownfields, TRI facilities | 165 | ADEQ, EPA |
| Official Superfund / WQARF / DoD site boundaries | 17 | ADEQ, EPA |

There are also 63 hand-written, quote-backed bilingual facts in `data/sites.json`. Every quote is
verified word for word against the corpus by the test suite.

Reproduce it all:

```bash
npm run data:fetch     # downloads everything into data/raw (public sources, no API keys)
npm run data:build     # normalizes into data/generated + public/data
```

The Water Quality Portal (where ADEQ and Tucson Water sampling lives) couldn't be reached during the
October 2026 build. `python3 scripts/data/fetch_all.py wqp` downloads it, and `build_data.py` merges it
automatically.

## Architecture

```
[EPA / ADEQ / USGS / ADWR / Pima County data] ─► scripts/data ─► public/data (static JSON)
                                                     │
[Government PDFs] ─► chunk + embed ─► Supabase pgvector ─► /api/summary ─► AI drafts EN+ES claims
                                                                               │
[Address] ─► on-device geocoder ─► 1 km privacy cell ─► site IDs ─────────────►┤
                                                                               ▼
                                                verifyClaimGrounding() ─► verified summary
```

- **Client** (`public/`): a static, framework-free app. Address search, site matching, the map and the
  guardrail all run in the browser, so the server only ever receives public site IDs.
- **Map:** MapLibre GL draws Pima County's street network, washes, parks, runways, and the official
  ADEQ/EPA site polygons. It needs no tile server, so nothing leaks your map position to a third party.
- **Server** (`src/`): Next.js API routes. `/api/summary` retrieves chunks from Supabase/pgvector, asks
  Claude for bilingual claims with exact quotes, runs the guardrail, and returns only verified claims.
  `/api/ingest` adds new PDFs.
- **Guardrail** (`src/lib/guardrail.ts`, browser copy in `public/js/guardrail.js`): a claim is removed
  unless its quote (20+ characters) appears word for word in a source passage *and* every number in the
  sentence appears in that quote. The tests check that the two copies agree.

## Run it

```bash
npm install
npm run dev            # http://localhost:3000
npm test               # 30 tests
```

With no keys it runs in **offline mode**, using the curated facts. For **live mode**, copy
`.env.example` to `.env.local`, add Supabase, OpenAI and Anthropic keys, run
`supabase/migrations/0001_init.sql`, then `npm run seed` and `npm run ingest -- reports/manifest.json`.

## Accuracy notes

- ADEQ notes that some site outlines mark source areas, not a plume's full extent.
- UCMR tests treated water where it enters the distribution system. USGS tests untreated groundwater.
  Neither one is a measurement of your tap.
- Plain-English names for some SDWIS contaminant codes were assigned by Cienega. Violation categories
  and the health-based flag come directly from EPA.
- Spanish text should be reviewed with community partners before public launch.

The home-page hero background is an original canvas ASCII-waves effect (`public/js/ascii-waves.js`); its options mirror React Bits Pro's Ascii Waves so it can be swapped for that component in a React port. Animated headings use a vanilla-JS port of TechText by David Haz ([React Bits](https://reactbits.dev), MIT + Commons Clause), in `public/js/techtext.js`. The animated pill buttons are adapted from a button by gharsh11032000 on [Uiverse.io](https://uiverse.io) (MIT), restyled in black and white. The sortable data tables follow the "data-table-08" component pattern, ported to vanilla JS in `public/js/datatable.js`.

MIT licensed. MapLibre GL JS is BSD-3 (see `public/vendor/MAPLIBRE-LICENSE.txt`). Map label fonts are
Noto Sans (OFL), packaged by Protomaps. Public information, not medical or legal advice.

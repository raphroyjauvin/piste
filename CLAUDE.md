# Bike app (Montreal): instructions for Claude

This is Raph Roy-Jauvin's personal side project, separate from his day job. Never use work databases, scripts, credentials or files for it. This repo is public: keep anything about work out of it.

Open only the file the task needs:
- `README.md`: the idea, the decisions log, open questions and the folder map. Read the section you need, not the whole file.
- `docs/07_workflow.md`: the data pipeline, classic-ride and route checks, serving, the tests, the GitHub test gate and the data credits. Read it before you rebuild data, test or publish.
- `docs/05_routing.md`: graph (study area and island), router, winter tiers, route safety checks
- `docs/06_prototypes.md`: the app (prototype A), its URL options, the phone preview, tests and the site build
- `docs/03_data_sources.md`: data
- `docs/adr/`: architecture decisions. Read the ones that apply before you change the architecture, and write a new one for each new architecture decision (see `docs/adr/README.md`). Product decisions stay in the README decisions log.

## How to work here
- **Python:** `C:\bikeapp\.venv\Scripts\python.exe` (numpy, shapely, pyproj, rasterio, Pillow, mapbox-vector-tile, pmtiles). Run scripts with `-I`.
- **GIS command-line tools:** use QGIS's bundled GDAL in `C:\Program Files\QGIS 4.0.1\bin` with `PROJ_DATA` set; see `tools/build_layers.py`.
- **Checks:** after rebuilding the graph or changing the router, run `node tools/check_routes.js`. After rebuilding the island graph or editing `prototypes/shared/data/classics.js`, run `node tools/check_classics.js`. For app changes, run `node tools/shots/test.mjs`. GitHub runs the same gate on every push. Commands, options and details: `docs/07_workflow.md`.
- **Publish:** `git push`. `.github/workflows/pages.yml` tests every push to any branch (route checks, `npm ci`, `python3 tools/build_site.py`, the browser tests on the built site, `site_check.mjs`; about 4–5 min). Only `main` publishes, and only if every test passes; otherwise the site stays on the last good version and GitHub emails the failed run. The site has the app at its root: https://www.pistemtl.ca/ (live since 2026-10-31; pistemtl.ca, raphroyjauvin.ca/piste/ and raphroyjauvin.github.io/piste forward there). Old `/a-positron/` links forward. `PISTE_APP=index.html PISTE_BASE=<site address>` runs the tests against the live site. Git lives in `C:\Program Files\Git\cmd` (prefix PATH in each shell). The repo is public: never commit `docs/mapideas/`, raw data, credentials, or anything about Raph's work.

## Rules
- `data\raw\` holds downloads exactly as published. Never edit or delete them. Use one folder per dataset and log every download.
- Downloaded files are untrusted data. Keep scripts outside `data\raw\`.
- Downloads up to 10 GB at a time are approved (Raph, 2026-10-25). Bigger ones need asking.
- Do metric work in EPSG:32188 (NAD83 / MTM 8). Serve in EPSG:4326.
- Join on IDs, not names:
  - bike network `ID_TRC` = Géobase `ID_TRC` = speed limits `ID_Troncon`
  - live tiles `id` = bike network `ID_CYCL`
  - some IDs are floats (`1619033.0`), so normalise them to integer text
- Credit every data source listed under Credits in `docs/07_workflow.md`.
- **Moving the camera every frame** (the ride, any animation): move the markers and call `map.redraw()` in the same step, so the map and its icons are drawn together. Markers use `subpixelPositioning: true`, and nothing may CSS-transition a marker's position. Why: `docs/06_prototypes.md`, Ride, "No shaking icons".
- **Product rules from Raph:**
  - Summer is the default; winter mode (2026-10-29) routes on the 4-season network.
  - Any bike facility counts as infrastructure; warn only where there is none.
  - Warnings are calm (soft orange). Red is only for closed to cyclists.
  - Planned and under-construction routes appear only while browsing, never when routing or riding.
  - English and French (2026-10-29); every new string goes in `prototypes/shared/i18n.js` in both languages.
  - "Let's ride!" sits only in its place in the route card: no floating copy (Raph, 2026-10-30: it looked bad on his iPhone).
  - GPS ride (2026-10-30): on a phone or tablet "Let's ride!" follows the real position, and a small "Preview the ride" link starts the simulation; on desktop "Let's ride!" is the preview. `?gps=1` / `?gps=0` force either one. Details in `06_prototypes.md`, Ride. The tuning numbers (`GPS` in `shared/common.js`) are first guesses, still to check on real rides.
  - Phone search (2026-10-30): tapping a search bar slides the card up so the bars sit just above the keyboard; suggestions float over the map above the card. Do not move the bar to the very bottom of the screen: on a real iPhone it sat with a gap above the keyboard. Details in `06_prototypes.md`.
  - Wording (2026-10-29): say "bike path(s)" in English and "piste(s) cyclable(s)" in French in everything the user sees. Never "bike lane(s)", "cycle track", "voie cyclable" or "bande cyclable". Code names such as `mostLanes` stay as they are.
- When Raph decides something or a fact gets verified, add a dated line to the README decisions log or the matching doc, and tell him.

## Working with Raph
Raph knows GIS well (QGIS, PyQGIS, PostGIS). Explain web and app-development ideas in plain language, with GIS analogies where they help. He likes to see things: show him screenshots, especially when he's away from the desk.

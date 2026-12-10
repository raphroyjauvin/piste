# Workflow: data pipeline, checks, tests and publishing

Moved out of `CLAUDE.md` on 2026-11-21 so it loads only when a task needs it. `CLAUDE.md` keeps the rules and the publish step, and points here.

## Pipeline, checks, serving and tests
- **Data pipeline**, in order:
  1. `tools/fetch_data.py all` (raw data; re-runnable; logs to `data/raw/_download_log.csv`). `tools/fetch_data.py island` fetches just the island-only extras (OSM paths, CMM 2023 5 m terrain).
  2. `tools/island_tiles.py dem`: cuts the CMM 2024 LiDAR terrain (the 2023 block covers only 61% of the island box) and merges both into `data/build/dtm_island_5m_merged.tif`. The island graph needs it.
  3. `tools/build_graph.py --extent study`, and `tools/build_graph.py --extent island` for the island-wide graph (it stops with a message if the merged terrain model is missing). **The app loads `prototypes/shared/data/graph_island.js`.**
  4. Island map layers: `C:\bikeapp\.venv\Scripts\python.exe -I C:\bikeapp\tools\island_tiles.py all` (about 9 minutes; tasks `dem`, `pois_fetch`, `planned_fetch`, `relief`, `tint`, `contours`, `terrain`, `pois`, `planned`, `check`) and `... -I C:\bikeapp\tools\island_buildings.py all [--source pbf] [--refresh]` (stages `fetch`, `fetch_pbf`, `dsm`, `heights`, `tiles`, `check`; `all --source pbf` rebuilds from the BBBike extract in about 3 minutes, for when Overpass is overloaded). Each also takes one task or stage name instead of `all`. They write the PMTiles files in `prototypes/shared/tiles/`, the terrain tiles in `prototypes/shared/terrain/`, and `pois.js`, `planned.js` and `terrain_index.js` in `prototypes/shared/data/`. The PMTiles files are committed, so keep each under GitHub's 100 MB limit (the building script warns above 90 MB).
  5. `tools/build_layers.py`: the older study-area layers. The island scripts import its helpers, and the app no longer loads its `contours.js`, `hillshade.js` or `buildings_packed.js`.
  6. `node tools/bench_routing.js`
  7. `tools/compare_engines.py`
- **Classic rides:** after rebuilding the island graph or editing `prototypes/shared/data/classics.js`, run `node tools/check_classics.js`. It routes every classic ride and prints its length and bike-path share, summer and winter.
- **Route checks:** after rebuilding the graph or changing the router, run `node tools/check_routes.js [--update] [--verbose]` (about 5 s, plain Node, exit code 1 on failure). It plans 1,380 routes and fails on any route longer than the detour cap (1.5× the shortest legal route, or +300 m), closed or wrong-way segments, street gaps, broken routes, a street ridden twice, a cut-off network, an open expressway, big one-way dead ends or no route found, and compares bike-path share and length with `tools/route_baseline.json`. `--update` records a new baseline after a change you meant to make. Details: `docs/05_routing.md`.
- **Serve:** `tools/serve.py` on port 8765. The preview config is `.claude/launch.json` ("bikeapp-prototypes").
- **Test:**
  - `node tools/shots/test.mjs [name filter]` runs the functional tests: 35 groups, all passing on 2026-11-01 (exit code 1 if any fail). Every group starts with the first-visit welcome card already seen, except the welcome and tour groups. The phone group has no real keyboard, so it only checks the guessed search position: check search changes on a real iPhone.
  - The GPS ride tests (6 groups) use a pretend GPS: `?gps=replay&gpsx=<speed-up>&gpsat=<metres>&detour=<metres>` (`ReplayGeo` in `shared/common.js`; add `&gpsdeny` for "location refused"). Real GPS can only be checked on the iPhone, on the live site: geolocation needs HTTPS, so it doesn't work from `http://<this PC>:8765` on the phone.
  - `node tools/shots/shoot.mjs [prefix]` takes screenshots into `prototypes/screens/` (A = desktop, P = phone).
  - `node tools/shots/smoke.mjs "?winter=1"` is a quick load check: it opens one app URL and prints console errors and a few state values (the dev server must be running).
  - These all use headless Edge via playwright-core, because the in-app browser pauses when its pane is hidden (`PISTE_BROWSER=chrome` and `PISTE_BROWSER_ARGS` pick another browser; GitHub uses Chrome).
  - `PISTE_FIXTURES=1` answers the weather, BIXI and address requests from saved copies in `tools/shots/fixtures`, so results don't depend on today's data (GitHub sets it).
  - The published site has the app at its root: `python tools/build_site.py` builds `_site/`; `PISTE_APP=index.html` makes the tests use that layout (with `PISTE_BASE=<site address>` for a built or live site); `node tools/shots/site_check.mjs <base url> [...]` checks a built site (old links forward, about page, manifest, no 404s).
  - Test gate: GitHub runs the route checks, the browser tests and `site_check.mjs` on every push, and publishes only if all pass (see Publish). Run them here first.
  - `prototypes/phone.html` shows the app in iPhone-sized screens; the real iPhone (GitHub Pages) is the final check.

## Credits

- Credit sources:
  - Ville de Montréal (CC BY 4.0)
  - © OpenStreetMap contributors (ODbL)
  - NRCan HRDEM, CMM 2023 and 2024 LiDAR (OGL-Canada)
  - AWS Terrain Tiles (public dataset; the fallback beyond our own terrain tiles: check the terms at registry.opendata.aws/terrain-tiles before a public launch)
  - STM GTFS
  - REM lines and stations (OpenStreetMap, ODbL)
  - Canopée 2019, Ville de Montréal (CC BY 4.0), the tree mask for the 3D trees
  - BIXI GBFS (station locations and live status)
  - Street snow removal (Planif-Neige API), Ville de Montréal (CC BY 4.0 on the open-data catalog; the API spec itself says "tous droits réservés": check before launch). Draft only, not live
  - Open-Meteo forecast (CC BY 4.0; free for non-commercial use: check the terms before a public launch)
  - Wikimedia Commons photo authors (credited on each card; see `prototypes/shared/photos/credits.json`)

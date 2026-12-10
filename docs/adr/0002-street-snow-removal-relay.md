# 0002. A small relay server for the City's street snow-removal status

- Status: Proposed (draft by Claude, 2026-12-10; waiting for Raph)
- Date: 2026-12-10
- Decided by: not yet

## Context
- The City granted a production key for its street snow-removal API on 2026-12-03 (open-data team). API v1.1: one call,
  `GET /v1/street-planning?fromDate=&limit=&offset=&apikey=`, returning the snow-loading status of each street side
  (Géobase double `COTE_RUE_ID`) changed since `fromDate`.
- The key can't ship in the page (the repo and site are public), and the City allows one call every 5 minutes per key
  (the spec; the City's doc says 40 calls of 2,500 items per 5 minutes). Every rider calling it directly is impossible.
- Pisted is static files on GitHub Pages (README, 2026-10-25: no server needed to run the app). This would be the first
  part that runs on a server.
- Bike paths and sidewalks are not tracked (open-data team, 2026-10-30). The status is for streets only.

## Decision (proposed)
Run one tiny Cloudflare Worker (`server/snow-worker/`) that polls the API every 5 minutes, keeps every street side's status
in Workers KV, and serves one snapshot (`/snow.json`, keyed by Géobase `ID_TRC`) that the app reads in winter mode.
The street side -> `ID_TRC` lookup comes from the season's static Géobase double (`tools/build_snow_sides.py`), and the graph
gains a `trc` array so the app can match it to route legs.

Alternatives considered:
- A scheduled GitHub Action writing `snow.json` into the repo: no new account, but GitHub's schedule often runs late,
  every run would be a commit in a public repo, and Pages only publishes after the 30+ minute test gate.
- A container on Raph's home NAS: no new account, but the app would depend on home internet and a tunnel.

## Consequences
- A new free account (Cloudflare) and a secret to look after; the key must be renewed each season (valid 15 Nov to 15 Apr).
- The app stays static: with no snapshot address set, winter mode keeps today's "not public yet" line.
- The island graph grows by one integer per edge (about 0.4 MB before gzip) and must be rebuilt.
- Winter mode shows street status only, credited to the City, and never says a bike path is cleared.

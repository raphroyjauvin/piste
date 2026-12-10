# Street snow-removal relay (draft, 2026-12-10)

Polls the City's street snow-removal API every 5 minutes and serves `/snow.json` for winter mode. Why a server, and the
alternatives: `docs/adr/0002-street-snow-removal-relay.md`. Nothing here is deployed.

## What it serves
`GET /snow.json` -> `{ v: 1, updated, source, trc: { "<ID_TRC>": [state, startMin, endMin] } }`
(format and states: `prototypes/shared/snow.js`). `GET /health` -> cursor, last error, number of street sides.

## Set up (once)
1. Make a free Cloudflare account, then in this folder: `npx wrangler login`.
2. `npx wrangler kv namespace create SNOW`, and put the id it prints in `wrangler.toml`.
3. `npx wrangler secret put SNOW_API_KEY` and paste the production key from the City's mail of 2026-12-03 when it asks.
   The key never goes in a file, a commit or the app.
4. Street side lookup: `fetch_data.py opendata` (downloads the 2026-2027 Géobase double CSV), then
   `tools/build_snow_sides.py`, then `npx wrangler kv key put --binding SNOW side_trc --path data/build/snow_side_trc.json`.
5. `npx wrangler deploy`. Check `https://<worker address>/health` after 10 minutes.
6. Put the worker's `/snow.json` address in `SNOW_URL` in `prototypes/shared/snow.js`, rebuild the graph (it now carries
   `trc`), and run the usual checks plus `node tools/check_snow.mjs`.

## Each season
The key is valid 15 November to 15 April and must be asked for again each year (City doc, 15 Nov 2026). Rebuild and
re-upload `side_trc` from the new season's Géobase double.

## Open questions (to check with the first real answers)
- Rate limit: the spec says one call per 5 minutes per key; the doc says 40 calls (2,500 items each) per 5 minutes.
  `MAX_CALLS = "1"` is the safe reading. At the start of each storm operation every street side goes back to "snow
  covered", so a full island answer at one call per 5 minutes takes a few hours to read. Worth asking the open-data team.
- Order of the items in an answer (the code assumes oldest change first when it resumes a long answer).
- Whether `fromDate` is inclusive, and what happens past the 10,000-item paging block when many changes share one time.
- The doc's notes for states 3 and 4 read the other way round from its own table; the app keys on the table's codes.

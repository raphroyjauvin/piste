/* Pisted street snow-removal relay (DRAFT 2026-12-10): a Cloudflare Worker.

   Why a server at all: the City's street snow-removal API needs a key (it can't ship in a public web page) and allows one
   call every 5 minutes per key (every rider would share it). So this worker is the only caller. Every 5 minutes (cron) it
   asks for what changed since its last answer, merges it into the street-side states it keeps in KV, and rebuilds the
   snapshot the app reads at GET /snow.json (see prototypes/shared/snow.js for the format).

   API (Street-Snow-Removal-API 1.1.0, City doc of 15 Nov 2026):
     GET {API_BASE}/v1/street-planning?fromDate=<UTC ISO>&limit=2500&offset=<n>&apikey=<key>
     200 { paging: { offset, limit, totalCount }, items: [{ streetSideId, state, stateName, startsAt, endsAt, updatedAt }] }
     204 nothing changed since fromDate
   Limits, as the City states them (they disagree; see README): the spec says one request every 5 minutes per key; the doc
   says 40 requests (2,500 items each) per 5 minutes, and a paging block of at most 10,000 items.

   Bindings (wrangler.toml): KV namespace SNOW; secret SNOW_API_KEY; vars API_BASE, MAX_CALLS, ALLOW_ORIGINS.
   KV keys: "state" (cursor + every side's status), "snapshot" (the JSON the app reads), "side_trc" (COTE_RUE_ID -> ID_TRC,
   uploaded once a season from tools/build_snow_sides.py). The key is never logged: errors report the status code only. */

const LIMIT = 2500;
const BLOCK = 10000;   // the City's paging block
const S = { COVERED: 0, PLOWED: 1, SCHEDULED: 2, TO_RESCHEDULE: 3, RESCHEDULED: 4, LOADING: 5, AWAITING: 9, NONE: 10 };
// Which side of a street a rider hears about when its two sides differ: the most active one.
const RANK = { [S.LOADING]: 6, [S.SCHEDULED]: 5, [S.RESCHEDULED]: 5, [S.TO_RESCHEDULE]: 4, [S.COVERED]: 3, [S.AWAITING]: 2, [S.PLOWED]: 1, [S.NONE]: 0 };

const toMin = (iso) => (iso ? Math.floor(Date.parse(iso) / 60e3) : null);

// The season's first fromDate: 1 November (keys are valid 15 Nov to 15 Apr), at the start of the run's own season.
export function seasonStart(now = new Date()) {
  const y = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return `${y}-11-01T00:00:00.000Z`;
}

// Fetch the changes since state.cursor and merge them into state.sides. fetchFn is injected for the tests.
// state.sides: { "<streetSideId>": [state, startMin, endMin, updatedMin] }.
// With few calls per run (MAX_CALLS), a long answer is read over several runs: state.page keeps where the reading
// stopped, and the cursor moves only once the whole answer is read. Returns { calls, changed, done }.
export async function pull(state, env, fetchFn = fetch) {
  const maxCalls = Number(env.MAX_CALLS || 1);
  const pg = state.page || { from: state.cursor, offset: 0, newest: state.cursor };
  let { from, offset, newest } = pg, calls = 0, changed = 0, done = false;
  while (calls < maxCalls) {
    const u = new URL(`${env.API_BASE}/v1/street-planning`);
    u.searchParams.set("fromDate", from);
    u.searchParams.set("limit", String(LIMIT));
    u.searchParams.set("offset", String(offset));
    u.searchParams.set("apikey", env.SNOW_API_KEY);
    const res = await fetchFn(u.toString(), { headers: { accept: "application/json" } });
    calls++;
    if (res.status === 204) { done = true; break; }
    if (!res.ok) throw new Error(`street-planning answered ${res.status}`);   // never the URL: it holds the key
    const body = await res.json();
    const items = body.items || [];
    for (const it of items) {
      state.sides[it.streetSideId] = [it.state, toMin(it.startsAt), toMin(it.endsAt), toMin(it.updatedAt)];
      if (it.updatedAt && it.updatedAt > newest) newest = it.updatedAt;   // ISO strings in UTC compare in time order
      changed++;
    }
    offset += items.length;
    const total = body.paging && body.paging.totalCount != null ? body.paging.totalCount : offset;
    if (items.length < LIMIT || offset >= total) { done = true; break; }
    if (offset >= BLOCK) {
      // The block is full: start a new one from the newest change seen. If the whole block shares one timestamp the
      // cursor can't move and the rest would be skipped: stop and say so (to check with the City's test environment).
      if (newest === from) { state.lastWarning = `paging block full at ${from}; some sides may be missing`; done = true; break; }
      from = newest; offset = 0;
    }
  }
  if (done) { state.cursor = newest; state.page = null; }
  else state.page = { from, offset, newest };
  return { calls, changed, done };
}

// One entry per Géobase ID_TRC: the side that matters most, as [state, startMin, endMin]. Sides with no ID_TRC are left out.
export function buildSnapshot(state, sideTrc, now = new Date()) {
  const trc = {};
  for (const [side, st] of Object.entries(state.sides)) {
    if (st[0] === S.NONE) continue;
    const id = sideTrc[side];
    if (!id) continue;
    const cur = trc[id];
    const better = !cur || RANK[st[0]] > RANK[cur[0]] || (RANK[st[0]] === RANK[cur[0]] && st[1] != null && (cur[1] == null || st[1] < cur[1]));
    if (better) trc[id] = [st[0], st[1], st[2]];
  }
  return { v: 1, updated: now.toISOString(), source: "Ville de Montréal, Planif-Neige (CC BY 4.0)", trc };
}

async function poll(env) {
  const state = (await env.SNOW.get("state", "json")) || { cursor: seasonStart(), sides: {} };
  let result;
  try {
    result = await pull(state, env);
    state.lastError = null;
  } catch (e) {
    state.lastError = `${new Date().toISOString()} ${e.message}`;
    await env.SNOW.put("state", JSON.stringify(state));
    return;
  }
  state.lastRun = new Date().toISOString();
  if (!result.changed && result.done) {
    // Nothing new: refresh only the snapshot's time, so the app knows the status is current (one small write).
    const snap = await env.SNOW.get("snapshot", "json");
    if (snap) { snap.updated = state.lastRun; await env.SNOW.put("snapshot", JSON.stringify(snap)); }
    return;
  }
  const sideTrc = (await env.SNOW.get("side_trc", "json")) || {};
  await env.SNOW.put("state", JSON.stringify(state));
  await env.SNOW.put("snapshot", JSON.stringify(buildSnapshot(state, sideTrc)));
}

function cors(req, env) {
  const origin = req.headers.get("Origin") || "";
  const allowed = (env.ALLOW_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  return allowed.includes(origin) ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {};
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(poll(env));
  },
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: { ...cors(req, env), "Access-Control-Allow-Methods": "GET" } });
    if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
    if (url.pathname === "/snow.json") {
      const body = await env.SNOW.get("snapshot");
      if (!body) return new Response("{}", { status: 503, headers: { ...cors(req, env), "Content-Type": "application/json" } });
      return new Response(body, { headers: { ...cors(req, env), "Content-Type": "application/json", "Cache-Control": "public, max-age=60" } });
    }
    if (url.pathname === "/health") {
      const st = (await env.SNOW.get("state", "json")) || {};
      const snap = await env.SNOW.get("snapshot", "json");
      const h = { cursor: st.cursor || null, snapshotUpdated: snap ? snap.updated : null, lastError: st.lastError || null, lastWarning: st.lastWarning || null, sides: st.sides ? Object.keys(st.sides).length : 0 };
      return new Response(JSON.stringify(h), { headers: { "Content-Type": "application/json" } });
    }
    return new Response("Not found", { status: 404 });
  },
};

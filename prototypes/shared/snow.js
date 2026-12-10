/* Street snow removal for winter mode: the City's Planif-Neige status (Ville de Montréal, CC BY 4.0). Classic script: window.BikeSnow.
   DRAFT (2026-12-10), not wired to a live server yet.

   What the data is (City doc "Système Planif-Neige", 15 Nov 2026, and the API v1.1 spec):
   - The status of snow loading (removal by trucks after a storm) for each street SIDE (Géobase double COTE_RUE_ID).
   - Streets only: bike paths and sidewalks are not tracked (the open-data team, 2026-10-30). So it never says whether a
     4-season bike path is cleared; it says what is happening on the street a route uses or runs along.
   - The API needs a key and allows one call every 5 minutes per key, so the browser never calls it. A small server
     (server/snow-worker) polls it and publishes one snapshot, keyed by Géobase ID_TRC like the graph.

   Snapshot format (snow.json): { v: 1, updated: "<ISO>", trc: { "<ID_TRC>": [state, startMin, endMin] } }
   state is the City's code (below), startMin / endMin the planned window in minutes since 1970 (UTC) or null.
   A street with two sides carries the side that matters most to a rider (see the worker's RANK). */
(function () {
  "use strict";

  // The City's codes (doc table "Tableau des états possibles"). Key on these, not on the order of an enum.
  const S = { COVERED: 0, PLOWED: 1, SCHEDULED: 2, TO_RESCHEDULE: 3, RESCHEDULED: 4, LOADING: 5, AWAITING: 9, NONE: 10 };
  const POLL_MS = 5 * 60e3;          // the server refreshes every 5 minutes; asking more often gains nothing
  const STALE_MIN = 30;              // older than this, show "unavailable since" and warn about nothing
  const SOON_MIN = 12 * 60;          // "planned" counts when the window starts within 12 h (or has started and not ended)

  // Where the snapshot lives. Empty = feature off: winter mode keeps its old "not public yet" line.
  // Set it once the worker is deployed (see server/snow-worker/README.md).
  const SNOW_URL = "";

  // ?snow=demo: pretend data, to check the card on a phone and in the tests (like ?wx=snow). Built on the route itself.
  function demo(params) { return params.get("snow") === "demo"; }

  async function load(url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`snow ${res.status}`);
    const j = await res.json();
    if (!j || j.v !== 1 || !j.trc) throw new Error("snow: unknown format");
    return { updated: Date.parse(j.updated), trc: j.trc };
  }

  // Graph edge -> status. router.etrc holds each edge's Géobase ID_TRC (0 for paths and OSM edges).
  function edgeStatus(router, snap, e) {
    if (!router.etrc) return null;
    const id = router.etrc[e];
    if (!id) return null;
    if (router.eflags[e] & router.F.OFF) return null;   // an off-street path that happens to carry an ID: not the street
    return snap.trc[id] || null;
  }

  // What a status means for a rider right now: "loading", "planned", "covered", "done" or null (nothing to say).
  function kindOf(st, nowMin) {
    if (!st) return null;
    const [s, a, b] = st;
    if (s === S.LOADING) return "loading";
    if (s === S.SCHEDULED || s === S.RESCHEDULED) {
      if (a != null && a - nowMin <= SOON_MIN && (b == null || b > nowMin)) return a <= nowMin ? "loading" : "planned";
      return "covered";   // planned later than 12 h: still snow on it today
    }
    if (s === S.COVERED || s === S.TO_RESCHEDULE) return "covered";
    if (s === S.PLOWED) return "done";
    return null;   // AWAITING, NONE: the City says nothing useful
  }

  // A route's street stretches with something to say. r.legs from router.route(); consecutive legs of the same kind and
  // name join. Returns { stale, updated, metres: {loading, planned, covered, done}, streetM, stretches: [...] }.
  function forRoute(r, router, snap, now = Date.now()) {
    const nowMin = Math.floor(now / 60e3);
    const out = { stale: false, updated: snap.updated, metres: { loading: 0, planned: 0, covered: 0, done: 0 }, streetM: 0, stretches: [] };
    if (!(nowMin - snap.updated / 60e3 <= STALE_MIN)) { out.stale = true; return out; }
    let cur = null;
    for (const leg of r.legs) {
      if (!leg.len) continue;
      const st = edgeStatus(router, snap, leg.e);
      if (router.etrc && router.etrc[leg.e] && !(router.eflags[leg.e] & router.F.OFF)) out.streetM += leg.len;
      const k = kindOf(st, nowMin);
      if (k) out.metres[k] += leg.len;
      if (k !== "loading" && k !== "planned") { cur = null; continue; }
      const name = leg.name || "";
      if (cur && cur.kind === k && cur.name === name && Math.abs(cur.start + cur.length - leg.dist0) < 1) {
        cur.length += leg.len;
        if (st[1] != null && (cur.from == null || st[1] < cur.from)) cur.from = st[1];
      } else {
        cur = { kind: k, name, start: leg.dist0, length: leg.len, from: st[1] };
        out.stretches.push(cur);
      }
    }
    return out;
  }

  // Demo snapshot: the route's longest named street stretch is being loaded, the next one is planned in 3 h.
  function demoSnap(r, router, now = Date.now()) {
    const nowMin = Math.floor(now / 60e3), trc = {};
    const ids = [];
    for (const leg of (r ? r.legs : [])) {
      const id = router.etrc && router.etrc[leg.e];
      if (id && !ids.includes(id)) ids.push(id);
    }
    ids.forEach((id, i) => { trc[id] = i % 7 === 0 ? [S.LOADING, nowMin - 30, nowMin + 240] : i % 7 === 1 ? [S.SCHEDULED, nowMin + 180, nowMin + 600] : i % 2 ? [S.PLOWED, null, null] : [S.COVERED, null, null]; });
    return { updated: now, trc, demo: true };
  }

  // Polls while winter mode is on. onData(snap|null) after each load; null on failure (the card says unavailable).
  function client(onData) {
    let timer = null, snap = null;
    async function tick() {
      try { snap = await load(SNOW_URL); onData(snap); } catch (e) { console.warn(e); onData(snap); }
    }
    return {
      enabled: !!SNOW_URL,
      start() { if (!SNOW_URL || timer) return; tick(); timer = setInterval(tick, POLL_MS); },
      stop() { clearInterval(timer); timer = null; },
      get snap() { return snap; },
    };
  }

  window.BikeSnow = { S, SNOW_URL, STALE_MIN, demo, load, kindOf, forRoute, demoSnap, client };
})();

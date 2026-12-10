// Checks for the street snow-removal draft (2026-12-10): plain Node, no browser, no network, no key.
//   node tools/check_snow.mjs
// 1. The relay (server/snow-worker/worker.js) reads every page, resumes a long answer over several runs, moves its cursor
//    only when the answer is read, and keeps the most active side of each street.
// 2. The app module (prototypes/shared/snow.js) turns a snapshot into what the card says for a route.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const W = await import(path.join(ROOT, "server/snow-worker/worker.js"));
let n = 0;
const ok = (name) => { n++; console.log(`ok ${n} ${name}`); };

// ---------- relay ----------
function fakeApi(items, { limit = 2500 } = {}) {
  const calls = [];
  const fn = async (url) => {
    const u = new URL(url); calls.push(u);
    assert.ok(u.searchParams.get("apikey"), "the key goes in the query (apikey), per the spec");
    const from = u.searchParams.get("fromDate"), off = Number(u.searchParams.get("offset"));
    const all = items.filter((it) => it.updatedAt >= from);
    const page = all.slice(off, off + limit);
    if (!all.length) return { status: 204, ok: true, json: async () => ({}) };
    return { status: 200, ok: true, json: async () => ({ paging: { offset: off, limit, totalCount: all.length }, items: page }) };
  };
  fn.calls = calls;
  return fn;
}
const iso = (m) => new Date(Date.UTC(2026, 11, 10, 12, m)).toISOString();
const mk = (i, state, m) => ({ streetSideId: 1000 + i, state, stateName: "", startsAt: state === 2 ? iso(m + 60) : null, endsAt: state === 2 ? iso(m + 300) : null, updatedAt: iso(m) });

{
  const items = Array.from({ length: 6000 }, (_, i) => mk(i, i % 3 === 0 ? 2 : 0, i % 50));
  items.sort((a, b) => (a.updatedAt < b.updatedAt ? -1 : 1));
  const api = fakeApi(items);
  const st = { cursor: "2026-11-01T00:00:00.000Z", sides: {} };
  const env = { API_BASE: "https://example.invalid/snow", SNOW_API_KEY: "test-key", MAX_CALLS: "1" };
  let r = await W.pull(st, env, api);
  assert.equal(r.done, false); assert.equal(st.cursor, "2026-11-01T00:00:00.000Z"); assert.ok(st.page);
  r = await W.pull(st, env, api); assert.equal(r.done, false);
  r = await W.pull(st, env, api); assert.equal(r.done, true);
  assert.equal(Object.keys(st.sides).length, 6000); assert.equal(st.page, null);
  assert.equal(st.cursor, items[items.length - 1].updatedAt);
  ok("one call per run: a 6,000-side answer is read over 3 runs, the cursor moves at the end");

  const st2 = { cursor: "2026-11-01T00:00:00.000Z", sides: {} };
  r = await W.pull(st2, { ...env, MAX_CALLS: "40" }, fakeApi(items));
  assert.equal(r.calls, 3); assert.equal(r.done, true); assert.equal(Object.keys(st2.sides).length, 6000);
  ok("40 calls per run: the same answer in one run");

  r = await W.pull(st2, env, fakeApi([]));
  assert.equal(r.changed, 0); assert.equal(r.done, true);
  ok("204: nothing changed, nothing lost");

  await assert.rejects(W.pull({ cursor: "x", sides: {} }, env, async () => ({ status: 403, ok: false })), (e) => !/test-key/.test(e.message));
  ok("an error never carries the key");
}
{
  const st = { sides: { 1: [0, null, null, 0], 2: [5, 100, 200, 0], 3: [1, null, null, 0], 4: [2, 500, 900, 0], 5: [2, 300, 700, 0], 6: [10, null, null, 0] } };
  const s = W.buildSnapshot(st, { 1: 77, 2: 77, 3: 88, 4: 99, 5: 99, 6: 55 });
  assert.deepEqual(s.trc[77], [5, 100, 200]);   // loading beats snow-covered
  assert.deepEqual(s.trc[88], [1, null, null]);
  assert.deepEqual(s.trc[99], [2, 300, 700]);   // the earlier of two planned sides
  assert.equal(s.trc[55], undefined);           // NONE says nothing
  ok("snapshot: one entry per ID_TRC, the most active side");
}
assert.equal(W.seasonStart(new Date("2027-02-01T00:00:00Z")), "2026-11-01T00:00:00.000Z");
assert.equal(W.seasonStart(new Date("2026-12-10T00:00:00Z")), "2026-11-01T00:00:00.000Z");
ok("season start");

// ---------- app module ----------
const ctx = { window: {}, console, fetch: async () => { throw new Error("no network in tests"); } };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "prototypes/shared/snow.js"), "utf8"), ctx);
const SN = ctx.window.BikeSnow;
const now = Date.UTC(2026, 11, 10, 22, 0), nowMin = Math.floor(now / 60e3);
// 5 edges: two on Rue A (trc 11), one off-street path carrying a stray ID (12), one on Rue B (13), one OSM edge (0)
const router = { etrc: Int32Array.from([11, 11, 12, 13, 0]), eflags: Uint16Array.from([0, 0, 32, 0, 0]), F: { OFF: 32 } };
const legs = [[0, "Rue A"], [1, "Rue A"], [2, "Bike path"], [3, "Rue B"], [4, ""]].map(([e, name], i) => ({ e, name, dist0: i * 100, len: 100 }));
const route = { legs };
{
  const snap = { updated: now - 5 * 60e3, trc: { 11: [5, nowMin - 10, nowMin + 200], 12: [5, null, null], 13: [2, nowMin + 120, nowMin + 500] } };
  const s = SN.forRoute(route, router, snap, now);
  assert.equal(s.stale, false);
  assert.equal(s.metres.loading, 200); assert.equal(s.metres.planned, 100); assert.equal(s.streetM, 300);
  assert.equal(s.stretches.length, 2);
  assert.equal(s.stretches[0].name, "Rue A"); assert.equal(s.stretches[0].length, 200);
  assert.equal(s.stretches[1].kind, "planned"); assert.equal(s.stretches[1].from, nowMin + 120);
  ok("route: loading on Rue A joins into one stretch, Rue B planned, the off-street path ignored");
}
{
  const snap = { updated: now - 45 * 60e3, trc: { 11: [5, null, null] } };
  assert.equal(SN.forRoute(route, router, snap, now).stale, true);
  ok("a snapshot older than 30 minutes warns about nothing");
}
assert.equal(SN.kindOf([2, nowMin + 13 * 60, null], nowMin), "covered");
assert.equal(SN.kindOf([4, nowMin - 5, nowMin + 60], nowMin), "loading");
assert.equal(SN.kindOf([9, null, null], nowMin), null);
assert.equal(SN.kindOf([1, null, null], nowMin), "done");
ok("states: planned later than 12 h is still snow; a window under way counts as loading; awaiting says nothing");
{
  const s = SN.forRoute(route, { etrc: null, eflags: router.eflags, F: router.F }, { updated: now, trc: {} }, now);
  assert.equal(s.streetM, 0); assert.equal(s.stretches.length, 0);
  ok("an old graph without trc: no status, no error");
}
console.log(`${n} checks passed`);

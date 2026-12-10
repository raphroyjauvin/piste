"""Street side -> street segment lookup for the snow-removal relay (draft, 2026-12-10).

The City's snow-removal API reports each street SIDE by its Géobase double COTE_RUE_ID. The app's graph knows streets by
Géobase ID_TRC. This writes data/build/snow_side_trc.json, { "<COTE_RUE_ID>": <ID_TRC> }, for the relay's KV ("side_trc"),
and checks how many of those ID_TRC the island graph has.

Input: the season's static Géobase double, as the City's doc asks ("utilisez l'extraction statique de la géobase double des
côtés de rue pour la saison en cours"; not the continuously updated "Côtés de rues" dataset). Download the 2026-2027 CSV
into data/raw/mtl_geobase_double_2026_2027/ with fetch_data.py (task opendata) and log it like every download.

Usage:
    C:\\bikeapp\\.venv\\Scripts\\python.exe -I C:\\bikeapp\\tools\\build_snow_sides.py
Then upload once a season (see server/snow-worker/README.md):
    npx wrangler kv key put --binding SNOW side_trc --path data/build/snow_side_trc.json
"""
import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw" / "mtl_geobase_double_2026_2027"
BUILD = ROOT / "data" / "build"
GRAPH = BUILD / "graph_island.json"


def norm_id(v):
    """Integer text, as in build_graph.py: some IDs come as floats ("1619033.0")."""
    if v is None:
        return None
    s = str(v).split(".")[0].strip()
    return s if s.isdigit() and s != "0" else None


def main():
    src = next(iter(sorted(RAW.glob("*.csv"))), None)
    if not src:
        sys.exit(f"no CSV in {RAW}: download the 2026-2027 Géobase double first")
    out, rows, missing = {}, 0, 0
    with src.open(encoding="utf-8-sig", newline="") as f:
        rd = csv.DictReader(f)
        cols = {c.upper().strip(): c for c in rd.fieldnames or []}
        if "COTE_RUE_ID" not in cols or "ID_TRC" not in cols:
            sys.exit(f"expected COTE_RUE_ID and ID_TRC in {src.name}, found {rd.fieldnames}")
        for r in rd:
            rows += 1
            side, trc = norm_id(r[cols["COTE_RUE_ID"]]), norm_id(r[cols["ID_TRC"]])
            if not side or not trc:
                missing += 1
                continue
            out[side] = int(trc)
    BUILD.mkdir(parents=True, exist_ok=True)
    dst = BUILD / "snow_side_trc.json"
    dst.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    print(f"{src.name}: {rows} rows, {len(out)} sides kept, {missing} without an ID; wrote {dst} ({dst.stat().st_size / 1e6:.1f} MB)")

    # How well it joins the graph (needs a graph built after 2026-12-10, which carries "trc")
    if GRAPH.exists():
        g = json.loads(GRAPH.read_text(encoding="utf-8"))
        if "trc" not in g:
            print("graph_island.json has no trc array yet: rebuild it with build_graph.py")
        else:
            graph_trc = {t for t in g["trc"] if t}
            side_trc = set(out.values())
            both = graph_trc & side_trc
            print(f"ID_TRC: graph {len(graph_trc)}, Géobase double {len(side_trc)}, in both {len(both)} "
                  f"({len(both) / max(1, len(graph_trc)):.1%} of the graph's streets)")


if __name__ == "__main__":
    main()

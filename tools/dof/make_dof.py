"""Build SkyClear's obstacle data from the FAA Digital Obstacle File (DOF).

Source: https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dof/  (zip: aeronav.faa.gov/Obst_Data/DOF_<yymmdd>.zip,
new edition every 56 days). One fixed-width .Dat file per state.

    python -I tools/dof/make_dof.py <DOF_yymmdd.zip>

Writes data/dof/index.json and data/dof/c/<ky>_<kx>.json, one file per 0.25 degree square (ky = floor(lat*4),
kx = floor(lon*4)), so the app only downloads the squares near the pin. Each obstacle is
[lat, lon, agl_ft, amsl_ft, type_index, lighting, verified(1/0), horizontal_accuracy_ft (null = unknown), quantity].
Coverage: the chart area (lat 31.2 to 40.3, lon -125.2 to -108.6), states CA, NV, AZ, UT, NM. Do not hand-edit the output.
"""
import io, json, os, re, sys, zipfile, collections, shutil

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
OUT = os.path.join(ROOT, "data", "dof")
STATES = ["06-CA", "32-NV", "04-AZ", "49-UT", "35-NM"]
BOX = (31.2, 40.3, -125.2, -108.6)
# AMSL can be negative below sea level (Imperial Valley: "-0008")
LINE = re.compile(r"^(\d\d-\d{6}) ([OU]) (\w\w) (\w\w) (.{16}) (\d\d) (\d\d) (\d\d\.\d\d)([NS]) (\d{3}) (\d\d) (\d\d\.\d\d)([EW]) (.{18}) (\d) (\d{5}) (\d{5}|-\d{4}) (\w) (.) (.) (.)")
ACC_H = {"1": 20, "2": 50, "3": 100, "4": 250, "5": 500, "6": 1000, "7": 3038, "8": 6076}  # feet; 9 = unknown
CURRENCY = re.compile(r"CURRENCY DATE\s*=\s*(\d\d/\d\d/\d\d)")


def parse(text):
    rows, bad, cur = [], 0, None
    for line in text.splitlines():
        m = CURRENCY.search(line)
        if m:
            cur = m.group(1)
            continue
        m = LINE.match(line)
        if not m:
            if re.match(r"^\d\d-\d{6} ", line):
                bad += 1
            continue
        g = m.groups()
        lat = (int(g[5]) + int(g[6]) / 60 + float(g[7]) / 3600) * (1 if g[8] == "N" else -1)
        lon = (int(g[9]) + int(g[10]) / 60 + float(g[11]) / 3600) * (1 if g[12] == "E" else -1)
        rows.append({"lat": lat, "lon": lon, "type": g[13].strip(), "qty": int(g[14]), "agl": int(g[15]), "amsl": int(g[16]),
                     "lt": g[17], "ver": g[1] == "O", "acc": ACC_H.get(g[18])})
    return rows, bad, cur


def main(src):
    z = zipfile.ZipFile(src)
    allrows, bads, cur = [], 0, None
    for st in STATES:
        rows, bad, c = parse(z.read(st + ".Dat").decode("latin-1"))
        cur = cur or c
        bads += bad
        allrows += rows
        print(f"{st}: {len(rows)} obstacles, {bad} lines not read")
    a, b, c, d = BOX
    rows = [r for r in allrows if a <= r["lat"] <= b and c <= r["lon"] <= d]
    types = [t for t, _ in collections.Counter(r["type"] for r in rows).most_common()]
    ti = {t: i for i, t in enumerate(types)}
    cells = collections.defaultdict(list)
    for r in rows:
        cells[(int(r["lat"] * 4 // 1), int(r["lon"] * 4 // 1))].append(
            [round(r["lat"], 5), round(r["lon"], 5), r["agl"], r["amsl"], ti[r["type"]], r["lt"], 1 if r["ver"] else 0, r["acc"], r["qty"]])
    if os.path.isdir(os.path.join(OUT, "c")):
        shutil.rmtree(os.path.join(OUT, "c"))
    os.makedirs(os.path.join(OUT, "c"))
    for (ky, kx), lst in cells.items():
        lst.sort(key=lambda o: -o[2])
        with open(os.path.join(OUT, "c", f"{ky}_{kx}.json"), "w", encoding="utf-8") as f:
            json.dump(lst, f, separators=(",", ":"))
    idx = {"v": 1, "source": "FAA Digital Obstacle File", "currency": cur, "cell": 0.25, "box": BOX, "count": len(rows),
           "types": types, "cells": sorted(f"{ky}_{kx}" for ky, kx in cells)}
    with open(os.path.join(OUT, "index.json"), "w", encoding="utf-8") as f:
        json.dump(idx, f, separators=(",", ":"))
    big = max(len(v) for v in cells.values())
    size = sum(os.path.getsize(os.path.join(OUT, "c", n)) for n in os.listdir(os.path.join(OUT, "c")))
    print(f"currency {cur}: {len(rows)} obstacles in the chart area, {len(cells)} squares (largest {big}), {size // 1024} KB, {bads} lines not read")


if __name__ == "__main__":
    main(sys.argv[1])

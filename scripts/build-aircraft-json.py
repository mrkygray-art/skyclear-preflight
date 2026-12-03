# Builds src/data/aircraft.json from the editing copy, docs/SkyClear_Drone_Weather_Specs.xlsx.
# Run from the repo root:  python scripts/build-aircraft-json.py     (needs: pip install openpyxl)
# The app never reads the .xlsx. Edit the workbook, then re-run this so the two do not drift.
#
# Rules (CLAUDE.md, "Aircraft picker and weather warnings"):
# - Source units stay as published (m/s, kt, degC, m). The app converts only to compare and display.
# - Blank cells become null (unknown). Never 0, never a guess.
# - Profile IDs are stable keys; the script stops if one is missing, duplicated or malformed.
# - Values are copied as they are. Anything the script can't map stops the build instead of being guessed.
import json, os, re, sys
from datetime import date

try:
    import openpyxl
except ImportError:
    sys.exit("openpyxl is missing: pip install openpyxl")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "docs", "SkyClear_Drone_Weather_Specs.xlsx")
OUT = os.path.join(ROOT, "src", "data", "aircraft.json")

# Manufacturer = the start of the "Aircraft" name. A new maker in the workbook must be added here.
MAKERS = ["DJI", "HOVERAir", "EagleNXT", "Skydio", "Matternet", "Airobotics", "Parrot", "Autel", "Potensic"]
KEYS = {"wind", "gust", "wind_launch_land", "temp_min", "temp_max", "density_alt_max", "oop_wind"}
UNITS = {"m/s", "kt", "°C", "m"}
UNIT_OF = {"wind": {"m/s", "kt"}, "gust": {"m/s", "kt"}, "wind_launch_land": {"m/s", "kt"}, "oop_wind": {"m/s", "kt"},
           "temp_min": {"°C"}, "temp_max": {"°C"}, "density_alt_max": {"m"}}
HANDLING = {"Compare as advisory": "advisory", "Review exact setup": "review", "Use manual chart": "manual_chart"}

# "Applicable phase" column -> normalized phase.
#   unspecified     generic "max wind resistance" with no stated phase (advisory only)
#   inflight        applies in flight
#   takeoff_landing applies to takeoff and landing only, never as an in-flight limit
#   both            applies in flight and at takeoff/landing (and "Operation" for temperature/density altitude)
#   oop_chart       one end point of a manual chart (Skydio X10 parachute); the chart governs
PHASE = {"Manufacturer metric": "unspecified", "In flight": "inflight", "Cruise": "inflight",
         "Takeoff / landing": "takeoff_landing", "Operation": "both"}
# "See phase in metric": the phase is written in the "Published metric" text. Exact texts only.
PHASE_IN_METRIC = {"In flight; 8 m/s takeoff and landing": "inflight", "In flight and takeoff/landing": "both"}
OOP_POINT = {"Sea level": "sea_level", "15,000 ft density altitude": "da_15000ft"}

problems, notes = [], []


def text(v):
    if v is None:
        return None
    s = str(v).strip()
    return s or None


def num(v, where):
    if v is None or (isinstance(v, str) and not v.strip()):
        return None
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        problems.append(f"{where}: expected a number, found {v!r}")
        return None
    return v


def table(ws, first_header):
    """Rows of a tab as dicts keyed by the header row (the row whose 2nd cell is first_header)."""
    rows = list(ws.iter_rows(values_only=True))
    hi = next((i for i, r in enumerate(rows) if len(r) > 1 and r[1] == first_header), None)
    if hi is None:
        sys.exit(f"'{ws.title}': header row starting with '{first_header}' not found")
    head = [text(h) for h in rows[hi]]
    out = []
    for n, r in enumerate(rows[hi + 1:], start=hi + 2):
        if not any(c is not None and str(c).strip() for c in r):
            continue
        d = {h: r[i] for i, h in enumerate(head) if h}
        d["_row"] = n
        out.append(d)
    return out


def need(row, cols, tab):
    missing = [c for c in cols if c not in row]
    if missing:
        sys.exit(f"'{tab}': column(s) not found: {', '.join(missing)}")


def main():
    if not os.path.exists(SRC):
        sys.exit("Workbook not found: " + SRC)
    wb = openpyxl.load_workbook(SRC, data_only=True)
    cat = table(wb["Aircraft catalog"], "Profile ID")
    lim = table(wb["Weather limits"], "Profile ID")
    need(cat[0], ["Profile ID", "Aircraft", "FAA OOP", "Evidence", "Configuration", "Wind metric", "Wind (m/s)", "Gust (m/s)",
                  "Min air temp (°C)", "Max air temp (°C)", "Density altitude (m)", "Other ceiling (m)", "Operating height (m)",
                  "Ingress rating", "Precipitation", "Caveats", "Specifications URL", "FAA or OOP evidence URL",
                  "Additional source URL"], "Aircraft catalog")
    need(lim[0], ["Profile ID", "Model", "Key", "Value", "Unit", "Published metric", "Applicable phase", "Handling",
                  "Conditions", "Source URL"], "Weather limits")

    review = None
    for r in wb["Overview"].iter_rows(values_only=True):
        for c in r:
            m = re.search(r"Source review dated (.+)$", str(c or ""))
            if m:
                review = m.group(1).strip()

    profiles, by_id = [], {}
    for r in cat:
        pid = text(r["Profile ID"])
        where = f"Aircraft catalog row {r['_row']}"
        if not pid or not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", pid):
            problems.append(f"{where}: bad profile ID {pid!r}")
            continue
        if pid in by_id:
            problems.append(f"{where}: duplicate profile ID {pid}")
            continue
        name = text(r["Aircraft"]) or ""
        maker = next((m for m in MAKERS if name == m or name.startswith(m + " ")), None)
        if not maker:
            problems.append(f"{where}: no known manufacturer at the start of {name!r} (add it to MAKERS)")
            continue
        p = {
            "id": pid,
            "source": "manufacturer",
            "manufacturer": maker,
            "model": name[len(maker):].strip(),
            "aircraft": name,
            "configuration": text(r["Configuration"]),
            "faaOop": text(r["FAA OOP"]),
            "evidence": text(r["Evidence"]),
            "windMetric": text(r["Wind metric"]),
            "ingress": text(r["Ingress rating"]),
            "precipitation": text(r["Precipitation"]),
            "caveats": text(r["Caveats"]),
            # Catalog summary values, source units. The app evaluates "limits" below, not these.
            "catalog": {
                "wind_ms": num(r["Wind (m/s)"], where + " Wind"),
                "gust_ms": num(r["Gust (m/s)"], where + " Gust"),
                "temp_min_c": num(r["Min air temp (°C)"], where + " Min air temp"),
                "temp_max_c": num(r["Max air temp (°C)"], where + " Max air temp"),
                "density_alt_m": num(r["Density altitude (m)"], where + " Density altitude"),
                "other_ceiling_m": num(r["Other ceiling (m)"], where + " Other ceiling"),
                "operating_height_m": num(r["Operating height (m)"], where + " Operating height"),
            },
            "urls": {"spec": text(r["Specifications URL"]), "faa": text(r["FAA or OOP evidence URL"]),
                     "extra": text(r["Additional source URL"])},
            "limits": [],
        }
        if p["ingress"] and not re.fullmatch(r"IP\d[\dX]", p["ingress"]):
            problems.append(f"{where}: unexpected ingress rating {p['ingress']!r}")
        if not p["urls"]["spec"]:
            problems.append(f"{where}: {pid} has no Specifications URL")
        profiles.append(p)
        by_id[pid] = p

    for r in lim:
        where = f"Weather limits row {r['_row']}"
        pid, key, unit = text(r["Profile ID"]), text(r["Key"]), text(r["Unit"])
        p = by_id.get(pid)
        if not p:
            problems.append(f"{where}: profile {pid!r} is not in the Aircraft catalog")
            continue
        if text(r["Model"]) != p["aircraft"]:
            problems.append(f"{where}: model {r['Model']!r} does not match catalog {p['aircraft']!r} for {pid}")
        if key not in KEYS:
            problems.append(f"{where}: unknown key {key!r}")
            continue
        if unit not in UNITS or unit not in UNIT_OF[key]:
            problems.append(f"{where}: unit {unit!r} is not valid for {key}")
            continue
        value = num(r["Value"], where + " Value")
        if value is None:
            problems.append(f"{where}: {pid} {key} has no value (leave the row out instead)")
            continue
        metric, raw_phase = text(r["Published metric"]), text(r["Applicable phase"])
        handling = HANDLING.get(text(r["Handling"]))
        if not handling:
            problems.append(f"{where}: unknown handling {r['Handling']!r}")
            continue
        point = None
        if key == "oop_wind":
            point = OOP_POINT.get(raw_phase)
            phase = "oop_chart" if point else None
        elif raw_phase == "See phase in metric":
            phase = PHASE_IN_METRIC.get(metric)
            if phase:
                notes.append(f"{pid} {key} {value} {unit}: phase read from the metric text \"{metric}\" -> {phase}")
        else:
            phase = PHASE.get(raw_phase)
        if not phase:
            problems.append(f"{where}: can't map phase {raw_phase!r} (metric {metric!r}) for {key}")
            continue
        if handling == "manual_chart" and key != "oop_wind":
            problems.append(f"{where}: 'Use manual chart' on a {key} row; the app only knows it for oop_wind")
        lm = {"key": key, "value": value, "unit": unit, "metric": metric, "phase": phase, "phaseText": raw_phase,
              "handling": handling, "conditions": text(r["Conditions"]), "url": text(r["Source URL"])}
        if point:
            lm["oopCategory"] = 2 if "Category 2" in (metric or "") else 3 if "Category 3" in (metric or "") else None
            lm["chartPoint"] = point
            if lm["oopCategory"] is None:
                problems.append(f"{where}: oop_wind metric names no Category 2 or 3: {metric!r}")
        if not lm["url"]:
            problems.append(f"{where}: {pid} {key} has no Source URL")
        p["limits"].append(lm)

    # Cross-check the catalog summary against the long-format limits (same unit only).
    pairs = [("wind_ms", ("wind",)), ("gust_ms", ("gust",)), ("temp_min_c", ("temp_min",)),
             ("temp_max_c", ("temp_max",)), ("density_alt_m", ("density_alt_max",))]
    for p in profiles:
        for ck, keys in pairs:
            cv = p["catalog"][ck]
            lv = [l["value"] for l in p["limits"] if l["key"] in keys]
            if cv is not None and cv not in lv:
                problems.append(f"{p['id']}: catalog {ck} = {cv} has no matching row in Weather limits ({lv or 'none'})")
            if cv is None and lv:
                notes.append(f"{p['id']}: catalog {ck} is blank but Weather limits has {lv}")

    if problems:
        print("STOPPED, aircraft.json not written. Fix the workbook (or this script's mapping):")
        for x in problems:
            print("  - " + x)
        sys.exit(1)

    data = {
        "about": "Generated by scripts/build-aircraft-json.py from docs/SkyClear_Drone_Weather_Specs.xlsx. Do not edit by hand.",
        "sourceReview": review,
        "generated": date.today().isoformat(),
        "units": {"wind": "as published per limit (m/s or kt)", "temperature": "°C", "height": "m"},
        "profiles": profiles,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write("\n")

    # ---- check report ----
    has = lambda p, *ks: any(l["key"] in ks for l in p["limits"])
    print(f"Wrote {os.path.relpath(OUT, ROOT)}: {len(profiles)} profiles, {sum(len(p['limits']) for p in profiles)} limit rows"
          f" (source review: {review or 'date not found'})")
    print("Manufacturers: " + ", ".join(f"{m} {sum(p['manufacturer'] == m for p in profiles)}" for m in MAKERS))
    print("Documented gust limit: " + ", ".join(p["id"] for p in profiles if has(p, "gust")))
    print("Density-altitude ceiling: " + ", ".join(p["id"] for p in profiles if has(p, "density_alt_max")))
    print("Takeoff/landing-only wind: " + ", ".join(
        f"{p['id']} ({l['value']} {l['unit']})" for p in profiles for l in p["limits"]
        if l["key"] in ("wind", "wind_launch_land") and l["phase"] == "takeoff_landing"))
    print("Unknown (stays unknown in the app):")
    print("  no wind or gust value at all: " + (", ".join(p["id"] for p in profiles if not has(p, "wind", "gust", "wind_launch_land")) or "none"))
    print("  no general wind value: " + ", ".join(p["id"] for p in profiles if not has(p, "wind")))
    print("  no min temperature: " + ", ".join(p["id"] for p in profiles if not has(p, "temp_min")))
    print("  no max temperature: " + ", ".join(p["id"] for p in profiles if not has(p, "temp_max")))
    print("Units other than m/s for wind: " + (", ".join(
        f"{p['id']} {l['key']} {l['value']} {l['unit']}" for p in profiles for l in p["limits"]
        if l["key"] in UNIT_OF and l["unit"] == "kt") or "none"))
    print("IP rated: " + ", ".join(f"{p['id']} {p['ingress']}" for p in profiles if p["ingress"]))
    print("Precipitation note without an IP rating: " + (", ".join(
        f"{p['id']} (\"{p['precipitation']}\")" for p in profiles if p["precipitation"] and not p["ingress"]) or "none"))
    print("Check these mappings:")
    for x in notes:
        print("  - " + x)


if __name__ == "__main__":
    main()

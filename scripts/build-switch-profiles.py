"""Generate separate AE64 switch assignments from one fixed XSYD snapshot, offline."""
import argparse
import csv
import json
import math
from collections import defaultdict
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets/hall-effect-switches"
CURVES = ROOT / "docs/firmware-research/tools/xsyd-switch-curves.csv"
TARGET = "1ca6:300a"


def fit(pairs):
    # Travel in µm has an additive offset. Coefficient is positive, fit a ratio.
    return (round(median(y[0] - x[0] for x, y in pairs)),
            math.exp(median(math.log(y[1] / x[1]) for x, y in pairs)))


def predict(curve, model):
    travel, coefficient = curve
    delta, scale = model
    return travel + delta, round(coefficient * scale)


def route(curve, q):
    m, c = curve
    return m * (1 - math.sqrt(c / (c + q))) / (1 - math.sqrt(c / (c + 65535)))


def evaluate(pairs):
    # Hold out *all* identical source curves to avoid learning from a duplicate.
    errors, baseline = [], []
    for source, target in pairs:
        train = [(x, y) for x, y in pairs if x != source]
        if not train:
            continue
        estimate = predict(source, fit(train))
        for step in range(1, 33):
            q = 65535 * step / 32
            errors.append(route(estimate, q) - route(target, q))
            baseline.append(route(source, q) - route(target, q))
    if not errors:
        return None
    def rms(values):
        return round(math.sqrt(sum(x*x for x in values) / len(values)), 2)
    return dict(heldOut=len(errors)//32, rmsUm=rms(errors), unchangedRmsUm=rms(baseline),
                worstUm=round(max(map(abs, errors)), 2))


def build():
    data = json.loads((ASSETS / "compatibility.json").read_bytes())
    local = json.loads((ASSETS / "catalog.json").read_bytes())["switches"]
    labels = json.loads((ASSETS / "switch-labels.json").read_bytes())
    profiles = {item["id"]: item for item in data["profiles"]}
    with CURVES.open(encoding="utf-8-sig", newline="") as source:
        tuples = list(csv.DictReader(source))
    curves = {int(row["id"]): (int(row["travel_um"]), int(row["coefficient"])) for row in tuples}
    if curves.keys() != profiles.keys() or len(curves) != len(tuples):
        raise ValueError("Incomplete or duplicate switch detail records")
    for row in tuples:
        item = profiles[int(row["id"])]
        if item["travelUm"] != int(row["travel_um"]) or item["name"] != row["manufacturer_name"]:
            raise ValueError("Curve fixture and reference are out of sync")
    # The outer vendor ID identifies the switch. The inner ID identifies the
    # calibration variant. Never intersect on the inner ID or an English label.
    listings = {b["usb"]: defaultdict(set) for b in data["keyboards"]}
    for key, item in profiles.items():
        for usb in data["groups"][item["support"]]:
            listings[usb][item["vendor"]].add(key)
    anchor = listings[TARGET]
    native = {e["vendor"]["id"]: e for e in local}
    for vendor, ids in anchor.items():
        record = native[vendor]
        if ids != {record["axisV2Id"]} or curves[record["axisV2Id"]] != (record["axisRangeMax"], record["axisCoefficient"]):
            raise ValueError("Refresh the AE64 baseline first")
    sources, candidates, names = {}, defaultdict(list), {}
    for board in data["keyboards"]:
        usb = board["usb"]
        rows = listings[usb]
        label = board.get("name") or ("≈ " + board["alias"] if board.get("alias") else "USB " + usb)
        names[usb] = label
        shared = sorted(rows.keys() & anchor.keys())
        if usb == TARGET or not shared:
            continue
        if any(len(ids) != 1 for ids in rows.values()):
            raise ValueError("Review ambiguous variants on " + usb)
        pairs = [(curves[min(rows[v])], curves[min(anchor[v])]) for v in shared]
        matches = sum(rows[v] == anchor[v] for v in shared)
        info = dict(label=label, shared=len(shared), matched=matches)
        if matches != len(shared):
            offset, ratio = fit(pairs)
            info["model"] = dict(offsetUm=offset, multiplier=ratio, validation=evaluate(pairs))
        sources[usb] = info
        for vendor in rows.keys() - native.keys():
            candidates[vendor].append((usb, min(rows[vendor])))

    output = []
    selected = set()
    for vendor, options in candidates.items():
        # Prefer exact peers, then the widest direct evidence. Never use an
        # imported or estimated profile to qualify another board.
        def rank(option):
            usb, key = option
            info = sources[usb]
            return ("model" in info, -info["shared"], -info["matched"], usb)
        usb, key = min(options, key=rank)
        source = sources[usb]
        model = source.get("model")
        if not model and len({k for u, k in options if "model" not in sources[u]}) != 1:
            raise ValueError("Direct peers disagree on vendor " + str(vendor))
        item = profiles[key]
        travel, coefficient = curves[key]
        if model:
            travel, coefficient = predict(curves[key], (model["offsetUm"], model["multiplier"]))
        if not (4096 <= key <= 65535 and 1000 <= travel <= 5000 and 4096 <= coefficient <= 65535):
            raise ValueError("Out-of-range prediction " + str(key))
        label = labels[str(key)]
        display = {"name": label["name"]}
        if label.get("brand"):
            display["brand"] = label["brand"]
        if label.get("aliases"):
            display["aliases"] = label["aliases"]
        if "image" in label:
            display["image"] = label["image"]
        elif "image" in item:
            display["image"] = "assets/hall-effect-switches/images/" + item["image"]
        if display.get("image") and not (ROOT / display["image"]).is_file():
            raise ValueError("Missing image for " + str(key))
        origin = [u for u, k in sorted(options, key=rank) if k == key and ("model" in sources[u]) == bool(model)]
        selected.update(origin)
        detail = dict(id=vendor, name=item["name"], brand=item["brand"], magneticFlux=item["flux"])
        if label.get("color"):
            detail["color"] = label["color"]
        row = dict(axisV2Id=key, axisRangeMax=travel, axisCoefficient=coefficient, vendor=detail,
                   display=display, sources=origin)
        if model:
            row["inputCurve"] = list(curves[key])
        output.append(row)
    output.sort(key=lambda row: ("inputCurve" in row, row["axisV2Id"]))
    print("Peers:", sum("model" not in s for s in sources.values()), "matched,",
          sum("model" in s for s in sources.values()), "mixed")
    print("Switches:", sum("inputCurve" not in row for row in output), "direct,",
          sum("inputCurve" in row for row in output), "modeled")
    # Keep raw variants outside the set of assignable firmware records.
    assigned = {e["axisV2Id"] for e in local + output}
    unsupported = []
    for key in sorted(profiles.keys() - assigned):
        item = profiles[key]
        boards = [dict(usb=usb, label=names[usb]) for usb in data["groups"][item["support"]]]
        unsupported.append(dict(id=key, vendorId=item["vendor"], originalName=item["name"],
                                brand=item["brand"], travelUm=curves[key][0], coefficient=curves[key][1],
                                flux=item["flux"], boards=boards))
    # Display only. Match the unmodified XSYD strings, even when local
    # branding differs. The first eligible ID wins, with ties by detail ID.
    priority = {row["axisV2Id"]: 0 for row in local}
    priority.update({row["axisV2Id"]: 2 if "inputCurve" in row else 1 for row in output})
    matches = defaultdict(list)
    for key in sorted(profiles, key=lambda k: (priority.get(k, 3), k)):
        item = profiles[key]
        matches[item["brand"], item["name"]].append(key)
    duplicates = [ids for ids in matches.values() if len(ids) > 1]
    return dict(schema=1, device=TARGET, captured=data["captured"], duplicateGroups=duplicates,
                unsupported=unsupported,
                sources={k: sources[k] for k in sorted(selected)}, switches=output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    target = ASSETS / "extensions.json"
    result = json.dumps(build(), ensure_ascii=False, indent=2) + "\n"
    if args.write:
        target.write_bytes(result.encode())
    elif target.read_text("utf-8") != result:
        raise SystemExit("Stale extensions.json. Review the source data before using --write.")

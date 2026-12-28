"""Build the read-only XSYD index from local public driver response captures."""
import argparse
import csv
from collections import defaultdict
import json
from pathlib import Path
import re

ASSETS = Path(__file__).resolve().parents[1] / "assets" / "hall-effect-switches"
AE64 = "1ca6:300a"


def load(path):
    return json.loads(path.read_bytes())


def read_product(source, row):
    vid, pid, board = (row[k].lower() for k in ("vid", "pid", "board"))
    if not re.fullmatch(r"[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{8}", f"{vid}-{pid}-{board}"):
        raise ValueError("Invalid capture identifier")
    prefix = f"-{vid}-{pid}-{board}.json"
    response = load(source / ("getAxisListV3" + prefix))
    if response["code"] != 200:
        raise ValueError(prefix)
    product = {"usb": vid + ":" + pid, "board": board}
    metadata = source / ("getKeyboardFirmware" + prefix)
    if metadata.exists():
        release = load(metadata).get("data") or {}
        if str(release.get("board_id")).lower() == board and release.get("name", "").strip():
            product["name"] = release["name"].strip()
            product["model"] = release["product_id"].strip()
    return product, response["data"]


def build(source):
    manifest = [json.loads(line) for line in (source / "results.ndjson").read_text("utf-8").splitlines()]
    local = {s["axisV2Id"]: s for s in load(ASSETS / "catalog.json")["switches"]}
    products, variants, appearances, artwork = {}, {}, defaultdict(set), {}
    identity = {}
    aliases = {}
    secondary = source / "usb-secondary-models.csv"
    if secondary.exists():
        with secondary.open(encoding="utf-8-sig", newline="") as handle:
            for row in csv.DictReader(handle):
                if row["scope"] == "USB alias only" and row["source_url"].startswith("https://letmedrive.cn/"):
                    aliases[row["usb"].lower()] = (row["secondary_name"], row["source_url"])
    for row in manifest:
        if row["status"] != 200 or not row.get("n"):
            continue
        product, groups = read_product(source, row)
        usb = product["usb"]
        if usb in products:
            raise ValueError("Duplicate keyboard " + usb)
        if not product.get("name") and usb in aliases:
            product["alias"], product["aliasSource"] = aliases[usb]
        products[usb] = product
        for group in groups:
            for switch in group["list"]:
                # Different products and categories can expose different calibration
                # variants of a single switch. Keep detail IDs, never join by name.
                for item in switch["aixsDetail"]:
                    key = item["axis_id"]
                    raw = (switch["axis_id"], switch["axis_name"].strip(), switch["magnetic_flux"],
                           item["axis_range_max"], item["axis_coefficient"])
                    if not 0 < key <= 65535 or identity.setdefault(key, (raw, switch["brand"])) != (raw, switch["brand"]):
                        raise ValueError(f"Conflicting detail {key} on {usb}")
                    vendor, name, flux, travel, coefficient = raw
                    record = variants.setdefault(key, dict(id=key, vendor=vendor, name=name,
                                                           brand=switch["brand"].strip(), travelUm=travel, flux=flux))
                    if key in local:
                        old = local[key]
                        if raw != (old["vendor"]["id"], old["vendor"]["name"], old["vendor"]["magneticFlux"],
                                   old["axisRangeMax"], old["axisCoefficient"]):
                            raise ValueError(f"Review local calibration {key}")
                        record["local"] = True
                    elif usb == AE64:
                        raise ValueError("Review new AE64 assignments with sync-switch-catalog.cjs first")
                    appearances[key].add(usb)
                    url = switch.get("image_url") or ""
                    if re.fullmatch(r"https://api\.sparklinkplayjoy\.com/images/\d+/[\w-]+\.(?:png|jpg|webp)", url):
                        filename = f"xsyd-{key}." + url.rsplit(".", 1)[1]
                        if (ASSETS / "images" / filename).is_file():
                            artwork[filename] = url
                            record["image"] = filename
    if AE64 not in products or len(products) < 2:
        raise ValueError("Expected both AE64 Pro and other keyboards")
    sets = {}
    for key in sorted(variants):
        members = tuple(sorted(appearances[key]))
        variants[key]["support"] = sets.setdefault(members, len(sets))
    return dict(schema=1, captured=max(r["utc"] for r in manifest)[:10],
                keyboards=[products[k] for k in sorted(products)],
                groups=list(sets), profiles=[variants[k] for k in sorted(variants)],
                artwork=[dict(file=k, source=artwork[k]) for k in sorted(artwork)])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("captures", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    data = build(args.captures)
    print(len(data["keyboards"]), "keyboards,", len(data["profiles"]), "profiles,",
          len({entry["vendor"] for entry in data["profiles"]}), "vendor switch IDs")
    if args.write:
        lines = ['{', '  "schema": 1,', '  "captured": "' + data["captured"] + '",']
        for field in ("keyboards", "groups", "profiles", "artwork"):
            lines.append('  "' + field + '": [')
            lines.append(",\n".join("    " + json.dumps(row, ensure_ascii=False) for row in data[field]))
            lines.append("  ]" if field == "artwork" else "  ],")
        (ASSETS / "compatibility.json").write_bytes(("\n".join(lines) + "\n}\n").encode())


if __name__ == "__main__":
    main()

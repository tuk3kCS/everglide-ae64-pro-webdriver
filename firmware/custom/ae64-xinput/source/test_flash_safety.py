"""Negative checks for the independent offline image audit."""
import argparse
import json
import struct
import zlib
from pathlib import Path

from verify_flash_safety import APP, APP_CEILING, BASELINE_END, HEADER, POLICY, check_image, sha


def manifest(image, scanner=None, encoder=None, features=(), endgame=()):
    if scanner is None:
        scanner = "factory" if image[HEADER+0x5fd0:HEADER+0x5fdc] == bytes.fromhex("130780043387e40292473e97") else "record-pointer+positive-finite"
    if encoder is None:
        encoder = "factory" if image[HEADER+0xa4f0:HEADER+0xa4f4] == bytes.fromhex("b316e800") else "lut4"
    return {"image_sha256": sha(image), "image_bytes": len(image), "payload_bytes": len(image) - HEADER,
            "logical_program_range": [APP, APP + len(image) - HEADER], "native_scanner": scanner,
            "native_rgb_encoder": encoder, "development_features": sorted(features), "endgame_features": sorted(endgame)}


def recalc(image):
    struct.pack_into("<II", image, 12, len(image) - HEADER, zlib.crc32(image[HEADER:]))
    return image


def word(data, offset, new):
    changed = bytearray(data)
    struct.pack_into("<I", changed, offset, new)
    return changed


def flip(data, offset):
    changed = bytearray(data)
    changed[offset] ^= 1
    return changed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("stock", "baseline", "candidate", "elf"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--manifest", type=Path)
    args = parser.parse_args()
    stock, baseline, image, elf = [getattr(args, k).read_bytes() for k in ("stock", "baseline", "candidate", "elf")]
    policy = json.loads(POLICY.read_text(encoding="utf-8"))
    features = set()
    for rule in policy["patches"]:
        if "feature" in rule:
            at = HEADER + int(rule["offset"], 16)
            signature = bytes.fromhex(rule["stock"])
            if image[at:at + len(signature)] != signature:
                features.add(rule["feature"])
    controls={"travel-math":0x62f6,"input-concurrency":0x57c0,"native-usb":0xf48e,"safe-mode":0xd962}
    endgame=tuple(label for label,at in controls.items() if
                  image[HEADER+at:HEADER+at+4]!=stock[HEADER+at:HEADER+at+4])
    build = json.loads(args.manifest.read_bytes()) if args.manifest else {}
    context = {field: build[field] for field in ("ep2_diagnostic","version","power_on_safe_mode","build_profile","qol_controls","rgb_overlap") if field in build}
    settings = {**manifest(image, features=features, endgame=endgame), **context}
    checked = check_image(stock, baseline, image, elf, settings)
    assert checked["within_baseline_footprint"] == (checked["logical_program_range"][1] <= BASELINE_END)
    assert not checked["flash_approved"] and checked["erase_sectors"] is None

    phoff, shoff = struct.unpack_from("<II", elf, 28)
    phsize, phnum, shsize, shnum = struct.unpack_from("<4H", elf, 42)
    sections = [shoff + shsize * i for i in range(shnum)]
    def field(offset, index):
        return struct.unpack_from("<I", elf, offset + 4 * index)[0]

    text = next(at for at in sections if field(at, 2) == 6)
    rodata = next(at for at in sections if field(at, 2) in (2, 0x32))
    bss = next(at for at in sections if field(at, 1) == 8 and field(at, 2) == 3)
    load = next(at for at in range(phoff, phoff + phnum * phsize, phsize)
                if field(at, 0) == 1 and field(at, 6) == 5)
    has_guard = checked["native_scanner"] != "factory"
    other_scanner = "factory" if has_guard else "record-pointer+positive-finite"
    has_lut = checked["native_rgb_encoder"] == "lut4"
    other_encoder = "factory" if has_lut else "lut4"
    cases = [
        ("wrong stock hash", "Wrong factory SHA-256", flip(stock, 17), image, elf, None),
        ("wrong board", "Wrong container or board", stock, flip(image, 4), elf, None),
        ("bad CRC", "Payload CRC mismatch", stock, flip(image, 16), elf, None),
        ("truncation", "Incorrect payload length", stock, image[:-1], elf, None),
        ("invalid huge length", "Incorrect payload length", stock, word(image, 12, 0xffffffff), elf, None),
        ("crosses inferred bank boundary", "crosses the application boundary", stock,
         recalc(bytearray(image.ljust(HEADER + APP_CEILING - APP + 1, b"\xff"))), elf, None),
        ("unauthorized stock modification", "Unauthorized application change", stock,
         recalc(flip(image, HEADER + 32)), elf, None),
        ("changed scanner branch", "Unauthorized application change", stock,
         recalc(flip(image, HEADER + 0x5fd7)), elf, None),
        ("wrong scanner mode", "Unauthorized application change" if has_guard else "Invalid JAL", stock, image, elf,
         {**manifest(image, features=features, endgame=endgame), "native_scanner": other_scanner}),
        ("changed travel classification site", "Invalid JAL" if has_guard else "Unauthorized application change",
         stock, recalc(flip(image, HEADER + 0x638a)), elf, None),
        ("changed LED encoder jump", "Invalid JAL" if has_lut else "Unauthorized application change",
         stock, recalc(flip(image, HEADER + 0xa4f0)), elf, None),
        ("wrong RGB encoder mode", "Unauthorized application change" if has_lut else "Invalid JAL",
         stock, image, elf, {**manifest(image, features=features, endgame=endgame), "native_rgb_encoder": other_encoder}),
        ("changed native brightness code", "Unauthorized application change",
         stock, recalc(flip(image, HEADER + 0xa45c)), elf, None),
        ("changed native keyboard traversal", "Unauthorized application change", stock,
         recalc(flip(image, HEADER + 0x56ac)), elf, None),
        ("changed inline context gate", "Unauthorized application change", stock,
         recalc(flip(image, HEADER + 0x56bc)), elf, None),
        ("bad active timed hook", "Invalid JAL", stock,
         recalc(flip(image, HEADER + 0x5744)), elf, None),
        ("out-of-policy jump target", "Invalid JAL", stock, recalc(flip(image, HEADER + 0x6e08 + 3)), elf, None),
        ("bad jump opcode", "Invalid JAL", stock, recalc(flip(image, HEADER + 0x6e08)), elf, None),
        ("ELF segment redirected", "Invalid loadable segment", stock, image, word(elf, load + 8, 0x80020000), None),
        ("ELF segment address overflow", "Invalid loadable segment", stock, image,
         word(word(elf, load + 8, 0xfffffff0), load + 12, 0xfffffff0), None),
        ("protected programmed range", "Allocated section exceeds", stock, image,
         word(elf, text + 12, APP_CEILING), None),
        ("overlapping sections", "Overlapping allocated sections", stock, image,
         word(elf, rodata + 12, field(text, 3)), None),
        ("out-of-range BSS", "Allocated section exceeds", stock, image, word(elf, bss + 12, 0x8b960), None),
        ("initialized writable data", "Unexpected allocated section", stock, image, word(elf, rodata + 8, 3), None),
        ("unexpected relocation", "unresolved relocations", stock, image, word(elf, rodata + 4, 4), None),
        ("stale candidate manifest", "Write-range manifest differs", stock, image, elf,
         manifest(baseline, checked["native_scanner"], checked["native_rgb_encoder"], features, endgame)),
        ("unknown development feature", "Invalid v0.16 comparison features", stock, image, elf,
         manifest(image, features=(*features, "unknown"), endgame=endgame)),
    ]
    if "adc-observation" in features:
        cases.extend((
            ("wrong relocated opcode", "Invalid instruction-RAM transfer", stock,
             recalc(flip(image, HEADER + 0x16e)), elf, None),
            ("wrong relocated destination", "Invalid instruction-RAM destination", stock,
             recalc(flip(image, HEADER + 0x230 + 3)), elf, None),
        ))
    if "adc-filter" in features:
        cases.append(("modified relocated filter", "Unauthorized application change", stock,
                      recalc(flip(image, HEADER + 0x270)), elf, None))
    if "profile-cycle" in features:
        cases.append(("wrong profile action handler", "Unauthorized application change", stock,
                      recalc(flip(image, HEADER + 0x17994)), elf, None))
    if endgame:
        rule = next(rule for rule in policy["endgame_patches"] if rule["feature"] in endgame)
        cases.append(("changed endgame jump", "Invalid JAL", stock,
                      recalc(flip(image, HEADER + int(rule["offset"], 16))), elf, None))
        cases.append(("unknown endgame feature", "Invalid v0.17", stock, image, elf,
                      manifest(image, features=features, endgame=(*endgame, "unknown"))))
    if "input-concurrency" in endgame:
        cases.append(("changed ownership padding", "Unauthorized application change", stock,
                      recalc(flip(image, HEADER + 0x57c4)), elf, None))
    if "safe-mode" in endgame:
        cases.append(("changed early startup hook", "Invalid JAL", stock,
                      recalc(flip(image, HEADER + 0xd962)), elf, None))
    if "native-usb" in endgame:
        cases.append(("changed auxiliary scheduler tail", "Unauthorized application change", stock,
                      recalc(flip(image, HEADER + 0x556e)), elf, None))
        if "safe-mode" in endgame:
            cases.append(("changed dual USB consumer", "Invalid JAL", stock,
                          recalc(flip(image, HEADER + 0x5e58)), elf, None))
            cases.append(("changed dual USB history continuation", "Invalid JAL", stock,
                          recalc(flip(image, HEADER + 0xb6b2)), elf, None))
    if build.get("ep2_diagnostic", {}).get("publisher") == "factory":
        cases.append(("changed factory PRIME hook", "Invalid JAL", stock,
                      recalc(flip(image, HEADER + 0xefb2)), elf, None))
    if build.get("qol_controls"):
        reference = build["symbols"]["qol_defaults"]["address"]
        ref_elf = field(rodata, 4) + reference - field(rodata, 3)
        ref_image = HEADER + reference - APP
        cases.append(("changed QoL defaults", "QoL defaults differ", stock,
                      recalc(flip(image, ref_image + 4)), flip(elf, ref_elf + 4), None))
        cases.append(("changed mouse publication hook", "Invalid JAL", stock, recalc(flip(image, HEADER + 0x55a4)), elf, None))
    if build.get("qol_controls")==2:
        cases.append(("changed released sentinel", "QoL defaults differ", stock,
                      recalc(flip(image, ref_image + 6)), flip(elf, ref_elf + 6), None))
        if build.get("rgb_overlap"):
            cases.append(("changed L19 hook", "Invalid JAL", stock, recalc(flip(image, HEADER + 0x9c78)), elf, None))
            cases.append(("changed L20 hook", "Invalid JAL", stock, recalc(flip(image, HEADER + 0x9f52)), elf, None))
    if checked["combined_image"]:
        if not build.get("qol_controls"):
            reference = build["symbols"]["power_on_references"]["address"]
            ref_elf = field(rodata, 4) + reference - field(rodata, 3)
            ref_image = HEADER + reference - APP
            cases.append(("changed linked recovery calibration", "recovery thresholds differ", stock,
                          recalc(flip(image, ref_image + 4)), flip(elf, ref_elf + 4), None))
        base_settings = {**manifest(image, checked["native_scanner"], checked["native_rgb_encoder"], features, endgame),
                         **context}
        if not checked["deferred_writeback_probe"]:
            mislabeled = {key: value for key, value in base_settings.items() if key != "build_profile"}
            mislabeled["version"] = "0.17.99.63"
            with_version = (("renamed combined build", "DeviceInfo identity", mislabeled),
                            ("renamed build with invalid fallback declaration", "missing features",
                             {**base_settings, "power_on_safe_mode": {"fixed_pair_only": True}}))
            for label, error, supplied in with_version:
                try:
                    check_image(stock, baseline, image, elf, supplied)
                except ValueError as exc:
                    assert error in str(exc), f"{label}: {exc}"
                else:
                    raise AssertionError(f"Accepted invalid image: {label}")
    try:
        check_image(stock, flip(baseline, 17), image, elf, manifest(image, features=features, endgame=endgame))
    except ValueError as exc:
        assert "Wrong recovery baseline SHA-256" in str(exc)
    else:
        raise AssertionError("Accepted a changed v0.12 recovery baseline")
    for label, error, factory, candidate, linked, supplied in cases:
        try:
            candidate_manifest = supplied or manifest(candidate, checked["native_scanner"],
                                                       checked["native_rgb_encoder"], features, endgame)
            check_image(factory, baseline, candidate, linked, {**candidate_manifest, **context})
        except ValueError as exc:
            assert error in str(exc), f"{label}: {exc}"
        else:
            raise AssertionError(f"Accepted invalid image: {label}")
    print(f"PASS: {len(cases)+1} malformed-image rejections; pinned baseline and absent hardware flash approval.")


if __name__ == "__main__":
    main()

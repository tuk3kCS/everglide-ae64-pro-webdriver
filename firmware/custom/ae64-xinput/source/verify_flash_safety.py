"""Independently audit an AE64 development image. Never opens a device."""
import argparse
import hashlib
import json
import struct
import zlib
from pathlib import Path

HEADER = 4096
BOARD = 0x0030000A
APP = 0x80021000
APP_CEILING = 0x80060000
BASELINE_END = 0x80044400
CAPTURED_MAX_CONTAINER = 149416
SECTOR_BYTES = 4096
PROGRAM_BYTES = 256
PATCH = 0x8003D000
SRAM = (0x8A960, 0x8B960)
POLICY = Path(__file__).with_name("flash-safety-policy.json")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def inside(start, size, lo, hi):
    return lo <= start <= hi and 0 <= size <= hi - start


def block(data, start, size):
    require(inside(start, size, 0, len(data)), "Truncated file range")
    return data[start:start + size]


def container(data):
    magic, board, header, length, crc = struct.unpack("<5I", block(data, 0, 20))
    require((magic, board, header) == (0xBEAF5AA5, BOARD, HEADER), "Wrong container or board")
    require(length > 0 and len(data) == HEADER + length, "Incorrect payload length")
    require(inside(APP, length, APP, APP_CEILING), "Payload crosses the application boundary")
    payload = data[HEADER:]
    require(zlib.crc32(payload) == crc, "Payload CRC mismatch")
    return payload


def elf_layout(data):
    hdr = struct.unpack("<16sHHIIIIIHHHHHH", block(data, 0, 52))
    ident, kind, machine, version, entry, phoff, shoff, flags, ehsize, phsize, phnum, shsize, shnum, shstr = hdr
    require(ident[:7] == b"\x7fELF\x01\x01\x01" and (kind, machine, version) == (2, 243, 1)
            and flags == 1, "Expected linked RV32IMAC ELF with ILP32 soft-float ABI")
    require((ehsize, phsize, shsize) == (52, 32, 40) and shstr < shnum, "Unexpected ELF table layout")
    phdrs = block(data, phoff, phsize * phnum)
    shdrs = list(struct.iter_unpack("<10I", block(data, shoff, shsize * shnum)))
    _, _, _, _, off, size, *_ = shdrs[shstr]
    names = block(data, off, size)

    def name(table, at):
        require(at < len(table), "Invalid ELF string offset")
        return table[at:table.index(0, at)].decode("ascii")

    sections = {}
    symbols = {}
    workspace_sizes = {}
    for s in shdrs:
        n, ty, sf, addr, off, size, link, _, _, entsize = s
        if not size:
            continue
        require(ty not in (4, 9, 19), "ELF has unresolved relocations")
        if sf & 2:
            label = name(names, n)
            expected = {".text": {(1, 6)}, ".rodata": {(1, 2), (1, 0x32)}, ".bss": {(8, 3)}}
            require((ty, sf) in expected.get(label, set()) and label not in sections,
                    "Unexpected allocated section or writable initialized data")
            lo, hi = SRAM if ty == 8 else (PATCH, APP_CEILING)
            require(inside(addr, size, lo, hi), "Allocated section exceeds its reservation")
            sections[label] = (addr, off, size, b"" if ty == 8 else block(data, off, size))
        if ty == 2:
            require(link < shnum and entsize == 16, "Invalid symbol table")
            st = shdrs[link]
            names_local = block(data, st[4], st[5])
            for sn, value, length, info, _, section in struct.iter_unpack("<IIIBBH", block(data, off, size)):
                label = name(names_local, sn) if sn else ""
                if label in ("ep2_trace", "config_upload"):
                    sizes = (408, 412) if label == "ep2_trace" else (412,)
                    require(info & 15 == 1 and length in sizes and
                            0 < section < shnum and name(names, shdrs[section][0]) == ".bss" and
                            inside(value, length, *SRAM), "Invalid USB diagnostic or upload workspace")
                    symbols[label] = value
                    workspace_sizes[label] = length
                if label in ("dma_reports", "transport"):
                    require(info & 15 == 1 and 0 < section < shnum and length > 0
                            and name(names, shdrs[section][0]) == ".bss" and inside(value, length, *SRAM),
                            "USB ownership object outside reserved SRAM")
                    symbols[label] = value
                    workspace_sizes[label] = length
                if label in ("stock_ep2_dtd_builder","stock_usb_prime","stock_recovery_restart","stock_recovery_uid"):
                    require(section == 0xfff1 and length == 0, "Invalid absolute publisher symbol")
                    symbols[label] = value
                if label == "qol_defaults":
                    require(info & 15 == 1 and length == 12 and 0 < section < shnum and
                            name(names, shdrs[section][0]) == ".rodata", "QoL defaults must be read-only")
                    symbols[label] = value
                if sn and info & 15 == 1 and name(names_local, sn) == "adc_sensor_to_slot":
                    require(length == 64 and 0 < section < shnum
                            and name(names, shdrs[section][0]) == ".rodata",
                            "ADC inverse table outside read-only flash")
                    symbols["adc_sensor_to_slot"] = value
                if label in ("power_on_references", "board_device_info.identity"):
                    require(info & 15 == 1 and 0 < section < shnum
                            and name(names, shdrs[section][0]) == ".rodata",
                            "Safe Mode references outside read-only flash")
                    symbols[label] = value
                if sn and info & 15 == 1 and name(names_local, sn) == "board_power_on_safe_usb_selected":
                    require(length == 1 and 0 < section < shnum
                            and name(names, shdrs[section][0]) == ".bss"
                            and inside(value, length, *SRAM), "Boot transport selector outside reserved SRAM")
                    symbols["board_power_on_safe_usb_selected"] = value
                if sn and length and info & 15 == 2 and 0 < section < shnum:
                    require(shdrs[section][2] == 6 and inside(value, length, shdrs[section][3],
                            shdrs[section][3] + shdrs[section][5]), "Function outside executable section")
                    symbols[name(names_local, sn)] = value
    require(sections.keys() == {".text", ".rodata", ".bss"}, "Missing required ELF sections")
    require(entry == symbols.get("board_usb_initialize"), "Unexpected ELF entry point")
    ranges = sorted((addr, addr + size) for addr, _, size, _ in sections.values())
    require(all(a[1] <= b[0] for a, b in zip(ranges, ranges[1:])), "Overlapping allocated sections")
    seen = set()
    for ty, off, va, pa, size, mem, perms, align in struct.iter_unpack("<8I", phdrs):
        if ty != 1:
            continue
        require(size <= mem and va == pa and inside(va, mem, 0, 2**32), "Invalid loadable segment")
        block(data, off, size)
        if off == 0 and size == mem == phoff + len(phdrs) and perms == 4 and va + mem <= SRAM[0]:
            # LLVM's read-only ELF-header mapping is metadata, not a programmed section.
            continue
        matches = [label for label, (addr, fileoff, length, contents) in sections.items()
                   if (va, off, mem, size, perms) == (addr, fileoff, length, len(contents),
                                                      {".text": 5, ".rodata": 4, ".bss": 6}[label])]
        require(len(matches) == 1 and matches[0] not in seen, "Unexpected loadable segment")
        seen.add(matches[0])
    require(seen == sections.keys(), "Incomplete loadable segment coverage")
    return sections, symbols, workspace_sizes


def check_image(factory, baseline, candidate, elf, manifest):
    policy = json.loads(POLICY.read_text(encoding="utf-8"))
    require(sha(factory) == policy["factory_sha256"], "Wrong factory SHA-256")
    require(sha(baseline) == policy["baseline_sha256"], "Wrong recovery baseline SHA-256")
    original, known, payload = map(container, (factory, baseline, candidate))
    require(APP + len(known) == BASELINE_END, "Inconsistent baseline footprint")
    require(candidate[:12] == factory[:12] and candidate[20:HEADER] == factory[20:HEADER],
            "Unauthorized container header changes")
    sections, symbols, workspace_sizes = elf_layout(elf)
    expected = bytearray(original)
    scanner = manifest.get("native_scanner")
    require(scanner in ("factory", "record-pointer+positive-finite"), "Missing or invalid native scanner mode")
    encoder = manifest.get("native_rgb_encoder")
    require(encoder in ("factory", "lut4"), "Missing or invalid native RGB encoder")
    features = manifest.get("development_features", [])
    allowed_features = {rule["feature"] for rule in policy["patches"] if "feature" in rule}
    require(isinstance(features, list) and all(isinstance(feature, str) and feature in allowed_features for feature in features)
            and len(set(features)) == len(features), "Invalid v0.16 comparison features")
    endgame = manifest.get("endgame_features", [])
    endgame_rules = policy.get("endgame_patches", [])
    allowed_endgame = {rule["feature"] for rule in endgame_rules} | {"timing"}
    require(isinstance(endgame, list) and all(isinstance(f, str) and f in allowed_endgame for f in endgame)
            and len(set(endgame)) == len(endgame)
            and ("native-usb" not in endgame or "input-concurrency" in endgame),
            "Invalid v0.17 comparison features")
    dual_usb = "native-usb" in endgame and "safe-mode" in endgame
    if dual_usb:
        require("adc-report-guard" in features and "board_adc_report_consumer" in symbols
                and "board_power_on_safe_usb_selected" in symbols,
                "Missing dual USB native consumer or boot selector")
    ep2 = manifest.get("ep2_diagnostic")
    probe = "deferred_probe_quiet" in symbols
    diagnostic_rules = []
    require(("ep2_trace" in symbols) == (ep2 is not None), "EP2 diagnostic manifest is missing or unexpected")
    if ep2 is not None:
        require(isinstance(ep2, dict) and ep2.get("publisher") in ("custom","factory"),
                "Unexpected EP2 diagnostic publisher")
        diagnostic_schema = ep2.get("trace_schema", 1)
        diagnostic_patch = {1: 3, 2: 4}.get(diagnostic_schema) if type(diagnostic_schema) is int else None
        expected_variants = (57,) if ep2["publisher"] == "factory" else (56, 58) if diagnostic_schema == 2 else (56,)
        diagnostic_versions = ({"0.17.5.64"} if probe else
                               {f"0.17.{diagnostic_patch}.{variant}" for variant in expected_variants})
        require(diagnostic_patch is not None and bool(ep2.get("deferred_writeback_probe")) == probe and
                set(endgame) == {"travel-math","input-concurrency","native-usb","safe-mode"} and
                manifest.get("power_on_safe_mode",{}).get("fixed_pair_only") and
                manifest.get("version") in diagnostic_versions and
                "config_upload" not in symbols and "ep2_trace" in symbols and
                sections[".bss"][0]+sections[".bss"][2]<=SRAM[1]-256 and
                ep2.get("snapshot_bytes") == workspace_sizes["ep2_trace"] == (408 if diagnostic_schema == 1 else 412),
                "Unexpected EP2 diagnostic image or RAM ownership")
        if ep2["publisher"] == "factory":
            require(symbols.get("stock_ep2_dtd_builder")==0x8002FE74 and
                    symbols.get("stock_usb_prime")==0x80034E26 and
                    "board_native_ep2_factory_prime" in symbols, "Unexpected factory publisher ABI")
            diagnostic_rules.append({"offset":"0xefb2","stock":"ef405067",
                                     "jal":"board_native_ep2_factory_prime","rd":1})
    if "adc-lookup" in features:
        selectors = struct.unpack_from("<126H", original, 0x1A638)
        native_selectors = [bank << 12 | mux << 8 | channel
                            for bank in range(2) for mux in range(8) for channel in range(4)]
        require(sorted(s for s in selectors if s != 0xffff) == native_selectors,
                "Invalid ADC selector inventory in factory image")
        table = bytes(selectors.index(selector) for selector in native_selectors)
        address, _, _, contents = sections[".rodata"]
        require("adc_sensor_to_slot" in symbols
                and block(contents, symbols["adc_sensor_to_slot"] - address, len(table)) == table,
                "Linked ADC inverse table differs from factory selectors")
    qol = "qol_latest" in symbols
    recovery = "recovery_start" in symbols
    overlap = "endgame_rgb_ripple" in symbols
    require(bool(manifest.get("rgb_overlap")) == overlap and (not overlap or recovery and dual_usb),
            "RGB overlap does not match linked image")
    if overlap:
        diagnostic_rules.append({"offset":"0x9c78","stock":"ef927ff6","jal":"endgame_rgb_ripple","rd":0})
        diagnostic_rules.append({"offset":"0x9f52","stock":"ef92dfc8","jal":"endgame_rgb_ripple","rd":0})
    require(manifest.get("qol_controls") == (2 if recovery else 1 if qol else None), "QoL build profile does not match linked image")
    if qol:
        require(set(features) == allowed_features and "safe-mode" in endgame and "board_qol_native_mouse" in symbols,
                "Missing QoL hooks")
        mouse_patch = policy["qol_mouse_patch"]
        endgame_rules = [r for r in endgame_rules if r["offset"] != mouse_patch["offset"]]
        diagnostic_rules.append({**mouse_patch, "jal": mouse_patch["dual_jal"] if dual_usb else mouse_patch["jal"]})
        address, _, _, contents = sections[".rodata"]
        identity = bytes((65, 69, 54, 52, 1, 0, 17, 5, 1) if dual_usb else (65, 69, 54, 52, 1, 0, 16, 1, 1))
        if recovery:
            identity = b"AE64\x01" + bytes((0,17,6,0) if overlap else (0,17,5,2) if dual_usb else (0,16,2,0))
        require("board_device_info.identity" in symbols and
                block(contents, symbols["board_device_info.identity"] - address, 9) == identity and
                ".".join(map(str, identity[5:])) == manifest.get("version"), "QoL DeviceInfo identity differs")
        require("qol_defaults" in symbols and block(contents, symbols["qol_defaults"] - address, 10) ==
                struct.pack("<I3H", 0, 65535 if recovery else 27000, 65535 if recovery else 50000, 500), "QoL defaults differ from the release profile")
    for rule in policy["patches"] + endgame_rules + diagnostic_rules:
        off = int(rule["offset"], 16)
        raw = bytes.fromhex(rule["stock"])
        require(block(original, off, len(raw)) == raw, "Factory patch signature mismatch")
        if "feature" in rule and rule["feature"] not in features and rule["feature"] not in endgame:
            continue
        if rule.get("feature") == "adc-report-guard" and "native-usb" in endgame:
            continue
        if "native_scanner" in rule and rule["native_scanner"] != scanner:
            continue
        if "native_rgb_encoder" in rule and rule["native_rgb_encoder"] != encoder:
            continue
        if dual_usb and rule.get("feature") == "native-usb":
            if rule.get("dual_stock"):
                continue
            require("dual_jal" in rule, f"Missing dual USB route at {off:#x}")
            rule = {"jal": rule["dual_jal"], "rd": rule.get("dual_rd", 1)}
        if "literal" in rule:
            patch = bytes.fromhex(rule["literal"])
        elif "pointer" in rule:
            patch = struct.pack("<I", symbols[rule["pointer"]])
        elif "runtime_tail" in rule:
            patch = block(payload, off, 8)
            upper, lower = struct.unpack("<II", patch)
            pc = int(rule["runtime_pc"], 16)
            require(pc == off - 0x4a and upper & 0xfff == 0x317 and lower & 0xfffff == 0x30067,
                    f"Invalid instruction-RAM transfer at {off:#x}")
            displacement = struct.unpack("<i", struct.pack("<I", upper & 0xfffff000))[0]
            low = lower >> 20
            target = (pc + displacement + (low - 4096 if low & 2048 else low)) & 0xffffffff
            require(target == symbols[rule["runtime_tail"]], f"Invalid instruction-RAM destination at {off:#x}")
        else:
            patch = block(payload, off, 4)
            word, = struct.unpack("<I", patch)
            delta = ((word >> 31) << 20) | (((word >> 12) & 255) << 12) | (((word >> 20) & 1) << 11) | (((word >> 21) & 1023) << 1)
            if delta & (1 << 20):
                delta -= 1 << 21
            require(word & 127 == 0x6F and word >> 7 & 31 == rule["rd"]
                    and APP + off + delta == symbols[rule["jal"]], f"Invalid JAL at {off:#x}")
            patch += bytes.fromhex(rule.get("pad", ""))
        require(len(patch) == len(raw), "Patch size differs from stock signature")
        expected[off:off + len(raw)] = patch
    end = max(addr + size for addr, _, size, content in sections.values() if content)
    require(APP + len(payload) == ((end + 7) & ~7), "Unexpected payload extent or padding")
    expected.extend(b"\xff" * (len(payload) - len(expected)))
    for addr, _, size, content in sections.values():
        if content:
            require(addr >= APP + len(original), "Extension overlaps original application")
            expected[addr - APP:addr - APP + size] = content
    require(expected == payload, "Unauthorized application change, padding, or ELF mismatch")
    write_range = [APP, APP + len(payload)]
    require(isinstance(manifest, dict) and manifest.get("image_sha256") == sha(candidate)
            and manifest.get("image_bytes") == len(candidate)
            and manifest.get("payload_bytes") == len(payload) and manifest.get("logical_program_range") == write_range,
            "Write-range manifest differs from the actual container")
    # Derive the combined layout from linked production features as well as the
    # declared build profile. Only the exact older research image keeps old bands.
    linked_combination = {"board_power_on_safe_usb_selected", "endgame_travel_clamp",
                          "board_endgame_publish_now", "board_native_usb_completion_capture"} <= symbols.keys()
    profile = manifest.get("build_profile")
    archived = sha(candidate) == "497948a57af8fc6a7b211eab19459f859b4abb858a133e314e1062ca81a675f1"
    combined = profile in ("combined-production", "combined-usb-probe") or probe or (
        linked_combination and ep2 is None and not archived)
    if combined:
        safe_mode = manifest.get("power_on_safe_mode", {})
        require(linked_combination and set(endgame) == {"travel-math", "input-concurrency", "native-usb", "safe-mode"}
                and set(features) == allowed_features and scanner == "record-pointer+positive-finite" and encoder == "lut4"
                and safe_mode.get("fixed_pair_only") and safe_mode.get("requires_released_pair")
                and ((ep2 is None and not probe and workspace_sizes.get("config_upload") == 412)
                     or (probe and ep2 is not None and workspace_sizes.get("ep2_trace") == 412))
                and (profile is None or profile == ("combined-usb-probe" if probe else "combined-production")),
                "Combined Endgame is missing features or the configuration workspace")
        address, _, _, contents = sections[".rodata"]
        require("board_device_info.identity" in symbols, "Combined Endgame has no linked DeviceInfo identity")
        identity = block(contents, symbols["board_device_info.identity"] - address, 9)
        require(identity[:5] == b"AE64\x01" and ".".join(map(str, identity[5:])) == manifest.get("version"),
                "Combined Endgame DeviceInfo identity differs from its manifest")
        references = struct.pack("<5H2B5H2B", 25519, 1, 27000, 50000, 65534, 21, 1,
                                 26449, 1, 27000, 50000, 65534, 111, 1)
        require(qol or "power_on_references" in symbols and
                block(contents, symbols["power_on_references"] - address, len(references)) == references,
                "Combined Endgame recovery thresholds differ from the requested ADC ranges")
        bss, _, size, _ = sections[".bss"]
        dma = symbols.get("dma_reports", 0)
        regions = sorted((symbols[key], symbols[key]+workspace_sizes[key]) for key in
                         ("dma_reports", "transport", "ep2_trace" if probe else "config_upload") if key in symbols)
        require(workspace_sizes.get("dma_reports") == 64 and not dma % 32 and
                (dma & 0xfff)+32+17 < 4096 and len(regions) == 3 and
                all(inside(lo, hi-lo, bss, bss+size) for lo, hi in regions) and
                all(a[1] <= b[0] for a, b in zip(regions,regions[1:])) and bss+size <= SRAM[1]-256,
                "Combined Endgame DMA allocations or static headroom differ from policy")
    if recovery:
        require(symbols.get("stock_recovery_restart")==0x8002e74a and
                symbols.get("stock_recovery_uid")==0x8002eca2 and
                block(payload,0xd74a,10)==bytes.fromhex("b70710f42947d8cffdbf"),
                "Invalid native software reset or UID binding")
        require(qol and not probe and ep2 is None and set(endgame) ==
                ({"travel-math","input-concurrency","native-usb","safe-mode"} if dual_usb else {"safe-mode"})
                and manifest.get("power_on_safe_mode",{}).get("fixed_pair_only") and
                workspace_sizes.get("config_upload")==412 and bool(dual_usb)==combined and
                scanner=="record-pointer+positive-finite" and encoder=="lut4",
                "Recovery production features or configuration workspace missing")
        require(sections[".bss"][0]+sections[".bss"][2] <= SRAM[1]-256, "Insufficient SRAM headroom")
    bank = APP - HEADER
    end = bank + len(candidate)
    program_end = (end + PROGRAM_BYTES - 1) & -PROGRAM_BYTES
    require(program_end <= APP_CEILING, "Bootloader program padding crosses the application boundary")
    return {"logical_program_range": write_range, "baseline_logical_program_range": [APP, BASELINE_END],
            "within_baseline_footprint": write_range[1] <= BASELINE_END,
            "within_captured_max_container": len(candidate) <= CAPTURED_MAX_CONTAINER,
            "captured_max_container_bytes": CAPTURED_MAX_CONTAINER,
            "transferred_container_bytes": len(candidate), "payload_bytes": len(payload),
            "bootloader_program_block_bytes": PROGRAM_BYTES, "padded_container_program_range": [bank, program_end],
            "bootloader_erase_sector_bytes": SECTOR_BYTES,
            "covered_sectors_lower_bound": (program_end - bank + SECTOR_BYTES - 1) // SECTOR_BYTES,
            "erase_sectors": None,
            "erase_status": "Geometry decoded from V1.0.4.0; complete updater command footprint and candidate acceptance require hardware.",
            "native_scanner": scanner, "native_rgb_encoder": encoder, "development_features": features,
            "endgame_features": endgame,
            "recovery_v2": recovery, "rgb_overlap": overlap,
            "static_ram_headroom": SRAM[1]-sections[".bss"][0]-sections[".bss"][2],
            "ownership_regions": {key: [symbols[key], count] for key,count in workspace_sizes.items()},
            "combined_image": combined, "deferred_writeback_probe": probe,
            "flash_approved": False, "sha256": sha(candidate)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("stock", "baseline", "image", "elf", "manifest"):
        parser.add_argument("--" + arg, required=True, type=Path)
    args = parser.parse_args()
    try:
        result = check_image(args.stock.read_bytes(), args.baseline.read_bytes(), args.image.read_bytes(),
                             args.elf.read_bytes(), json.loads(args.manifest.read_text(encoding="utf-8")))
    except (OSError, ValueError, KeyError, struct.error) as exc:
        parser.exit(1, f"Image rejected: {exc}\n")
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

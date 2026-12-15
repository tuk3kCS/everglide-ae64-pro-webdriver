"""Verify the exact linked QoL code with modeled factory RAM, flash and USB."""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import zlib

from unicorn import UC_ARCH_RISCV, UC_HOOK_CODE, UC_MODE_RISCV32, Uc
from unicorn.riscv_const import UC_RISCV_REG_MSTATUS, UC_RISCV_REG_PC, UC_RISCV_REG_X0

from bench_endgame_travel_math_rv32 import decode_jal
from bench_power_on_startup_rv32 import fixed_pair_cases, replay
from bench_transport_final_rv32 import Controller, TICK
from bench_v017_usb_transport import RING_CONTROL
from bench_v0175_writeback_rv32 import partial_cases, pending_cases

APP = 0x80021000
FLASH = 0x800b2000
STRIDE = 0x4000
SLOT = 0x1d10
STOP = 0x98000
SCRATCH = 0x97000
REG = lambda x: UC_RISCV_REG_X0 + x


def read_build(directory):
    manifest = json.loads((directory / "build-manifest.json").read_text(encoding="utf-8"))
    image = (directory / manifest["image"]).read_bytes()
    assert hashlib.sha256(image).hexdigest() == manifest["image_sha256"]
    return manifest, image[4096:]


def record(profile, revision, pressed, released, speed):
    data = struct.pack("<IHHHBB", revision, pressed, released, speed, 0xc1, profile)
    return data + struct.pack("<I", zlib.crc32(data))


def exercise(build, managed, held, released):
    manifest, payload = build
    symbols = {name: entry["address"] for name, entry in manifest["symbols"].items()}
    uc = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
    uc.mem_map(APP, 0x3f000)
    uc.mem_map(0x80000, 0x1a000)
    uc.mem_map(FLASH, STRIDE * 4)
    uc.mem_write(APP, payload)
    uc.mem_write(FLASH, bytes([255]) * (STRIDE * 4))
    uc.reg_write(REG(3), 0x80b00)
    uc.reg_write(UC_RISCV_REG_MSTATUS, 0x1808)
    saved_reports = []
    hook_count = 0
    program = 0x80033a42

    def mock(uc, pc, _length, _arg):
        nonlocal hook_count
        a0, a1, a2 = (uc.reg_read(REG(r)) for r in (10, 11, 12))
        if pc == program:
            assert (a0 - FLASH) % STRIDE == SLOT and a1 == 16 and not a2 % 4
            buf = bytes(uc.mem_read(a2, a1))
            before = uc.mem_read(a0, a1)
            assert all(a & b == b for a, b in zip(before, buf))
            uc.mem_write(a0, buf)
            hook_count += 1
        elif pc == 0x80033962:
            assert a0 == RING_CONTROL[4]
            saved_reports.append(bytes(uc.mem_read(a1, 5)))
        else:
            return
        uc.reg_write(UC_RISCV_REG_PC, uc.reg_read(REG(1)))

    uc.hook_add(UC_HOOK_CODE, mock)

    def call(name, *values):
        uc.reg_write(REG(2), 0x99000)
        uc.reg_write(REG(1), STOP)
        for i, value in enumerate(values):
            uc.reg_write(REG(10 + i), value)
        uc.emu_start(symbols[name], STOP, count=25000)
        assert uc.reg_read(UC_RISCV_REG_PC) == STOP, name
        return uc.reg_read(REG(10))

    def latest():
        call("qol_latest", SCRATCH)
        return struct.unpack("<IHHH", uc.mem_read(SCRATCH, 10))

    v2 = manifest.get("qol_controls") == 2
    assert latest() == ((0, 65535, 65535, 500) if v2 else (0, 27000, 50000, 500))
    for i, revision in enumerate((0xffffffff, 1, 3, 2)):
        uc.mem_write(FLASH + STRIDE * i + SLOT, record(i, revision, 28000 + i, 49000, 1000))
    assert latest() == (3, 28002, 49000, 1000)
    uc.mem_write(FLASH + STRIDE * 2 + SLOT + 15, b"\x00")
    assert latest() == (2, 28003, 49000, 1000)
    uc.mem_write(FLASH + STRIDE * 2 + SLOT, bytes([255]) * 16)
    uc.mem_write(SCRATCH, struct.pack("<IHHHxx", 4, 28000, 49000, 1250))
    assert call("qol_append", 2, SCRATCH, program) == 1
    assert hook_count == 1 and latest() == (4, 28000, 49000, 1250)
    uc.mem_write(SCRATCH, struct.pack("<IHHHxx", 5, 50000, 49000, 1250))
    assert call("qol_append", 1, SCRATCH, program) == 0 and hook_count == 1

    # Exact mouse patch, native ABI and relative-rate/absolute-byte behavior.
    pc = 0x800265a4
    target = decode_jal(payload, pc, 1)
    name = "board_dual_usb_publish_mouse" if managed else "board_qol_native_mouse"
    assert target == symbols[name]
    mouse_wire = bytes((4, 3, 1, 255, 253))
    uc.mem_write(SCRATCH, mouse_wire)
    call("board_qol_set_speed", 500)
    for tick in range(100, 1101, 3):
        uc.mem_write(TICK, struct.pack("<I", tick))
        call(name, RING_CONTROL[4], SCRATCH)
    assert sum(x[2] for x in saved_reports) == 500
    assert sum(struct.unpack("b", x[3:4])[0] for x in saved_reports) == -500
    assert all(x[:2] == mouse_wire[:2] and x[4] == mouse_wire[4] for x in saved_reports)
    assert bytes(uc.mem_read(SCRATCH, 5)) == mouse_wire
    uc.mem_write(TICK, struct.pack("<I", 1250))
    call(name, RING_CONTROL[4], SCRATCH)
    assert saved_reports[-1] == mouse_wire

    # Signed quantization retains the configured long-term rate at both ends.
    for speed in (50, 1250, 3000):
        call("board_qol_set_speed", speed)
        for tick in range(2000, 3001, 10):
            uc.mem_write(SCRATCH, mouse_wire)
            call("board_qol_motion", SCRATCH, tick)
            saved_reports.append(bytes(uc.mem_read(SCRATCH, 5)))
        assert sum(x[2] for x in saved_reports[-100:]) == speed

    if v2:
        evidence = recovery_cases(build, managed, held, released)
    else:
        # Boot classifier thresholds cover the full sampled range.
        for code, expected in ((26999, 2), (27000, 2), (27001, 3), (49999, 3), (50000, 0), (50001, 0)):
            capture = bytes((0x27, 12)) + struct.pack("<HHHBBHHHBB8x", code, code, 25123, 1, 21, code, code, 26123, 1, 111)
            uc.mem_write(SCRATCH, capture)
            uc.mem_write(SCRATCH + 32, struct.pack("<IHHHxx", 0, 27000, 50000, 500))
            assert call("power_on_classify", SCRATCH, 255, 0, 0, SCRATCH + 32) == expected, code

        # Whole startup wrapper through the two original USB decisions. Modified
        # but valid calibration is accepted by the adjustable classifier.
        captures = dict(fixed_pair_cases(released, held))
        single = 3 if managed else 0
        for case, reason in {"fully_released": 0, "both_fully_held": 2, "only_escape_held": single,
                             "only_space_held": single, "mid_travel": 3, "changed_escape_calibration": 2,
                             "missing_common_calibration": 3, "stale_dma": 3, "adc_fault": 3}.items():
            replay(bytes(4096) + payload, symbols, 0x1808, False, False, True, (captures[case][0], reason),
                   managed, profile_flash=[])
        replay(bytes(4096) + payload, symbols, 0x1808, False, False, True, (captures["fully_released"][0], 3),
               managed, profile_flash=[(FLASH + 3 * STRIDE + SLOT, record(3, 1, 27000, 52500, 500))])

        evidence = {"hash": manifest["image_sha256"], "record": "verified", "native_mouse": "verified",
                    "boot_scenarios": len(captures), "inclusive_threshold_cases": 6}
    if managed:
        transport = Controller(payload, manifest["symbols"])
        staging = 0x8083c
        transport.cpu.mem_write(staging, bytes((4, 3, 1, 255, 253)))
        transport.execute(transport.addr("board_qol_set_speed"), 500)
        transport.cpu.mem_write(0x8081c, bytes((0x10,)))
        transport.words(TICK, 10)
        transport.execute(transport.addr("board_native_usb_publish_aux"), RING_CONTROL[4], staging)
        transport.service()
        assert transport.packets[-1][1] == mouse_wire, transport.packets
        assert bytes(transport.cpu.mem_read(staging, 5)) == mouse_wire
        assert not (transport.cpu.mem_read(0x8081c, 1)[0] & 0x10)
        evidence["endgame_mouse"] = "verified"
        evidence["usb_partial"] = partial_cases(build)
        evidence["usb_pending"] = pending_cases(build, False)
    return evidence


def recovery_cases(build, managed, held, released):
    """Build records independently of firmware, run the exact startup hook and check both USB decisions."""
    manifest, payload = build
    symbols = {name: entry["address"] for name, entry in manifest["symbols"].items()}
    assert symbols["stock_recovery_uid"] == 0x8002eca2
    captures = dict(fixed_pair_cases(released, held))
    rest, chord = (captures[key][0] for key in ("fully_released", "both_fully_held"))
    bottom = tuple(struct.unpack_from("<H", rest, offset)[0] for offset in (6,14))
    minimum = tuple(struct.unpack_from("<H", rest, offset)[0] for offset in (2,10))
    maximum = tuple(struct.unpack_from("<H", chord, offset)[0] for offset in (4,12))
    assert all(0 < x <= 27000 for x in maximum) and all(50000 <= x < 65535 for x in minimum)
    uid = bytes(range(1,13))
    results = {}

    def run(label, capture, reason, *, pref=2, progress=3, authorized=True,
            sensor=bottom, identity=uid, corrupted=False, revision=7, blank=False, legacy=False):
        profile = []
        if not blank:
            profile.append((FLASH+SLOT,record(0,7,27000,50000,1250)))
            profile.append((FLASH+2*STRIDE+SLOT,record(2,8,27000,50000,875)))
        if not blank and not legacy:
            empty = (0,0)
            data = struct.pack("<I12s8HBBHI",0x32524341,uid,*(bottom if progress>=2 else empty),
                               *(minimum if progress>=2 else empty),*(maximum if progress==3 else empty),
                               27000,50000,pref,progress,0,revision)
            assert len(data) == 40
            profile.append((FLASH+0x1bc0,data+struct.pack("<I",zlib.crc32(data)^int(corrupted))))
        route = 2 if managed and authorized and reason==0 and pref==2 else 1
        safe = reason == 2 or (managed and (not authorized or reason == 3))
        model = {"uid":identity, "route":route, "safe":safe, "bottom":sensor}
        depths = [replay(bytes(4096)+payload,symbols,irq,False,False,True,(capture,reason),
                         managed,profile_flash=profile,recovery=model) for irq in (0x1800,0x1808)]
        results[label]={"route":route,"safe":safe,"reason":reason,"max_modeled_startup_stack":max(depths)}

    for name,(sample,reason) in captures.items():
        if name.startswith("only_"):
            reason=3
        run(name,sample,reason)
    run("factory_normal",rest,0,pref=1)
    run("factory_chord",chord,2,pref=1)
    run("unconfigured",rest,3,blank=True,authorized=False)
    inherited = 0 if managed else 3
    run("v1_record",rest,inherited,legacy=True,authorized=False)
    run("configured",rest,0,progress=1,authorized=False)
    run("rest_only",rest,0,progress=2,authorized=False)
    run("crc_error",rest,inherited,corrupted=True,authorized=False)
    run("changed_device",rest,inherited,identity=uid[::-1],authorized=False)
    run("empty_identity",rest,inherited,identity=bytes(12),authorized=False)
    run("revision_mismatch",rest,inherited,revision=6,authorized=False)
    run("changed_bottom",rest,3,sensor=(bottom[0]+1,bottom[1]),authorized=False)
    for label,code,reason in (("min",0,3),("pressed",27000,2),("above_pressed",27001,3),
                              ("below_rest",49999,3),("rest",50000,0),("max",65535,3)):
        sample=bytearray(chord)
        for index in (2,10):
            struct.pack_into("<HH",sample,index,code,code)
        run(label,bytes(sample),reason)
    return {"hash":manifest["image_sha256"],"elf_sha256":manifest["elf_sha256"],
            "record":"v1 compatible plus CRC-protected ACR2 at slot 0 +0x1bc0",
            "native_mouse":"verified","startup_cases":results,"startup_runs":len(results)*2,
            "captures":{"held":list(chord),"released":list(rest)},
            "scope":"Linked RV32, replayed sensor data, modeled UID, flash, calibration and transfers. No physical tests."}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for option in ("v16", "v17", "held", "released", "output"):
        parser.add_argument("--" + option, required=True, type=Path)
    parser.add_argument("--beta",type=Path)
    args = parser.parse_args()
    results = {name: exercise(read_build(getattr(args, name)), name == "v17", args.held, args.released)
               for name in ("v16", "v17")}
    if args.beta:
        results["beta"] = exercise(read_build(args.beta),True,args.held,args.released)
    args.output.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    print("PASS: linked QoL storage, thresholds, native and Endgame mouse, cold start and USB writeback.")

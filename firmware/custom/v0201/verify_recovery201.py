"""Offline XS117 staging, update, rollback and interrupted-update replay.

The private loader stays local. Only its digest and test outcomes are reported.
SPDX-License-Identifier: MIT
"""
import json
from pathlib import Path
import sys

if not __debug__:
    raise RuntimeError("Run with Python assertions enabled")

ROOT = Path(__file__).resolve().parent
PREVIOUS = ROOT.parent / "v020"
# The v018 lighting fixture and v020 boundary fixture both import a
# different top-level "build". Keep either suite usable in either order.
previous_path = sys.path.copy()
previous_build = sys.modules.pop("build", None)
try:
    sys.path.insert(0, str(PREVIOUS / "audit"))
    import verify_boundary as v
finally:
    sys.path[:] = previous_path
    if previous_build is None:
        sys.modules.pop("build", None)
    else:
        sys.modules["build"] = previous_build

PACKET, PAGE = 56, 256
VARIANTS = (
    ("", "build-manifest.json", v.PIN_020),
    ("-non-SOCDv2", "non-socdv2-manifest.json",
     "9f6a25206fb7b61efd72ede300f87ac9cb7ba63a48219989b121351eb07ee25a"),
)


def run():
    boot = v.boot
    low = v.pinned(v.FIRMWARE / "stock firmware" / "ae64-pro-flash-80000000-8001ffff.bin", v.PIN_LOW)
    assert len(low) == v.LOW_SIZE and boot.FLASH + len(low) == boot.ACTIVE == v.BASE
    assert boot.BANK == v.BANK and boot.BACKUP == v.BASE + v.BANK
    images = {
        "0.1.0.0": v.pinned(next(v.FIRMWARE.glob("XS117*_v0.1.0.0_*.bin")), v.PIN_010),
        "0.1.3.0": v.pinned(next(v.FIRMWARE.glob("XS117*_v0.1.3.0_*.bin")), v.PIN_013),
    }
    stock = tuple(images)
    parent = json.loads((PREVIOUS / "build-manifest.json").read_bytes())
    assert parent["sha256"] == v.PIN_020
    symbols, pairs = {}, {}
    for i, (suffix, manifest, pin) in enumerate(VARIANTS):
        old, new = f"0.20.0.{i}", f"0.20.1.{i}"
        m = json.loads((ROOT / manifest).read_bytes())
        assert m["version"] == new and m["name"] == f"AE64-Pro-v0.20.1{suffix}.candidate"
        images[old] = v.pinned(PREVIOUS / f"AE64-Pro-v0.20{suffix}.candidate", pin)
        images[new] = v.pinned(ROOT / m["name"], m["sha256"])
        symbols[old], symbols[new] = parent["symbols"], m["symbols"]
        pairs[new] = old
    assert len(set(images.values())) == len(images)
    staged = {}
    for name, image in images.items():
        v.header(image)
        # Executes the application vendor dispatcher, 08 01 handler and
        # full-bank copy. The inherited fixture poisons unused tail bytes.
        staged[name] = v.stage(image, symbols.get(name))

    def protected(machine, backup):
        assert machine.cpu.mem_read(boot.FLASH, len(low)) == low and machine.backup() == backup
        for addr, length in machine.erased + machine.programmed:
            assert v.BASE <= addr < addr + length <= boot.BACKUP

    def begin(src):
        marker, backup = staged[src]
        machine = boot.Recovery(low, marker, backup)
        assert machine.run(boot.STARTUP) == 0
        assert machine.erased == [(v.BASE, v.SECTOR)] and not machine.programmed
        assert machine.active(v.SECTOR) == b"\xff" * v.SECTOR
        protected(machine, backup)
        machine.erased.clear()
        return machine, backup

    def restore(active, backup):
        reboot = boot.Recovery(low, active, backup)
        assert reboot.run(boot.STARTUP) == 1
        assert reboot.erased == [(v.BASE, v.BANK)] and reboot.active() == backup
        protected(reboot, backup)

    routes, interruptions = {}, {}
    for new, old in pairs.items():
        for other in (*stock, old, *pairs):
            if other == new:
                continue
            for src, dst in ((other, new), (new, other)):
                route = f"{src} -> {dst}"
                if route in routes:
                    continue
                data = images[dst]
                total = (len(data) + PACKET - 1) // PACKET
                machine, backup = begin(src)
                assert machine.transfer(data) == total and machine.validate() == 1
                assert machine.active(len(data)) == data
                assert machine.erased == [(v.BASE + i, v.SECTOR) for i in range(0, len(data), v.SECTOR)]
                assert machine.programmed == [(v.BASE + i, PAGE) for i in range(0, len(data), PAGE)]
                trace = machine.handoff(v.SECTOR)
                assert trace["handoff_entered"] and trace["entry_visits"] == 1 and not trace["recovery_entered"]
                assert trace["final_pc"] == hex(v.BASE + v.SECTOR)
                protected(machine, backup)
                routes[route] = dict(packets=total, sectors=len(machine.erased), blocks=len(machine.programmed),
                                     last_erase_byte=hex(sum(machine.erased[-1]) - 1), entry=trace["final_pc"])

        # Interrupt both directions, including the first complete new page
        # past the old 51-sector limit. A page-aligned image may already be
        # bootable upon receiving its last packet, before explicit validation.
        boundary = ((len(images[old]) + v.SECTOR - 1) // v.SECTOR) * v.SECTOR
        assert boundary == 51 * v.SECTOR and boundary + PAGE < len(images[new]) <= boundary + v.SECTOR
        for src, dst in ((old, new), (new, old), ("0.1.3.0", new), (new, "0.1.3.0")):
            data = images[dst]
            total = (len(data) + PACKET - 1) // PACKET
            stops = {1, total // 2, total - 1}
            if len(data) % PAGE:
                stops.add(total)
            first_new = (boundary + PAGE + PACKET - 1) // PACKET
            if src == old:
                stops.update((boundary // PACKET, first_new - 1, first_new))
            results = []
            for count in sorted(stops):
                partial, backup = begin(src)
                assert partial.transfer(data, count) == count
                protected(partial, backup)
                if src == old and count in (first_new - 1, first_new):
                    assert len(partial.programmed) == boundary // PAGE + int(count == first_new)
                    assert len(partial.erased) == boundary // v.SECTOR + int(count == first_new)
                restore(partial.active(), backup)
                results.append(dict(packets=count, sectors=len(partial.erased), blocks=len(partial.programmed)))
            interruptions[f"{src} -> {dst}"] = results

        bad = boot.with_bad_crc(images[new])
        restore(bad, staged[old][1])
        broken = boot.Recovery(low, bad, bad)
        before = broken.backup()
        assert broken.run(boot.STARTUP) == 0 and not broken.erased and not broken.programmed
        protected(broken, before)

    assert len(routes) == 14 and len(interruptions) == 8
    return dict(result="PASS", hardware=False, loader_sha256=v.PIN_LOW,
                images={name: v.digest(data) for name, data in images.items()},
                linked_backup_blocks=v.BANK // PAGE, transfers=len(routes), routes=routes,
                interrupted_restores=sum(map(len, interruptions.values())), interruptions=interruptions,
                bad_crc_restores=len(pairs), both_invalid_stayed_in_recovery=len(pairs),
                low_unchanged=True, backup_unchanged=True,
                scope="Unicorn with modeled NOR and resets. Handoff stops at application entry.")


if __name__ == "__main__":
    print(json.dumps(run()))

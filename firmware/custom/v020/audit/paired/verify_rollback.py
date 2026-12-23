"""Replay XS117 recovery for the disabled SOCDv2 build entirely in Unicorn.
SPDX-License-Identifier: MIT

Native 08 01 staging, loader validation, handoff and interrupted transfer
recovery. The board, NOR device and USB endpoints are never accessed.
"""
import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT/'audit'))
import verify_boundary as v
import variant20 as paired

ENABLED = '0.20.0.0'
DISABLED = '0.20.0.1'
CAPTURE = v.FIRMWARE/'stock firmware'/'ae64-pro-flash-80000000-8001ffff.bin'


def run(path):
    low = v.pinned(path, v.PIN_LOW)
    assert len(low) == v.LOW_SIZE and v.boot.ACTIVE == v.BASE
    assert v.boot.FLASH + len(low) == v.BASE and v.boot.BANK == v.BANK
    assert v.boot.BACKUP == v.BASE+v.BANK
    parent = json.loads((ROOT/'build-manifest.json').read_bytes())
    variant = json.loads((ROOT/'non-socdv2-manifest.json').read_bytes())
    assert parent['sha256'] == variant['base_sha256'] == paired.PARENT_SHA
    assert variant['sha256'] == paired.VARIANT_SHA
    assert parent['version'] == ENABLED and variant['version'] == DISABLED
    images = {
        '0.1.0.0': v.pinned(next(v.FIRMWARE.glob('XS117*_v0.1.0.0_*.bin')), v.PIN_010),
        '0.1.3.0': v.pinned(next(v.FIRMWARE.glob('XS117*_v0.1.3.0_*.bin')), v.PIN_013),
        ENABLED: v.pinned(paired.BASE, paired.PARENT_SHA),
        DISABLED: v.pinned(paired.OUTPUT, paired.VARIANT_SHA),
    }
    assert images[DISABLED] == paired.build()[0]
    staged = {}
    for name, image in images.items():
        v.header(image)
        staged[name] = v.stage(image, parent['symbols'] if name in (ENABLED, DISABLED) else None)

    def protected(machine, backup):
        assert machine.cpu.mem_read(v.boot.FLASH, len(low)) == low
        assert machine.backup() == backup
        for addr, length in machine.erased + machine.programmed:
            assert v.BASE <= addr < addr+length <= v.BASE+v.BANK

    def begin(name):
        marker, backup = staged[name]
        machine = v.boot.Recovery(low, marker, backup)
        assert not machine.run(v.boot.STARTUP)
        assert machine.erased == [(v.BASE, v.SECTOR)]
        assert machine.active(v.SECTOR) == b'\xff'*v.SECTOR
        protected(machine, backup)
        machine.erased.clear()
        return machine, backup

    def restore(image, backup):
        reboot = v.boot.Recovery(low, image, backup)
        assert reboot.run(v.boot.STARTUP) == 1
        assert reboot.erased == [(v.BASE, v.BANK)] and reboot.active() == backup
        protected(reboot, backup)

    routes = {}
    interrupted = 0
    for other in ('0.1.0.0', '0.1.3.0', ENABLED):
        for src, dst in ((other, DISABLED), (DISABLED, other)):
            machine, backup = begin(src)
            data = images[dst]
            packets = (len(data)+55)//56
            assert machine.transfer(data) == packets and machine.validate() == 1
            assert machine.active(len(data)) == data
            assert machine.erased == [(v.BASE+i, v.SECTOR) for i in range(0, len(data), v.SECTOR)]
            assert machine.programmed == [(v.BASE+i, 256) for i in range(0, len(data), 256)]
            trace = machine.handoff(v.SECTOR)
            assert trace['handoff_entered'] and trace['entry_visits'] == 1 and not trace['recovery_entered']
            protected(machine, backup)
            routes[src+' -> '+dst] = dict(packets=packets, sectors=len(machine.erased),
                                          blocks=len(machine.programmed), entry=trace['final_pc'])
            if other == '0.1.3.0':
                # Simulate a reset after a complete chunk and before validation.
                for stop in (1, packets//2, packets):
                    part, original = begin(src)
                    assert part.transfer(data, stop) == stop
                    protected(part, original)
                    restore(part.active(), original)
                    interrupted += 1
    restore(v.boot.with_bad_crc(images[DISABLED]), staged[ENABLED][1])
    assert len(routes) == 6 and interrupted == 6
    return dict(sha256=paired.VARIANT_SHA, parent_sha256=paired.PARENT_SHA, hardware=False,
                loader_sha256=v.PIN_LOW, transfers=len(routes), interrupted_restores=interrupted,
                sectors=(len(images[DISABLED])+v.SECTOR-1)//v.SECTOR,
                linked_backup_blocks=v.BANK//256, low_unchanged=True, backup_unchanged=True,
                bad_crc_restored=True, routes=routes, result='PASS')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--boot', type=Path, default=CAPTURE, help='Private XS117 recovery capture.')
    print(json.dumps(run(parser.parse_args().boot)))

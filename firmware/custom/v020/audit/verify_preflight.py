"""Linked v0.20 gamepad snapshot validation before a native keymap erase.
SPDX-License-Identifier: MIT

Use the linked preparation and commit functions, the native XS117 save, and
in-memory flash services. Force an active-slot change at four distinct
boundaries. No checks here imply rollback once the erase has begun.
"""
import json
import struct

import verify_boundary as v
import verify_lighting as l
import verify_restore as r

SOURCE = 0x93000
KEYMAP = 0x85a40
FLASH = 0x800a0000
REVISION = 1234


def fixture(app, seed, p):
    t = l.Fixture(*app, flash=seed, profile=p)
    assert not t.ops and t.flash() == seed
    # The candidate keymap intentionally differs from the saved copy.
    # A spurious save will be observable even if its trailers are valid.
    t.write(KEYMAP, 19+p, 2)
    return t


def save(t, symbols, wire):
    t.cpu.mem_write(SOURCE, wire)
    t.call(symbols['save_active_trailers_impl'], SOURCE, REVISION, 1, REVISION, 0, 0, 0, 0)
    return t.cpu.reg_read(v.reg.UC_RISCV_REG_A0)


def refused(t, seed, symbols, wire):
    assert not save(t, symbols, wire)
    assert not t.ops and t.flash() == seed


def inject(t, pc, change):
    hits = []

    def interrupt(cpu, address, size, data):
        assert not t.ops and not hits
        hits.append(address)
        change()

    t.cpu.hook_add(v.uc.UC_HOOK_CODE, interrupt, begin=pc, end=pc)
    return hits


def expected(seed, p, wire):
    want = bytearray(seed)
    base = l.keymap(p)-FLASH
    struct.pack_into('<H', want, base+8, 19+p)
    want[base+0x1c00:base+0x1cf0] = r.record(wire, p, REVISION, 1)
    want[base+0x1d00:base+0x1d10] = l.checked(struct.pack('<4s4BI', b'GPU1', 1, p, 1, 0, REVISION))
    return bytes(want)


def run(paired=False):
    meta = json.loads((l.D/'build-manifest.json').read_bytes())
    symbols = meta['symbols']
    digest=meta['sha256']
    image = v.pinned(l.D/'AE64-Pro-v0.20.candidate', digest)
    if paired:
        variant=json.loads((l.D/'non-socdv2-manifest.json').read_bytes())
        assert variant['base_sha256']==digest
        digest=variant['sha256']
        image=v.pinned(l.D/'AE64-Pro-v0.20-non-SOCDv2.candidate',digest)
    app = image, symbols
    offset = symbols['default_profile']-v.BASE
    default = image[offset:offset+208]
    invalid = [record[32:] for category, _, record in r.fixtures(default) if category == 'semantic']
    # Populate all four erase pairs, including per-profile Main RGB.
    initial = bytearray(l.seeded(app))
    for p in range(4):
        rgb = l.keymap(p)-FLASH+0x1d20
        initial[rgb:rgb+376] = l.mrg(p, 9, l.matrix(l.payload(p+1)))
    seed = bytes(initial)
    rejects = switches = snapshots = 0
    for p in range(4):
        wire = r.edit(default, 16, 42+p)
        t = fixture(app, seed, p)
        for broken in invalid:
            refused(t, seed, symbols, broken)
            rejects += 1
        for point in ('gp_prepare_wire', 'gp_wire_decode', 'commit_active_trailers', 'main_rgb_read'):
            t = fixture(app, seed, p)
            hits = inject(t, symbols[point], lambda: t.write(l.ACTIVE, (p+1) % 4, 1))
            refused(t, seed, symbols, wire)
            assert hits == [symbols[point]], point
            switches += 1
        # Mutate only the original caller buffer after the private copy.
        # The stored record must match the validated snapshot byte for byte.
        for point in ('gp_wire_decode', 'commit_active_trailers', 'main_rgb_read'):
            t = fixture(app, seed, p)
            hits = inject(t, symbols[point], lambda: t.cpu.mem_write(SOURCE, bytes(208)))
            assert save(t, symbols, wire) == 1
            assert hits == [symbols[point]] and t.mem(SOURCE, 208) == bytes(208)
            assert [op for op in t.ops if op[1] == 8192] == [(l.keymap(p), 8192)]
            assert t.flash() == expected(seed, p, wire), (p, point)
            snapshots += 1
    assert (rejects, switches, snapshots) == (92, 16, 12)
    return dict(sha256=digest, hardware=False, invalid_configs=rejects,
                profile_switches=switches, snapshot_mutations=snapshots,
                erases_on_rejection=0, result='PASS')


if __name__ == '__main__':
    if not __debug__:
        raise SystemExit('Enable assertions to run this test.')
    print(json.dumps(dict(run(),paired=run(paired=True))))

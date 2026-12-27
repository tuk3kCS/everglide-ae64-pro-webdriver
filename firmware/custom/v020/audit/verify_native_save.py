"""Readback checks on the linked XS117 keymap writer. No physical flash or USB.
SPDX-License-Identifier: MIT
"""
import json
from pathlib import Path

import verify_boundary as v
import verify_coalescing as c
import verify_lighting as l

BODY = 5796
PROOF, PROOF_BYTES = 0x1bc0, 44
# Each fault targets one native program call. Both calls still return normally.
FAULTS = {
    'omit_magic': (0, None), 'omit_body': (8, None),
    'magic_0': (0, 0), 'magic_3': (0, 3), 'magic_4': (0, 4), 'magic_7': (0, 7),
    'body_start': (8, 0), 'body_middle': (8, BODY//2), 'body_end': (8, BODY-1),
}


def damage(original, bit_byte):
    if bit_byte is None:
        return b'\xff' * len(original)
    return original[:bit_byte] + bytes([original[bit_byte] ^ 1]) + original[bit_byte+1:]


class FaultDevice(c.Device):
    fault = None

    def service(self, cpu, pc, size, opaque):
        if pc == v.BASE+0x1592a and self.fault:
            addr, n = [cpu.reg_read(v.reg.UC_RISCV_REG_A0+i) for i in (0, 1)]
            off, at = FAULTS[self.fault]
            if addr == self.slot+off:
                assert n == (BODY if off else 8)
                # Apply the same address and erased-region checks as a nominal
                # program, then model an omission or bad bit before returning.
                super().service(cpu, pc, size, opaque)
                cpu.mem_write(addr, damage(self.mem(addr, n), at))
                self.injections += 1
                return
        super().service(cpu, pc, size, opaque)


def run_case(app, seed, profile, main, fault):
    t = FaultDevice(app, seed, profile)
    slot = t.slot = l.keymap(profile)
    t.fault = fault
    status = app[1]['fn_save_ok']
    # A failure must also overwrite a previous success, and vice versa.
    t.write(status, int(bool(fault)), 1)
    c.keys(t, profile)
    if main:
        c.colors(t, profile)
    t.advance(0)
    t.advance(500)
    assert not t.ops
    t.advance(1)
    ident = profile, main, fault
    assert t.injections == int(bool(fault)), ident
    assert t.mem(status, 1) == bytes([int(not fault)]), ident
    assert c.erases(t) == [(hex(slot), 8192)], ident
    assert t.ops[:3] == [(slot, 8192), (slot+8, BODY), (slot, 8)], ident
    assert c.timers(t) == (0, 0)
    proof_writes = [(a,n) for a,n in t.ops if a == slot+PROOF]
    want = bytearray(c.expected(seed, profile, main=main))
    base = slot-c.FLASH
    if fault:
        off, at = FAULTS[fault]
        start = base+off
        end = start + (BODY if off else 8)
        want[start:end] = damage(want[start:end], at)
        if not profile:
            assert want[base+PROOF:base+PROOF+4] == b'ACR2'
            want[base+PROOF:base+PROOF+PROOF_BYTES] = b'\xff'*PROOF_BYTES
    if profile or fault:
        assert not proof_writes, ident
    else:
        assert proof_writes == [t.ops[-1]] == [(slot+PROOF, PROOF_BYTES)]
    # Exact synthetic region equality also checks all other profiles, other
    # trailers, legacy Main, the strip palette and gaps in the native sector.
    assert t.flash() == bytes(want), ident
    if not fault:
        fresh = l.Fixture(*app, flash=t.flash(), profile=profile)
        c.read_keys(fresh, profile, 0)
        assert fresh.mem(l.MAIN, 360) == l.matrix(l.payload(profile+(1 if main else 10)))
        assert not fresh.ops


def main():
    app = l.images()['candidate']
    seed = c.seed_flash(app)
    successes = rejected = withheld = 0
    for p in range(4):
        for combined in (False, True):
            run_case(app, seed, p, combined, None)
            successes += 1
            for fault in FAULTS:
                run_case(app, seed, p, combined, fault)
                rejected += 1
                withheld += int(p == 0)
    assert (successes, rejected, withheld) == (8, 72, 18)
    elf = v.pinned(l.D/'AE64-Pro-v0.20.elf', v.PIN_ELF)
    report = dict(sha256=v.digest(app[0]), elf_sha256=v.digest(elf), hardware=False,
                  script_sha256=v.digest(Path(__file__).read_bytes()),
                  paths=['keymap', 'keymap and Main RGB'], profiles=4, faults=list(FAULTS),
                  successes=successes, rejected=rejected, proof_withheld=withheld,
                  all_neighbors_preserved=True,
                  scope='Synthetic XS117 flash. Readback detects native damage, without rollback.')
    (v.HERE/'native-save-results.json').write_bytes((json.dumps(report, indent=2)+'\n').encode())
    print('PASS', report['sha256'], successes, 'save/reload cases,', rejected,
          'bad writes detected,', withheld, 'recovery proofs withheld')


if __name__ == '__main__':
    main()

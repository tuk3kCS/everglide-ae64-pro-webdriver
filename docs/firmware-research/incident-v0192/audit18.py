"""Offline XS117 ordinary key replay. Run with Python -B and Unicorn 2.1.4."""
from pathlib import Path
import json
import struct
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'firmware/custom/v018'))
from input_verify import (APP, STOP, CLOCK, Board, NATIVE, TARGET, calibrate,
                          cfg, key, pos, reg, sample, sha, uc)

assert __debug__
assert sha(TARGET) == '13c9716519ddfbd7d7a614c4a00e6ddd3f42bce888256015738ca3db911a6f11'
assert sha(NATIVE) == 'f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81'
for start, end in [(0x104a, 0x204a), (0x58f4, 0x5e00), (0x7400, 0x7480),
                   (0x7900, 0x7d62), (0x8cbc, 0x8cd8)]:
    assert TARGET[start:end] == NATIVE[start:end]
I, O, V = 50, 51, 89
CODES = {I: 12, O: 18, V: 25}
TOKENS = {I: 27, O: 30, V: 30}


def exercise(data, adc, case, k=O, dz=0, mode=0):
    b = Board(data)
    b.u.mem_map(0, 4096)
    b.put(0, b.read(APP+0x104a, 4096))
    calibrate(b, mode)
    present = [j for j, s in enumerate(b.sels) if s != 65535]
    assert len(present) == 64
    for j in present:
        b.put(cfg(j), data[0x1db88+2*j:0x1db8a+2*j])
        b.put(cfg(j)+26, struct.pack('<HH', dz, dz))
    assert {j:b.get(cfg(j), 2) for j in CODES} == CODES
    for token, slots in [(27, [I]), (30, [O,V])]:
        assert [j for j in present if (j//21+1)*(j%21+1) == token] == slots
    for i in range(64):
        b.set(0x876d0+4*i, 26000, 4)
        b.set(0x875d0+4*i, 26000*4, 4)

    def ledger():
        count = b.get(0x8dd10, 4)
        assert count <= 128
        return sorted(tuple(b.read(0x810e8+2*i, 2)) for i in range(count))

    calls, reports, states = [], [], []
    def trace(u, pc, *unused):
        if pc == APP+0x5dee:
            # Actual NKRO bits after composition, excluding the equal-cache exit.
            bits = b.get(0x81306, 16)
            usages = [i+4 for i in range(128) if bits >> i & 1]
            assert usages == sorted(set(code for code, owner in ledger()))
            if not reports or reports[-1] != usages:
                reports.append(usages)
        else:
            edge = ['down' if pc == APP+0x58f4 else 'up',
                    u.reg_read(reg.UC_RISCV_REG_A0), u.reg_read(reg.UC_RISCV_REG_A1)]
            if not calls or calls[-1] != edge:
                calls.append(edge)
    for off in (0x58f4, 0x5a5a, 0x5dee):
        b.u.hook_add(uc.UC_HOOK_CODE, trace, begin=APP+off, end=APP+off)

    frame = 0
    def run(n, values):
        nonlocal frame
        for _ in range(n):
            for j, raw in values.items():
                if adc:
                    s = b.sels[j]
                    index = (s>>12)*32 + (s>>8 & 15)*4 + (s & 255)
                    b.set(0x876d0+4*index, raw, 4)
                else:
                    sample(b, j, raw)
            if adc and frame >= 56:
                b.call(0x124-APP)
            b.set(CLOCK, 30007+frame*7, 4)
            frame += 1
            u = b.u
            for r, v in [(reg.UC_RISCV_REG_GP, 0x80b00), (reg.UC_RISCV_REG_SP, 0x99000),
                         (reg.UC_RISCV_REG_MSTATUS, 8), (reg.UC_RISCV_REG_RA, STOP)]:
                u.reg_write(r, v)
            u.emu_start(APP+0x8cbc, APP+0x8cd8, count=1000000)
            assert u.reg_read(reg.UC_RISCV_REG_PC) == APP+0x8cd8
            if b.get(0x8dd09):
                b.call(0x5c20)
        if values:
            states.append(dict(frame=frame, down=[j for j in present if b.get(key(j)+8)&1],
                               ledger=ledger(), nkro=reports[-1] if reports else []))

    def edit(j, code):
        b.request(bytes((3, 4, 0, *pos(j), code, 0)))
        assert b.get(cfg(j), 2) == code

    run(56, {})
    assert not ledger()
    pair = (CODES[k], TOKENS[k])
    if case == 'ordinary':
        for _ in range(2):
            run(20, {k:16000})
            run(48, {k:26000})
        assert calls == [['down', *pair], ['up', *pair]]*2, calls
        assert [s['ledger'] for s in states] == [[pair], []]*2
        assert reports == [[pair[0]], []]*2, reports
    elif case == 'pulse':
        run(1, {k:22500})
        run(96, {k:26000})
        assert not any(s['down'] for s in states)
        assert b.get(key(k)+9) == 0 and ledger() == [pair]
        run(20, {k:16000})
        run(48, {k:26000})
        assert not ledger() and reports == [[pair[0]], []]
    elif case == 'partial':
        run(20, {k:17600})
        run(30, {k:22200})
        assert states[-1]['down'] == [k] and b.get(key(k)+9) == 2
        assert ledger() == ([] if adc else [pair])
        run(24, {k:26000})
        assert not ledger()
    elif case == 'edit':
        run(8, {k:22500})
        edit(k, 90)
        run(6, {k:18000})
        run(32, {k:26000})
        assert ledger() == [pair]
        run(20, {k:16000})
        run(48, {k:26000})
        assert ledger() == [pair] and reports[-1] == [pair[0]]
    elif case == 'alias':
        edit(I, 18)
        run(20, {I:16000})
        edit(I, 12)
        run(48, {I:26000})
        for _ in range(2):
            run(20, {O:16000})
            run(48, {O:26000})
        assert [s['ledger'] for s in states[2:]] == [[(18,27), (18,30)], [(18,27)]]*2
        assert reports == [[18]]
    elif case == 'collision':
        edit(V, 18)
        run(20, {O:16000})
        run(20, {V:16000})
        run(48, {V:26000})
        assert states[-1]['down'] == [O] and not ledger()
        run(48, {O:26000})
    assert not states[-1]['down']
    return dict(adc=adc, case=case, slot=k, dz=dz, mode=mode, calls=calls, states=states)


def replay(data):
    runs = []
    for adc in (False, True):
        for k in (O, I):
            for mode in range(3):
                for dz in (0, 200):
                    runs.append(exercise(data, adc, 'ordinary', k, dz, mode))
            for case in (['partial','edit','pulse'] if adc else ['partial','edit']):
                runs.append(exercise(data, adc, case, k))
        for case in ('alias', 'collision'):
            runs.append(exercise(data, adc, case))
    return runs


if __name__ == '__main__':
    rows = replay(TARGET)
    assert replay(NATIVE) == rows
    print(json.dumps(dict(image=sha(TARGET), factory=sha(NATIVE), hardware=False,
                          unicorn=uc.__version__, matched_runs=len(rows), runs=rows)))

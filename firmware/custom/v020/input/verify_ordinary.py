"""Offline ordinary-key and ADC/foreground regressions for the linked XS117 image."""
import hashlib
import json
import random
import struct

from verify_input import (APP, CFG, CLOCK, FN, HERE, KEYS, LATCH, NATIVE, STOP,
                          Board, bit, calibrate, cfg, key, ledger, linked, owner,
                          reg, sample, schedule_step, triple, uc)
from verify_socd import baseline, BASE_HASH

I, O = 50, 51
CODES = dict(zip(KEYS, range(4, 68)))
# Distinct compact usages for all 64, with factory I/O values at the correct slots.
for slot, code in ((I, 12), (O, 18)):
    old = next(k for k in KEYS if CODES[k] == code)
    CODES[slot], CODES[old] = CODES[old], CODES[slot]
REPORT, DIRTY, ACTIVE = 0x812fc, 0x8dd09, 0x836c0
SP, PC, RA = reg.UC_RISCV_REG_SP, reg.UC_RISCV_REG_PC, reg.UC_RISCV_REG_RA


def image(slots):
    return b'\x01' + sum(1 << (CODES[k]-4) for k in slots).to_bytes(16, 'little')


def verify(b, held, case, compose=False):
    expected = sorted(ledger(k, CODES[k]) for k in held)
    assert sorted(b.ledger()) == expected, (case, b.ledger(), expected)
    assert b.get(b.fields['held_keys'], 8) == sum(bit(k) for k in held), case
    assert b.get(b.fields['key_context']) == 255
    if compose and b.get(DIRTY):
        b.call('compose_owned_report')
        assert b.read(REPORT+9, 17) == image(held), (case, b.read(REPORT+9, 17), held)
        b.set(REPORT, 0)  # separate scheduler test below runs the actual enqueue


def init(b, mode):
    calibrate(b, mode)
    for k in KEYS:
        b.set(cfg(k), CODES[k], 2)


def sensor_sequences(b):
    """Continuous motion, noise, reversals, complete and aborted traversals."""
    factory = Board(NATIVE, {})
    rng = random.Random(19250)
    stats = dict(frames=0, partial=0, completed=0, presses=0, releases=0)
    for mode in range(3):
        for t in (factory, b):
            init(t, mode)
        held = set()
        monitor = b.syms['adc_scanner_traversals']

        def step(changes):
            for t in (factory, b):
                for k, raw in changes.items():
                    sample(t, k, raw)
                t.set(CLOCK, 30007 + 7*stats['frames'], 4)
            factory.call(0x7d62)
            before = b.get(monitor, 4)
            schedule_step(b)
            ref, actual = (t.read(LATCH, 126*72) for t in (factory, b))
            # Dispatcher changes flags (including resolved layer) independently
            # of the scanner. Compare the latch, event and analog state.
            assert all(ref[i:126*72:72] == actual[i:126*72:72]
                       for i in range(8, 52)), (mode, stats)
            now = {k for k in KEYS if ref[72*k+8] & 1}
            stats['presses'] += len(now-held)
            stats['releases'] += len(held-now)
            held.clear()
            held.update(now)
            stats['frames'] += 1
            stats['completed' if b.get(monitor, 4) != before else 'partial'] += 1
            verify(b, held, (mode, stats), True)

        for _ in range(55):
            step({})
        for k in KEYS:
            for raw in (22000, 26000):
                for _ in range(6):
                    step({k: raw})
                assert held == ({k} if raw == 22000 else set()), (mode, k, raw)
        for k in (I, O):
            for _ in range(64):
                step({k: 22000})
                assert held == {k}
                step({k: 26000})
                assert not held
            for raw in [*range(26000, 21800, -40), *range(21800, 26001, 40)]:
                step({k: raw})
            for center in (24900, 23800, 23400, 22800, 23400, 23800, 24600, 25900):
                for _ in range(24):
                    step({k: center+rng.randrange(-150, 151)})
            for _ in range(12):
                step({k: 26000})
            assert not held
        for _ in range(2048):
            k = rng.choice([I, O, rng.choice(KEYS)])
            step({k: rng.randrange(21600, 26001)})
        for _ in range(192):
            step(dict.fromkeys(KEYS, 26000))
        assert not held
    assert stats['presses'] == stats['releases'] and stats['partial'] and stats['completed']
    return stats


def typing(b):
    """Model the keyboard ledger directly from requested transitions."""
    rng = random.Random(19251)
    n = 0
    for groups in (False, True):
        init(b, 1)
        members = (23, 43, 45) if groups else ()
        if groups:
            triple(b, members)
        keys = [k for k in KEYS if k not in members]
        held = set()
        for i in range(8192):
            k = rng.choice([I, O, rng.choice(keys), rng.choice(keys)])
            if k not in held and len(held) >= 12:
                k = rng.choice(sorted(held))
            held.symmetric_difference_update({k})
            # An unrelated SOCD group can have a live winner.
            winner = groups and i % 6 < 3
            active = list(held) + ([23] if winner else [])
            b.tick([k] + ([23] if groups else []),
                   int(k in held) | (2 if winner else 0))
            expected = [ledger(x, CODES[x]) for x in held]
            if winner:
                expected.append(ledger(23, 26))
            assert sorted(b.ledger()) == sorted(expected), (i, k, active, b.ledger())
            assert b.get(b.fields['held_keys'], 8) == sum(bit(x) for x in held)
            assert b.get(b.fields['triple_output'], 8) == (bit(23) if winner else 0)
            n += 1
        assert not b.tick(KEYS, 0)
        verify(b, set(), groups)
    return n


def profiles(b):
    # Run the native keymap loader and its linked board_fn_load_hook with
    # stamped synthetic 013 profiles. Substitute only read/log and fail on writes.
    b.u.mem_map(0x800a0000, 65536)
    b.put(0x800a0000, b'\xff'*65536)

    def flash(u, pc, *args):
        if pc == APP+0x15956:
            addr, n, dst = [u.reg_read(reg.UC_RISCV_REG_A0+i) for i in range(3)]
            assert n == 126*46 and dst == CFG
            b.put(dst, b.read(addr, n))
        else:
            assert pc == APP+0x1969e
        u.reg_write(PC, u.reg_read(RA))

    for off in (0x15956, 0x1592a, 0x15900, 0x1969e):
        b.u.hook_add(uc.UC_HOOK_CODE, flash, begin=APP+off, end=APP+off)
    init(b, 1)
    for i in (1, 0):
        for k in KEYS:
            b.set(cfg(k), CODES[k]+i, 2)
        b.put(0x800b2000+i*0x4000,
              struct.pack('<II', 0x20250508, 0x20260625)+b.read(CFG, 126*46))

    def switch(i):
        b.set(ACTIVE, i)
        b.call(0xd2ac)
        assert b.get(b.fields['profile']) == i and b.get(cfg(I), 2) == 12+i

    for k in KEYS:
        for profile in (1, 0):
            assert b.tick([k], 1) == [ledger(k, CODES[k]+1-profile)]
            switch(profile)
            verify(b, set(), k)
            assert not b.tick([k], 1)
            assert not b.tick([k], 0)
            assert b.tick([k], 1) == [ledger(k, CODES[k]+profile)]
            assert not b.tick([k], 0)
    for k in (I, O):
        # A deliberately reassigned Win Lock toggles the source record.
        # This is NOT I/O's factory Fn mapping.
        assert struct.unpack_from('<H', NATIVE, 0x1db88+252+2*k)[0] != 0xf209
        b.set(cfg(k)+2, 0xf209, 2)
        b.set(cfg(115), 0xf101, 2)
        for m in (2, 2, 3, 3, 2, 0, 0):
            assert not b.tick([k, 115], m)
        assert b.get(key(k)) & 16
        for profile in (1, 0):
            switch(profile)
            for m in (1, 1, 0, 1, 0):
                assert not b.tick([k], m)
        b.set(cfg(k)+2, 0xf209, 2)
        b.set(cfg(115), 0xf101, 2)
        for m in (2, 2, 3, 3, 2, 0, 0):
            assert not b.tick([k, 115], m)
        assert not b.get(key(k)) & 16
        assert b.tick([k], 1) == [ledger(k, CODES[k])]
        assert not b.tick([k], 0)
    return dict(held_profile_changes=128, lock_sources=2)


def layers_and_edits(b):
    for layer in (1, 2, 3):
        init(b, 0)
        for k in KEYS:
            fn = 115 if k != 115 else I
            b.set(cfg(fn), 0xf100+layer, 2)
            b.set(cfg(k)+2*layer, 90, 2)
            slots = [k, fn]
            for mask in (2, 2):
                assert not b.tick(slots, mask)
            assert b.get(FN) == layer
            assert b.tick(slots, 3) == [ledger(k, 90)]
            b.set(cfg(k)+2*layer, 91, 2)
            for mask in (3, 1, 1):
                assert b.tick(slots, mask) == [ledger(k, 90)]
            assert not b.tick(slots, 0)
            assert not b.get(FN)
            assert not b.get(b.fields['fn_origin_keys'], 8)
            b.set(cfg(fn), CODES[fn], 2)
            assert b.tick(slots, 1) == [ledger(k, CODES[k])]
            b.set(cfg(k), 92, 2)
            assert not b.tick(slots, 0)
            assert b.tick(slots, 1) == [ledger(k, 92)]
            assert not b.tick(slots, 0)
            b.set(cfg(k), CODES[k], 2)
    return 192


def controller(b):
    for k in (I, O):
        init(b, 1)
        f = b.fields
        m = f['mapping']
        b.call('gp_physical_config_empty', m)
        b.set(m+8, owner(k)-1)
        b.set(f['usb_enabled'], 1)
        for i in range(116):
            if i in (0, 76):
                b.set(m+4, 1 if not i else 2, 4)
                b.call('mapping_changed')
            sample(b, k, 22000 if 60 <= i < 86 or 96 <= i < 106 else 26000)
            b.set(CLOCK, 30007+7*i, 4)
            schedule_step(b)
            verify(b, {k} if 96 <= i < 106 else set(), (i, k))
            assert b.get(f['keyboard_rearm'], 8) == (bit(k) if 76 <= i < 86 else 0)
    return 232


def provisional(b):
    # One position retains a committed alias while a second unconfirmed
    # action is canceled. Neither cleanup nor expiry may release the first.
    f=b.fields
    for k in KEYS:
        other=I if k!=I else O
        adc_init(b,0)
        b.set(cfg(k),18,2)
        b.set(cfg(other),18,2)
        for i in range(60):
            b.set(0xe6000000, i*3000, 4)  # 125 us per scan
            adc_sample(b,other,22500 if i<40 else 26000)
            adc_sample(b,k,22500 if i==10 else 26000)
            b.call(0x124-APP)
            b.set(CLOCK,30500+i*7,4)
            schedule_step(b)
            if i==10:
                assert sorted(b.ledger())==sorted([ledger(k,18),ledger(other,18)])
                assert b.get(f['provisional194'],8)==bit(k)
            if 30<=i<40:
                assert b.ledger()==[ledger(other,18)]
                assert not b.get(f['provisional194'],8)
        assert not b.ledger()
    for case in ('reset','suppress','profile'):
        adc_init(b,0)
        adc_sample(b,O,22500)
        b.call(0x124-APP)
        assert b.get(f['provisional194'],8)==bit(O) and b.ledger()
        if case=='reset':
            b.call('board_keyboard_reset_hook')
        elif case=='suppress':
            m=f['mapping']
            b.call('gp_physical_config_empty',m)
            b.set(m+8,owner(O)-1)
            b.set(f['usb_enabled'],1)
            b.set(m+4,1,4)
            b.call('mapping_changed')
            assert b.get(f['controller_suppression'],8)==bit(O)
            schedule_step(b)  # keyboard_policy_update drains newly blocked owners
        else:
            b.set(ACTIVE,1)
            b.call(0xd2ac)
        assert not b.get(f['provisional194'],8) and not b.ledger(),case
    return dict(aliases=64,lifecycle=3)


def dirty_continuation(b):
    # Compare +6f02 on the empty-row branch against unmodified 013. RA is
    # saved at +6d9c. The live registers include the owner and all cursors.
    native = Board(NATIVE, {})
    for row in range(6):
        outputs = []
        for t in (b, native):
            t.reset()
            u = t.u
            for i, val in enumerate((row, 1512, 21, CFG+row*966, LATCH+row*1512,
                                     0x805f0+row*21)):
                r = ('S0', 'S2', 'A6', 'S4', 'S10', 'S5')[i]
                u.reg_write(getattr(reg, 'UC_RISCV_REG_'+r), val)
            u.emu_start(APP+0x6e7c, APP+0x6f02, count=1000)
            assert u.reg_read(PC) == APP+0x6f02
            outputs.append([u.reg_read(getattr(reg, 'UC_RISCV_REG_'+r)) for r in
                            ('A1', 'A3', 'A4', 'A5', 'A6', 'S0', 'S6', 'S7', 'S8', 'S11')])
        assert outputs[0] == outputs[1], outputs
    return 6


def adc_init(b, mode=1):
    """Use the native RAM helper, including its compare, callback and IIR."""
    init(b, mode)
    for i in range(64):
        b.set(0x876d0+4*i, 26000, 4)
        b.set(0x875d0+4*i, 26000*4, 4)
    for i in range(56):
        b.set(CLOCK, 30007+i*7, 4)
        schedule_step(b)
    # Emulate the post-warmup path. The linked initial countdown is 64000.
    assert not b.get(0x80580, 4) and b.get(APP+0x1ee08, 4) == 64000


def adc_sample(b, k, raw):
    s = b.sels[k]
    index = (s >> 12)*32 + (s >> 8 & 15)*4 + (s & 255)
    b.set(0x876d0+4*index, raw, 4)


def adc_cases(b, fixed):
    b.u.mem_map(0, 4096)
    b.put(0, b.read(APP+0x104a, 4096))
    count = 0
    for k in (I, O):
        for peak in (22500, 20000):
            adc_init(b)
            trace = {}
            code = CODES[k]
            other = code+1
            wave = ([peak]*9 + [26000]*34 +
                    [25000, 24000, 23000, 22000, 21000, 21000, 22000, 23000, 24000, 25000] +
                    [26000]*13)
            for i, raw in enumerate(wave):
                if i == 30:
                    b.set(cfg(k), other, 2)
                adc_sample(b, k, raw)
                b.call(0x124-APP)
                if i == 0:
                    assert b.ledger() == [ledger(k, code)]  # early ADC publication retained
                b.set(CLOCK, 30500+i*7, 4)
                schedule_step(b)
                trace[i] = (bool(b.get(key(k)+8) & 1),
                            bool(b.get(b.fields['held_keys'], 8) & bit(k)), b.ledger())
            down = (True, True, [ledger(k, code)])
            up = (False, False, [])
            if fixed or peak == 22500:
                assert trace[8] == down, trace[8]
            else:
                assert trace[8] == (True, False, [ledger(k, code)])
            if not fixed and peak == 22500:
                assert trace[29] == (False, True, [])
                assert trace[45] == down
                assert trace[46][2] == [ledger(k, code), ledger(k, other)]
            else:
                assert trace[29] == up
                for i in (45, 46):
                    assert trace[i] == (True, True, [ledger(k, other)]), (peak, i, trace[i])
            assert trace[65] == up, trace[65]
            count += len(wave)

        adc_init(b)
        for i, raw in enumerate([22500]*8+[18000]*6+[26000]*16):
            if i == 7:
                b.set(cfg(k), CODES[k]+1, 2)
            adc_sample(b, k, raw)
            b.call(0x124-APP)
            b.set(CLOCK, 30500+i*7, 4)
            schedule_step(b)
            if 8 <= i < 14:
                wanted = [ledger(k, CODES[k])]
                if not fixed:
                    wanted.append(ledger(k, CODES[k]+1))
                assert b.ledger() == wanted, (k, raw, i, b.ledger())
        if fixed:
            verify(b, set(), k)
        else:
            assert b.ledger() == [ledger(k, CODES[k])]
            assert b.get(b.fields['held_keys'], 8) == bit(k)
        count += 30

        # Stress observation, separate from ordinary latch cycles. A one-sample
        # drop has no qualifying scanner down edge or opposite ADC exception.
        adc_init(b)
        for i in range(96):
            b.set(0xe6000000, i*3000, 4)  # 125 us per scan
            adc_sample(b, k, 22500 if i == 0 else 26000)
            b.call(0x124-APP)
            b.set(CLOCK, 30500+i*7, 4)
            schedule_step(b)
            assert not b.get(key(k)+8) & 1
            assert not b.get(b.fields['held_keys'], 8)
        assert b.ledger() == ([] if fixed else [ledger(k, CODES[k])])
        for i in range(32):
            adc_sample(b, k, 22500 if i < 9 else 26000)
            b.call(0x124-APP)
            b.set(CLOCK, 31500+i*7, 4)
            schedule_step(b)
        assert not b.ledger()
        # Normal actuation, abrupt partial reversal. The ADC shortcut
        # releases before the scanner's release point in both versions.
        adc_init(b, mode=0)
        for i, raw in enumerate([17600]*20 + [22200]*30 + [26000]*24):
            adc_sample(b, k, raw)
            b.call(0x124-APP)
            b.set(CLOCK, 30500+i*7, 4)
            schedule_step(b)
            if i == 19:
                assert b.ledger() == [ledger(k, CODES[k])]
            if 20 <= i < 50:
                assert b.get(key(k)+8) & 1 and b.get(key(k)+9) == 2
                assert b.get(key(k)+26, 2) > b.get(cfg(k)+20, 2)
                assert not b.ledger()
                if fixed:
                    assert b.get(b.fields['held_keys'], 8) == bit(k)
        assert not b.ledger() and not b.get(key(k)+8) & 1
        if fixed:
            verify(b, set(), k)
        # After a complete release, a new press and release must work.
        for i, raw in enumerate([22500]*9 + [26000]*16):
            adc_sample(b, k, raw)
            b.call(0x124-APP)
            b.set(CLOCK, 31500+i*7, 4)
            schedule_step(b)
            if i == 8:
                assert b.ledger() == [ledger(k, CODES[k])]
        assert not b.ledger()
        if fixed:
            verify(b, set(), k)
    return dict(rebind_and_press_frames=count, early_only_pulses_with_residual_pair=0 if fixed else 2,
                partial_reversals_with_early_up=2, subsequent_cycles_recovered=2)


def irq_at(b, start, target, k, raw, masked=False):
    """Pause at an exact linked PC. Run the real ITCM helper on a distinct
    stack and restore CPU state only. Memory effects survive the interruption."""
    u = b.u
    reached = []

    def pause(u, pc, *args):
        reached.append(pc)
        u.emu_stop()

    u.reg_write(reg.UC_RISCV_REG_GP, 0x80b00)
    u.reg_write(SP, 0x99000)
    u.reg_write(reg.UC_RISCV_REG_MSTATUS, 8)
    u.reg_write(RA, STOP)
    handle = u.hook_add(uc.UC_HOOK_CODE, pause, begin=target, end=target)
    u.emu_start(b.syms[start], STOP, count=200000)
    u.hook_del(handle)
    assert reached == [target] and u.reg_read(PC) == target, (start, hex(target))
    assert bool(u.reg_read(reg.UC_RISCV_REG_MSTATUS) & 8) != masked
    if masked:
        # A maskable ADC interrupt cannot preempt this ledger instruction.
        u.emu_start(target, STOP, count=200000)
        assert u.reg_read(PC) == STOP and u.reg_read(reg.UC_RISCV_REG_MSTATUS) & 8
    saved = u.context_save()
    ctx = b.get(b.fields['key_context'])
    previous = b.get(key(k)+9)
    adc_sample(b, k, raw)
    u.reg_write(SP, 0x95000)
    u.reg_write(RA, STOP)
    u.emu_start(0x124, STOP, count=200000)
    assert u.reg_read(PC) == STOP and u.reg_read(SP) == 0x95000
    assert b.get(b.fields['key_context']) == ctx and b.get(key(k)+9) == previous
    u.context_restore(saved)
    if not masked:
        u.emu_start(target, STOP, count=200000)
    assert u.reg_read(PC) == STOP and u.reg_read(SP) == 0x99000


def preemption(b):
    count = 0
    for press in (True, False):
        for other in (False, True):
            points = [APP+i for i in (0x71f2, 0x71f8, 0x7206, 0x734c, 0x736c)]
            points += [APP+0x744c, b.syms['board_keyboard_press_hook'], APP+0x5936] if press else [
                APP+0x753a, b.syms['board_keyboard_release_hook'], APP+0x5a72]
            for pc in points:
                adc_init(b)
                if not press:
                    assert b.tick([I], 1) == [ledger(I, CODES[I])]
                b.set(key(I), b.get(key(I)) | 0x80)
                b.put(key(I)+8, bytes((int(press), 1 if press else 11)))
                source = O if other else I
                if not press and not other:
                    # Make the next ADC discontinuity a release.
                    s = b.sels[I]
                    index = (s >> 12)*32 + (s >> 8 & 15)*4 + (s & 255)
                    b.set(0x824b4+2*index, 22000, 2)
                    b.set(0x875d0+4*index, 88000, 4)
                irq_at(b, 'board_key_process_hook', pc, source, 22000 if press or other else 26000,
                       masked=pc in (APP+0x5936, APP+0x5a72))
                expected = ([ledger(I, 12)] if press else []) + ([ledger(O, 18)] if other else [])
                assert sorted(b.ledger()) == expected, (hex(pc), press, other, b.ledger())
                assert b.get(b.fields['held_keys'], 8) == (bit(I) if press else 0)
                assert b.get(b.fields['key_context']) == 255
                assert b.tick([I, O], 3 if other else 1)
                assert not b.tick([I, O], 0)
                verify(b, set(), hex(pc))
                count += 1
    adc_init(b)
    assert b.tick([I], 1) == [ledger(I, 12)]
    irq_at(b, 'board_endgame_publish_now', APP+0x5d52, O, 22000)
    assert b.get(DIRTY) and not b.get(REPORT) & 3
    b.call('board_endgame_publish_now')
    assert b.read(REPORT+9, 17) == image([I, O]) and not b.get(DIRTY)
    return dict(event_and_ownership_points=count, interrupted_compositions=1)


def usb_delay(b):
    """Factory producer + consumer to dTD entry with synthetic success callbacks."""
    init(b, 1)
    b.set(0x8de1c, 0x208, 4)
    for q, n, data in ((0x8dd38, 17, 0x97000), (0x8dd40, 8, 0x97300)):
        b.put(q, struct.pack('<BBBBI', 0, 0, 16, n, data))
    b.set(0x8058c, 3)
    b.set(0x8de10, 1, 4)
    b.put(0x8ddc4, b'\x01\x01')
    b.set(0x881f4, 0x95f00, 4)
    b.set(0x95f00, 0x96000, 4)
    for ep in (1, 2):
        b.set(0x881f4+20*ep+12, 1)
    b.set(0x81bac, 1)
    inflight = []

    def intercept(u, pc, *args):
        ep = u.reg_read(reg.UC_RISCV_REG_A1)
        ptr = 0x881f4+(ep & 127)*20
        n = b.get(ptr+20, 4)
        assert (ep, n) in ((0x81, 8), (0x82, 17))
        inflight.append((ep, b.read(b.get(ptr+16, 4), n)))
        u.reg_write(reg.UC_RISCV_REG_A0, 0)
        u.reg_write(PC, u.reg_read(RA))

    hook = b.u.hook_add(uc.UC_HOOK_CODE, intercept, begin=APP+0x11d14, end=APP+0x11d14)
    count = 0
    for k in KEYS:
        other = O if k == I else I
        wanted = []
        for m in (1, 3, 2, 0):
            b.tick([k, other], m)
            held = {x for j, x in enumerate((k, other)) if m & (1 << j)}
            verify(b, held, (k, m))
            b.call('board_endgame_publish_now')
            wanted.append(image(held))
        # Defer the consumer across four queued states, then drain.
        submitted = []
        for j in range(10):
            b.set(CLOCK, 1+count*10+j, 4)
            b.call(0xe138)
            for ep, report in inflight:
                if ep == 0x82:
                    submitted.append(report)
                b.call('board_keyboard_complete', 0, ep, len(report))
            inflight.clear()
        assert submitted == wanted, (k, submitted, wanted)
        count += 4
    b.u.hook_del(hook)
    for field in ('keyboard_writes', 'keyboard_completions'):
        assert b.get(b.fields[field]+4, 4) == count
    return dict(submitted=count, synthetic_success_callbacks=count, host_delivery=False)


def adc_cost(b, sampled=False):
    """Count one exceptional callback and one no-edge helper invocation."""
    adc_init(b)
    count = [0]

    def executed(*args):
        count[0] += 1

    hook = b.u.hook_add(uc.UC_HOOK_CODE, executed)
    counts = []
    for raw in (26000, 22500):
        adc_sample(b, I, raw)
        if sampled:
            b.set(b.syms['adc_helper_invocations'], 31, 4)
        count[0] = 0
        b.call(0x124-APP)
        counts.append(count[0])
    b.u.hook_del(hook)
    assert b.ledger() == [ledger(I, 12)]
    return dict(no_edge=counts[0], one_early_I_press=counts[1])


def adc_timing(b):
    """32-bit timer rollover, 64-bit carry, min/max and callee-saved registers."""
    adc_init(b)
    regs = [getattr(reg, f'UC_RISCV_REG_S{i}') for i in range(12)]
    before = [0xa5000000+i for i in range(12)]
    for r, v in zip(regs, before):
        b.u.reg_write(r, v)
    stats = b.syms['adc_stats192']
    elapsed = [0xfffffff0, 33, 27, 39]
    end_ticks = [(0xfffffff8+n) & 0xffffffff for n in elapsed]

    def publish(u, pc, *args):
        if not b.get(b.syms['adc_helper_invocations'], 4) & 31:
            b.set(0xe6000000, end_ticks.pop(0), 4)

    addr = b.syms['board_adc_observe_publish']
    hook = b.u.hook_add(uc.UC_HOOK_CODE, publish, begin=addr, end=addr)
    for i in range(1, 129):
        b.set(0xe6000000, 0xfffffff8, 4)
        b.call(0x124-APP)
        assert [b.u.reg_read(r) for r in regs] == before
        assert b.get(stats, 4) == i // 32
    b.u.hook_del(hook)
    got = struct.unpack('<4IQ', b.read(stats, 24))
    assert got == (4, elapsed[-1], min(elapsed), max(elapsed), sum(elapsed)), got
    assert not end_ticks
    return dict(synthetic_helper_calls=128, samples=got[0], timer_wrap_and_total_carry=True)


def main():
    if not __debug__:
        raise SystemExit('Use assertions')
    path = HERE.parent/'AE64-Pro-v0.20.candidate'
    manifest = json.loads((HERE.parent/'build-manifest.json').read_bytes())
    b, sha = linked()
    assert manifest['sha256'] == sha
    old = baseline()
    results = dict(sha256=sha, elf_sha256=manifest['elf_sha256'], hardware=False,
                   reference_sha256=BASE_HASH, emulator=uc.__version__,
                   empty_row_continuations=dirty_continuation(b),
                   reference_adc=adc_cases(old, False), candidate_adc=adc_cases(b, True),
                   reference_adc_instructions=adc_cost(old), candidate_adc_instructions=adc_cost(b),
                   sampled_adc_instructions=adc_cost(b, True), adc_timing=adc_timing(b),
                   preemption=preemption(b), layers_and_edits=layers_and_edits(b),
                   profiles=profiles(b), provisional=provisional(b), controller_frames=controller(b),
                   transport=usb_delay(b), sensor=sensor_sequences(b),
                   random_typing_transitions=typing(b))
    for file, digest in ((path, sha), (path.with_suffix('.elf'), manifest['elf_sha256'])):
        assert hashlib.sha256(file.read_bytes()).hexdigest() == digest
    print(json.dumps(results))


if __name__ == '__main__':
    main()

"""Linked XS117 ADC expiry replay. No physical sensor, timer or USB device.

Inject nominal 24 MHz ticks, run the RAM ADC helper and linked scanner, then
decode submitted HID bytes. compare.load verifies ELF load segments against
the application and resolves state from DWARF. No provisional state is seeded.
"""
from pathlib import Path
import json

from compare import (APP, CLOCK, CODES, HERE, I, KEYS, O, Trace, adc_sample,
                     bit, cfg, digest, key, ledger, load, sample, schedule_step)

if not __debug__:
    raise SystemExit("Assertions required")

HZ = 24_000_000
TWO_MS = HZ // 500
MASK = (1 << 32) - 1
TIMER = 0xe6000000
CADENCES = (8_000, 13_000)


def deadline(tick):
    return tick + TWO_MS


class Harness:
    def __init__(self, version):
        self.b, self.path, self.manifest = load(version)
        self.trace = Trace(self.b)

    def begin(self, mode=1, nkro=True):
        self.trace.begin("time", mode, nkro=nkro)
        self.nkro = nkro
        self.ep = 0x82 if nkro else 0x81
        self.down = set()
        self.edges = []
        self.reports = 0

    def clock(self, t):
        self.b.set(CLOCK, 30500 + t // 24000, 4)
        self.b.set(TIMER, t & MASK, 4)

    def adc(self, t, k, raw):
        self.clock(t)
        adc_sample(self.b, k, raw)
        self.b.call(0x124 - APP)

    def pending(self, k):
        return bool(self.b.get(self.b.fields["provisional194"], 8) & bit(k))

    def assert_pending(self, k, expected):
        assert self.pending(k) == expected, ("provisional", k, expected)
        assert (ledger(k, CODES[k]) in self.b.ledger()) == expected, ("owner", k, expected)
        assert (k in self.down) == expected, ("report", k, expected)

    def scan(self, t):
        self.clock(t)
        b = self.b
        monitor = b.syms["adc_scanner_traversals"]
        prior = b.get(monitor, 4)
        schedule_step(b)
        complete = prior != b.get(monitor, 4)
        b.call("board_endgame_publish_now")
        b.call(0xe138)
        for ep, packet in self.trace.writes:
            if ep == self.ep:
                self.reports += 1
                if self.nkro:
                    assert packet[0] == 1 and len(packet) == 17
                    bitmap = int.from_bytes(packet[1:], "little")
                    down = {k for k in KEYS if bitmap & (1 << (CODES[k] - 4))}
                else:
                    assert len(packet) == 8
                    down = {k for k in KEYS if CODES[k] in packet[2:]}
                for k in sorted(self.down ^ down):
                    self.edges.append((t, k, k in down))
                self.down = down
            b.call("board_keyboard_complete", 0, ep, len(packet))
        self.trace.writes.clear()
        return complete

    def check_image(self):
        assert digest(self.path) == self.manifest["sha256"]
        assert digest(self.path.with_suffix(".elf")) == self.manifest["elf_sha256"]


def boundaries(h):
    # All physical positions and 64 start residues. Include 16-bit and
    # 32-bit timer rollovers so truncated or rounded clocks fail.
    count = 0
    for nkro in (False, True):
        for residue, k in enumerate(KEYS):
            start = (1 << (32 if nkro else 16)) - 24000 + residue
            due = deadline(start)
            h.begin(residue % 3, nkro)
            h.adc(start, k, 22500)
            h.scan(start)
            h.assert_pending(k, True)
            h.adc(start + 3000, k, 26000)
            # Repeat the native shortcut with the same action. This must not
            # extend the lifetime or manufacture another down edge.
            h.clock(start + 24000)
            h.b.call("adc_press194", CODES[k], 0, cfg(k))
            h.scan(due - 1)
            h.assert_pending(k, True)
            h.scan(due)
            h.assert_pending(k, False)
            assert h.edges == [(start, k, True), (due, k, False)], (k, h.edges)
            assert not h.b.ledger()
            count += 1
    return count


def staggered(h):
    # Unrelated motion forces partial scans. Both clocks must still expire,
    # with only the earlier physical owner removed at the first deadline.
    start = 12345
    later = start + 12000
    h.begin()
    h.adc(start, O, 22500)
    h.scan(start)
    h.adc(start + 3000, O, 26000)
    h.adc(later, I, 22500)
    h.scan(later)
    h.adc(later + 3000, I, 26000)
    h.assert_pending(O, True)
    h.assert_pending(I, True)
    sample(h.b, KEYS[0], 16000)
    assert not h.scan(deadline(start))
    h.assert_pending(O, False)
    h.assert_pending(I, True)
    sample(h.b, KEYS[0], 26000)
    assert not h.scan(deadline(later))
    h.assert_pending(I, False)
    assert not h.b.ledger() and not h.down
    assert [e for e in h.edges if e[1] in (O, I)] == [
        (start, O, True), (later, I, True),
        (deadline(start), O, False), (deadline(later), I, False)]


def replacement_and_confirmation(h):
    # A *different* action on the same physical source gets a new clock.
    # In this fixture I is the new HID usage, while O remains its owner.
    h.begin()
    first, replacement = 100, 24001
    h.adc(first, O, 22500)
    h.scan(first)
    h.assert_pending(O, True)
    h.adc(first + 3000, O, 26000)
    h.clock(replacement)
    h.b.set(cfg(O), CODES[I], 2)
    h.b.call("adc_press194", CODES[I], 0, cfg(O))
    for t in (replacement, deadline(first), deadline(replacement) - 1):
        h.scan(t)
        assert h.b.ledger() == [ledger(O, CODES[I])] and h.down == {I}
        assert h.pending(O) and not h.pending(I)
    h.scan(deadline(replacement))
    assert not h.pending(O) and not h.b.ledger() and not h.down
    assert len(h.edges) == 4

    # Filter confirmation retires only the timer. The confirmed action must
    # stay down past that deadline and release exactly once on real ascent.
    h.begin()
    for t in range(0, 132000, 3000):
        h.adc(t, O, 22000 if t < 96000 else 26000)
        h.scan(t)
        if t == 0:
            h.assert_pending(O, True)
        if 18000 <= t < 96000:
            assert not h.pending(O) and h.b.get(key(O) + 8) & 1
            assert h.down == {O} and h.b.ledger() == [ledger(O, CODES[O])]
    assert len(h.edges) == 2 and h.edges[1][0] >= 96000
    assert not h.pending(O) and not h.b.ledger() and not h.down


def stalled(h):
    # Simulate a stopped MCHTMR and a whole 32-bit timestamp wrap between
    # visits. Neither opens a new provisional lifetime. Force partial passes
    # for the latter case so the fallback cannot depend on full traversals.
    for partial in (False, True):
        start = 73
        h.begin()
        h.adc(start, O, 22500)
        h.adc(start, O, 26000)
        for i in range(1, 129):
            t = start + (i - 1) * ((1 << 32) if partial else 0)
            if partial and i > 1:
                sample(h.b, KEYS[0], 26000 if i % 2 else 16000)
            if i == 62:
                h.clock(t)
                h.b.call("adc_press194", CODES[O], 0, cfg(O))
            complete = h.scan(t)
            if partial and i > 1:
                assert not complete
            h.assert_pending(O, i < 128)
        if partial:
            sample(h.b, KEYS[0], 26000)
            h.scan(t)
        assert not h.down and not h.b.ledger()


def isolated_pulses(h):
    cases = []
    for hz in CADENCES:
        for phase in (0, 40 * 24, 73 * 24):
            for nkro in (False, True):
                h.begin(nkro=nkro)
                start = 100009
                due = deadline(start)
                h.adc(start, O, 22500)
                released = False
                for i in range(hz // 200):
                    t = start + phase + i * HZ // hz
                    if not released and t >= start + 3000:
                        h.adc(start + 3000, O, 26000)
                        released = True
                    h.scan(t)
                    h.assert_pending(O, t < due)
                assert len(h.edges) == 2
                elapsed = h.edges[-1][0] - start
                assert TWO_MS <= elapsed < TWO_MS + (HZ + hz - 1) // hz
                cases.append(dict(scan_hz=hz, phase_ticks=phase, nkro=nkro, release_ticks=elapsed))
    return cases


def waveform(ticks, wave):
    # Same five synthetic waveforms as sensitivity.py, sampled in ticks to
    # avoid rounding 62.5 us ADC periods down to integer microseconds.
    t = ticks / 24
    if wave == "dip":
        return 22500 if t == 0 or 1450 <= t < 4200 else 26000
    if wave == "tap":
        return 22500 if 1000 <= t < 1700 else 26000
    if wave == "hold":
        return 22000 if 500 <= t < 5000 else 26000
    if wave == "reversal":
        return 26000 if t < 500 or t >= 6000 else 21700 if t < 2500 or t >= 3750 else 23300
    assert wave == "ramp"
    return min(26000, 22000 + abs(ticks - 3500 * 24) // 12)


def play(h, hz, phase, mode, samples):
    h.begin(mode)
    n = 0
    for i in range(hz // 100):
        now = phase + i * HZ // hz
        while n < len(samples) and samples[n][0] <= now:
            t, raw = samples[n]
            h.adc(t, O, raw)
            n += 1
        h.scan(now)
    assert n == len(samples)
    assert not h.b.ledger() and not h.pending(O) and not h.down
    assert all(k == O for _, k, _ in h.edges)
    assert len(h.edges) % 2 == 0
    return [tick for tick, _, _ in h.edges]


def waves(old, new):
    pairs = 0
    legacy_dips = []
    for wave in ("dip", "tap", "hold", "ramp", "reversal"):
        for adc in (8000, 16000):
            samples = [(t, waveform(t, wave)) for t in range(0, 9 * 24000, HZ // adc)]
            for phase in (0, 40 * 24):
                for mode in range(3):
                    ref = [play(old, hz, phase, mode, samples) for hz in CADENCES]
                    got = [play(new, hz, phase, mode, samples) for hz in CADENCES]
                    if wave == "dip":
                        assert list(map(len, ref)) == [2, 4], ref
                        assert list(map(len, got)) == [2, 2], got
                        legacy_dips.append(dict(adc_hz=adc, phase_ticks=phase, mode=mode,
                                                reference=ref, candidate=got))
                    else:
                        assert list(map(len, ref)) == list(map(len, got)), (wave, ref, got)
                    assert len(got[0]) == len(got[1]), (wave, got)
                    pairs += 1
    assert pairs == 60 and len(legacy_dips) == 12
    return pairs, legacy_dips


def run():
    reference = Harness(4)
    candidate = Harness(20)
    pairs, dips = waves(reference, candidate)
    positions = boundaries(candidate)
    assert positions == 128
    staggered(candidate)
    replacement_and_confirmation(candidate)
    stalled(candidate)
    pulses = isolated_pulses(candidate)
    reference.check_image()
    candidate.check_image()
    result = dict(sha256=candidate.manifest["sha256"], elf_sha256=candidate.manifest["elf_sha256"],
                  reference=reference.manifest["sha256"], script_sha256=digest(Path(__file__)),
                  hardware=False, nominal_hz=HZ, expiry_ticks=TWO_MS,
                  scan_hz=CADENCES, paired_waves=pairs, dip_ticks=dips,
                  position_boundary_cases=positions, partial_expiries=2, replacement_and_confirmation=True,
                  stalled_fallback_returns=128, pulses=pulses)
    (HERE / "time-verification.json").write_bytes((json.dumps(result, indent=2) + "\n").encode())
    print("PASS", result["sha256"], positions, "boundary cases,", pairs,
          "paired waves,", len(dips), "dip corrections,", len(pulses), "timing cases")


if __name__ == "__main__":
    run()

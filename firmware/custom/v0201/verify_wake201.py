"""Replay v0.20.1 key wake on both linked XS117 candidates.

Uses the v020 Lamp fixture for modeled ADC, endpoint registration, SPI and
clocks. Configuration is injected. Feature setup packets, suspend and port
changes enter the real USB IRQ. No device, wire timing or DMA is exercised.
SPDX-License-Identifier: MIT
"""
import json
from pathlib import Path
import sys
from unittest.mock import patch

if not __debug__:
    raise RuntimeError("Run with assertions enabled")

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "v020" / "audit"))
from verify_standalone import A, Lamp, ONLINE, SLOT, TICK, led, sha

USB = 0xf300c000
CMD, STS, INTR, PORT = (USB + off for off in (0x140, 0x144, 0x148, 0x184))
STATE, LATCH, CONFIG, SUSPENDED = 0x8058c, 0x881f8, 0x91a1c, 0x91a21
W = 0x8c23c
ATTEMPTS, SIGNALS, DENIED, BUSY, INVALID, RESUMES, RETRIES, DROPPED = (
    W + off for off in (20, 24, 28, 32, 36, 40, 48, 52))
DOWN, UP = 10000, 26000
SET_FEATURE, CLEAR_FEATURE = 3, 1


class Wake(Lamp):
    def __init__(self, transport, start=100, features=(SET_FEATURE,), *,
                 before_config=False, clear_asleep=False):
        super().__init__(transport=transport, start=start)
        self.m.mem_map(USB, 4096)
        self.put(0x881f4, 0x8e800)
        self.put(0x8e800, USB)
        self.put(0x91bf8, self.usb[0])
        self.put(CMD, 1)
        self.put(INTR, 0x105)
        self.put(USB + 0x154, 1 << 25)
        self.event(1)
        self.m.mem_write(CONFIG, bytes([0, 1, 0, 1, 0, 0]))
        if before_config:
            self.native_features((CLEAR_FEATURE, SET_FEATURE))
            self.offline(1)
            assert not self.get(W, 1) and self.get(CONFIG + 4, 1)
        self.put(CONFIG, 1, 1)
        self.event(7)
        if features:
            self.native_features(features)
        elif not before_config:
            # A previous grant remains in native RAM after a bus reset.
            # Only another configured SET_FEATURE may reinstate it.
            self.native_features((SET_FEATURE,))
            self.event(1)
            self.event(7)
            assert not self.get(W, 1) and self.get(CONFIG + 4, 1)
        assert self.get(ONLINE) == 0x41
        self.irq(0x81, 0x100)
        if clear_asleep:
            # Inject an adversarial setup IRQ racing the suspend latch.
            self.native_features((CLEAR_FEATURE,))
        assert self.get(LATCH, 1) == self.get(SUSPENDED, 1) == 1
        assert self.get(W + 16) == 1
        self.offline()
        selector = self.get(A + 0x1d5a0 + 2 * SLOT, 2)
        offset = 32 * (selector >> 12) + 4 * (selector >> 8 & 15) + (selector & 255)
        self.adc = 0x824b4 + 2 * offset
        self.put(0x836d0 + 72 * SLOT + 32, UP, 2)
        # Simulate outstanding ownership. CPU edits to any queue head, dTD,
        # PRIME/FLUSH or RUN register would make the access log diverge.
        self.put(USB + 0x1b0, 1 << 17)
        self.put(USB + 0x1b8, 1 << 21)
        self.writes = []

        def record(cpu, access, addr, size, value, data):
            self.writes.append((addr, size, value))

        for lo, hi in ((USB, USB + 4095), (0x8f000, 0x917ff)):
            self.m.hook_add(led.base.uc.UC_HOOK_MEM_WRITE, record, begin=lo, end=hi)

    def native_features(self, requests):
        # EP0 IN open, queue head array and native completion callback.
        self.put(0x88200, 1, 1)
        self.put(0x8e804, 0x8f000)
        self.put(0x91a80, A + 0x12570)
        setup, prime, complete = USB + 0x1ac, USB + 0x1b0, USB + 0x1bc
        events = []

        def observe(cpu, pc, size, data):
            events.append(cpu.reg_read(led.UC_RISCV_REG_A0 + 1))

        def acknowledge(cpu, pc, size, data):
            # Apply W1C immediately after the real ENDPTSETUPSTAT store.
            assert self.get(setup) == 1
            self.put(setup, 0)

        hooks = [self.m.hook_add(led.base.uc.UC_HOOK_CODE, fn, begin=pc, end=pc)
                 for pc, fn in ((self.usb[0], observe), (A + 0x11c9e, acknowledge))]
        state = self.get(STATE, 1)
        port = 0x81 if state == 4 else 1
        writes = len(self.usb_writes)
        for request in requests:
            packet = bytes([0, request, 1, 0, 0, 0, 0, 0])  # DEVICE_REMOTE_WAKEUP
            self.m.mem_write(0x8f028, packet)
            self.put(setup, 1)
            self.irq(port, 1)
            assert self.m.mem_read(0x91800, 8) == packet
            assert events == [9 if request == SET_FEATURE else 10]
            assert self.get(CONFIG + 4, 1) == int(request == SET_FEATURE)
            assert self.get(W, 1) == int(request == SET_FEATURE and state == 3)
            assert self.get(prime) == 1 << 16 and self.get(0x8f904) == 0x8080
            # Model controller retirement of the zero-length IN status.
            self.put(prime, 0)
            self.put(0x8f904, 0x8000)
            self.put(complete, 1 << 16)
            self.irq(port, 1)
            self.put(complete, 0)
            assert not self.get(prime) and len(events) == 1
            assert self.get(STATE, 1) == state and len(self.usb_writes) == writes
            events.clear()
        for handle in hooks:
            self.m.hook_del(handle)

    def irq(self, port, bits=4):
        self.put(PORT, port)
        self.put(STS, bits)
        self.call(A + 0x1223c, 0)
        self.put(STS, 0)  # apply the modeled W1C after IRQ return
        self.call(A + 0xe272)

    def offline(self, state=4):
        assert self.get(STATE, 1) == state and self.get(ONLINE) == 0x40
        assert not self.get(0x8dde4) and not self.get(0x8dde8)
        assert not self.active

    def sample(self, elapsed, adc):
        self.put(TICK, self.start + elapsed)
        self.put(self.adc, adc, 2)
        self.call(A + 0x8ca0)
        self.call(A + 0xe272)
        self.offline()


def retries(transport, start):
    t = Wake(transport, start)
    # The native latch can outlive a key released during its 2 s inhibit.
    for ms, value in ((20, DOWN), (50, UP), (2001, UP), (2002, UP)):
        t.sample(ms, value)
    assert not t.writes and not t.get(ATTEMPTS)
    t.put(PORT, 0x40000ab)  # W1C bits must not be replayed
    t.sample(2200, DOWN)
    expected = [(PORT, 4, 0x40000c1)]
    assert t.writes == expected and t.get(SIGNALS) == 1
    t.sample(2201, UP)
    t.sample(2449, DOWN)
    t.sample(2450, DOWN)
    assert t.get(ATTEMPTS) == 1
    t.sample(2451, UP)
    t.sample(2452, DOWN)
    assert t.get(BUSY) == 1 and t.writes == expected
    t.put(PORT, 0x81)  # late FPR clearance, still suspended
    t.sample(2700, UP)
    t.sample(2702, DOWN)
    expected.append((PORT, 4, 0xc1))
    assert t.get(SIGNALS) == 2 and t.get(RETRIES) == 2
    for ms in (2703, 3704, 7704, 12703, 602703):
        t.sample(ms, DOWN)
    assert t.writes == expected and t.get(ATTEMPTS) == 3
    # A port change alone cannot resume a busy, suspended or resetting port.
    for port in (0xc1, 0x81, 0x41, 0x101):
        t.irq(port)
        t.offline()
        assert t.get(LATCH, 1) == t.get(SUSPENDED, 1) == 1
    assert t.get(DROPPED) == 4 and not t.get(RESUMES)
    t.irq(1)
    assert t.get(STATE, 1) == 3 and t.get(ONLINE) == 0x41
    assert t.get(RESUMES) == 1 and not t.get(LATCH, 1) and not t.get(SUSPENDED, 1)
    assert t.writes == expected + [(STS, 4, 4)] * 5
    t.verify()


def detach(transport):
    t = Wake(transport)
    t.irq(0)
    t.offline(1)
    assert t.get(LATCH, 1) == 1
    t.irq(1)
    t.offline(1)
    assert not t.get(RESUMES) and t.get(DROPPED) == 1
    assert t.writes == [(STS, 4, 4)] * 2
    t.verify()


def reject(transport):
    t = Wake(transport, features=())
    t.sample(2001, UP)
    t.sample(2002, DOWN)
    assert t.get(DENIED) == 1 and not t.writes
    t.verify()
    cases = (
        (CONFIG, 0), (CONFIG + 1, 0), (CONFIG + 3, 0),
        (CONFIG + 4, 0), (SUSPENDED, 0), (0x8b515, 1), (0x8b565, 1),
        (0x8b605, 0), (0x8b604, 0), (CMD, 0), (CMD, 3), (STS, 4),
        (STS, 0x40), (STS, 0x100), (PORT, 0x80), (PORT, 1), (PORT, 0x181),
    )
    # Change eligibility between native cleanup and final request. Do not
    # let an earlier scheduler pass clear the injected USB phase or status.
    for addr, value in cases:
        t = Wake(transport)

        def inject(cpu, pc, size, data):
            t.put(addr, value, 4 if addr >= USB else 1)

        t.m.hook_add(led.base.uc.UC_HOOK_CODE, inject, begin=A + 0xe466, end=A + 0xe466)
        t.sample(2001, UP)
        t.sample(2002, DOWN)
        assert t.get(ATTEMPTS) == 1 and t.get(INVALID) + t.get(DENIED) == 1, hex(addr)
        assert not t.get(SIGNALS) and not t.writes, hex(addr)
        t.verify()
    return 1 + len(cases)


def permissions(transport):
    for args in (dict(features=(), before_config=True), dict(clear_asleep=True)):
        t = Wake(transport, **args)
        t.sample(2001, UP)
        t.sample(2002, DOWN)
        assert t.get(DENIED) == 1 and not t.writes and not t.get(SIGNALS)
        t.verify()
    for restore in (False, True):
        requests = (SET_FEATURE, CLEAR_FEATURE) + ((SET_FEATURE,) if restore else ())
        t = Wake(transport, features=requests)
        t.sample(2001, UP)
        t.sample(2002, DOWN)
        assert t.get(ATTEMPTS) == 1
        assert t.get(DENIED) == int(not restore) and t.get(SIGNALS) == int(restore)
        assert t.writes == ([(PORT, 4, 0xc1)] if restore else [])
        t.verify()


def _replay():
    parent = led.bind(led.DEFAULT)
    results = {}
    for i, manifest in enumerate(("build-manifest.json", "non-socdv2-manifest.json")):
        m = json.loads((ROOT / manifest).read_bytes())
        assert m["version"] == f"0.20.1.{i}" and m["symbols"]["wake_state"] == W
        image = (ROOT / m["name"]).read_bytes()
        assert sha(image) == m["sha256"] and len(image) == m["bytes"]
        led.base.BIN = image
        for transport in (1, 2):
            retries(transport, 100)
            retries(transport, 0xffffffff - 2300)
            detach(transport)
            permissions(transport)
        rejected = reject(1)
        results[m["sha256"]] = dict(version=m["version"], transports=[1, 2],
            retries=4, rollover=2, stale_reconnects=2, rejected=rejected,
            held_ms=600001, invalid_port_irqs=16, clean_resumes=4,
            ep0_clear_denials=2, ep0_regrants=2, ep0_before_config=2, ep0_suspended_clear=2)
    assert len(results) == 2
    return dict(result="PASS", hardware=False, parent_symbols_from=parent, images=results,
                scope="Unicorn with modeled ADC, timer, controller status and DMA activity.")


def run():
    # led.bind() changes the shared v018 fixture. Restore its image, entry
    # points and symbols even if another suite catches a failed assertion.
    with patch.multiple(led.base, BIN=led.base.BIN, jump=led.base.jump, Test=led.base.Test), \
            patch.multiple(led, sym={}, sz={}, create=True):
        return _replay()


if __name__ == "__main__":
    print(json.dumps(run()))

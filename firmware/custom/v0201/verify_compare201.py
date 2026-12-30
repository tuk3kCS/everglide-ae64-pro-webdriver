"""Compare the v020 failure paths and exact patched behavior in Unicorn.
SPDX-License-Identifier: MIT
"""
import json
import struct

import build201 as b
from verify_wake201 import (led, Lamp, Wake, A, W, USB, CONFIG, CMD, INTR,
                            PORT, STATE, ONLINE, TICK, UP, DOWN)

def replay(data, pref, flags, outcome, parent):
    led.base.BIN = data
    t = Lamp(transport=pref, flags=flags)
    t.platform(A+0x197ba,lambda *_: None)  # native diagnostic logger
    t.m.mem_map(USB, 4096)
    for addr, val in ((0x881f4, 0x8e800), (0x8e800, USB), (0x91bf8, t.usb[0]),
                      (CMD, 1), (INTR, 0x104), (USB+0x154, 1 << 25)):
        t.put(addr, val)
    t.event(1)
    permit = int(outcome != 'denied')
    t.m.mem_write(CONFIG, bytes([1, 1, 0, 1, permit, 0]))
    t.event(7)
    if permit:
        t.event(9)
    Wake.irq(t, 0x81, 0x100)
    t.step(0)
    t.step(2001, adc=UP)
    # First fresh movement after an 8-hour sleep.
    start = 8*3600000
    t.step(start, adc=UP)
    t.put(TICK, t.start + start + 1)
    # Reuse the real selector chosen by the scanner.
    sel = t.get(A+0x1d5a0+2*44, 2)
    offset = 32*(sel>>12)+4*(sel>>8 & 15)+(sel&255)
    t.put(0x824b4+2*offset, DOWN, 2)
    t.call(A+0x8ca0)
    assert t.get(0x8de1c) & 2
    stop = []
    def watch(cpu, pc, size, _):
        if pc == A+0x240c6:
            if outcome == 'accepted':
                t.put(PORT, 0x81)
            else:
                t.put(led.base.MT, t.get(led.base.MT)+24000)
        else:
            stop.append(pc)
            cpu.emu_stop()
    for pc in (A+0x240c6, led.sym['usb_wait_halt'], A+0xe396):
        t.m.hook_add(led.base.uc.UC_HOOK_CODE, watch, begin=pc, end=pc)
    def connection():
        t.m.reg_write(led.base.UC_RISCV_REG_SP, 0x98c00)
        t.m.reg_write(led.UC_RISCV_REG_RA, led.base.STOP)
        t.m.emu_start(A+0xe272, led.base.STOP, count=500000)
        assert t.m.reg_read(led.UC_RISCV_REG_PC) == (stop or [led.base.STOP])[0]
    connection()
    if outcome == 'accepted':
        t.put(PORT, 0x81)  # device stopped signalling, host did not resume
    for delay in (1001, 5001, 5002, 60000):
        if stop:
            break
        t.put(TICK, t.start+start+1+delay)
        connection()
    fault = t.get(led.sym['usb_wait_fault'])
    if parent:
        if outcome == 'accepted':
            assert not stop and t.get(STATE,1)==3 and t.get(ONLINE)==0x41
        elif outcome == 'denied':
            assert stop == [A+0xe396], (stop,t.get(0x8dde4))
        else:
            assert stop == [led.sym['usb_wait_halt']] and fault == 0x10b
    else:
        assert not stop and fault == 0 and t.get(W+24) == permit
        Wake.offline(t)
        Wake.irq(t, 1)
        assert t.get(STATE,1)==3 and t.get(ONLINE)==0x41 and t.get(W+40)==1
        t.verify()


def diagnostics(data, pref):
    led.base.BIN = data
    t = Wake(pref)
    t.sample(2001, UP)
    t.sample(2002, DOWN)
    t.irq(0xc1)
    t.irq(1)
    t.call(A+0x10186)
    t.full = True
    def send(ptr, n, _):
        assert n == 64 and ptr == 0x81bf4
        t.resp.append(bytes(t.m.mem_read(ptr,n)))
    t.platform(A+0x15b1c, send)
    old = bytes(t.m.mem_read(W,56))
    assert struct.unpack_from('<10I',old,16)==(1,1,1,0,0,0,1,1,0,1)
    for seq in (0,1,255):
        q = bytes([16,66,1,seq])+b'AGP1'
        assert t.request(q) == q+bytes([0,44,1,0,0,0])+old[16:]+bytes(10)
    for i in (2,4,8,9):
        malformed = bytearray(q+bytes(56))
        malformed[i] ^= 1
        assert t.request(bytes(malformed))[:2] == bytes([16,255])
    for code,n in ((63,24),(56,36),(57,54)):
        q = bytes([16,code,1,2])+b'AGP1'
        status = [1,0] if pref == 1 and code == 57 else [0,n]
        assert t.request(q)[:10] == q+bytes(status)
    assert bytes(t.m.mem_read(W,56)) == old
    t.verify()


def run():
    led.bind(led.DEFAULT)
    cases = {}
    for i,name in enumerate(b.MANIFESTS):
        m = json.loads((b.D/name).read_bytes())
        data = (b.D/m['name']).read_bytes()
        old = b.parent(i)
        assert b.sha(data) == m['sha256'] and b.sha(old) == b.PINS[i]
        for pref in (1,2):
            diagnostics(data,pref)
            for flags in (0,2):
                for outcome in ('accepted','denied','stuck'):
                    replay(old,pref,flags,outcome,True)
                    replay(data,pref,flags,outcome,False)
        cases[m['sha256']] = dict(parent=b.PINS[i], sleep_ms=28800000, lamp=[False,True],
            transports=[1,2], parent_cases=12, candidate_cases=12, diagnostic_requests=20,
            parent_observed=['forced_online','reinit_entry','halt_0x10b'],
            candidate_observed='offline until clean host port interrupt')
    return cases


if __name__ == '__main__':
    print(json.dumps(run()))

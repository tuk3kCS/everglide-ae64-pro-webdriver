"""Lifecycle interruption and repeated-sleep tests. Simulated hardware only.
SPDX-License-Identifier: MIT
"""
import json

import build201 as b
from verify_wake201 import (Wake, led, A, W, TICK, UP, DOWN, PORT, ONLINE, STATE)

def interrupt(pref, pc, event):
    t = Wake(pref)
    t.sample(2001, UP)
    t.put(TICK, t.start+2002)
    t.put(t.adc, DOWN, 2)
    t.call(A+0x8ca0)
    m = t.m
    m.reg_write(led.base.UC_RISCV_REG_SP, 0x98c00)
    m.reg_write(led.UC_RISCV_REG_RA, led.base.STOP)
    m.emu_start(A+0xe272, A+pc, count=500000)
    assert m.reg_read(led.UC_RISCV_REG_PC) == A+pc
    assert m.reg_read(led.base.UC_RISCV_REG_MSTATUS) & 8 and t.get(W+4,1)
    saved = m.context_save()
    # Synthetic interrupt on the foreground stack. Only memory
    # changes from the linked USB callback survive the interrupt return.
    m.reg_write(led.base.UC_RISCV_REG_MSTATUS,0)
    m.reg_write(led.UC_RISCV_REG_RA, led.base.STOP)
    m.reg_write(led.UC_RISCV_REG_A0, 0)
    m.reg_write(led.UC_RISCV_REG_A0+1, event)
    m.emu_start(t.usb[0], led.base.STOP, count=500000)
    assert m.reg_read(led.UC_RISCV_REG_PC) == led.base.STOP and not t.get(W+4,1)
    m.context_restore(saved)
    m.emu_start(A+pc, led.base.STOP, count=500000)
    assert m.reg_read(led.UC_RISCV_REG_PC) == led.base.STOP
    assert m.reg_read(led.base.UC_RISCV_REG_MSTATUS) & 8
    assert t.get(W+24)==0 and t.get(W+36)==1
    assert not t.writes and not t.get(0x8dde4) and not t.get(0x8dde8)
    t.verify()


def cycles(pref, n):
    t = Wake(pref, start=0xfffff000)
    ms = 0
    for i in range(n):
        if i:
            t.irq(0x81, 0x100)
        t.sample(ms+2001, UP)
        ms += (3000, 3600000, 28800000, 86400000)[i%4]
        t.sample(ms, DOWN)
        assert t.get(W+24) == i+1, (i,t.get(W+20),t.get(W+32))
        t.put(PORT,0x81)
        t.sample(ms+5010, UP)
        t.irq(1)
        assert t.get(W+40)==i+1 and t.get(STATE,1)==3 and t.get(ONLINE)==0x41
        # Factory +7d08 lowers each rest estimate by 9600 on resume.
        # Run the real online scanner on the released key between sleeps
        # so the estimate can settle again, without writing it from the test.
        for _ in range(64):
            t.call(A+0x8ca0)
        assert t.get(0x836d0+72*44+32,2)>23000
        ms += 5020
        t.put(TICK,t.start+ms)
    assert t.get(W+16)==n and t.get(W+20)==n
    assert not t.get(W+48) and not t.get(W+52)
    t.verify()


def run():
    led.bind(led.DEFAULT)
    results = {}
    for name in b.MANIFESTS:
        m = json.loads((b.D/name).read_bytes())
        led.base.BIN = (b.D/m['name']).read_bytes()
        assert b.sha(led.base.BIN)==m['sha256']
        for pref in (1,2):
            for pc in (0xe44a,0xe458,0xe466):
                for event in (1,4,6,7,10,12):
                    interrupt(pref, pc, event)
            cycles(pref, 100)
        results[m['sha256']] = dict(preemptions=36, consecutive_cycles_per_mode=100, online_scans_per_cycle=64,
            sleep_ms=[3000,3600000,28800000,86400000], transports=[1,2])
    return results

if __name__=='__main__':
    print(json.dumps(run()))

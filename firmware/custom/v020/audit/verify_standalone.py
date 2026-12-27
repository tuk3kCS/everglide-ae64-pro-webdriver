"""No-host lighting on both exact v0.20 applications, in Unicorn only.

Run the linked LED startup, foreground RGB loop, real USB callback and
connection state task and offline scanner. SPI, endpoint registration, host
events, ADC samples and clocks are simulated. No physical VBUS, enumeration,
power, suspend current or LED timing measurements are made.
SPDX-License-Identifier: MIT
"""
import hashlib
import json
from pathlib import Path
import struct
import sys
import zlib

if not __debug__:
    raise SystemExit('Run with assertions enabled')

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'led'))
import verify_led as led

A = led.APP
TICK = led.base.TICK
MT = led.base.MT
ONLINE, FLAGS, LAST, MINUTES = 0x8de10, 0x8de14, 0x8dd84, 0x836ca
LGT = 0x800b2000 + 0x1bb0
SLOT = 44
MASK = 0xffffffff
GRACE = 1500
sha = lambda data: hashlib.sha256(data).hexdigest()


def record(profile, flags, reserved=0):
    data = b'LGT1'+bytes([profile, flags, reserved, 0])
    return data + struct.pack('<I', zlib.crc32(data))


class Lamp(led.Board):
    def stub(self, cpu, pc, size, data):
        # Factory +cd5e clears both buffers and sends all-zero reset frames.
        if pc == A+0x15a52 and getattr(self, 'initial', False):
            a, b, c = [cpu.reg_read(led.UC_RISCV_REG_A0+i) for i in range(3)]
            assert (a,b,c) == [(0,0x8cea0,1633),(1,0x8cb0c,913)][len(self.blanks)]
            assert bytes(cpu.mem_read(b,c)) == bytes(c)
            self.blanks.append(a)
            cpu.reg_write(led.UC_RISCV_REG_PC, cpu.reg_read(led.UC_RISCV_REG_RA))
            return
        super().stub(cpu, pc, size, data)

    def __init__(self, flags=2, minutes=1, profile=0, start=100, blob=None,
                 split=None, transport=1, fail=False, safe=False):
        super().__init__(split if split is not None else b'\xff'*led.base.SIZE)
        self.put(ONLINE, 0x40)  # offline, unrelated service bit must survive
        self.put(led.base.ACTIVE, profile, 1)
        self.put(TICK, start)
        self.put(MINUTES, minutes, 2)
        self.put(0x81b38+6, 3, 1)  # animated factory Main
        self.put(led.sym['board_power_on_safe_usb_selected'], transport, 1)
        if safe:
            assert transport == 1
            end = led.sym['boot'] + led.sz['boot']
            self.put(end-4, 1)
            self.put(end-12, start)
        if blob is None:
            blob = record(profile, flags)
        assert len(blob)==12 and profile in range(4)
        self.m.mem_write(LGT+0x4000*profile, blob)
        self.images = self.snapshot()
        self.usb = []
        for name in ('stock_add_interface','stock_add_endpoint'):
            self.platform(led.sym[name], lambda *_: None)
        for address in (0x1969e,0x121de):  # debug logging, EP4 OUT submission
            self.platform(A+address, lambda *_: None)
        def usb(cpu, pc, size, data):
            self.usb.append(cpu.reg_read(led.UC_RISCV_REG_A0+2))
            cpu.reg_write(led.UC_RISCV_REG_A0, int(fail))
            cpu.reg_write(led.UC_RISCV_REG_PC, cpu.reg_read(led.UC_RISCV_REG_RA))
        addr = led.sym['stock_usb_initialize']
        self.m.hook_add(led.base.uc.UC_HOOK_CODE, usb, begin=addr, end=addr)
        # Run both application calls in their actual order. ADC power-on
        # qualification is covered independently by the recovery harness.
        self.call(led.sym['board_usb_initialize'], 0, 0xf300c000, A+0x115e4)
        assert self.m.reg_read(led.UC_RISCV_REG_A0)==int(fail)
        assert self.usb == [led.sym['event']]
        if not fail:
            self.event(11)
        self.initial = True
        self.blanks = []
        self.call(A+0xcd5e)
        self.initial = False
        assert self.blanks==[0,1] and self.get(FLAGS)&0x500==0x500
        self.start = start
        self.t = -1
        self.usb_writes = []
        def changed(cpu, access, addr, size, value, data):
            self.usb_writes.append((cpu.reg_read(led.UC_RISCV_REG_PC),value))
        self.m.hook_add(led.base.uc.UC_HOOK_MEM_WRITE, changed, begin=ONLINE, end=ONLINE+3)

    def event(self, number):
        self.call(self.usb[0], 0, number)
        self.call(A+0xe272)

    def snapshot(self):
        return bytes(self.m.mem_read(0x800b0000,0x10000)), self.flash()

    def verify(self):
        assert self.images==self.snapshot() and not self.mod
        assert self.get(ONLINE)&~1==0x40
        assert all(pc in (A+0xe2ae, A+0xe3f2) for pc,_ in self.usb_writes),self.usb_writes

    @property
    def active(self):
        return self.get(led.sym['board_standalone_active'],1)

    def step(self, ms, event=None, adc=None, lag=0):
        ticks = ms*24000+lag
        assert ticks>=self.t
        self.t = self.now = ticks
        self.put(TICK, self.start+ticks//24000)
        self.put(MT, ticks)
        if event is not None:
            self.event(event)
        if adc is not None:
            assert not self.get(ONLINE)&1
            selector = self.get(A+0x1d5a0+2*SLOT,2)
            offset = 32*(selector>>12)+4*(selector>>8 & 15)+(selector&255)
            rec = 0x836d0+72*SLOT
            assert self.get(rec)&1
            self.put(rec+32,26000,2)
            self.put(0x824b4+2*offset,adc,2)
            self.call(A+0x8ca0)
            assert self.get(rec+10,2)==adc
            assert bool(self.get(0x8de1c)&2)==(adc<16400)
            self.call(A+0xe272)
        # Execute the real hook call at +1072c up to the scheduler yield.
        self.m.reg_write(led.base.UC_RISCV_REG_SP, 0x98c00)
        self.m.emu_start(A+0x1072c,A+0x10730,count=600000)
        assert self.m.reg_read(led.UC_RISCV_REG_PC)==A+0x10730
        assert self.m.reg_read(led.base.UC_RISCV_REG_SP)==0x98c00
        assert self.m.reg_read(led.base.UC_RISCV_REG_MSTATUS)&8

    def dark(self):
        assert self.pins==0 and self.get(FLAGS)&0x100

    def lit(self):
        assert self.pins==0xe00 and not self.get(FLAGS)&0x100

    def start_lamp(self):
        self.step(0)
        self.dark()
        self.step(GRACE-1)
        self.dark()
        assert self.active==0 and not self.tx
        self.step(GRACE)
        assert self.active==1 and self.get(ONLINE)==0x40 and not self.get(FLAGS)&0x100
        assert self.get(LAST)==(self.start+GRACE)&MASK


def wake_slots():
    # Native +79ea performs 128 filtering passes on a stable synthetic ADC
    # bank. Use its resulting +32 threshold in the native offline +7b16 loop.
    t=Lamp()
    t.platform(A+0x1597e,lambda *_:None)
    slots=[]
    for k in range(126):
        selector=t.get(A+0x1d5a0+2*k,2)
        if selector==65535:
            continue
        i=32*(selector>>12)+4*(selector>>8 & 15)+(selector&255)
        adc,rec=0x824b4+2*i,0x836d0+k*72
        assert t.get(rec)&1
        t.put(adc,26000,2)
        slots.append((adc,rec))
    t.call(A+0x79ea)
    assert len(slots)==len(set(a for a,_ in slots))==64
    assert all(t.get(rec+32,2)==24400 for _,rec in slots)
    t.start_lamp()
    for i,(adc,rec) in enumerate(slots):
        tick=GRACE+50+30*i
        t.put(TICK,t.start+tick)
        t.call(A+0x8ca0)
        assert not t.get(0x8de1c)&2
        t.step(tick)
        previous=t.get(LAST)
        t.put(adc,10000,2)
        for lag in (0,11,12):
            t.put(TICK,t.start+tick+lag)
            t.call(A+0x8ca0)
            assert t.get(0x8de1c)&2 and t.get(rec+10,2)==10000
            t.call(A+0xe272)
            t.step(tick+lag)
            assert t.get(LAST)==(tick+t.start+12 if lag==12 else previous)
        t.put(adc,26000,2)
    t.verify()
    return len(slots)


def direct_guards():
    # A missed callback cannot leave the offline permission active.
    for addr,value,size in [(0x8058c,3,1),(0x8058c,4,1),(ONLINE,0x41,4),
                            (led.base.ACTIVE,4,1)]:
        t=Lamp()
        t.start_lamp()
        saved=t.get(addr,size)
        t.put(addr,value,size)
        t.step(GRACE+30)
        assert not t.active and t.get(addr,size)==value
        if addr!=ONLINE:
            t.dark()
        t.put(addr,saved,size)
        if addr!=led.base.ACTIVE:
            t.step(GRACE*3)
            assert not t.active
            t.dark()
        t.verify()
    return 4


def run():
    seed = led.Board()
    seed.save(led.base.colors())
    palette = seed.flash()
    animations = 0
    for p in range(4):
        t = Lamp(2+(p&1), profile=p, transport=1+p%2, safe=p==2)
        t.start_lamp()
        assert t.get(led.sym['board_lighting_options'],1)==2+(p&1)
        for dt in (30,60,90):
            t.step(GRACE+dt)
            t.lit()
        assert len(set(q[3] for q in t.tx if q[1]==0))>=2
        assert set(q[1] for q in t.tx)=={0,1}
        animations+=1
        t.verify()

    rejected=0
    for blob in (record(0,0),record(0,1),b'\xff'*12,record(1,2),record(0,6),
                 record(0,2,1),record(0,2)[:8]+bytes(4)):
        t=Lamp(blob=blob)
        t.step(0)
        t.step(GRACE+3000)
        t.dark()
        assert not t.tx and t.active==0
        t.verify()
        rejected+=1
    t=Lamp(fail=True)
    t.step(GRACE+1)
    t.dark()
    assert not t.active and not t.tx
    t.verify()
    rejected+=1

    deadlines=0
    for minutes,start in ((0,100),(1,100),(1,MASK-700),(1,MASK-2000),(65535,100)):
        t=Lamp(minutes=minutes,start=start)
        t.start_lamp()
        deadline=GRACE+(minutes or 65535)*60000
        t.step(deadline-1)
        t.lit()
        assert t.get(LAST)==(start+GRACE)&MASK
        sent=len(t.tx)
        t.step(deadline)
        t.step(deadline+3000)
        if minutes:
            t.dark()
            assert len(t.tx)==sent
        else:
            t.lit()
            assert len(t.tx)>sent
        t.verify()
        deadlines+=1

    for split in (None,palette):
        t=Lamp(split=split)
        t.start_lamp()
        if split:
            for lag in (2400,16800,96000,200000,202400,216800,296000):
                t.step(GRACE,lag=lag)
            main=[q for q in t.tx if q[1]==0]
            assert [q[2]&0xc00 for q in main]==[0x800,0x400]
            assert [q[3] for q in main]==[led.base.wire(led.base.colors()[i:i+204]) for i in (0,204)]
            assert any(q[1]==1 for q in t.tx)
        edge=GRACE+60000
        sent=len(t.tx)
        for dt,value in [(0,15000),(20,15000),(40,16400),(41,16399),(52,16399),
                         (90,16399),(100,16399),(101,26000),(105,15000),(116,15000)]:
            t.step(edge+dt,adc=value)
            t.dark()
            assert len(t.tx)==sent and t.get(LAST)==t.start+GRACE
        t.step(edge+117,adc=15000)
        assert not t.get(FLAGS)&0x100 and t.get(LAST)==t.start+edge+117
        if split:
            for lag in (2400,16800,96000):
                t.step(edge+117,lag=lag)
        assert len(t.tx)>sent and t.pins
        t.step(edge+150,adc=15000)
        t.step(edge+60117,adc=15000)
        t.dark()
        assert t.get(LAST)==t.start+edge+117
        t.verify()

    routes=0
    for transport in (1,2):
        for event in (1,3,5,12):
            t=Lamp(transport=transport)
            t.step(0)
            t.step(GRACE-1,event)
            t.step(GRACE+5000)
            t.dark()
            assert not t.active and not t.tx
            t.verify()
            routes+=1
        for split in (None,palette):
            t=Lamp(split=split,transport=transport)
            t.start_lamp()
            for lag in (2400,16800,96000):
                t.step(GRACE,lag=lag)
            assert t.pins
            t.step(GRACE+20,1)
            t.dark()
            assert not t.active and t.get(ONLINE)==0x40
            t.step(GRACE+40,7)
            assert not t.active and t.get(ONLINE)==0x41
            for lag in (2400,16800,96000):
                t.step(GRACE+40,lag=lag)
            assert t.pins
            t.step(GRACE+80,5)
            t.dark()
            t.step(GRACE+5000)
            t.dark()
            assert not t.active
            t.step(GRACE+5100,6)
            assert t.get(ONLINE)==0x41 and not t.active
            t.step(GRACE+5300,4)
            t.dark()
            t.step(2*GRACE+5299)
            t.dark()
            assert not t.active
            t.step(2*GRACE+5300)
            assert t.active and t.get(ONLINE)==0x40 and not t.get(FLAGS)&0x100
            t.verify()
            routes+=1
    return dict(animated_profiles=animations, rejected=rejected, sleep_timers=deadlines,
                split_frames=2, adc_sequences=2, usb_routes=routes,
                wake_slots=wake_slots(), direct_guards=direct_guards())


def main():
    digest = led.bind(led.DEFAULT)
    reports = {}
    for manifest, name in [('build-manifest.json','AE64-Pro-v0.20.candidate'),
                           ('non-socdv2-manifest.json','AE64-Pro-v0.20-non-SOCDv2.candidate')]:
        m=json.loads((ROOT/manifest).read_bytes())
        led.base.BIN=(ROOT/name).read_bytes()
        assert sha(led.base.BIN)==m['sha256']
        if manifest.startswith('non'):
            assert m['base_sha256']==digest
        else:
            assert m['sha256']==digest and sha(led.DEFAULT.read_bytes())==m['elf_sha256']
        reports[m['sha256']]=run()
    assert len(reports)==2 and len({json.dumps(v) for v in reports.values()})==1
    print(json.dumps(dict(sha256=digest, hardware=False, results=reports, result='PASS')))


if __name__=='__main__':
    main()

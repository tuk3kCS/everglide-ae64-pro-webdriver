"""Independent linked OEM lighting and deferred persistence checks. No physical I/O.
SPDX-License-Identifier: MIT
"""
from collections import Counter
import json
import struct
import zlib

import verify_boundary as v

D = v.HERE.parent
ACTIVE = 0x836c0
MAIN, STRIP = 0x8da34, 0x8d634
SHARED = 0x800a2000
BASE = 0x800b2000
FLAGS, DEADLINE = 0x8de20, 0x8dd94
LEGACY = bytes((5, 8, 3, 255))*90
MAGIC = struct.pack('<II', 0x20250508, 0x20260625)
QOL = struct.pack('<IHHHBB', 25, 28000, 48000, 500, 0xc1, 0)


def keymap(index):
    return BASE + 0x4000*index


def checked(body):
    return body + struct.pack('<I', zlib.crc32(body))


def factory_fixture():
    blob = bytearray(b'\xff' * 0x20000)
    def set_bytes(addr, data):
        start = addr - 0x800a0000
        blob[start:start+len(data)] = data
    set_bytes(SHARED, MAGIC)
    set_bytes(SHARED+0x200, LEGACY)
    set_bytes(SHARED+0x400, bytes(38*4))
    for p in range(4):
        k = keymap(p)
        set_bytes(k, MAGIC+bytes(5796))
        raw = b''.join(struct.pack('<H', c)*90 for c in (0xf800,0x07e0,0x001f))+bytes([7,0,0,0])
        head = b'FNR2' + struct.pack('<BBHI',2,p,544,5)
        set_bytes(k+0x1700, head + struct.pack('<I',zlib.crc32(head+raw)) + raw)
    set_bytes(BASE+0x1d10, checked(QOL))
    set_bytes(BASE+0x1bc0, checked(struct.pack('<I12s8HBBHI', 0x32524341, b'ABCDEFGHIJKL',
        0,0,0,0,0,0,28000,48000,2,1,0,25)))
    return bytes(blob)


class Fixture(v.Application):
    def __init__(self, image, syms=None, flash=None, profile=0):
        super().__init__(image, syms)
        self.tick = 101
        self.ops = []
        self.cpu.mem_write(0x800a0000, flash if flash is not None else factory_fixture())
        # Suppress platform logging. Exercise actual profile load, scheduler,
        # RGB save, trailer encode, and readback. Intercept only low-level
        # erase/program/read and clock services in these paths.
        self.stub(v.BASE+0x1969e)
        self.stub(v.BASE+0x197ba)
        for off in (0x15900,0x1592a,0x15956,0x15a7a):
            self.cpu.hook_add(v.uc.UC_HOOK_CODE, self.service, begin=v.BASE+off, end=v.BASE+off)
        if syms:
            self.cpu.mem_write(0x91000, QOL)
            self.call(syms['recovery_start'], 0x91200, 0x91000, 1, 0x91100)
        self.load(profile)
        self.write(FLAGS, 0)

    def mem(self, start, size):
        return bytes(self.cpu.mem_read(start,size))

    def flash(self):
        return self.mem(0x800a0000,0x20000)

    def load(self, p):
        self.write(ACTIVE,p,1)
        self.call(v.BASE+0xd2ac)

    def service(self, m, pc, size, _):
        off = pc - v.BASE
        value = 0
        if off == 0x15a7a:
            value = self.tick
        else:
            addr, n, src = [m.reg_read(v.reg.UC_RISCV_REG_A0+i) for i in range(3)]
            p = self.mem(ACTIVE,1)[0]
            assert p < 4 and (keymap(p) <= addr < addr+n <= keymap(p)+8192 or
                              SHARED <= addr < addr+n <= SHARED+4096), (hex(addr),n,p)
            if off == 0x15956:
                m.mem_write(src,self.mem(addr,n))
            else:
                self.ops.append((addr,n))
                if off == 0x15900:
                    assert (addr,n) in ((keymap(p),8192),(SHARED,4096))
                    m.mem_write(addr,b'\xff'*n)
                else:
                    assert off == 0x1592a and (addr|n|src)&3 == 0
                    assert self.mem(addr,n)==b'\xff'*n
                    m.mem_write(addr,self.mem(src,n))
        m.reg_write(v.reg.UC_RISCV_REG_A0, value)
        m.reg_write(v.reg.UC_RISCV_REG_PC, m.reg_read(v.reg.UC_RISCV_REG_RA))

    def advance(self, ms):
        self.tick += ms
        self.call(v.BASE+0xd9f2)

    def deferred(self):
        assert self.mem(FLAGS,1)[0] & 0x20
        self.advance(0)
        assert self.mem(DEADLINE,4) == struct.pack('<I', self.tick+500)
        self.advance(500)
        assert not self.ops
        self.advance(1)
        assert self.mem(DEADLINE,4) == bytes(4)


def images():
    m = json.loads((D/'build-manifest.json').read_bytes())
    prior = D.parent/'v0195'
    old = json.loads((prior/'build-manifest.json').read_bytes())
    assert m['version']=='0.20.0.0' and m['base_sha256']==v.PIN_013
    assert m['sha256']==v.PIN_020
    return {'stock':(v.pinned(v.FIRMWARE/m['base'], v.PIN_013), None),
            'prior':(v.pinned(prior/'AE64-Pro-v0.19.5.candidate',v.PIN_195), old['symbols']),
            'candidate':(v.pinned(D/'AE64-Pro-v0.20.candidate',m['sha256']),m['symbols'])}


def payload(p, area=0):
    return b''.join(bytes(((j*7+p)%256, (j*13+3*p)%256, (j+35*p)%256, 255*(j%2)))
                    for j in range(38 if area else 126))


def matrix(data):
    return b''.join(data[i:i+60] for i in range(0,504,84))


def frames(p, area=0):
    data = payload(p,area)
    for index, start in enumerate(range(0,len(data),60)):
        yield bytes([5,4,area,index])+data[start:start+60].ljust(60,b'\0')


def seeded(app):
    seed = factory_fixture()
    for p in range(4):
        t = Fixture(*app,flash=seed,profile=p)
        t.call(v.BASE+0xd3e8)
        for offset, magic in ((0x1700,b'FNR2'),(0x1c00,b'GPR2'),(0x1d00,b'GPU1')):
            assert t.mem(keymap(p)+offset,4)==magic
        seed = t.flash()
    assert t.mem(BASE+0x1bc0,4)==b'ACR2'
    assert t.mem(BASE+0x1d10,16)==checked(QOL)
    return seed


def mrg(p, rev, colors):
    header = b'MRG1' + struct.pack('<BBHI', 1,p,360,rev)
    return header + struct.pack('<I',zlib.crc32(header+colors)) + colors


def profiles(app, seed):
    expected = [LEGACY]*4
    for cycle in range(8):
        p = cycle%4
        t = Fixture(*app, flash=seed, profile=p)
        assert t.mem(MAIN,360)==expected[p]
        for q in frames(cycle):
            assert t.request(q)==q
        expected[p] = matrix(payload(cycle))
        assert t.mem(MAIN,360)==expected[p]
        t.deferred()
        assert t.ops.count((keymap(p),8192))==1
        trailer = keymap(p)+0x1d20
        assert t.ops.index((trailer,16)) > t.ops.index((trailer+16,360))
        base = trailer-0x800a0000
        record = mrg(p,1+cycle//4,expected[p])
        # This checks the whole synthetic region, including all neighboring trailers.
        assert t.flash()==seed[:base]+record+seed[base+len(record):], cycle
        seed = t.flash()
        for index, colors in enumerate(expected):
            assert Fixture(*app,flash=seed,profile=index).mem(MAIN,360)==colors
    return seed, expected



def parity(apps):
    """Compare all reply bytes, including native padding, with a nonzero reference frame."""
    counts = Counter()
    transcript = bytearray()

    def packet(machines, request, expected):
        request = request.ljust(64,b'\0')
        expected = expected.ljust(64,b'\0')
        for k, t in machines.items():
            data = t.request(request)
            assert data==expected, (k,request.hex(),data.hex(),expected.hex())
        transcript.extend(request+expected)
        counts[request[:2].hex()] += 1

    def targets():
        return {k:Fixture(*app) for k,app in apps.items()}

    for area in (0,1):
        for page, body in enumerate([bytes([3,2,55,63,0,1]), bytes(range(32))]):
            machines = targets()
            w = bytes([5,2,area,page])+body
            r = bytes([5,1,area,page])
            packet(machines,w,w)
            packet(machines,r,r+body)

        # 05 03 reads a separate live frame, not the 05 04 target.
        machines = targets()
        buf = payload(3)[:152 if area else 360]
        wire = buf if area else b''.join(buf[i:i+60]+bytes(24) for i in range(0,360,60))
        for t in machines.values():
            t.cpu.mem_write(0x8d504 if area else 0x8d764,buf)
        for j in range(3 if area else 9):
            r = bytes([5,3,area,j])
            packet(machines,r,r+wire[j*60:j*60+60])

        if area==0:
            prior = machines.pop('prior')
            for q in frames(1):
                assert prior.request(q)==bytes([5,4,255])+bytes(61)
            assert prior.mem(FLAGS,1)==b'\0' and prior.mem(MAIN,360)==LEGACY
        for q in frames(1,area):
            packet(machines,q,q)
        for t in machines.values():
            if area:
                assert t.mem(STRIP,152)==payload(1,1)
            else:
                assert t.mem(MAIN,360)==matrix(payload(1))
            t.deferred()
        stock = machines['stock']
        assert stock.ops.count((SHARED,4096))==1
        if area:
            assert stock.mem(SHARED+0x400,152)==payload(1,1)
        else:
            assert stock.mem(SHARED+0x200,360)==matrix(payload(1))

    for area, j, err in ((0,9,[0,255]),(1,3,[1,255]),(2,0,[255,0])):
        packet({k: Fixture(*a) for k,a in apps.items() if k!='prior'},
               bytes([5,4,area,j]),bytes([5,4,*err]))

    for raw in ('06020208031a00e000c800','06020208041a00c800',
                '06020208051a0004000000','060202080602091a000400000000'):
        machines = targets()
        w = bytes.fromhex(raw)
        r = bytes([6,1,2,8])
        packet(machines,w,w)
        packet(machines,r,r+w[4:])

    machines = targets()
    mode = bytes([7,2,2,1,2,0,4,0,0])
    actions = bytes([7,4,2,0,4,0,30,128,4,0,10,0])
    packet(machines,mode,mode)
    packet(machines,actions,actions)
    packet(machines,bytes([7,1,2]),bytes([7,1])+mode[2:])
    packet(machines,bytes([7,3,2,0]),bytes([7,3])+actions[2:])
    return dict(sorted(counts.items())), v.digest(transcript)



def guards(app, seed, expected):
    modes = ('reload','switch','switch-back','invalid-strip','padding','strip','mixed','switch-strip')
    for mode in modes:
        t = Fixture(*app,flash=seed)
        if mode=='padding':
            q = list(frames(9))[8]
            assert t.request(q)==q
        elif mode!='strip':
            for q in frames(9):
                assert t.request(q)==q
        if mode=='invalid-strip':
            assert t.request(bytes([5,4,1,3]))==bytes([5,4,1,255])+bytes(60)
        strip = mode in ('strip','mixed','switch-strip')
        main = mode in ('mixed','invalid-strip')
        if strip:
            for q in frames(9,1):
                assert t.request(q)==q
        t.advance(0)
        assert t.mem(DEADLINE,4)==struct.pack('<I',601)
        if mode in ('switch','switch-strip','switch-back'):
            t.load(2)
        if mode in ('reload','switch-back'):
            t.load(0)
        t.advance(500)
        assert not t.ops
        t.advance(1)
        assert t.mem(DEADLINE,4)==bytes(4)
        want = bytearray(seed)
        if main:
            pos = keymap(0)+0x1d20-0x800a0000
            want[pos:pos+376] = mrg(0,3,matrix(payload(9)))
        if strip:
            pos = SHARED+0x400-0x800a0000
            want[pos:pos+152] = payload(9,1)
        assert t.flash()==bytes(want), mode
        assert t.ops.count((SHARED,4096))==int(strip)
        assert t.ops.count((keymap(0),8192))==int(main)
        if not (strip or main):
            assert not t.ops
        p = 2 if mode in ('switch','switch-strip') else 0
        assert t.mem(MAIN,360)==(matrix(payload(9)) if main else expected[p]), mode

    # A malformed physical cell must not even stage an update.
    for alpha in (1,127,254):
        t = Fixture(*app,flash=seed)
        q = bytearray(next(frames(5)))
        q[7] = alpha
        assert t.request(bytes(q))==bytes([5,4,255])+bytes(61)
        t.advance(0)
        t.advance(501)
        assert not t.ops and t.mem(MAIN,360)==expected[0] and t.flash()==seed

    # A checksum failure or a valid trailer from another slot must fall back to legacy Main.
    for case in ('crc','wrong-profile'):
        bad = bytearray(seed)
        pos = keymap(1)+0x1d20-0x800a0000
        if case=='crc':
            bad[pos+18] ^= 1
        else:
            bad[pos:pos+376] = mrg(0,2,expected[0])
        t = Fixture(*app,flash=bytes(bad),profile=1)
        assert t.mem(MAIN,360)==LEGACY and not t.ops
        t.load(0)
        assert t.mem(MAIN,360)==expected[0] and not t.ops
    return modes


def main():
    apps = images()
    counts, transcript = parity(apps)
    assert transcript=='ef4aad3bd67cb06653846e7228e7875bbaa7893aba3235273c0fe7c9711cc1d4'
    app = apps['candidate']
    seed, expected = profiles(app,seeded(app))
    cases = guards(app,seed,expected)
    result = {
        'sha256': v.digest(app[0]),
        'stock_sha256': v.PIN_013,
        'prior_sha256': v.PIN_195,
        'evidence': 'Linked RV32 application emulation. Synthetic clock, RAM, identity, flash and USB transport. No device, physical flash or emitter measurements.',
        'oem_packets_equal_to_stock': counts,
        'request_reply_sha256': transcript,
        'v0195_main_packets_rejected': 9,
        'deferred_ticks': {'no_save_through':500,'saved_at':501},
        'mrg1': {'profiles':4,'rounds':2,'fresh_loads':32,
                 'untouched_outside_record':True,'fallback_cases':['invalid CRC','wrong slot']},
        'deferred_scenarios': cases,
        'rejected_main_flags':[1,127,254],
        'macro_scope':'Metadata and action readback in RAM. No playback or commit.',
        'result':'PASS'
    }
    text = json.dumps(result,indent=2)+'\n'
    (v.HERE/'lighting-results.json').write_bytes(text.encode())
    print(text,end='')


if __name__=='__main__':
    main()

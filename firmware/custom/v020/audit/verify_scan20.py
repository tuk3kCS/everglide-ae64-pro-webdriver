"""Independent RV32 replay of the XS117 scanner's in-place optimizations.
SPDX-License-Identifier: MIT

Start at each real producer (including the alternate threshold load).
Compare every exit, integer register and ordered RAM read/write to the
frozen, unoptimized build. No sensor, hardware clock or USB is involved.
"""
from collections import Counter
import hashlib
import json
from pathlib import Path
import random
import struct
import subprocess

import unicorn as uc
from unicorn import riscv_const as reg

ROOT = Path(__file__).resolve().parents[1]
APP, RAM = 0x80020000, 0x80000
IMAGE = 'AE64-Pro-v0.20.candidate'
FROZEN = '9e4467b12c23aef6c2898393dd9faa290685ff75f2a6cf937e10c4592ce100a6'
FLASH_PATH = '69139d6651a393800f5c930993babe8caea3753a:firmware/custom/v020/'+IMAGE
SP, ADC, FLAGS, POLL = 0x98c00, 0x824b4, 0x8de1c, 0x8dd50
GPRS = [getattr(reg, 'UC_RISCV_REG_X'+str(n)) for n in range(1,32)]


def frozen_image():
    source = ROOT/'graphify-out'/'dual'/IMAGE
    data = source.read_bytes() if source.exists() else subprocess.check_output(
        ['git', 'cat-file', 'blob', FLASH_PATH], cwd=ROOT)
    assert hashlib.sha256(data).hexdigest() == FROZEN
    return data


class Scanner:
    def __init__(self, image):
        cpu = self.cpu = uc.Uc(uc.UC_ARCH_RISCV, uc.UC_MODE_RISCV32)
        cpu.mem_map(APP, 0x40000)
        cpu.mem_write(APP, image)
        cpu.mem_protect(APP, 0x40000, uc.UC_PROT_READ | uc.UC_PROT_EXEC)
        cpu.mem_map(RAM, 0x20000)
        cpu.hook_add(uc.UC_HOOK_CODE, self.instruction)
        cpu.hook_add(uc.UC_HOOK_MEM_READ | uc.UC_HOOK_MEM_WRITE, self.access)

    def instruction(self, cpu, pc, size, _):
        offset = pc-APP
        if offset in self.exits:
            cpu.emu_stop()
        else:
            self.path.append(offset)

    def access(self, cpu, kind, addr, size, value, _):
        if kind == uc.UC_MEM_READ:
            value = int.from_bytes(cpu.mem_read(addr, size), 'little')
        else:
            value &= (1 << (8*size))-1
        self.accesses.append((kind, addr, size, value))

    def run(self, start, exits, registers, memory):
        cpu = self.cpu
        self.path, self.accesses, self.exits = [], [], exits
        for name, value in registers.items():
            cpu.reg_write(name, value)
        for addr, data in memory.items():
            cpu.mem_write(addr, data)
        cpu.emu_start(APP+start, APP+0x40000, count=64)
        exit_pc = cpu.reg_read(reg.UC_RISCV_REG_PC)-APP
        assert exit_pc in exits, (hex(start), hex(exit_pc), self.path)
        return exit_pc, tuple(cpu.reg_read(r) for r in GPRS), self.accesses


def verify():
    manifest = json.loads((ROOT/'build-manifest.json').read_bytes())
    candidate = (ROOT/IMAGE).read_bytes()
    assert hashlib.sha256(candidate).hexdigest() == manifest['sha256']
    old, new = Scanner(frozen_image()), Scanner(candidate)
    rng = random.Random(0x197eac)
    exits, counts, before, after = Counter(), Counter(), Counter(), Counter()
    accesses = 0

    def trial(name, start, ends, expected, fields, data):
        nonlocal accesses
        registers = {k:rng.getrandbits(32) for k in GPRS}
        registers.update({getattr(reg,'UC_RISCV_REG_'+k.upper()):v for k,v in fields.items()})
        baseline = old.run(start, ends, registers, data)
        actual = new.run(start, ends, registers, data)
        assert actual == baseline and actual[0] == expected, (name, fields, baseline, actual)
        assert len(new.path) < len(old.path), (name, new.path, old.path)
        counts[name] += 1
        before[name] += len(old.path)
        after[name] += len(new.path)
        exits[hex(expected)] += 1
        accesses += len(new.accesses)

    def u16(i):
        values = (0, 1, 29, 30, 0x7fff, 0x8000, 0xfffe, 0xffff)
        return values[i] if i < len(values) else rng.getrandbits(16)

    for i in range(256):
        record = 0x836d0+72*(i % 126)
        src = ADC+2*(i % 64)
        for sign in (0,1):
            # +7e7a is the LHU. Do not assume the old a3 high bits were clear.
            flags = (rng.getrandbits(32) & ~0x800) | sign << 11
            trial('sample', 0x7e7a, (0x7ecc,0x7f6c), 0x7ecc if sign else 0x7f6c,
                  dict(a4=src, s10=record),
                  {src:struct.pack('<H',u16(i)), FLAGS:struct.pack('<I',flags),
                   record:rng.randbytes(72)})
    for i in range(32):
        lo = rng.randrange(0xffff)
        hi = rng.randrange(lo+1, 0x10000)
        for a0, sample in ((lo,hi),(hi,lo),(lo,lo)):
            for bits in range(8):
                record = 0x836d0+72*rng.randrange(126)
                row = bytearray(rng.randbytes(72))
                struct.pack_into('<H',row,24,sample)
                poll = bytes((bits & 1,))+rng.randbytes(7)+bytes((bits & 2,bits & 4))
                target = 0x80e4 if bits & 6 else (0x7f50 if bits & 1 else 0x80ec)
                trial('flags', 0x7f18, (0x80e4,0x80ec,0x7f50), target,
                      dict(s10=record, a0=a0), {record:bytes(row), POLL:poll})
    for i in range(128):
        first = u16(i)
        for second in (0,first,65535):
            for entry, offset in ((0x831e,18),(0x8580,20)):
                config = 0x85a40+46*rng.randrange(126)
                trial('threshold',entry,(0x8344,),0x8344,dict(s4=config,sp=SP),
                      {config+offset:struct.pack('<H',first),
                       config+26:struct.pack('<H',second), SP+12:struct.pack('<I',u16(i))})
    assert counts == dict(sample=512, flags=768, threshold=768)
    return dict(sha256=manifest['sha256'], baseline=FROZEN, hardware=False,
                cases=sum(counts.values()), by_site=counts, exits=exits, accesses=accesses,
                instructions_before=before, instructions_after=after, result='PASS')


if __name__ == '__main__':
    if not __debug__:
        raise SystemExit('Enable assertions to run this test.')
    print(json.dumps(verify()))

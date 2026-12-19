"""Run offline v0.19.3 platform checks. Requires Unicorn 2.1.4 and pyelftools.

Run after build19.py, from any directory. Reuses the pinned V1.0.4.0 RV32
recovery fixture in docs/firmware-research/tools/bench_v017_boot_validation.py.
If the 128 KiB reference is not present, rebuild the identical image with
firmware/bootloader/build.py. This code never connects to a physical keyboard.
"""
from pathlib import Path
import json
import sys

if __package__:
    from .verify_recovery import Boot, APP, STOP, word, check_usb_persona, state_layout, uc, reg, struct
else:
    from verify_recovery import Boot, APP, STOP, word, check_usb_persona, state_layout, uc, reg, struct

D = Path(__file__).resolve().parents[1]
FW = D.parents[1]
sys.path.insert(0, str(FW.parent/'docs/firmware-research/tools'))
import bench_v017_boot_validation as boot


def replay(blob, baseline, data):
    """NOR calls are modeled. Packet handlers and startup decisions are RV32."""
    assert boot.sha(blob) == boot.PINNED_BOOT
    sim = boot.Recovery(blob, baseline, baseline)
    before = sim.backup()
    n = sim.transfer(data)
    assert n == (len(data)+55)//56
    assert sim.validate() == 1
    assert sim.active(len(data)) == data and sim.backup() == before
    assert sim.erased == [(APP+i,4096) for i in range(0,len(data),4096)]
    assert sim.programmed == [(APP+i,256) for i in range(0,len(data),256)]
    assert sim.handoff(4096)['final_pc'] == '0x80021000'
    cases = boot.bank_scenarios(blob, baseline, data, 4096, len(data)-4096)
    return dict(chunks=n, erased_sectors=len(sim.erased), programmed_pages=len(sim.programmed),
                modeled_backup='factory XS117 0.1.3.0', bank_cases=cases)


def allocator(data, syms):
    t = Boot(data,syms)
    m = t.m
    assert syms['__state_start'] == 0x8ac80 and syms['__state_end'] <= 0x8c47c
    before = m.mem_read(0x8ac7c,6144)
    def call(offset, *args):
        t.run(APP+offset,STOP,*args)
        return t.read(reg.UC_RISCV_REG_A0)
    def stats():
        return struct.unpack('<III',m.mem_read(0x8847c+36,12))
    assert call(0x13508) == 0 and stats() == (10152,0,0)
    assert call(0x14e94,0x8003b3dc,APP+0x13656,0,4096,10,20) == 0x884c8
    assert call(0x14e94,0x8003aff4,APP+0x105ec,0,4096,0,1) == 0x89570
    assert stats() == (10152,8528,8528)
    assert call(0x142ea,1628) == 0 and call(0x142ea,1624) == 0x8a618
    # The native usage counter includes a final 12-byte header. Diagnostics
    # deliberately decline to report a negative minimum-free estimate.
    assert stats() == (10152,10164,10164)
    assert call(0x142ea,4) == 0 and before == m.mem_read(0x8ac7c,6144)
    return dict(stack_requests=[4096,4096], used_after_threads=8528, largest_extra_request=1624,
                terminal_counter=10164, nominal_capacity=10152, static_untouched=True)


def record_pass(data, baseline):
    """Compare both ordinary-record exits, including a change after the first load."""
    assert data[0x7108:0x7110] == baseline[0x7108:0x7110] == bytes.fromhex('9843137707080dc7')
    assert data[0x71c6:0x71ce].hex() == 'd24bee87984339a0'
    assert data[0x71e8:0x71ec].hex() == 'ee8721a0'
    assert data[0x73ec:0x73f0] == baseline[0x73ec:0x73f0]
    origin, sp = 0x836d0, 0x9f000
    def exercise(image):
        m = uc.Uc(uc.UC_ARCH_RISCV, uc.UC_MODE_RISCV32)
        m.mem_map(APP,0x40000)
        m.mem_map(0x80000,0x20000)
        m.mem_write(APP,image)
        m.reg_write(reg.UC_RISCV_REG_SP,sp)
        m.reg_write(reg.UC_RISCV_REG_S1,origin)
        def before_read(cpu, access, addr, size, value, context):
            assert addr == record and size == 4
            reads.append(addr)
            if len(reads) == 2:
                cpu.mem_write(addr,word(updated))
        def count(cpu, addr, size, context):
            pcs.append(addr)
        m.hook_add(uc.UC_HOOK_MEM_READ,before_read,begin=origin,end=origin+72*126-1)
        m.hook_add(uc.UC_HOOK_CODE,count)
        totals = [0,0]
        results = []
        for slot in range(126):
            row, col = divmod(slot,21)
            record = origin+72*slot
            m.reg_write(reg.UC_RISCV_REG_S11,record)
            m.mem_write(sp+0x38,word(row*72*21))
            m.mem_write(sp+0xc,word(0x85a40+slot*46))
            m.mem_write(sp+0x18,word(row+1))
            for flags in (0,1,2,3,0x80,0x82,0xa5a50000,0xffffffff):
                reads, pcs = [], []
                updated = flags ^ 0x5a5a0182
                m.mem_write(record,word(flags))
                m.mem_write(sp+0x14,word(col))
                active = bool(flags & 0x82)
                stop = APP + (0x71fa if active else 0x73f0)
                m.emu_start(APP+0x71c6,stop,count=32)
                assert m.reg_read(reg.UC_RISCV_REG_PC) == stop and len(reads) == 1+active
                assert m.mem_read(sp+0x14,4) == word(col+1)
                assert m.mem_read(record,4) == word(updated & ~0x80 if active else flags)
                result = tuple(m.reg_read(x) for x in (reg.UC_RISCV_REG_A3,reg.UC_RISCV_REG_A4,
                    reg.UC_RISCV_REG_A5,reg.UC_RISCV_REG_S7,reg.UC_RISCV_REG_S11))
                results.append(result)
                totals[active] += len(pcs)
        return results,totals
    old, before = exercise(baseline)
    new, after = exercise(data)
    assert old == new and all(x > y for x, y in zip(before,after))
    counts = [126*3,126*5]
    assert before == [14*counts[0],19*counts[1]] and after == [10*counts[0],13*counts[1]]
    return dict(cases=len(old), paths=['idle','event'], path_cases=counts,
                original_instructions=before, candidate_instructions=after,
                original_per_case=[14,19], candidate_per_case=[10,13])


def xinput(data, syms, state):
    """Run both USB modes through real 013 read/write, dTD and PRIME paths.

    Model a configured endpoint table, a synthetic logical report and the
    controller completion callbacks. No physical DMA or host delivery implied.
    """
    usb = 0xf300c000
    for pref in (1,2):
        for depth in (55000,20000):
            t = Boot(data,syms,pref=pref,depth=(depth,depth))
            m = t.m
            m.mem_map(usb,4096)
            check_usb_persona(t, depth == 55000)
            m.mem_write(0x881f4,word(0x8e800))
            m.mem_write(0x8e800,word(usb)+word(0x8f000))
            for enabled in [0xc+5*20,0x14c+5*20,0x14c+4*20]:
                m.mem_write(0x881f4+enabled,bytes([1]))
            m.mem_write(0x8de40,word(10))
            primes = []
            def prime(cpu, access, addr, size, value, context):
                primes.append(value)
            m.hook_add(uc.UC_HOOK_MEM_WRITE,prime,begin=usb+0x1b0,end=usb+0x1b0)
            t.run(syms['event'],STOP,0,7)
            t.run(syms['board_schedule_hook'])
            if depth == 20000:
                assert primes == [16]  # vendor OUT alone on Esc + Space
                assert m.mem_read(0x90200,0x120) == bytes(0x120)
                continue
            assert primes == [32,16,1<<21]  # XInput OUT, vendor OUT, XInput IN
            tx = int.from_bytes(m.mem_read(0x90308,4),'little')
            rx = int.from_bytes(m.mem_read(0x90208,4),'little')
            assert rx == state['out'] and rx % 64 == 0
            assert m.mem_read(0x90304,4) == word(20 << 16 | 0x8080)
            assert m.mem_read(0x90204,4) == word(32 << 16 | 0x8080)
            neutral = bytes([0,20])+bytes(18)
            assert m.mem_read(tx,20) == neutral
            m.mem_write(state['report'],struct.pack('<hhhhBBHBB',-16384,32767,0,-10,32,44,1,1,0))
            m.mem_write(0x8de40,word(11))
            t.run(syms['board_schedule_hook'])
            assert primes == [32,16,1<<21] and m.mem_read(tx,20) == neutral
            t.run(syms['in_complete'],STOP,0,0x85,20)
            m.mem_write(rx,bytes((1,3,2)))
            t.run(syms['out_complete'],STOP,0,5,3)
            m.mem_write(0x8de40,word(12))
            t.run(syms['board_schedule_hook'])
            assert primes == [32,16,1<<21,32,1<<21]
            assert m.mem_read(tx,20) == bytes.fromhex('00140110202c00c0ff7f0000f6ff000000000000')
            assert m.mem_read(state['xusb_traffic'],1)[0] == 3
    return dict(usb_modes=2, safe_chords=2, live_reports=2, in_flight_preserved=True)


def check():
    if __package__:
        from .verify_waits import check as verify_waits
    else:
        from verify_waits import check as verify_waits
    image = (D/'AE64-Pro-v0.19.3.candidate').read_bytes()
    elf = D/'AE64-Pro-v0.19.3.elf'
    manifest = json.loads((D/'build-manifest.json').read_bytes())
    baseline = (FW/manifest['base']).read_bytes()
    assert boot.sha(image) == manifest['sha256'] and boot.sha(elf.read_bytes()) == manifest['elf_sha256']
    assert boot.sha(baseline) == manifest['base_sha256']
    reference = FW/'stock firmware/ae64-pro-flash-80000000-8001ffff.bin'
    if not reference.exists():
        reference = FW/'bootloader/build/AE64-Pro-V1.0.4.0-bootloader.bin'
    blob = reference.read_bytes()
    syms = manifest['symbols']
    state, _ = state_layout(syms,elf)
    return dict(sha256=boot.sha(image), boot_sha256=boot.sha(blob),
                scope='Offline pinned RV32 execution with modeled ROM, NOR, ADC, DMA and USB I/O',
                recovery=replay(blob,baseline,image), native_waits=verify_waits(),
                allocator=allocator(image,syms), xinput=xinput(image,syms,state),
                ordinary_record=record_pass(image,baseline))


if __name__ == '__main__':
    result = check()
    (D/'supervised/platform-results.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf8')
    print('Verified recovery transfer, bank decisions, native waits, allocator and XInput:',result['sha256'])

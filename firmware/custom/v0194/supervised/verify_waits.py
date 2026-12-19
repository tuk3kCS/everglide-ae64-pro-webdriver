"""Offline USB wait evidence for the exact XS117 RV32 image, never host hardware."""
from pathlib import Path
from hashlib import sha256
import json
import struct
if __package__:
    from .verify_recovery import Boot, APP, STOP, TIMER, check_usb_persona, state_layout, uc, reg, word
    from . import usb_waits
else:
    from verify_recovery import Boot, APP, STOP, TIMER, check_usb_persona, state_layout, uc, reg, word
    import usb_waits
if not __debug__:
    raise RuntimeError('Use Python with assertions enabled')

D = Path(__file__).resolve().parents[1]
NAME = "AE64-Pro-v0.19.4"
USB = 0xf300c000
CLOCK = 0xf4000000
PRIME, FLUSH, STAT, COMPLETE = (USB+off for off in (0x1b0, 0x1b4, 0x1b8, 0x1bc))
REG = [None, PRIME, FLUSH, STAT, PRIME, FLUSH, STAT, USB+0x200, USB+0x224,
       USB+0x140, USB+0x1ac, USB+0x184, CLOCK+0x4d0]
START = [None, 0x16c08, 0x16c08, 0x16c08, 0x16d94, 0x16d94, 0x16d94,
         0x16b50, 0x16bc6, 0x16c70, 0x11d2a, 0x11fce, 0x11862]
END = [None, STOP, STOP, STOP, STOP, STOP, STOP, APP+0x16b5c, APP+0x16bce,
       APP+0x16c78, APP+0x11d32, STOP, APP+0x11870]
NAMES = ['', 'reset_prime', 'reset_flush', 'reset_stat', 'close_prime', 'close_flush',
         'close_stat', 'phy_200', 'phy_224', 'command_reset', 'setup', 'resume', 'clock']
BUDGET = 480000
MIE = reg.UC_RISCV_REG_MSTATUS
PC = reg.UC_RISCV_REG_PC


def inventory(stock, data, syms):
    assert sha256(stock).hexdigest() == "f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81"
    # Independently pinned spans include original branches and the next instruction.
    for off, pattern in {
        0x11074: '3705340181451305d550ef600002',
        0x11862: '3705340181451305d550ef503003', 0x17126: '08437d8d75fd8280',
        0x11c16:'ef30af870840ef50600308405840',
        0x16b50: '8327052013974701e35c07fe41018280', 0x16bc6:'83274422e3de07fe93070420',
        0x16c3e: '8327051bf5fffd57232af51a8327451bf5ff8280',
        0x16c70: '83270414898bedff93070418',
        0x16da8: '8326451bdd8e232ad51a8326451bfd8eedfe8326851bfd8ee5f60a073a95',
        0x11d2a: '8327c71a858bedff9167', 0x11fce: '8327471893f70704e5ff014582807d558280',
    }.items():
        assert stock[off:off+len(pattern)//2].hex() == pattern, hex(off)
    for off, expected, symbol, rd in usb_waits.patches():
        x = struct.unpack_from('<I', data, off)[0]
        delta = (x >> 31 << 20) | (x >> 12 & 255) << 12 | (x >> 20 & 1) << 11 | (x >> 21 & 1023) << 1
        assert stock[off:off+4].hex() == expected and x & 4095 == 111 | rd << 7
        assert delta < 1 << 20 and APP+off+delta == syms[symbol]
    assert stock[0x1709e:0x17130] == data[0x1709e:0x17130]  # unaffected shared gate
    assert syms['__state_start'] <= syms['usb_wait_fault'] <= syms['__state_end']-8


def machine(image, irq):
    m = uc.Uc(uc.UC_ARCH_RISCV, uc.UC_MODE_RISCV32)
    for a, n in ((APP, 0x40000), (0x80000, 0x20000), (USB, 4096), (TIMER,4096),
                 (CLOCK, 0x2000), (STOP, 4096)):
        m.mem_map(a,n)
    m.mem_write(APP,image)
    for n in range(1,32):
        m.reg_write(reg.UC_RISCV_REG_X0+n, 0x53100000+n)
    m.reg_write(reg.UC_RISCV_REG_SP,0x9f000)
    m.reg_write(reg.UC_RISCV_REG_RA,STOP)
    m.reg_write(MIE,irq)
    for r in (reg.UC_RISCV_REG_A0,reg.UC_RISCV_REG_A4,reg.UC_RISCV_REG_S0):
        m.reg_write(r,USB)
    return m


def trial(image, syms, stage, pattern='immediate', irq=8, endpoint=0x82, original=False):
    """Drive real MMIO loads. Late clearance coincides with or follows expiry."""
    m = machine(image, irq)
    close = 4 <= stage <= 6
    mask = (1 << ((endpoint & 15) + (16 if endpoint&128 else 0))) if close else 1 << 18
    other = 1 << 21 if mask != 1<<21 else 1 << 17
    m.reg_write(reg.UC_RISCV_REG_A1, endpoint)
    m.mem_write(CLOCK+0x810, word(0x40503))
    m.mem_write(0x8f000, b'\xa5'*0x2800)
    location = REG[stage]
    count, elapsed, clear_at = 0, 0, 1 if pattern=='immediate' else 4
    timeout = pattern in ('at', 'after', 'stuck')
    terminal = timeout
    writes, instructions = [], []
    def step(cpu, addr, size, user):
        instructions.append(addr)
    def sample(cpu, access, addr, size, value, user):
        nonlocal count, elapsed
        if addr == TIMER:
            cpu.mem_write(TIMER,word((0xfffffff0+elapsed)&0xffffffff))
            return
        if addr not in REG:
            return
        if addr == location:
            count += 1
            if not original:
                assert cpu.reg_read(MIE) & 8 == 0
            busy = count < clear_at or pattern=='stuck'
            elapsed = min(count*64,BUDGET-2)
            if count >= clear_at:
                elapsed = {'before':BUDGET-1, 'at':BUDGET, 'after':BUDGET+1,
                           'stuck':BUDGET}.get(pattern,elapsed)
            bits = [0,mask,mask,mask,mask,mask,mask,0x800,0x80000000,2,1,64,1<<30]
            active = not busy if stage in (7,8) else busy
            result = bits[stage] if active else 0
        else:
            result = 0
        if close and addr in (PRIME, FLUSH, STAT) and not original:
            result |= other
        cpu.mem_write(addr, word(result))
    def written(cpu, access, addr, size, value, user):
        writes.append((addr,value & 0xffffffff))
    m.hook_add(uc.UC_HOOK_CODE, step)
    m.hook_add(uc.UC_HOOK_MEM_WRITE, written)
    m.hook_add(uc.UC_HOOK_MEM_READ, sample)
    stop = syms['usb_wait_halt'] if terminal else END[stage]
    m.emu_start(APP+START[stage],stop,count=2048)
    assert m.reg_read(PC)==stop, (stage,pattern,hex(m.reg_read(PC)),hex(stop))
    assert m.reg_read(MIE)&8 == (0 if terminal else irq)
    assert m.mem_read(0x8f000,0x2800) == b'\xa5'*0x2800
    fault = syms['usb_wait_fault']
    diag = struct.unpack('<II',m.mem_read(fault,8))
    flush = [v for a,v in writes if a==FLUSH]
    if close:
        assert len(flush) <= 3 and all(v==mask for v in flush)
        if stage==6 and pattern!='immediate': assert len(flush)==3
        if stage==4 and timeout: assert not flush
    elif stage<=3:
        assert flush == ([] if stage==1 and timeout else [0xffffffff])
    else:
        assert not flush
    if stage==12:
        assert [(a,v) for a,v in writes if a >= CLOCK] == [(CLOCK+0x810,0x140503)]
    if terminal:
        scope = 0xffffffff if stage<=3 else mask if close else int(stage==10)
        assert diag == (0x100|stage,scope), (stage,diag)
        assert all(a in (fault, fault+4, CLOCK+0x810) or USB<=a<USB+4096 for a,v in writes)
        if close:
            assert not any(USB+0x1c0<=a<USB+0x200 for a,v in writes)
        # Model a late DMA store + a duplicate pending completion. Repeated
        # WFI fall-through must not reenter USB, restore MIE or recycle state.
        halt = syms['usb_wait_halt']
        assert m.mem_read(halt,4) == word(0x10500073)
        old = len(writes)
        m.mem_write(0x90304,word(0x1000))
        m.mem_write(COMPLETE,word(mask|other))
        for _ in range(2):
            m.emu_start(halt+4,halt,count=4)
            assert m.reg_read(PC)==halt and not (m.reg_read(MIE)&8)
        assert len(writes)==old and m.mem_read(0x90304,4)==word(0x1000)
    else:
        if stage==11: assert m.reg_read(reg.UC_RISCV_REG_A0)==0
        assert diag==(0,0)
    regs = tuple(m.reg_read(reg.UC_RISCV_REG_X0+i) for i in range(1,32)
                 if i not in (5,6,7,16,28,29,30,31) and not (stage==12 and i in (11,12,13)))
    return regs, writes, len(instructions)


def frozen(data, syms):
    # Run the entire backstop, no timer hook or shortcut to the last branch.
    m = machine(data,8)
    m.mem_write(PRIME,word(1<<18))
    halt = syms['usb_wait_halt']
    m.emu_start(APP+0x16c08,halt,count=16000000)
    assert m.reg_read(PC)==halt and m.reg_read(reg.UC_RISCV_REG_T2)==0
    assert m.reg_read(MIE)&8==0 and m.mem_read(FLUSH,4)==word(0)
    assert m.mem_read(syms['usb_wait_fault'],8)==word(0x101)+word(0xffffffff)


def early_clock(image, syms, irq, delay=0, original=False):
    """No mapped RAM or MCHTMR. Do not assume that either is ready."""
    m = machine(image,irq)
    m.mem_unmap(TIMER,4096)
    m.mem_unmap(0x80000,0x20000)
    m.mem_write(CLOCK+0x810,word(0x4041))
    m.mem_write(CLOCK+0x4d0,word(1<<30))
    samples, writes = [], []
    def sample(cpu, access, addr, n, val, ctx):
        samples.append(addr)
        if not original: assert not cpu.reg_read(MIE)&8
        if len(samples)>delay: cpu.mem_write(addr,word(0))
    def observe(cpu, access, addr, n, val, ctx):
        writes.append((addr,val))
    if delay>=0:
        m.hook_add(uc.UC_HOOK_MEM_READ,sample,begin=CLOCK+0x4d0,end=CLOCK+0x4d0)
    m.hook_add(uc.UC_HOOK_MEM_WRITE,observe)
    stop = APP+0x11082 if delay>=0 else syms['usb_wait_halt']
    m.emu_start(APP+0x11074,stop,count=6000000)
    assert m.reg_read(PC)==stop and writes==[(CLOCK+0x810,0x104041)]
    if delay<0:
        assert m.reg_read(reg.UC_RISCV_REG_T2)==0 and m.reg_read(reg.UC_RISCV_REG_T5)==0x10e
        assert not m.reg_read(MIE)&8
    else:
        assert len(samples)==delay+1 and m.reg_read(MIE)&8==irq
        assert m.reg_read(reg.UC_RISCV_REG_A0)==0 and m.reg_read(reg.UC_RISCV_REG_RA)==stop


def lifecycle(data, syms, state, pref, terminal):
    t = Boot(data,syms,pref=pref,depth=(55000,55000))
    assert t.selector==pref
    m = t.m
    m.mem_map(USB,4096)
    check_usb_persona(t, True)
    m.mem_write(0x881f4,word(0x8e800))
    m.mem_write(0x8e800,word(USB)+word(0x8f000))
    for off in (0xc+5*20,0x14c+5*20,0x14c+4*20):
        m.mem_write(0x881f4+off,b'\x01')
    m.mem_write(0x8de40,word(10))
    submits = []
    def prime(cpu, access, addr, size, value, user):
        submits.append(value)
    m.hook_add(uc.UC_HOOK_MEM_WRITE,prime,begin=PRIME,end=PRIME)
    def get(field, n=1):
        return int.from_bytes(m.mem_read(state[field],n),'little')
    def event(code):
        t.run(syms['event'],STOP,0,code)
    event(7)
    t.run(syms['board_schedule_hook'])
    assert submits==[32,16,1<<21]
    # Physical endpoint delivery is not inferred from any of these stores.
    tx = int.from_bytes(m.mem_read(0x90308,4),'little')
    held = bytes(m.mem_read(tx,20))
    assert held == bytes((0,20))+bytes(18)
    for code in (5,6,12,7):
        event(code)
        assert get('suspended') == int(code in (5,12))
        assert m.mem_read(tx,20)==held and submits==[32,16,1<<21]+([16] if code==7 else [])
    # Force actual endpoint 5 recovery, then reset with a pending flush.
    m.mem_write(PRIME,word(0))
    m.mem_write(0x8de40,word(1010))
    m.mem_write(STAT,word(1<<21))
    t.run(syms['board_schedule_hook'])

    assert get('in_flushes',4)==1 and m.mem_read(FLUSH,4)==word(1<<21)
    event(1)
    assert get('usb_reset_pending') and get('completions',4)==0
    before = get('unexpected_completions',4)
    for _ in range(2):
        t.run(syms['in_complete'],STOP,0,0x85,20)
        t.run(syms['out_complete'],STOP,0,5,32)
    assert get('unexpected_completions',4)==before+4
    assert not get('completions',4) and m.mem_read(tx,20)==held
    # +11ba8 is the actual caller. It would clear 0x2800 descriptor bytes
    # immediately after a false success. Test the change at that boundary.
    m.mem_write(STAT,word(0))
    old = m.mem_read(0x8f000,0x2800)
    if terminal:
        t.run(APP+0x11ba8, syms['usb_wait_halt'],0x8e800,64)
        assert m.mem_read(0x8f000,0x2800)==old
        assert m.mem_read(syms['usb_wait_fault'],4)==word(0x102)
        assert m.reg_read(MIE)&8==0 and get('usb_reset_pending')
        assert m.mem_read(tx,20)==held and not get('completions',4)
    else:
        def cleared(cpu, access, addr, size, val, user):
            cpu.mem_write(addr,word(0))
        m.hook_add(uc.UC_HOOK_MEM_READ,cleared,begin=FLUSH,end=FLUSH)
        t.run(APP+0x11ba8,STOP,0x8e800,64)
        assert m.mem_read(0x8f000,0x2800)!=old
        assert m.mem_read(0x90300,32)==bytes(32)
        assert m.mem_read(syms['usb_wait_fault'],4)==word(0)
        assert m.reg_read(MIE)&8==8 and get('usb_reset_pending')
    assert submits==[32,16,1<<21,16]


def controller(image, syms, failure=0, original=False, irq=8):
    """Enter the actual +11eb2 caller with old descriptor bytes and activity."""
    m = machine(image, irq)
    m.reg_write(reg.UC_RISCV_REG_A0,0)
    m.mem_map(0xe4002000,4096)
    m.mem_write(0x8de60,word(USB))
    saved = [reg.UC_RISCV_REG_SP,reg.UC_RISCV_REG_RA,reg.UC_RISCV_REG_S0,
             reg.UC_RISCV_REG_S1,reg.UC_RISCV_REG_S2]
    before = [m.reg_read(r) for r in saved]
    old = b'\x5a'*0x2800
    m.mem_write(0x8f000,old)
    m.mem_write(USB+0x140,word(1))
    m.mem_write(STAT,word(1<<21))
    reads = []
    writes = []
    reset = False
    def monitor(cpu, access, addr, size, value, context):
        nonlocal reset
        if access==uc.UC_MEM_WRITE:
            if USB<=addr<USB+4096:
                writes.append((addr,value))
                if addr==USB+0x140 and value&2: reset=True
            if 0x8f000<=addr<0x91800 and not original:
                assert reset and not failure and not (cpu.reg_read(MIE)&8)
            return
        if addr==TIMER:
            cpu.mem_write(TIMER,word((len(reads)*60000)&0xffffffff))
            return
        if addr==USB+0x200:
            val = 0 if failure==7 else 0x800
        elif addr==USB+0x224:
            val = 0 if failure==8 else 0x80000000
        elif reset and addr==USB+0x140:
            val = 2 if failure==9 else 0
        elif reset and addr in (PRIME, FLUSH, STAT):
            val = 1<<21 if failure==13 else 0
        else:
            return
        reads.append(addr)
        cpu.mem_write(addr,word(val))
    m.hook_add(uc.UC_HOOK_MEM_READ|uc.UC_HOOK_MEM_WRITE,monitor)
    stop = syms['usb_wait_halt'] if failure else STOP
    m.emu_start(APP+0x11eb2,stop,count=100000)
    assert m.reg_read(PC)==stop, hex(m.reg_read(PC))
    if failure:
        assert m.mem_read(syms['usb_wait_fault'],4)==word(0x100|failure)
        assert m.reg_read(MIE)&8==0 and m.mem_read(0x8f000,0x2800)==old
        assert not any(addr==USB+0x140 and val&1 for addr,val in writes)
    else:
        assert m.reg_read(reg.UC_RISCV_REG_A0)==0 and m.reg_read(MIE)&8==irq
        assert [m.reg_read(r) for r in saved]==before
        assert m.mem_read(0x8f000,0x2800)==bytes(0x2800)
        assert m.mem_read(USB+0x140,4)==word(1)
        assert m.mem_read(USB+0x148,4)==word(0x147)
        assert m.mem_read(USB+0x158,4)==word(0x8f000)
    return writes, bytes(m.mem_read(0x881f4,0x288)), bytes(m.mem_read(0x8e800,8))



def ep0(data,syms,endpoint,fail):
    m = machine(data,8)
    m.mem_write(0x8e800,word(USB)+word(0x8f000))
    m.mem_write(USB+0x1ac,word(1 if fail else 0))
    for n,value in enumerate((0x8e800,endpoint,0x8e000,64)):
        m.reg_write(reg.UC_RISCV_REG_A0+n,value)
    def advance(cpu, access, addr, size, val, context):
        cpu.mem_write(TIMER,word(int.from_bytes(cpu.mem_read(TIMER,4),'little')+120000))
    m.hook_add(uc.UC_HOOK_MEM_READ,advance,begin=TIMER,end=TIMER)
    stop = syms['usb_wait_halt'] if fail else STOP
    m.emu_start(APP+0x11d14,stop,count=2000)
    assert m.reg_read(PC)==stop
    if fail:
        assert not m.reg_read(MIE)&8 and m.mem_read(syms['usb_wait_fault'],4)==word(0x10a)
        assert m.mem_read(0x8f000,0x2800)==bytes(0x2800) and m.mem_read(PRIME,4)==word(0)
    else:
        assert m.reg_read(MIE)&8 and m.reg_read(reg.UC_RISCV_REG_A0)==1
        assert m.mem_read(PRIME,4)==word(65536 if endpoint else 1)
        dtd=0x8f800+(0x100 if endpoint else 0)
        assert m.mem_read(dtd+4,8)==word(0x408080)+word(0x8e000)
    return bytes(m.mem_read(0x8f000,0x2800))


def close_caller(data,syms,endpoint,fail):
    m = machine(data,8)
    m.mem_write(0x881f4,word(0x8e800))
    m.mem_write(0x8e800,word(USB)+word(0x8f000))
    m.mem_write(0x8f000,b'\xa5'*0x2800)
    m.mem_write(STAT,word(1<<21))  # EP5 IN remains active throughout
    ctrl=USB+0x1c8
    m.mem_write(ctrl,word(0x00cd00cd))
    flags=0x881f4+(12 if endpoint&128 else 0x14c)+2*20
    m.mem_write(flags,b'\x01')
    m.reg_write(reg.UC_RISCV_REG_A0,0)
    m.reg_write(reg.UC_RISCV_REG_A1,endpoint)
    def advance(cpu,access,addr,size,val,context):
        if addr==TIMER:
            cpu.mem_write(TIMER,word(int.from_bytes(cpu.mem_read(TIMER,4),'little')+50000))
        elif not fail:
            cpu.mem_write(FLUSH,word(0))
    for location in (TIMER,FLUSH):
        m.hook_add(uc.UC_HOOK_MEM_READ,advance,begin=location,end=location)
    stop = syms['usb_wait_halt'] if fail else STOP
    m.emu_start(APP+0x120c8,stop,count=2048)
    assert m.reg_read(PC)==stop and m.mem_read(flags,1)==b'\0'
    assert m.mem_read(0x8f000,0x2800)==b'\xa5'*0x2800
    assert m.mem_read(STAT,4)==word(1<<21)
    if fail:
        assert not m.reg_read(MIE)&8 and m.mem_read(syms['usb_wait_fault'],4)==word(0x105)
        assert m.mem_read(ctrl,4)==word(0x00cd00cd)
    else:
        assert m.reg_read(MIE)&8 and m.reg_read(reg.UC_RISCV_REG_A0)==0
        assert m.mem_read(ctrl,4)!=word(0x00cd00cd)
    return bytes(m.mem_read(ctrl,4))


def check():
    man = json.loads((D/'build-manifest.json').read_bytes())
    stock = (D.parents[1]/man['base']).read_bytes()
    data = (D/(NAME+'.candidate')).read_bytes()
    elf = D/(NAME+'.elf')
    assert sha256(data).hexdigest()==man['sha256']
    assert sha256(elf.read_bytes()).hexdigest()==man['elf_sha256']
    syms=man['symbols']
    inventory(stock,data,syms)
    counts={}
    patterns = ('immediate','slow','before','at','after','stuck')
    for irq in (8,0):
        for delay in (0,8):
            early_clock(stock,syms,irq,delay,original=True)
            early_clock(data,syms,irq,delay)
        early_clock(data,syms,irq,-1)
        for stage in range(1,13):
            for pattern in patterns:
                result=trial(data,syms,stage,pattern,irq)
                if pattern=='immediate':
                    old=trial(stock,syms,stage,pattern,irq,original=True)
                    assert result[:2]==old[:2], (stage,result,old)
                    counts[NAMES[stage]]=[old[2],result[2]]
        assert controller(stock,syms,original=True,irq=irq)==controller(data,syms,irq=irq)
        for stage in (7,8,9,13):
            controller(data,syms,stage,irq=irq)
    for ep in (*range(16),*range(128,144)):
        original=trial(stock,syms,5,endpoint=ep,original=True)
        current=trial(data,syms,5,endpoint=ep)
        assert original[:2]==current[:2]
        trial(data,syms,6,'stuck',endpoint=ep)
    frozen(data,syms)
    for direction in (0,128):
        assert ep0(data,syms,direction,False)==ep0(stock,syms,direction,False)
        ep0(data,syms,direction,True)
        assert close_caller(data,syms,direction+2,False)==close_caller(stock,syms,direction+2,False)
        close_caller(data,syms,direction+2,True)
    state,_=state_layout(syms,elf)
    for pref in (1,2):
        for terminal in (False,True):
            lifecycle(data,syms,state,pref,terminal)
    return dict(sha256=man['sha256'],elf_sha256=man['elf_sha256'],
                scope='Linked RV32 replay with modeled timer, USB registers and DMA. No hardware.',
                sites=len(usb_waits.patches()),timeout_ticks=BUDGET,independent_cap=1048576,
                stages=NAMES[1:]+['post_controller_idle','early_usb_clock'],patterns=patterns,
                early_clock_cases=6,early_no_timer_or_ram=True,
                ep0_builder_cases=4,close_caller_cases=4,
                timer_cases=12*len(patterns)*2,control_init_cases=10,endpoint_direction_cases=64,
                stale_completion_rejections=16,lifecycle_cases=4,stopped_timer_complete_cap=True,
                lifecycle='Factory and managed, EP5 recovery, suspend/resume, disconnect/reconfigure, bus reset',
                masks_tested=[8,0],fault_ram=hex(syms['usb_wait_fault']),
                instructions_stock_then_guarded=counts,hardware_verified=False)


if __name__=='__main__':
    result=check()
    (D/'supervised'/'usb-wait-results.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf8')
    print('Verified exact linked USB waits:',result['sha256'])

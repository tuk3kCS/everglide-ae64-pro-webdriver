"""Compare actual linked task bodies in v0.19.1 and v0.19.4. Offline only."""
import json
import sys
import zlib
from pathlib import Path
D = Path(__file__).resolve().parent
sys.path[:0] = [str(D/sub) for sub in ('led','input','supervised')]
import verify_led as led
from verify_socd import BASE, BASE_HASH, BASE_ELF, BIN, digest, elf_layout
from verify_recovery import Boot, word, STOP, check_usb_persona, uc

class Counter:
    def __init__(self,m):
        self.n = 0
        m.hook_add(uc.UC_HOOK_CODE,self.increment)
        m.ctl_flush_tb()
    def increment(self,*args):
        self.n += 1

def light(rate):
    # Identical 100 us task opportunities, synthetic 24 MHz timer.
    # Warm up for 100 ms before counting a full 100 ms window.
    t = led.Board()
    if rate:
        t.save(led.base.colors())
        q = bytes([17,6,0,0,0])+b'NSL2'+bytes([rate])
        assert not t.request(q+word(zlib.crc32(q[1:])))[5]
    else:
        for a in (0x81b38,0x81b68): t.put(a+5,int(rate is None),1)
    def poll(i):
        # Independent task fixture. Exercise 1/32 sampled main calls at
        # a known phase, without treating LED polls as keyboard scans.
        if 'sample192' in led.sym: t.put(led.sym['sample192'],int(i%32==0),1)
        t.task(2400*i)
    for i in range(1000): poll(i)
    t.tx.clear()
    c = Counter(t.m)
    counts = []
    for i in range(1000,2000):
        before = c.n
        poll(i)
        counts.append(c.n-before)
    main = [x for x in t.tx if not x[1]]
    assert len(main)==(rate//5 if rate else 10), (rate,len(main))
    if rate:
        assert all(x[3]==led.base.wire(led.base.colors()[204*(j%2):204*(1+j%2)])
                   for j,x in enumerate(main,start=rate//5))
    else:
        assert all(bool(any(x[3]))==(rate is None) for x in t.tx)
    return dict(polls=len(counts),total=c.n,minimum=min(counts),maximum=max(counts),
                main=len(main),strip=len(t.tx)-len(main)),t.tx

def schedule(data,syms,fields,pref):
    # Boot via the linked recovery proof fixture. Configure XInput IN/OUT
    # and vendor OUT in the native endpoint table, following verify_platform.
    t = Boot(data,syms,pref=pref)
    assert t.selector==pref
    m = t.m
    usb = 0xf300c000
    m.mem_map(usb,4096)
    check_usb_persona(t,True)
    m.mem_write(0x881f4,word(0x8e800))
    m.mem_write(0x8e800,word(usb)+word(0x8f000))
    for off in (0xc+5*20,0x14c+5*20,0x14c+4*20):
        m.mem_write(0x881f4+off,bytes([1]))
    m.mem_write(0x8de40,word(10))
    primes = []
    def prime(cpu,access,addr,size,v,context):
        primes.append(v)
    m.hook_add(uc.UC_HOOK_MEM_WRITE,prime,begin=usb+0x1b0,end=usb+0x1b0)
    t.run(syms['event'],STOP,0,7)
    c = Counter(m)
    counts = {}
    def call(name):
        before = c.n
        t.run(syms['board_schedule_hook'])
        counts[name] = c.n-before
    call('initial_xinput')
    assert primes==[32,16,1<<21]
    tx = int.from_bytes(m.mem_read(0x90308,4),'little')
    neutral = bytes([0,20])+bytes(18)
    assert m.mem_read(tx,20)==neutral
    call('same_tick')
    m.mem_write(0x8de40,word(11))
    call('in_flight')
    # Mark an actual keyboard ledger entry for synchronous composition.
    m.mem_write(0x810e8,bytes([12,1]))
    m.mem_write(0x8dd10,word(1))
    m.mem_write(0x8dd09,bytes([1]))
    call('keyboard_dirty')
    # Managed stays in initial sync because the fixture never completes
    # an EP1/2 transfer. It must preserve the pending ledger for later.
    assert m.mem_read(0x8dd09,1)[0]==int(pref==2)
    assert m.mem_read(tx,20)==neutral and primes==[32,16,1<<21]
    t.run(syms['in_complete'],STOP,0,0x85,20)
    m.mem_write(fields['report'],word(0x7fffc000))
    m.mem_write(0x8de40,word(12))
    call('changed_xinput')
    assert primes==[32,16,1<<21,1<<21] and m.mem_read(tx+6,4)==word(0x7fffc000)
    return counts,(primes,bytes(m.mem_read(tx,20)),bytes(m.mem_read(0x812c8,0x60)))

def run(path):
    h = led.bind(path)
    syms,fields = elf_layout(path)
    trace = {}
    counts = {}
    for rate in (0,None,60,75,90,120):
        k = 'split_'+str(rate) if rate else ('native_on' if rate is None else 'native_off')
        counts[k],trace[k] = light(rate)
    for pref,k in ((1,'factory_usb'),(2,'managed_usb')):
        counts[k],trace[k] = schedule(path.with_suffix('.candidate').read_bytes(),syms,fields,pref)
    return h,counts,trace

def main():
    if not __debug__: raise SystemExit('Run with assertions enabled')
    baseline = BASE.parent/(BASE.name+'.elf')
    assert digest(baseline)==BASE_ELF
    manifest = json.loads((D/'build-manifest.json').read_bytes())
    h = manifest['sha256']
    assert digest(BIN)==h and digest(led.DEFAULT)==manifest['elf_sha256']
    old,prior,ref = run(baseline)
    new,current,replay = run(led.DEFAULT)
    assert old==BASE_HASH and new==h and digest(BIN)==h
    for k in ref: assert ref[k]==replay[k],k
    result = dict(sha256=h,elf_sha256=manifest['elf_sha256'],baseline=old,
                  baseline_elf=BASE_ELF,hardware=False,unicorn=uc.__version__,
                  unit='RV32 instructions including modeled peripheral service entry PCs',
                  rgb='100 ms synthetic window after 100 ms warm-up, 100 us poll spacing, sample flag every 32 polls',
                  usb='board_schedule_hook per call, synthetic endpoints, no bus delivery',
                  identical_fixture_outputs=True,v0191=prior,v0194=current)
    (D/'peripherals-verification.json').write_bytes((json.dumps(result,indent=2)+'\n').encode())
    print(json.dumps(result))

if __name__=='__main__': main()

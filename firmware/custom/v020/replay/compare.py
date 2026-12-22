"""Offline RV32 differential replay. No live HID or flash access.

Both historical traces are immutable and digest pinned.
Use python -B compare.py to check the rebuilt production candidate.
"""
import hashlib, json, random, struct, sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
FW = HERE.parents[1]
sys.path.insert(0, str(FW / 'v0194' / 'input'))
from verify_input import (APP, KEYS, cfg, key, LATCH, CFG, GROUP, FN, pair, triple,
                          ledger, bit, sample, Board, elf_layout, reg, uc, CLOCK,
                          schedule_step, owner, group)
from verify_ordinary import adc_init, adc_sample, REPORT, DIRTY, O, I, CODES
from verify_socd import state
from elftools.elf.elffile import ELFFile

assert __debug__
BASE = 'ef8cfb5e150ab73ba8679d163cdcc0277b37cdca3c0ee7f877fbbc3572c9c99b'
BASE_ELF = 'a23cfdf6518956c079373a215eeeccf4c6341abb66a5a7cd062db7939de8b4a1'


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load(version):
    assert version in (4,20)
    folder = FW / ('v0194' if version == 4 else 'v020')
    app = folder / ('AE64-Pro-v0.19.4.candidate' if version == 4 else 'AE64-Pro-v0.20.candidate')
    elf = app.with_suffix('.elf')
    m = json.loads((folder / 'build-manifest.json').read_bytes())
    assert digest(app) == m['sha256'] and digest(elf) == m['elf_sha256']
    if version == 4:
        assert digest(app) == BASE and digest(elf) == BASE_ELF
    img = app.read_bytes()
    with elf.open('rb') as f:
        found = 0
        for seg in ELFFile(f).iter_segments():
            if seg['p_type'] != 'PT_LOAD' or not seg['p_filesz']:
                continue
            start = seg['p_paddr'] - APP
            assert start > 0 and img[start:start+seg['p_filesz']] == seg.data()
            found += 1
        assert found
    syms, fields = elf_layout(elf)
    b = Board(img, {}, fields)
    b.syms = syms
    b.u.mem_map(0,4096)
    b.put(0,b.read(APP+0x104a,4096))
    return b, app, m


class Trace:
    def __init__(self, b):
        self.b = b
        self.writes = []
        self.chunks = {}
        self.totals = Counter()
        self.comparison = {}
        def submit(u, pc, *_):
            ep = u.reg_read(reg.UC_RISCV_REG_A1)
            desc = 0x881f4 + (ep & 127)*20
            n = b.get(desc+20,4)
            assert (ep,n) in ((0x81,8),(0x82,17))
            self.writes.append((ep,b.read(b.get(desc+16,4),n)))
            u.reg_write(reg.UC_RISCV_REG_A0,0)
            u.reg_write(reg.UC_RISCV_REG_PC,u.reg_read(reg.UC_RISCV_REG_RA))
        b.u.hook_add(uc.UC_HOOK_CODE,submit,begin=APP+0x11d14,end=APP+0x11d14)

    def begin(self, name, mode=1, dz=150, usb=1, nkro=True):
        self.name = name
        self.count = Counter()
        self.stream = hashlib.sha256()
        # The historic digest remains byte-exact. Also hash every invariant
        # independently, including native records, latch, owner configuration,
        # sensor state and the complete/partial traversal sequence. Single-key
        # ADC cases check their changed ledger and packet bytes explicitly.
        self.stable = hashlib.sha256()
        self.timed = name.startswith(("timing_", "adc_shortcuts", "sensitivity"))
        self.edges = []
        self.prior_down = False
        self.lines = []
        self.last = b''
        self.pressed = 0
        self.writes.clear()
        b = self.b
        adc_init(b,mode)
        for k in KEYS:
            b.put(cfg(k)+26, struct.pack('<2H', dz,dz))
        b.set(b.syms['board_power_on_safe_usb_selected'],usb)
        # Synthetic native transport with intercepted dTD submit. No physical delivery.
        b.set(0x8de1c, 0x208, 4)
        b.set(0x8de20,4 if nkro else 0x104,4)
        b.set(0x8ddc1,int(not nkro))
        for q,n,addr in ((0x8dd38,17,0x97000),(0x8dd40,8,0x97300)):
            b.put(q,struct.pack('<BBBBI',0,0,16,n,addr))
        b.set(0x8058c,3)
        b.set(0x8de10,1,4)
        b.put(0x8ddc4,b'\x01\x01')
        b.set(0x881f4,0x95f00,4)
        b.set(0x95f00,0x96000,4)
        for ep in (1,2): b.set(0x881f4+20*ep+12,1)
        b.set(0x81bac,1)
        self.start = {sym:b.get(b.syms[sym],4) for sym in ('adc_helper_invocations','adc_filter_publications')}

    def put(self, data, *, invariant=False):
        if isinstance(data,int):data = data.to_bytes(8,'little')
        if isinstance(data,list):data = bytes(c for row in data for c in row)
        self.stream.update(struct.pack('<I',len(data)))
        self.stream.update(data)
        if invariant and self.timed:
            self.stable.update(struct.pack("<I",len(data)))
            self.stable.update(data)

    def step(self, sensors=None, *, helper=False, now=None):
        b = self.b
        i = self.count['scans']
        self.count['scans'] += 1
        t = i * 125 if now is None else now
        b.set(CLOCK,30500+t//1000,4)
        b.set(0xe6000000,(t*24)&0xffffffff,4)
        if sensors:
            for k,x in sensors.items():
                (adc_sample if helper else sample)(b,k,x)
        if helper:
            b.call(0x124-APP)
            self.put(b.ledger())
        tr=b.syms['adc_scanner_traversals']
        last=b.get(tr,4)
        schedule_step(b)
        complete=b.get(tr,4)!=last
        self.put(complete, invariant=True)
        self.count['complete' if complete else 'partial']+=1
        # Native configuration, group cache, owner ledger, every 72-byte
        # record including travel/latch/event, plus custom lock and mode state.
        snapshot = state(b)
        for j,piece in enumerate(snapshot):self.put(piece, invariant=j != 0)
        for field,n in [('provisional194',8),('provisional_action194',128),('grace194',64),
                        ('travel',128),('maximum',128),('native_scan_invocations',4)]:
            self.put(b.read(b.fields[field],n), invariant=field not in ('provisional194','grace194'))
        pressed = int.from_bytes(bytes(x&1 for x in snapshot[2][8::72]),'little')
        self.count['presses'] += (pressed & ~self.pressed).bit_count()
        self.count['releases'] += (~pressed & self.pressed).bit_count()
        self.pressed = pressed
        self.put(b.get(DIRTY))
        b.call('board_endgame_publish_now')
        self.put(b.read(REPORT,26), invariant=True)
        b.call(0xe138)
        if self.timed:
            self.check_reports(i, t, snapshot[0])
        self.put(len(self.writes))
        for ep, packet in self.writes:
            self.put(ep)
            self.put(packet)
            if packet==self.last:self.count['consecutive_equal_payloads']+=1
            self.last=packet
            self.count['boot' if ep==129 else 'nkro']+=1
            b.call('board_keyboard_complete',0,ep,len(packet))
        self.writes.clear()
        if i%128==127:self.lines.append(self.stream.hexdigest())
        return complete

    def check_reports(self, i, now, owners):
        # All timed fixtures drive one physical key at a time in NKRO mode.
        # No unrelated owner, extra submission or changed packet is permitted.
        k = KEYS[i//88] if self.name.startswith("adc_shortcuts") else O
        down = bool(owners)
        assert owners == ([ledger(k,CODES[k])] if down else []), (self.name, i, owners)
        pending = self.b.get(self.b.fields["provisional194"],8)
        assert pending == 0 or (pending == bit(k) and down), (self.name,i,pending)
        expected = [(0x81,bytes(8))] if i == 0 else []
        if down != self.prior_down:
            bitmap = (1 << (CODES[k]-4)) if down else 0
            expected.append((0x82, bytes([1])+bitmap.to_bytes(16,'little')))
            self.edges.append((now, k, down))
        assert self.writes == expected, (self.name,i,self.writes,expected)
        self.prior_down = down

    def end(self):
        b=self.b
        for sym,base in self.start.items():
            self.count[sym] = b.get(b.syms[sym],4)-base
        assert self.count['scans']==self.count['complete']+self.count['partial']
        assert not self.pressed and self.count['presses']==self.count['releases'],(self.name,self.count)
        assert not b.ledger() and not b.get(b.fields['held_keys'],8) and not b.get(b.fields['provisional194'],8),(self.name,b.ledger(),self.count)
        self.totals.update(self.count)
        self.chunks[self.name]=dict(counts=dict(self.count),sha256=self.stream.hexdigest(),blocks_128=self.lines)
        if self.timed:
            self.comparison[self.name]=(self.stable.hexdigest(), self.edges)
        print(self.name,self.count['scans'],self.count['presses'],self.count['boot'],self.count['nkro'],flush=True)


def waves(t):
    b=t.b
    # Use all 64 physical positions, both report formats, RT and dead zone combinations.
    for mode in (0,1,2):
        for dz in (0,150):
            t.begin(f'mode{mode}_dz{dz}',mode,dz,nkro=not dz)
            for _ in range(512):t.step()
            for k in KEYS:
                for x in (16000,26000,22000,26000):
                    for _ in range(10):t.step({k:x})
                    assert b.ledger()==([ledger(k,CODES[k])] if x!=26000 else []),(mode,dz,k,x,b.ledger())
            for k,other in ((I,O),(O,I)):
                for _ in range(128):t.step({k:21000})
                for i in range(128):
                    for x in (22000,26000):
                        t.step({other:x})
                        assert ledger(k,CODES[k]) in b.ledger()
                for _ in range(32):t.step({k:26000,other:26000})
            assert t.count['boot' if dz else 'nkro']>0
            t.end()
        t.begin(f'noise_reversal_drift{mode}',mode)
        rng=random.Random(731954+mode)
        for i in range(780):
            # Continual high and low excursion across every key, then drift
            # close to the threshold and back to released calibration.
            if i<512:
                phase=lambda j: abs((i+11*j)%128-64)
                raw={k:16000+phase(j)*155+rng.randrange(-55,56) for j,k in enumerate(KEYS)}
            else:
                raw={k:23000+5*(i-642)+rng.randrange(-100,101) for k in KEYS}
            t.step(raw)
        for _ in range(280):t.step(dict.fromkeys(KEYS,26000))
        t.end()
    for variant in ('pairs','triples','controller'):
        t.begin(variant)
        if variant=='controller':
            m=b.fields['mapping']
            b.call('gp_physical_config_empty',m)
            b.set(m+8,owner(O)-1)
            b.set(b.fields['usb_enabled'],1)
        else:
            n=2 if variant=='pairs' else 3
            for j in range(64//n):
                slots=KEYS[n*j:n*(j+1)]
                (pair if n==2 else triple)(b,slots,tuple(CODES[k] for k in slots),j%4)
            if n==3:assert sum(b.get(group(k)+13) for k in range(126))==21
        for i in range(480):
            if variant=='controller' and i%120==0:
                b.set(m+4,(1,2,0,1)[i//120],4)
                b.call('mapping_changed')
            t.step({k:19500 if (i+7*j)%45 < 23 else 26000 for j,k in enumerate(KEYS)})
        for _ in range(264):t.step(dict.fromkeys(KEYS,26000))
        t.end()
    for mode in (0,1,2):
        t.begin(f'adc_shortcuts{mode}',mode)
        for k in KEYS:
            for i in range(88):
                t.step({k:22500 if i==0 or 30<=i<37 else 26000},helper=True)
                if i in (29,87): assert not b.ledger(),(mode,k,i,b.ledger())
        t.end()

def grace(t,version):
    b=t.b
    cases=[]
    # Start with an outlier, quantify lifetime in completed scans, then vary
    # ADC/scan cadence independently. Synthetic rates only, no MHz claim.
    for rate in (8000,13000):
        for adc in (8000,16000):
            for delay in (None,0,750,1250,1500,2000):
                t.begin(f'timing_{rate}_{adc}_{delay}',0)
                transitions=[]
                last=False
                seq=0
                for i in range(rate//100):
                    now=i*1000000//rate
                    while seq*rate<=i*adc:
                        sensor_time=seq*1000000//adc
                        x=22500 if not seq or delay is not None and delay<=sensor_time<4000 else 26000
                        adc_sample(b,O,x)
                        b.set(CLOCK,30500+sensor_time//1000,4)
                        b.set(0xe6000000,sensor_time*24,4)
                        b.call(0x124-APP)
                        t.put(b.ledger())
                        seq+=1
                    t.step(now=now)
                    held=bool(b.ledger())
                    if held!=last:
                        transitions.append(dict(us=now,scan=i+1,completed=t.count['complete'],active=held))
                        last=held
                if delay is None:
                    if version == 4:assert transitions[-1]['completed']==16,transitions
                    else:assert transitions[-1]['us']==2000,transitions
                t.end()
                cases.append(dict(scan_hz=rate,adc_hz=adc,second_push_us=delay,transitions=transitions))
    return cases

def run(version):
    b,path,m=load(version)
    t=Trace(b)
    waves(t)
    timing=grace(t,version)
    assert digest(path)==m['sha256'] and digest(path.with_suffix('.elf'))==m['elf_sha256']
    return dict(image=m['sha256'],elf=m['elf_sha256'],hardware=False,emulator=uc.__version__,
                script_sha256=digest(Path(__file__)),totals=dict(t.totals),runs=t.chunks,grace=timing),t.comparison


def expected_edges(case, legacy):
    hz = case["scan_hz"]
    adc = case["adc_hz"]
    delay = case["second_push_us"]
    expiry = 15 * 1_000_000 // hz if legacy else 2000
    if delay is None:
        times = [0, expiry]
    elif delay > expiry or (not legacy and delay == expiry):
        # A new low ADC observation coincident with the 2 ms deadline
        # cannot renew a provisional press. The following ADC publication
        # is observed by the first scanner visit at or after that sample.
        sample_index = (delay * adc + 999999) // 1_000_000
        if not legacy and delay == expiry:
            sample_index += 1
        resume = ((sample_index * hz + adc - 1) // adc) * 1_000_000 // hz
        times = [0, expiry, resume, 4000]
    else:
        times = [0, 4000]
    return [(us, O, i % 2 == 0) for i, us in enumerate(times)]


def compare_runs(previous, old_stream, candidate, current_stream):
    assert previous['runs'].keys() == candidate['runs'].keys()
    assert old_stream.keys() == current_stream.keys()
    fixed = []
    checked = {}
    for name, before in previous['runs'].items():
        after = candidate['runs'][name]
        if name not in old_stream:
            assert before == after, name
            fixed.append(name)
            continue
        old_hash, legacy_edges = old_stream[name]
        new_hash, edges = current_stream[name]
        assert old_hash == new_hash, ('untimed state changed', name)
        counts = before['counts'].copy()
        if name.startswith('adc_shortcuts'):
            # One isolated ADC shortcut then a separate confirmed press on
            # each of the 64 keys. Only the outlier's expiry moves one scan.
            def shortcut(expiry):
                return [((88 * pos + visit) * 125, k, down)
                        for pos, k in enumerate(KEYS)
                        for visit, down in [(0,True),(expiry,False),(30,True),(37,False)]]
            assert legacy_edges == shortcut(15) and edges == shortcut(16), name
        else:
            assert name.startswith('timing_'), name
            def find(result):
                return next(r for r in result['grace']
                            if name == 'timing_{scan_hz}_{adc_hz}_{second_push_us}'.format(**r))
            for result, actual, legacy in [(previous,legacy_edges,True),(candidate,edges,False)]:
                case = find(result)
                assert actual == expected_edges(case, legacy), (name, actual)
                assert actual == [(x['us'], O, x['active']) for x in case['transitions']], name
            counts['nkro'] += len(edges) - len(legacy_edges)
        assert after['counts'] == counts, (name, counts, after['counts'])
        checked[name] = dict(invariant_sha256=new_hash, reference_edges=len(legacy_edges),
                             candidate_edges=len(edges), report_timing_changed=legacy_edges != edges)
    assert len(fixed) == 12 and len(checked) == 27
    expected = previous['totals'].copy()
    expected['nkro'] -= 8  # Four extra release/repress pairs eliminated at 13 kHz.
    assert candidate['totals'] == expected, candidate['totals']
    return dict(exact_traces=fixed, timed_traces=checked,
                reference_totals=previous['totals'], nkro_delta=-8)


if __name__ == '__main__':
    # First reproduce both immutable historic streams using the original ELF.
    # Neither reference is generated or overwritten by this script.
    previous, old_stream = run(4)
    references = []
    for version,pin in [('v0194','9afe65182b45fc86bc4425bd204368c4fd41a716c994ff9780ae7e5ec85cc07e'),('v0195','b31ce885728e5361f6880967cdd483febd01df5b74faacdefdd1c70a6e0c9b77')]:
        ref = HERE/(version+'.json')
        assert digest(ref) == pin
        old = json.loads(ref.read_bytes())
        for field in ('runs','totals','grace'):
            assert old[field] == previous[field], (version, field)
        references.append(old['image'])
    results, stream = run(20)
    results['comparison'] = compare_runs(previous, old_stream, results, stream)
    results['verified_historical_references'] = references
    (HERE/'v020.json').write_bytes((json.dumps(results,indent=2)+'\n').encode())
    print(results['image'], results['totals'])

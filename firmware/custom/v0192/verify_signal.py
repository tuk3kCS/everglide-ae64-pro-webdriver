"""Rebase the project's independent signal-path oracles to XS117 013."""
import sys,json,hashlib,struct
from pathlib import Path
from unicorn import riscv_const as rv
D=Path(__file__).resolve().parent
sys.path.insert(0,str(D.parents[2]/'docs/firmware-research/tools'))
import bench_endgame_travel_math_rv32 as math
import bench_native_adc_filter as adc
m=json.loads((D/'build-manifest.json').read_bytes())
factory=(D.parents[1]/m['base']).read_bytes()
candidate=(D/'AE64-Pro-v0.19.2.candidate').read_bytes()
assert __debug__ and hashlib.sha256(candidate).hexdigest()==m['sha256']
assert hashlib.sha256(factory).hexdigest()==m['base_sha256']
stock,app=factory[4096:],candidate[4096:]
sym=m['symbols']
def filter_replay():
    adc.CALLBACK=0x80027c08
    adc.ACCUM,adc.RAW,adc.FILTERED=0x875d0,0x876d0,0x824b4
    adc.COUNTDOWN,adc.READY=0x80580,0x8de0c
    class Profiled(adc.AdcReplay):
        def memory(self,cpu,action,addr,size,val,extra):
            # Only the new private timer record may differ. All native writes,
            # callback reads, publication counters, EOI and register checks stand.
            if action==adc.UC_MEM_WRITE and (sym['adc_stats192']<=addr<sym['adc_stats192']+24 or addr==sym['adc_stamp192']):
                assert size==4 and addr%4==0
                return
            super().memory(cpu,action,addr,size,val,extra)
    pubs=tuple(sym[k] for k in adc.PUBLICATION_SYMBOLS)
    test=Profiled(app,True,pubs)
    test.cpu.mem_map(0xe6000000,4096)
    rows,coverage=adc.fixtures(adc.AdcReplay(stock),test,True)
    return dict(fixtures=len(rows),coverage=coverage,channels=64)
def direct():
    math.ERRNO_POINTER=0x8059c  # +1933c lw a0,-0x564(gp)
    math.OLD_BY_NAME['binary32_sqrt']=0x80037a6c
    a=math.direct_arithmetic(stock,app,{k:dict(address=v) for k,v in sym.items()},4096)
    # XS117 013 uses s6 as the result and reloads its travel ceiling from sp+12.
    machines=[math.DirectOracle(blob) for blob in (stock,app)]
    cases=0
    for limit in (0,1,100,101,1200,4000,65534,65535):
        edges=[i<<23|bits for i in range(255) for bits in math.EDGES if i or bits]
        if limit:edges.extend(math.f32_integer(limit)+delta for delta in (-1,0,1))
        for z in edges:
            expected=min(int(struct.unpack('<f',struct.pack('<I',z))[0]),limit)
            for machine in machines:
                u=machine.uc
                u.mem_write(math.scanner.STACK+12,struct.pack('<I',limit))
                u.reg_write(rv.UC_RISCV_REG_S6,z)
                u.emu_start(0x80028266,0x80028278,count=1000)
                assert u.reg_read(rv.UC_RISCV_REG_PC)==0x80028278
                assert u.reg_read(rv.UC_RISCV_REG_S6)==expected,(limit,z,expected)
            cases+=1
    a['clamp_comparisons']=cases
    return a
if __name__=='__main__':
    adc_results=filter_replay()
    print(adc_results,flush=True)
    arithmetic=direct()
    result=dict(sha256=m['sha256'],elf_sha256=m['elf_sha256'],hardware=False,
        adc=adc_results,arithmetic=arithmetic)
    (D/'signal-verification.json').write_bytes((json.dumps(result,indent=2)+'\n').encode())
    print('Linked arithmetic',arithmetic['total_linked_helper_comparisons'],arithmetic['clamp_comparisons'])

"""RV32 instruction and memory-operation comparison. Never writes an image."""
from pathlib import Path
import sys,json,hashlib,collections
from capstone import Cs,CS_ARCH_RISCV,CS_MODE_RISCV32,CS_MODE_RISCVC
R=Path(__file__).resolve().parent
FW=R.parents[2]
sys.path.insert(0,str(FW/'custom/v020'))
from verify_perf import init,run,Board,uc,CLOCK,APP
assert __debug__
images={
 'factory010':('XS117*_v0.1.0.0_*.bin','3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d'),
 'v01752':('AE64-Pro-v0.17.5.2-Endgame.bin','57775eb0a775a7788a6dae6a22b0821db3e31334a42bb1240b97572fc2d9e63d'),
 'factory013':('XS117*_v0.1.3.0_*.bin','f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81'),
 'v018':('AE64-Pro-v0.18.bin','13c9716519ddfbd7d7a614c4a00e6ddd3f42bce888256015738ca3db911a6f11'),
 'v0191':('custom/v0191/AE64-Pro-v0.19.1.candidate','9161ed8bb70e162a0f3c3fad7bb84f3bf26c03a80e7772eb7d865411b30fb41d'),
 'v0194':('custom/v0194/AE64-Pro-v0.19.4.candidate','ef8cfb5e150ab73ba8679d163cdcc0277b37cdca3c0ee7f877fbbc3572c9c99b'),
 'v020':('custom/v020/AE64-Pro-v0.20.candidate','e6a94d07315cfbbf8b691161e5fe6a088375249aa9b3c5bd80cf5f563a73876e')}
def read(name):
    filename,h=images[name]
    data=next(FW.glob(filename)).read_bytes()
    assert hashlib.sha256(data).hexdigest()==h
    return data

from verify_input import elf_layout
def board(raw):
    # Match verify_perf initialization, including the two board state fields
    # on versions that supply an ELF. Legacy counts use the native-only fixture.
    b=Board(raw,{})
    for name in ('v0191','v0194','v020'):
        filename=FW/images[name][0]
        if len(raw)==filename.stat().st_size:
            b.syms,b.fields=elf_layout(filename.with_suffix('.elf'))
            break
    return b
def trace(raw,old):
    b=board(raw)
    feed=init(b,old,0,0)
    tick,scan=(0x8d2f4,0x6ece) if old else (CLOCK,0x7d62)
    for n in range(15):
        b.set(tick,30007+7*n,4)
        b.call(scan)
    pcseq=[]; mem=collections.Counter()
    def code(u,pc,n,_):pcseq.append(pc)
    def access(u,op,addr,n,value,_):
        region='flash' if APP<=addr<APP+0x40000 else 'sram' if 0x80000<=addr<0xa0000 else 'other'
        mem[region+('_read' if op==uc.UC_MEM_READ else '_write')]+=1
    b.u.hook_add(uc.UC_HOOK_CODE,code)
    b.u.hook_add(uc.UC_HOOK_MEM_READ|uc.UC_HOOK_MEM_WRITE,access)
    b.u.ctl_flush_tb()
    b.set(tick,30007+7*15,4)
    b.call(scan)
    c=Cs(CS_ARCH_RISCV,CS_MODE_RISCV32|CS_MODE_RISCVC)
    hist=collections.Counter()
    for pc,n in collections.Counter(pcseq).items():
        i=next(c.disasm(b.read(pc,4),pc))
        hist[i.mnemonic]+=n
    return dict(instructions=len(pcseq),uniquePCs=len(set(pcseq)),addressBlocks32=len(set(a//32 for a in pcseq)),
      branches=sum(n for mnemonic,n in hist.items() if mnemonic.removeprefix('c.').startswith('b')),
      memory=mem,mnemonics=hist,nonsequential=sum(b-a not in (2,4) for a,b in zip(pcseq,pcseq[1:])))
def bench(data,old):
    p=run(board(data),old,0,0)
    c=trace(data,old)
    assert p['idle'][0]==c['instructions']
    return dict(bytes=len(data),idle=c,frameFixture=p)
if __name__=='__main__':
    result={}
    for k in images:
        r=result[k]=bench(read(k),k in ('factory010','v01752'))
        print(k,r['idle']['instructions'],r['idle']['memory'])
        r['sha256']=images[k][1]
    # Controlled ablation. Bytes only enter an emulator, no header is rewritten.
    before=read('v0194')
    after=read('v020')
    trials={}
    edits=json.loads((R.parent/'build-manifest.json').read_bytes())['patches'][117:]
    # Isolate cursor/selector effects by restoring all sixteen newer scanner edits.
    sites={int(o,16):len(bytes.fromhex(old)) for o,old,_,_ in edits if 0x7d62<=int(o,16)<0x8b10}
    assert set(sites)=={0x7fb6,0x7fd0,0x874c,0x8810,0x8962,0x83fc,0x8400,0x8348,0x8890,0x88be,0x7db4,0x7dd2,0x7f62,0x7eac,0x7f18,0x8326}
    for i,n in sites.items():assert before[i:i+n]==read('factory013')[i:i+n]
    for selector,cursor in [(False,False),(True,False),(False,True),(True,True)]:
        raw=bytearray(after)
        for i,n in sites.items():raw[i:i+n]=before[i:i+n]
        if not selector:
            for i,j in ((0x7e08,0x7e10),(0x7e5e,0x7eac),(0x8ac8,0x8ae0),(0x8ae4,0x8ae8)):
                raw[i:j]=before[i:j]
        if not cursor:raw[0x8a58:0x8a74]=before[0x8a58:0x8a74]
        trials[f'selector_{int(selector)}_cursor_{int(cursor)}']=bench(bytes(raw),False)
    # The 42-entry unroll saves 18 instructions per call in the extension only.
    expected=json.loads(json.dumps(result['v0194']['frameFixture']))
    for row in [expected['idle'],expected['moving'],*expected['edges']]:row[0]-=18
    expected['scan']-=18*expected['frames']
    expected['exclusive_pc_bands']['extension']-=18*expected['frames']
    assert trials['selector_0_cursor_0']['frameFixture']==expected
    disabled=R.parent/'AE64-Pro-v0.20-non-SOCDv2.candidate'
    data=disabled.read_bytes()
    assert hashlib.sha256(data).hexdigest()==json.loads((R.parent/'non-socdv2-manifest.json').read_bytes())['sha256']
    result['v020_non_socdv2']=dict(bench(data,False),sha256=hashlib.sha256(data).hexdigest())
    (R/'census.json').write_text(json.dumps(dict(hardware=False,images=result,ablations=trials),indent=2)+'\n',encoding='utf8')

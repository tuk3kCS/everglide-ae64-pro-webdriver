"""Hardware-independent linked USB descriptor, IRQ and managed transport tests."""
from pathlib import Path
import json,hashlib,re,types
D=Path(__file__).resolve().parent
def check():
    src=(D.parents[2]/'docs/firmware-research/tools/bench_native_usb_dma_rv32.py').read_text('utf8')
    # Reuse the Endgame fixtures, changing only the relocated addresses.
    relocated={
        0x8D800:0x8e800,0x8e000:0x8f000,0x876dc:0x881f4,0x90800:0x91800,
        0x8002fe74:0x80031d14,0x800302e4:0x80032184,0x8003039c:0x8003223c,
        0x8003050e:0x800323ae,0x80030526:0x800323c6,0x800304ba:0x8003235a,
        0x800304be:0x8003235e,0x80026e58:0x80027cec,0x8002cac6:0x8002e4a8,
        0x8003048e:0x8003232e,0x8a960:0x8ac7c,0x8b940:0x8c45c,0x8d2c4:0x8de10,
        0x8d2d0:0x8de1c,0x80584:0x8058c,0x8d224:0x8dd40,0x80920:0x81400}
    src=re.sub(r'0x[0-9a-fA-F]+',lambda m:hex(relocated.get(int(m[0],16),int(m[0],16))),src)
    api=types.ModuleType('dma')
    exec(compile(src,'xs117_013_dma.py','exec'),api.__dict__)
    m=json.loads((D/'build-manifest.json').read_bytes())
    data=(D/'AE64-Pro-v0.19.4.candidate').read_bytes()
    assert hashlib.sha256(data).hexdigest()==m['sha256']
    syms={k:{'address':v} for k,v in m['symbols'].items()}
    for check in (api.check_builder,api.check_write,api.check_completion):
        check(data[4096:])
    api.check_linked_preemption(data[4096:],syms)
    print('Verified USB replay',m['sha256'])
if __name__=='__main__':check()

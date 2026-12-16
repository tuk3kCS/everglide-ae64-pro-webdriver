"""Rebuild v0.1.0.0-NzySL-Max offline from the exact NS-LED image."""
import argparse
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import check_call, check_output
import hashlib, json, struct, zlib
HERE = Path(__file__).resolve().parent
BASE = HERE.parents[1] / "AE64-Pro-v0.1.0.0-NS-LED.bin"
OUT = HERE.parents[1] / "AE64-Pro-v0.1.0.0-NzySL-Max.bin"
SOURCES = {name:HERE/name for name in ("build.py","nsled.c","effects.h","geometry.h")}
SOURCES.update({name:HERE.parent/"ns-led"/name for name in ("nsled.ld","entry.S")})
SHA = "468c440d8d72bd1979db9b79a2b5c73250cc882ec7f90b753977546086f7ad42"
FLAGS = ["-march=rv32imc", "-mabi=ilp32", "-ffreestanding", "-fno-builtin",
         "-fno-stack-protector", "-fno-pic", "-fno-unwind-tables", "-msmall-data-limit=0",
         "-mrelax", "-nostdlib", "-Os", "-Wall", "-Wextra", "-Werror", "-fstack-usage",
         "-Wl,--build-id=none,-T,nsled.ld"]
def sha(b):
    return hashlib.sha256(b).hexdigest()
def word(x):
    return struct.pack("<I", x)
def jal(pc,dst,rd):
    d=dst-pc
    assert d%2==0 and -1048576 <= d < 1048576
    return word(((d>>20&1)<<31) | ((d>>1&1023)<<21) | ((d>>11&1)<<20) |
                ((d>>12&255)<<12) | rd<<7 | 0x6f)
def build(prefix):
    src=BASE.read_bytes()
    if sha(src)!=SHA: raise ValueError("NS-LED SHA mismatch")
    with TemporaryDirectory() as tmp:
        root=Path(tmp)
        elf=root/"nsled.elf"
        for name,path in SOURCES.items():
            (root/name).write_bytes(path.read_bytes())
        check_call([prefix+"gcc", *FLAGS, "-o",elf.name,"nsled.c","entry.S"], cwd=root)
        check_call([prefix+"objcopy","-O","binary","-j",".text",elf,root/"nsled.bin"])
        syms={k:int(a,16) for a,typ,k in [l.split() for l in check_output(
            [prefix+"nm","--defined-only",elf],text=True).splitlines()] if typ.upper() in ("T","B")}
        text=(root/"nsled.bin").read_bytes()
        sec=check_output([prefix+"size",elf],text=True).splitlines()[1].split()
        frames={}
        for f in root.glob("*.su"):
            for line in f.read_text().splitlines():
                k,n,how=line.split("\t")
                if how!="static":raise ValueError(line)
                frames[k.split(":")[-1]]=int(n)
        if list(map(int,sec[:2]))!=[len(text),0] or int(sec[2])>1024 or not frames:
            raise ValueError("Invalid linked sections")
    out=bytearray(src[:0x1d000])
    changes=[]
    def patch(off,was,now,role):
        if out[off:off+4].hex()!=was or len(now)!=4:raise ValueError(hex(off))
        out[off:off+4]=now
        changes.append(dict(offset=hex(off),expected=was,bytes=now.hex(),role=role))
    for off,was,name,rd in [(0xe962,"efe01053","ns_init",1),
                              (0xe9d0,"efe01053","ns_task",1),
                              (0xe776,"6fe0f02b","ns_dispatch",0),
                              (0x13b86,"ef907034","ns_select",1)]:
        patch(off,was,jal(0x80020000+off,syms[name],rd),name)
    patch(0x1a754,"72d60380",word(syms["ns_info"]),"DeviceInfo")
    out.extend(text)
    if len(out)>149416 or len(out)%8: raise ValueError("Updater footprint exceeded")
    struct.pack_into("<II",out,12,len(out)-4096,zlib.crc32(out[4096:]))
    manifest=dict(version="v0.1.0.0-NzySL-Max",image=OUT.name,base=BASE.name,base_sha256=SHA,
        sha256=sha(out),bytes=len(out),crc32=f"{zlib.crc32(out[4096:]):08x}",
        compiler=check_output([prefix+"gcc","--version"],text=True).splitlines()[0],
        flags=FLAGS, patches=changes,section="0x8003d000",text_bytes=len(text),
        static_bytes=int(sec[2]),heap_end="0x8b560",heap_remaining=0x8b560-0x87964,
        symbols={k:hex(v) for k,v in syms.items()},direct_stack_bytes=frames,
        source_sha256_lf={k:sha(path.read_bytes().replace(b"\r\n",b"\n"))
          for k,path in SOURCES.items()},
        verified_on_hardware=False)
    OUT.write_bytes(out)
    (HERE/"build-manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf8")
    print(len(out),sha(out),frames)
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--prefix",default="riscv-none-elf-")
    build(p.parse_args().prefix)

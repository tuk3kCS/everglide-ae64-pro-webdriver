"""Rebuild v0.1.0.0-NS-LED offline from the exact NozySlay image."""
import argparse
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import check_call, check_output
import hashlib, json, struct, zlib
HERE = Path(__file__).resolve().parent
BASE = HERE.parent / "nozyslay" / "AE64-Pro-v0.1.0.0-NozySlay.bin"
OUT = HERE.parents[1] / "AE64-Pro-v0.1.0.0-NS-LED.bin"
SHA = "88e090267caeee78a618fbf7867b81b8e9410a5e22c3596bb1758f7a47715bbf"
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
    if sha(src)!=SHA: raise ValueError("NozySlay SHA mismatch")
    with TemporaryDirectory() as tmp:
        root=Path(tmp)
        elf=root/"nsled.elf"
        for name in ("nsled.ld","nsled.c","entry.S"):
            (root/name).write_bytes((HERE/name).read_bytes())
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
    out=bytearray(src)
    changes=[]
    def patch(off,was,now,role):
        if out[off:off+4].hex()!=was or len(now)!=4:raise ValueError(hex(off))
        out[off:off+4]=now
        changes.append(dict(offset=hex(off),expected=was,bytes=now.hex(),role=role))
    patch(0x1166c,"b7c50800",word(0x8b5b7),"heap end hi")
    patch(0x11674,"93854596",word(0x56058593),"heap end lo")
    for off,was,name,rd in [(0xe962,"ef50801d","ns_init",1),
                              (0xe9d0,"efc01fff","ns_task",1),
                              (0xe776,"ef628fc9","ns_dispatch",0),
                              (0x13b86,"efb00fc0","ns_select",1)]:
        patch(off,was,jal(0x80020000+off,syms[name],rd),name)
    patch(0x1a754,"42da0280",word(syms["ns_info"]),"DeviceInfo")
    out.extend(b"\xff"*(0x1d000-len(out)))
    out.extend(text)
    if len(out)>149416 or len(out)%8: raise ValueError("Updater footprint exceeded")
    struct.pack_into("<II",out,12,len(out)-4096,zlib.crc32(out[4096:]))
    manifest=dict(version="v0.1.0.0-NS-LED",image=OUT.name,base=BASE.name,base_sha256=SHA,
        sha256=sha(out),bytes=len(out),crc32=f"{zlib.crc32(out[4096:]):08x}",
        compiler=check_output([prefix+"gcc","--version"],text=True).splitlines()[0],
        flags=FLAGS, patches=changes,section="0x8003d000",text_bytes=len(text),
        static_bytes=int(sec[2]),heap_end="0x8b560",heap_remaining=0x8b560-0x87964,
        symbols={k:hex(v) for k,v in syms.items()},direct_stack_bytes=frames,
        source_sha256_lf={k:sha((HERE/k).read_bytes().replace(b"\r\n",b"\n"))
          for k in ["build.py","entry.S","nsled.c","nsled.ld"]},
        verified_on_hardware=False)
    OUT.write_bytes(out)
    (HERE/"build-manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf8")
    print(len(out),sha(out),frames)
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--prefix",default="riscv-none-elf-")
    build(p.parse_args().prefix)

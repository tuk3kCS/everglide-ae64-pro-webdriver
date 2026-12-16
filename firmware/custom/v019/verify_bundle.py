"""Assemble and independently rebuild the local one-file v0.19 source archive."""
import base64, hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path
if not __debug__:
    raise RuntimeError('Assertions must remain enabled')
D=Path(__file__).resolve().parent
ROOT=D.parents[2]
REL=D.relative_to(ROOT)
NAME='AE64-Pro-v0.19-complete-source.txt'
MAN=json.loads((D/'build-manifest.json').read_bytes())
APP=MAN['sha256']
def sha(data):
    return hashlib.sha256(data).hexdigest()

# This exact standalone extractor is printed in the archive and executed in a fresh directory.
EXTRACT=r'''from pathlib import Path
import base64, hashlib, re
src=Path("AE64-Pro-v0.19-complete-source.txt").read_bytes()
root=Path("ae64-v019").resolve()
root.mkdir()
chunks=src.split(b"\n===== BEGIN AE64 FILE ")[1:]
if len(chunks)!=int(re.search(rb"(?m)^Sections: (\d+)",src)[1]):
    raise ValueError("Section count mismatch")
for i,chunk in enumerate(chunks,1):
    header,payload=chunk.split(b"\n\n",1)
    ident,*fields=header.decode("utf8").split("\n")
    if ident!=f"{i:04d} =====": raise ValueError(ident)
    meta=dict(line.split(": ",1) for line in fields)
    end=f"\n===== END AE64 FILE {i:04d} =====\n".encode()
    if not payload.endswith(end): raise ValueError("Missing end marker")
    data=payload[:-len(end)]
    if meta["Encoding"]=="base64":
        data=base64.b64decode(b"".join(data.split()),validate=True)
    elif meta["Encoding"]!="UTF-8": raise ValueError("Unexpected encoding")
    if len(data)!=int(meta["Bytes"]) or hashlib.sha256(data).hexdigest()!=meta["SHA256"]:
        raise ValueError(meta["Path"])
    name=meta["Path"]
    dest=(root/name).resolve()
    if root not in dest.parents or ":" in name or "\\" in name: raise ValueError(name)
    dest.parent.mkdir(parents=True,exist_ok=True)
    with dest.open("xb") as f: f.write(data)
print("Verified and extracted",len(chunks),"sections")'''

def inputs():
    paths={ROOT/f for f in MAN['sources']}
    for path,h in MAN['sources'].items():
        assert sha((ROOT/path).read_bytes())==h,path
    paths.add(ROOT/'firmware'/MAN['base'])
    for name in ('firmware/AE64-Pro-v0.18.bin','firmware/bootloader/build/AE64-Pro-V1.0.4.0-bootloader.bin',
                 'firmware/custom/ae64-xinput/source/audit_stack.py',
                 'firmware/custom/ae64-xinput/source/board/test_native_usb_transport.c',
                 'firmware/custom/ae64-xinput/source/board/test_native_usb_aux.c',
                 'docs/firmware-research/tools/bench_v017_boot_validation.py',
                 'docs/firmware-research/tools/bench_native_usb_dma_rv32.py',
                 'firmware/catalog.json','firmware/performance-comparison.json','legacy/index.html',
                 'index.html','app.js','about.html','protocol.js','styles.css','site-worker.js',
                 'languages.xml','smoke-test.cjs'):
        paths.add(ROOT/name)
    for folder in (D,D.parent/'v018',ROOT/'js',ROOT/'tests',ROOT/'v2'):
        for f in folder.rglob('*'):
            if f.is_file() and (f.suffix in {'.c','.S','.h','.ld','.inc','.md','.json','.py','.cjs',
                    '.js','.css','.html','.svg','.candidate'} or f.name=='OFL.txt'):
                paths.add(f)
    source={f.relative_to(ROOT).as_posix():f.read_bytes() for f in sorted(paths)}
    for file in (D/'driver-verification.json',D/'image-verification.json',D/'led/verification.json',
                 D/'input/input-verification.json',D/'supervised/platform-results.json'):
        assert json.loads(file.read_bytes())['sha256']==APP,file
    assert sha(source['firmware/'+MAN['base']])==MAN['base_sha256']
    assert sha(source['firmware/bootloader/build/AE64-Pro-V1.0.4.0-bootloader.bin'])==json.loads((D/'supervised/platform-results.json').read_bytes())['boot_sha256']
    assert APP in source['js/firmware/flasher.js'].decode()
    return source

def generate(source):
    with tempfile.TemporaryDirectory(prefix='ae19src') as tmp:
        root=Path(tmp)
        for name in [*MAN['sources'],'firmware/'+MAN['base']]:
            file=root/name
            file.parent.mkdir(parents=True,exist_ok=True)
            file.write_bytes(source[name])
        out=root/'rendered'
        out.mkdir()
        subprocess.run([sys.executable,'-B','-c',
            "import build19;build19.main(build19.D.parents[2]/'rendered')"],cwd=root/REL,check=True)
        assert sha((root/REL/'AE64-Pro-v0.19.candidate').read_bytes())==APP
        for path in sorted(out.rglob('*')):
            if path.suffix in ('.c','.h','.S','.ld','.inc'):
                source[path.relative_to(root).as_posix()]=path.read_bytes()
    assert 'rendered/board/board_port.c' in source and 'rendered/memory.ld' in source

def describe(path):
    f=Path(path)
    labels={
        MAN['base']:'Required original XS117 factory application. Opaque binary input.',
        'AE64-Pro-v0.18.bin':'Reference fixture for the older LED verifier.',
        'AE64-Pro-V1.0.4.0-bootloader.bin':'Offline recovery replay fixture only. Never install as an application.',
        'AE64-Pro-v0.19.candidate':'Reference application for digest comparison. Unapproved local test build.',
        'build19.py':'Build the RV32 extension and patch the pinned factory application.',
        'port.py':'Adapt Endgame symbols, addresses and hook targets to AE64 factory 013.',
        'adc-abi.json':'Expected stock ADC instructions and optimized replacements.',
        'input.py':'Map scanner hooks, owner identities and function layer transitions.',
        'led.py':'Integrate split LED scheduling and Endgame lighting with factory rendering.',
        'recovery_port.py':'Adapt startup, calibration and recovery to factory 013.',
        'memory.ld':'Linker layout, memory limits and native symbol locations.',
        'board_port.c':'Device integration for USB, physical inputs, controller and lighting.',
        'flasher.js':'Firmware approval, recovery preconditions and upload protocol.',
        'verify_bundle.py':'Generate the text archive and verify clean extraction and rebuilding.',
        'build-manifest.json':'Build provenance, linked symbols and patch records.',
        'driver.cjs':'Send Web Driver requests to the offline native replay.',
    }
    unit=f.stem.replace('_',' ').replace('-',' ')
    desc=labels.get(f.name)
    if not desc:
        if path.startswith('tests/') or f.suffix=='.cjs': desc='Web Driver regression fixture or test for '+unit+'.'
        elif f.suffix=='.md': desc='Notes and evidence for '+f.parent.name+'.'
        elif f.suffix=='.json': desc='Structured data for '+unit+'.'
        elif f.suffix in ('.js','.html','.xml','.css','.svg'):desc='Web Driver '+f.suffix[1:]+' for '+unit+'.'
        elif f.suffix=='.py':desc='Offline tooling for '+unit+'.'
        elif f.suffix=='.h':desc='Declarations and definitions for '+unit+'.'
        elif f.suffix=='.S':desc='RISC-V assembly for '+unit+'.'
        elif f.suffix in ('.inc','.c'):desc='C implementation or tables for '+unit+'.'
        else:desc='Supporting file for '+unit+'.'
    if path.startswith('rendered/'): desc='Generated for compilation. '+desc
    elif path in MAN['sources']: desc='Manifest build input. '+desc
    return desc

def archive(source):
    prefix=REL.as_posix()+'/'
    def order(k):
        if k==prefix+'README.md':return 0,k
        if k.startswith(prefix) and not k.endswith('.candidate'):return 1,k
        if k.startswith('rendered/'):return 2,k
        if k in MAN['sources']:return 3,k
        if k.endswith(('.candidate','.bin')):return 6,k
        if k.startswith(('tests/','docs/','firmware/')):return 5,k
        return 4,k
    names=sorted(source,key=order)
    header=f"""AE64 Pro v0.19 Endgame | Complete local source and replay archive
Sections: {len(names)}
Application SHA256: {APP}
Manifest inputs: {len(MAN['sources'])} plus factory application
Local test candidate only. No hardware approval. No flashing by the extractor.

Read the first section for results and limits. Search for 'Path: rendered/board/board_port.c'
to inspect the integrated C. The generated files are for inspection. The builder regenerates
them from the original inputs. Source bytes preserve their original LF or CRLF line endings.
Base64 sections are opaque binary inputs and reference fixtures, including the XS117 base.
Third-party components retain their original attribution. Toolchains, unrelated releases,
fonts and non-source website media are outside the archive.

Extraction
Save only the code between the two Python markers as extract.py beside {NAME}.
Keep the archive unchanged. Run python -B extract.py in that folder, then enter
ae64-v019/firmware/custom/v019 and follow README.md. Use Zig 0.17.0.

----- BEGIN PYTHON -----
{EXTRACT}
----- END PYTHON -----

File index
"""
    out=bytearray((header+''.join(f'{i:04d}  {name}\n' for i,name in enumerate(names,1))).encode())
    for i,name in enumerate(names,1):
        data=source[name]
        binary=name.endswith(('.bin','.candidate'))
        if not binary:data.decode('utf8')
        payload=base64.encodebytes(data) if binary else data
        assert b'\n===== BEGIN AE64 FILE ' not in payload
        head=f'\n===== BEGIN AE64 FILE {i:04d} =====\nPath: {name}\nDescription: {describe(name)}\nBytes: {len(data)}\nSHA256: {sha(data)}\nEncoding: {"base64" if binary else "UTF-8"}\n\n'
        out.extend(head.encode()+payload+f'\n===== END AE64 FILE {i:04d} =====\n'.encode())
    return bytes(out)

def verify(source,data):
    with tempfile.TemporaryDirectory(prefix='ae19check') as tmp:
        root=Path(tmp)
        (root/NAME).write_bytes(data)
        subprocess.run([sys.executable,'-B','-c',EXTRACT],cwd=root,check=True)
        out=root/'ae64-v019'
        for file,raw in source.items():assert (out/file).read_bytes()==raw,file
        for tool in ['build19.py','verify_image.py','input/verify_input.py','verify_driver.py',
                     'led/verify_led.py','verify_usb.py','verify_host.py',
                     'supervised/verify_recovery.py','supervised/verify_platform.py']:
            subprocess.run([sys.executable,'-B',tool],cwd=out/REL,check=True)
        image=(out/REL/'AE64-Pro-v0.19.candidate').read_bytes()
        assert image==source[(REL/'AE64-Pro-v0.19.candidate').as_posix()] and sha(image)==APP
        assert json.loads((out/REL/'build-manifest.json').read_bytes())['sources']==MAN['sources']
    print('Verified source archive',len(source),'sections',len(data),'bytes SHA256',sha(data))

if __name__=='__main__':
    files=inputs()
    generate(files)
    raw=archive(files)
    verify(files,raw)
    (D/NAME).write_bytes(raw)

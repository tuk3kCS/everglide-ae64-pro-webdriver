"""Assemble and independently rebuild the local one-file v0.19.4 source archive."""
import zipfile, base64, hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path
if not __debug__:
    raise RuntimeError('Assertions must remain enabled')
D=Path(__file__).resolve().parent
ROOT=D.parents[2]
REL=D.relative_to(ROOT)
NAME='AE64-Pro-v0.19.4-complete-source.txt'
MAN=json.loads((D/'build-manifest.json').read_bytes())
APP=MAN['sha256']
STEM='AE64-Pro-v0.19.4'
def sha(data):
    return hashlib.sha256(data).hexdigest()

# This exact standalone extractor is printed in the archive and executed in a fresh directory.
EXTRACT=r'''from pathlib import Path
import zipfile, base64, hashlib, re
src=Path("AE64-Pro-v0.19.4-complete-source.txt").read_bytes()
root=Path("ae64-v0194").resolve()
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
    paths.update([D/(STEM+s) for s in ('.map','.elf','.disasm.txt')])
    paths.add(D/'requirements.txt')
    for tool in ('bench_endgame_travel_math_rv32','bench_native_scanner_rv32','bench_native_math_rv32','bench_native_adc_filter'):
        paths.add(ROOT/'docs/firmware-research/tools'/(tool+'.py'))
    for file in ('review194.py','remap194.py','replay.py','stress.py','stress-194.json','review193.json','review194.json','remap194.json'):
        paths.add(ROOT/'docs/firmware-research/incident-v0192'/file)
    paths.add(D.parent/'v0193'/'AE64-Pro-v0.19.3.candidate')
    paths.add(D.parent/'v0192'/'AE64-Pro-v0.19.2.candidate')
    paths.update(D.parent/'v0191'/('AE64-Pro-v0.19.1.'+ext) for ext in ('elf','candidate'))
    paths.add(ROOT/'firmware'/'XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin')
    paths.add(ROOT/'firmware'/'AE64-Pro-v0.17.5.2-Endgame.bin')
    for name in ('scripts/build-firmware-catalog.cjs','scripts/package-firmware.cjs','scripts/sync-switch-catalog.cjs',
                 'scripts/version-pages-release.cjs','.github/workflows/pages.yml','firmware/manifest.json',
                 'firmware/factory-research/release-notes.json','firmware/AE64-Pro-v0.18.bin','firmware/bootloader/build/AE64-Pro-V1.0.4.0-bootloader.bin',
                 'firmware/custom/ae64-xinput/source/audit_stack.py',
                 'firmware/custom/ae64-xinput/source/board/test_native_usb_transport.c',
                 'firmware/custom/ae64-xinput/source/board/test_native_usb_aux.c',
                 'docs/firmware-research/tools/bench_v017_boot_validation.py',
                 'docs/firmware-research/tools/bench_native_usb_dma_rv32.py',
                 'firmware/catalog.json','firmware/performance-comparison.json','firmware/scanner-comparison.json',
                 'docs/firmware-research/tools/bench_picker_013.py','legacy/index.html',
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
                 D/'input/input-verification.json',D/'supervised/platform-results.json',
                 D/'supervised/emergency-results.json',D/'supervised/usb-wait-results.json',D/'stack-audit.json',
                 D/'usb-verification.json',D/'recovery-verification.json',D/'test-results.json',
                 D/'web-verification.json',D/'negative-verification.json',D/'input/socd-verification.json',
                 D/'signal-verification.json',D/'peripherals-verification.json',D/'ordinary-verification.json',D/'diagnostic-verification.json',
                 D/'performance-verification.json'):
        report=json.loads(file.read_bytes())
        assert report['sha256']==APP and report.get('elf_sha256',MAN['elf_sha256'])==MAN['elf_sha256'],file
    assert sha(source['firmware/'+MAN['base']])==MAN['base_sha256']
    assert sha(source['firmware/bootloader/build/AE64-Pro-V1.0.4.0-bootloader.bin'])==json.loads((D/'supervised/platform-results.json').read_bytes())['boot_sha256']
    for k in ('elf','map'):
        assert sha(source[(REL/(STEM+'.'+k)).as_posix()])==MAN[k+'_sha256']
    assert not MAN['approved'] and not MAN['verified_on_hardware'] and APP in source['js/firmware/flasher.js'].decode()
    return source

def generate(source):
    with tempfile.TemporaryDirectory(prefix='ae19src') as tmp:
        root=Path(tmp)/'source'
        for name in [*MAN['sources'],'firmware/'+MAN['base']]:
            file=root/name
            file.parent.mkdir(parents=True,exist_ok=True)
            file.write_bytes(source[name])
        out=root.parent/'rendered'
        out.mkdir()
        subprocess.run([sys.executable,'-B','-c',
            "import build19;build19.main(build19.D.parents[3]/'rendered')"],cwd=root/REL,check=True)
        assert sha((root/REL/'AE64-Pro-v0.19.4.candidate').read_bytes())==APP
        for ext in ['.elf','.map','.candidate']:
            assert (root/REL/(STEM+ext)).read_bytes()==(D/(STEM+ext)).read_bytes(),ext
        fresh=json.loads((root/REL/'build-manifest.json').read_bytes())
        assert fresh==MAN,'clean manifest differs'
        for path in sorted(out.rglob('*')):
            if path.suffix in ('.c','.h','.S','.ld','.inc'):
                assert MAN['rendered'][path.relative_to(out).as_posix()]==sha(path.read_bytes())
                source[path.relative_to(root.parent).as_posix()]=path.read_bytes()
        assert len(MAN['rendered'])==sum(n.startswith('rendered/') for n in source)
        record=dict(sha256=APP,elf_sha256=fresh['elf_sha256'],map_sha256=fresh['map_sha256'],
            initial_sources=len(MAN['sources']),factory_sha256=MAN['base_sha256'],rendered_files=len(MAN['rendered']),
            method='Empty directory, only pinned sources and factory input. Compiled with the same installed Zig on Windows x64.',
            exact_byte_matches=['candidate','ELF including non-allocated DWARF','linker map','all generated sources','manifest'])
        report=D/'rebuild-verification.json'
        report.write_bytes((json.dumps(record,indent=2)+'\n').encode())
        source[report.relative_to(ROOT).as_posix()]=report.read_bytes()
    assert 'rendered/board/board_port.c' in source and 'rendered/memory.ld' in source

def describe(path):
    f=Path(path)
    labels={
        STEM+'.elf':'Exact linked ELF, RISC-V extension only. Do not flash the ELF.',
        STEM+'.map':'LLD section and symbol placement map.',
        STEM+'.disasm.txt':'Native and linked disassembly plus read-only data.',
        'reference19.json':'Audit baseline only, extracted from the v0.19 release.',
        MAN['base']:'Required original XS117 factory application. Opaque binary input.',
        'AE64-Pro-v0.18.bin':'Reference fixture for the older LED verifier.',
        'AE64-Pro-V1.0.4.0-bootloader.bin':'Offline recovery replay fixture only. Never install as an application.',
        'AE64-Pro-v0.19.4.candidate':'Reference application for digest comparison. Unapproved local test build.',
        'build19.py':'Build the RV32 extension and patch the pinned factory application.',
        'port.py':'Adapt Endgame symbols, addresses and hook targets to AE64 factory 013.',
        'adc-abi.json':'Expected stock ADC instructions and optimized replacements.',
        'adc_timing192.inc':'ADC helper timer probes at the relocated IRQ prologue and epilogue.',
        'adc_event192.inc':'Preserve ordinary scanner edges across direct ADC dispatch.',
        'diagnostics192.inc':'Read a physical key and report state without dispatching it.',
        'timing192.inc':'Record foreground timing and expose bounded summaries.',
        'input.py':'Map scanner hooks, owner identities and function layer transitions.',
        'led.py':'Integrate split LED scheduling and Endgame lighting with factory rendering.',
        'recovery_port.py':'Adapt startup, calibration and recovery to factory 013.',
        'memory.ld':'Linker layout, memory limits and native symbol locations.',
        'owners194.inc':'Translate ordinary physical identities before native keyboard ledger operations.',
        'ordinary194.inc':'Provisional ADC presses, exact key ownership and press-time actions.',
        'review194.py':'Interrupt placement, owner aliasing and context regression replay.',
        'remap194.py':'Live keymap and provisional press regressions across physical positions.',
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
        if k.endswith(('.candidate','.bin','.elf')):return 6,k
        if k.startswith(('tests/','docs/','firmware/')):return 5,k
        return 4,k
    names=sorted(source,key=order)
    header=f"""AE64 Pro v0.19.4 Endgame | Complete local source and replay archive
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
ae64-v0194/firmware/custom/v0194 and follow README.md. Use Zig 0.17.0.

----- BEGIN PYTHON -----
{EXTRACT}
----- END PYTHON -----

File index
"""
    out=bytearray((header+''.join(f'{i:04d}  {name}\n' for i,name in enumerate(names,1))).encode())
    for i,name in enumerate(names,1):
        data=source[name]
        binary=name.endswith(('.bin','.candidate','.elf'))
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
        out=root/'ae64-v0194'
        for file,raw in source.items():assert (out/file).read_bytes()==raw,file
        # Only the disposable extraction is changed. No previous output can mask a failed link.
        for ext in ('.elf','.map','.candidate'):
            (out/REL/(STEM+ext)).unlink()
        for tool in ['build19.py','verify_suite.py']:
            subprocess.run([sys.executable,'-B',tool],cwd=out/REL,check=True)
        image=(out/REL/'AE64-Pro-v0.19.4.candidate').read_bytes()
        assert image==source[(REL/'AE64-Pro-v0.19.4.candidate').as_posix()] and sha(image)==APP
        assert json.loads((out/REL/'build-manifest.json').read_bytes())==MAN
        for ext in ('.elf','.map','.disasm.txt'):
            assert (out/REL/(STEM+ext)).read_bytes()==(D/(STEM+ext)).read_bytes()
    print('Verified source archive',len(source),'sections',len(data),'bytes SHA256',sha(data))

if __name__=='__main__':
    files=inputs()
    generate(files)
    raw=archive(files)
    verify(files,raw)
    (D/NAME).write_bytes(raw)
    files[(REL/NAME).as_posix()]=raw
    checks=''.join(sha(data)+'  '+path+'\n' for path,data in sorted(files.items()))
    files['SHA256SUMS.txt']=checks.encode()
    name=D/(STEM+'-verification.zip')
    with zipfile.ZipFile(name,'w',compression=zipfile.ZIP_DEFLATED) as z:
        for path,data in sorted(files.items()):
            z.writestr('AE64-Pro-v0.19.4/'+path,data)
    with zipfile.ZipFile(name) as z:
        assert z.testzip() is None
        for path,data in files.items():
            assert z.read('AE64-Pro-v0.19.4/'+path)==data
    print('Verification ZIP',len(files),name.stat().st_size,sha(name.read_bytes()))

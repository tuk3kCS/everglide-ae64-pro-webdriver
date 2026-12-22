"""Run all v0.20 offline gates. Does not publish, approve, open HID or program a device."""
import hashlib, json, sys, subprocess
from pathlib import Path
from verify_layout import inputs, verify
D = Path(__file__).resolve().parent
ROOT = D.parents[2]
def load(name): return json.loads((D/name).read_bytes())
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def check_driver():
    # Canonicalize line endings for Git checkouts. Raw firmware inputs stay byte-pinned.
    files = [*(ROOT.glob('*.js')), ROOT/'index.html', ROOT/'legacy/index.html',
             D/'driver.cjs', D/'setup.cjs', *(ROOT/'js').rglob('*.js'), *(ROOT/'v2').rglob('*.js')]
    current={p.relative_to(ROOT).as_posix(): hashlib.sha256(p.read_bytes().replace(b'\r\n',b'\n')).hexdigest()
             for p in sorted(files)}
    assert current==load('driver-lock.json'), 'Driver changed. Review the ABI and rerun the full suite.'
def check():
    if not __debug__: raise SystemExit("Assertions required")
    check_driver()
    data=inputs()
    verify(**data)
    m=data["m"]
    assert not m["approved"] and not m["verified_on_hardware"]
    assert m["sha256"]=="584be43401c1a1ae6615c686a8c876311db9ac28079218fc9a1920a8abcad79a"
    assert m["static_bytes"]<=5776 and len(m["patches"])==117
    stack=load("stack-audit.json")
    assert stack["largest_bytes"]<=2000 and stack["callback_expanded"]["largest_bytes"]<=2288
    totals={}
    for name,base,minimum in [('test-results.json',D,26),('web-verification.json',ROOT,42)]:
        r=load(name)
        assert r["sha256"]==m["sha256"] and r["elf_sha256"]==m["elf_sha256"] and r["hardware"] is False
        runs=r["runs"] if base==ROOT else r["runs"].values()
        names=set()
        for run in runs:
            f=run["file"]
            assert run["source_sha256"]==digest(base/f), f
            names.add(f)
        assert len(names)>=minimum
        if base==ROOT:assert "tests/firmware/v020-compatibility-tests.cjs" in names
        else:assert {"verify_contracts.py","audit/verify_boundary.py","replay/compare.py","verify_negative.py"}<=names
        totals[name]=len(names)
    rebuild=load('rebuild-verification.json')
    assert rebuild['sha256']==m['sha256'] and rebuild['inputs']==len(m['sources'])+1==97
    assert set(rebuild['artifacts'])=={'AE64-Pro-v0.20.'+ext for ext in ('candidate','elf','map')} | {'memory.ld','build-manifest.json'}
    for artifact,h in rebuild['artifacts'].items():
        assert digest(D/artifact)==h,artifact
    boundary=load('audit/boundary-results.json')
    assert boundary['sha256']==stack['sha256']==m['sha256']
    rc=boundary["recovery"]
    assert rc["low_128_kib_unchanged"] and rc["backup_unchanged"]
    assert rc["bad_crc_restored_valid_backup"] and rc["both_invalid_stayed_in_recovery"]
    assert len(rc["linked_0801_entry"])==4 and len(rc['transfers'])==6
    assert all(t["handoff"]=="0x80021000" and int(t['last_erase_byte'],16)<0x80060000 for t in rc['transfers'].values())
    assert sum(map(len,rc['interrupted_after_packets_restored'].values()))==6
    p=boundary['protocol']
    assert p['oem_exchanges']>=978 and p['custom_exchanges']>=141
    assert load("negative-verification.json")["sha256"]==m["sha256"]
    assert len(boundary["rejected_mutations"])>=11 and load("negative-verification.json")["rejected"]>=30
    scans=load("replay/census.json")["images"]["v020"]
    assert scans["sha256"]==m["sha256"] and scans["idle"]["instructions"]==11103
    trace=load("replay/v020.json")
    assert trace["image"]==m["sha256"] and trace["elf"]==m["elf_sha256"]
    assert trace["totals"]["scans"]==48252 and len(trace["runs"])==39
    print("PASS offline gates",m['sha256'],totals)
    print("Hardware unverified. No flash approval.")
if __name__=="__main__":
    if not __debug__:raise SystemExit("Assertions required")
    if sys.argv[1:]!=["--check-reports"]:
        for args in [["build20.py"],["verify_rebuild.py"],["verify_suite.py","--web"]]:
            subprocess.run([sys.executable,"-B",*args],cwd=D,check=True)
    check()

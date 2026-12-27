"""Execute all offline checks. --web adds the full repository browser/Node suites."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import importlib.metadata as md
import hashlib,json,os,platform,sys,subprocess
D=Path(__file__).resolve().parent
ROOT=D.parents[2]
M=json.loads((D/'build-manifest.json').read_bytes())
BIN=D/'AE64-Pro-v0.20.candidate'
def digest(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def write(name,**kw):
    assert digest(BIN)==M['sha256']
    (D/name).write_bytes((json.dumps(dict(sha256=M['sha256'],elf_sha256=M['elf_sha256'],hardware=False,**kw),indent=2)+'\n').encode())
def verification_sources():
    # Include C fixtures and imported helpers, beyond the directly executed jobs.
    return {p.relative_to(D).as_posix():digest(p) for p in sorted(D.rglob('*'))
            if 'graphify-out' not in p.parts and p.suffix in {'.py','.c','.cjs','.h','.inc','.S'}}
def execute(file):
    node=file.endswith('.cjs')
    options=['--all'] if file.endswith('remap195.py') else []
    if file=='audit/verify_boundary.py':
        options=['--boot',str(ROOT/'firmware/stock firmware/ae64-pro-flash-80000000-8001ffff.bin')]
    p=subprocess.run((['node'] if node else [sys.executable,'-B'])+[file]+options,cwd=ROOT if node else D,
        stdout=subprocess.PIPE,stderr=subprocess.STDOUT,encoding='utf8',errors='replace',timeout=300)
    if p.returncode:raise RuntimeError(file+'\n'+p.stdout)
    print('PASS',file,flush=True)
    return dict(file=file,source_sha256=digest((ROOT if node else D)/file),output=p.stdout.strip().replace(str(ROOT),'$ROOT'))
def load(path):
    result=json.loads((D/path).read_bytes())
    assert result['sha256']==M['sha256'],path
    return result
def web():
    jobs=sorted(p.relative_to(ROOT).as_posix() for p in (ROOT/'tests').rglob('*tests.cjs'))+['smoke-test.cjs']
    with ThreadPoolExecutor(4) as pool:results=list(pool.map(execute,jobs))
    write('web-verification.json',node=subprocess.check_output(['node','-v'],text=True).strip(),
        playwright=subprocess.check_output(['node','-p',"require('playwright/package.json').version"],cwd=ROOT,text=True).strip(),
        suites=len(jobs),runs=results)
def check_manual_candidates():
    # Development selection is allowed only for the two exact reviewed images.
    # Exercise the real JS allowlists, including rejection as a normal release.
    subprocess.run(['node','-e',"""
      const assert=require('node:assert/strict'), fs=require('node:fs');
      const f=require('../../../js/firmware/flasher.js');
      (async()=>{
        for (const path of ['build-manifest.json','non-socdv2-manifest.json']) {
          const m=require('./'+path);
          const file=m.version==='0.20.0.0'?'AE64-Pro-v0.20.candidate':m.name;
          const bytes=fs.readFileSync(file);
          assert.equal(m.approved,false);
          assert.equal(m.verified_on_hardware,false);
          globalThis.location=new URL('https://example.invalid/');
          await assert.rejects(f.prepareTest(bytes,file),/not approved/);
          globalThis.location=new URL('http://localhost/');
          const p=await f.prepareTest(bytes,file);
          assert.equal(p.entry.kind,'development');
          assert.equal(p.entry.customFirmware,m.version);
          assert.equal(p.sha256,m.sha256);
          assert.ok(f.requiresRecovery(p.entry));
          await assert.rejects(f.prepare(bytes),/not approved/);
        }
      })().catch(e=>{console.error(e);process.exitCode=1});
    """],cwd=D,check=True)

def run():
    if not __debug__:raise SystemExit('Use assertions')
    assert digest(BIN)==M['sha256'] and digest(BIN.with_suffix('.elf'))==M['elf_sha256']
    assert not M['approved'] and not M['verified_on_hardware']
    check_manual_candidates()
    print('Application',M['sha256'],flush=True)
    jobs=['replay/review195.py','replay/remap195.py','verify_setup.py','verify_image.py','verify_negative.py','verify_usb.py','verify_host.py','verify_driver.py',
          'input/verify_input.py','input/verify_events.py','input/verify_timers.py','audit/verify_macro_timers.py','audit/verify_custom_timers.py','supervised/verify_socd_timing.py','led/verify_led.py','input/verify_socd.py','input/verify_ordinary.py',
          'verify_signal.py','verify_perf.py','verify_peripherals.py','verify_diagnostics.py','supervised/verify_recovery.py',
          'supervised/verify_emergency.py','supervised/verify_waits.py','supervised/verify_platform.py',
          'replay/compare.py','replay/verify_time.py',
          'replay/cursor.py',
          'replay/sensitivity.py',
          'audit/verify_keep_rgb.py','audit/verify_standalone.py','audit/verify_light_options.py',
          'audit/verify_confirmation.py','audit/verify_preflight.py','audit/verify_clock20.py','audit/verify_scan20.py',
          'audit/paired/verify.py','audit/paired/verify_differential.py','audit/paired/verify_timing.py','audit/paired/verify_rollback.py',
          'replay/census.py','verify_contracts.py','audit/verify_boundary.py','audit/verify_restore.py','audit/verify_lighting.py',
          'audit/verify_coalescing.py','audit/verify_native_save.py','audit/verify_dense_profiles.py']
    with ThreadPoolExecutor(4) as pool:results=dict(zip(jobs,pool.map(execute,jobs)))
    load('audit/boundary-results.json')
    load('replay/time-verification.json')
    load('audit/restore-results.json')
    load('audit/lighting-results.json')
    load('audit/coalescing-results.json')
    load('audit/native-save-results.json')
    load('audit/dense-results.json')
    for f in ['cursor','sensitivity','v020','census']:
        run=json.loads((D/'replay'/(f+'.json')).read_bytes())
        assert (run['images']['v020']['sha256'] if f=='census' else run.get('candidate',run.get('image')))==M['sha256']
    ordinary=json.loads(results['input/verify_ordinary.py']['output'].splitlines()[-1])
    assert ordinary['sha256']==M['sha256']
    owners=json.loads(results[jobs[0]]['output'])
    assert owners['sha256']==M['sha256'] and owners['usb_persona']['retained_after_release']==owners['mid_clear']['retained_after_release']==0
    edits=json.loads(results[jobs[1]]['output'])
    assert edits['sha256']==M['sha256'] and edits['positions']==64 and edits['failed_checks']==0
    write('ordinary-verification.json',evidence=ordinary,owners=owners,edits=edits)
    waits=load('supervised/usb-wait-results.json')
    platform_data=load('supervised/platform-results.json')
    assert waits==platform_data['native_waits']
    write('usb-verification.json',waits=waits,xinput=platform_data['xinput'],linked=results['verify_usb.py'],
          host=results['verify_host.py'],sanitizer='Zig 0.17.0 clang -fsanitize=undefined -fsanitize-trap=undefined. No ASan runtime in this Windows toolchain.')
    write('recovery-verification.json',onboard=json.loads(results['verify_setup.py']['output']),startup=results['supervised/verify_recovery.py'],
          platform=platform_data['recovery'],emergency=load('supervised/emergency-results.json'))
    for item in ('image-verification.json','negative-verification.json','input/input-verification.json',
                 'led/verification.json','driver-verification.json','stack-audit.json',
                 'input/socd-verification.json','peripherals-verification.json','performance-verification.json',
                 'diagnostic-verification.json','ordinary-verification.json','signal-verification.json'):load(item)
    write('test-results.json',verification_sources=verification_sources(),python=platform.python_version(),environment=platform.system()+' '+platform.machine(),
          packages={name:md.version(name) for name in ('unicorn','pyelftools','capstone')},
          node=subprocess.check_output(['node','-v'],text=True).strip(),runs=results)
    if '--web' in sys.argv:web()
if __name__=='__main__':run()

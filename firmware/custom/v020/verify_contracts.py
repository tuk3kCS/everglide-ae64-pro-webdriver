"""Host ownership stress and RV32 compile-time rejection tests. No HID."""
from pathlib import Path
import json, os, subprocess, tempfile, hashlib
D=Path(__file__).resolve().parent
assert __debug__
zig=os.environ['ZIG']
m=json.loads((D/'build-manifest.json').read_bytes())
assert hashlib.sha256(Path(zig).read_bytes()).hexdigest()==m['compiler_sha256']
with tempfile.TemporaryDirectory() as scratch:
    p=Path(scratch)
    target=p/'owners.exe'
    subprocess.run([zig,'cc','-Wall','-Wextra','-Werror','-O2','-fsanitize=undefined',
        '-fsanitize-trap=undefined',str(D/'host/test_ownership.c'),'-o',target],check=True)
    subprocess.run([target],check=True)
    command=next(x for x in m['commands'] if x['argv'][-3]=='board_port.c')
    flags=[arg.replace('$ROOT',str(D.parents[2])).replace('$BUILD',scratch) for arg in command['argv'][2:-4] if arg!='-c']
    def check(extra,marker=None):
        result=subprocess.run([zig,'cc',*flags,*extra,'-c','board_port.c','-o',p/'test.o'],
            cwd=D/'board',capture_output=True,text=True)
        if not marker: assert not result.returncode,result.stderr
        else: assert result.returncode!=0 and marker in result.stderr, result.stderr
    check([])
    for name in ['QOL_CONTROLS','INPUT_CONCURRENCY','NATIVE_USB','DUAL_USB','POWER_ON_SAFE_MODE','ADC_OBSERVATION','PROFILE_CYCLE','RECOVERY_V2','ENDGAME_TIMING']:
        check(['-UAE64_'+name], 'Incomplete v0.20 feature set')
    for macro in ['CUSTOM_MINOR','CUSTOM_PATCH','V016_VARIANT']:
        check(['-UAE64_'+macro],'Wrong XS117 protocol identity')
        check(['-UAE64_'+macro,'-DAE64_'+macro+'=55'],'Wrong XS117 protocol identity')
    print("PASS 15 rejected feature/identity mutations")

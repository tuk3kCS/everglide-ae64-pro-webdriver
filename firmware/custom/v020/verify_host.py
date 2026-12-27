"""Run adapted Endgame USB model suites with Zig's trapping UBSan, never a device."""
from pathlib import Path
import tempfile,os,subprocess
D=Path(__file__).resolve().parent
S=D.parent/'ae64-xinput/source'
with tempfile.TemporaryDirectory() as tmp:
    p=Path(tmp)
    for path in (D/'host').glob('test_native_usb_*.c'):
        (p/path.name).write_bytes(path.read_bytes())
    for kind,flags in [('managed',[]),('diagnostics',['-DAE64_EP2_DIAGNOSTIC']),
                       ('deferred',['-DAE64_EP2_DIAGNOSTIC','-DAE64_USB_DEFERRED_PROBE']),('aux',[])]:
        src=[p/'test_native_usb_aux.c'] if kind=='aux' else [D/'board/native_usb_transport.c',p/'test_native_usb_transport.c']
        out=p/(kind+'.exe')
        cmd=[os.environ.get('ZIG','zig'),'cc','-fsanitize=undefined','-fsanitize-trap=undefined','-O2',
             '-std=c11','-DAE64_HOST_TEST','-DAE64_NATIVE_USB_MODEL','-Wall','-Wextra','-Werror',
             '-I',D/'board','-I',S/'include',*flags,*src,'-o',out]
        subprocess.run(cmd,check=True)
        print(kind,subprocess.check_output([out],text=True).strip())

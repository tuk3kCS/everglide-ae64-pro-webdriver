"""Run adapted Endgame USB model suites with Zig's trapping UBSan, never a device."""
from pathlib import Path
import tempfile,os,subprocess
import port
D=Path(__file__).resolve().parent
S=D.parent/'ae64-xinput/source'
with tempfile.TemporaryDirectory() as tmp:
    p=Path(tmp)
    for f in (S/'board').iterdir():
        if f.suffix!='.h' and f.name not in ('native_usb_transport.c','test_native_usb_transport.c','test_native_usb_aux.c'):continue
        text=port.transform(f.name,f.read_text('utf8'))
        if f.name=='test_native_usb_transport.c':
            text=text.replace('0x8eb00u','0x8fb00u').replace('0x8e0c0u','0x8f0c0u')
        (p/f.name).write_text(text,encoding='utf8')
    for kind,flags in [('managed',[]),('diagnostics',['-DAE64_EP2_DIAGNOSTIC']),
                       ('deferred',['-DAE64_EP2_DIAGNOSTIC','-DAE64_USB_DEFERRED_PROBE']),('aux',[])]:
        src=[p/'test_native_usb_aux.c'] if kind=='aux' else [p/'native_usb_transport.c',p/'test_native_usb_transport.c']
        out=p/(kind+'.exe')
        cmd=[os.environ.get('ZIG','zig'),'cc','-fsanitize=undefined','-fsanitize-trap=undefined','-O2',
             '-std=c11','-DAE64_HOST_TEST','-DAE64_NATIVE_USB_MODEL','-Wall','-Wextra','-Werror',
             '-I',S/'include',*flags,*src,'-o',out]
        subprocess.run(cmd,check=True)
        print(kind,subprocess.check_output([out],text=True).strip())

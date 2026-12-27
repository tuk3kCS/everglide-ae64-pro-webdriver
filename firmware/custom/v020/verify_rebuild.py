"""Rebuild using only the declared source inventory and factory application."""
import hashlib, json, os, shutil, subprocess, sys, tempfile
from pathlib import Path
from verify_layout import inputs, verify

D = Path(__file__).resolve().parent
ROOT = D.parents[2]
assert __debug__
x = inputs()
verify(**x)
m = x['m']
def sha(data):return hashlib.sha256(data).hexdigest()
with tempfile.TemporaryDirectory(prefix='ae64-rebuild-') as tmp:
    root = Path(tmp)
    files = dict(m['sources'])
    files['firmware/'+m['base']] = m['base_sha256']
    for name, expected in files.items():
        f = (ROOT/name).resolve()
        assert ROOT in f.parents and sha(f.read_bytes())==expected
        dst = root/f.relative_to(ROOT)
        dst.parent.mkdir(exist_ok=True,parents=True)
        shutil.copyfile(f,dst)
    dest=root/D.relative_to(ROOT)
    subprocess.run([sys.executable,'-B','build20.py'],cwd=dest,check=True)
    artifacts={}
    for name in ('AE64-Pro-v0.20.candidate','AE64-Pro-v0.20.elf','AE64-Pro-v0.20.map','build-manifest.json','memory.ld','AE64-Pro-v0.20-non-SOCDv2.candidate','non-socdv2-manifest.json'):
        assert (dest/name).read_bytes()==(D/name).read_bytes(), name
        artifacts[name]=sha((dest/name).read_bytes())
    print('Verified isolated rebuild',len(files),'inputs')
    (D/'rebuild-verification.json').write_text(json.dumps(dict(sha256=m['sha256'],hardware=False,
        inputs=len(files),artifacts=artifacts),indent=2)+'\n','utf8')

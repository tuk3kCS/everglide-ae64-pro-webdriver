"""Package verified development sources in the existing AE64 text interchange format."""
import base64
import hashlib
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[3]
CUSTOM = ROOT / 'firmware/custom/ae64-xinput'
SOURCE = CUSTOM / 'source'
FACTORY = ROOT / 'firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin'
PRIOR = CUSTOM / 'v0.17-endgame/v0.17.5.1/AE64-Pro-v0.17.5.1-Endgame-complete-source.txt'
SHA = lambda data: hashlib.sha256(data).hexdigest()
# Preserve the prior file descriptions and restore format, updating revised files.
previous = PRIOR.read_text(encoding='utf-8')
roles = {path: (role, purpose) for path,role,purpose in re.findall(
    r'^Path: (.+)\nRole: (.+)\nPurpose: (.+)$',previous,re.M)}
changes = {
    'board/recovery.h': 'CRC record, transport codes and recovery state transitions.',
    'board/recovery.c': 'Device-bound proof, two startup observations and calibration checks.',
    'board/board_port.c': 'Native integration, report ownership, profile persistence, restart and vendor dispatch.',
    'board/power_on_safe_mode.c': 'Select the immutable USB route from calibration, recovery proof and startup samples.',
    'board/qol_settings.c': 'Read and verify shared thresholds, revisions and mouse speed. Scale relative movement.',
    'board/qol_settings.h': 'Shared controls including the explicit unconfigured recovery sentinel.',
    'board/test_recovery.c': 'Offline CRC, migration, interrupted programming, qualification and recovery regressions.',
    'board/rgb_overlap.c': 'Beta-only bounded L19 and L20 renderer using the existing effect scratch.',
    'build_recovery.py': 'Select one or all pinned recovery candidate profiles.',
    'build.py': 'Link and package the custom application against the pinned factory payload.',
    'verify.py': 'Run offline native, production-board, compatibility and image verification.',
    'verify_flash_safety.py': 'Independently reconstruct and audit authorized changes and section layout.',
}
restore = previous.split('--- BEGIN RESTORE SCRIPT ---\n')[1].split('--- END RESTORE SCRIPT ---')[0]
restore = restore.replace('bundle = Path(sys.argv[1]).read_bytes()', 'bundle = Path(sys.argv[1]).read_bytes().replace(b"\\r\\n", b"\\n")')
# Do not execute code from a historical bundle in this packager.
def pack(folder):
    m = json.loads((folder/'build-manifest.json').read_bytes())
    assert not m['flash_approved'] and not m['verified']['flashed']
    for name,sha in ((m['image'],m['image_sha256']),('ae64-xinput-experimental.elf',m['elf_sha256'])):
        assert SHA((folder/name).read_bytes()) == sha
    for sanitizer in ('address','undefined'):
        evidence = json.loads((folder/f'verification-{sanitizer}.json').read_bytes())
        assert evidence['image_sha256']==m['image_sha256'] and evidence['elf_sha256']==m['elf_sha256']
        assert evidence['sanitizer']==sanitizer and evidence['flash_audit']['flash_approved'] is False
    for path in folder.glob('linked-*.json'):
        d = json.loads(path.read_bytes())
        digest = d.get('candidate_sha256') or d.get('hash') or d.get('sha256',{}).get('beta')
        assert digest == m['image_sha256'],path
    sections = [(FACTORY,m['stock_sha256'])]+[(SOURCE/name,digest) for name,digest in m['source_sha256'].items()]
    title = m['release_name']
    output = folder/f'AE64-Pro-{title}-complete-source.txt'
    content = bytearray(f"""AE64 Pro {title} development candidate, hardware qualification pending
DeviceInfo       {m['version']}
Toolchain        Zig 0.17.0
Image            {m['image']}
Image SHA-256    {m['image_sha256']}
ELF SHA-256      {m['elf_sha256']}
Sections         {len(sections)}

The original factory application is base64. All manifest sources use LF endings.
The tree includes shared sources and tests for all variants. Only the selected
profile is linked. The stock bootloader is outside the application and omitted.
Save the restore script as restore.py and use a new output directory.

python restore.py BUNDLE NEW_DIRECTORY
cd NEW_DIRECTORY
python firmware/custom/ae64-xinput/source/build_recovery.py --zig ZIG_EXE --only {title}

--- BEGIN RESTORE SCRIPT ---
{restore}--- END RESTORE SCRIPT ---

--- BEGIN FILE SECTIONS ---
""".encode())
    for i,(file,expected) in enumerate(sections,1):
        name = file.relative_to(ROOT).as_posix()
        raw = file.read_bytes()
        if file != FACTORY:
            raw = raw.replace(b'\r\n',b'\n')
        assert SHA(raw)==expected,file
        encoded = base64.encodebytes(raw).rstrip() if file==FACTORY else raw
        role,purpose = roles.get(name,('Recovery development source',file.name))
        if file != FACTORY:
            purpose = changes.get(file.relative_to(SOURCE).as_posix(),purpose)
        content.extend(f"""
=== AE64 FILE {i:03d}/{len(sections):03d} ===
Path: {name}
Role: {role}
Purpose: {purpose}
Encoding: {'base64' if file==FACTORY else 'text'}
Source bytes: {len(raw)}
Stored bytes: {len(encoded)}
SHA-256: {expected}
--- BEGIN CONTENT ---
""".encode())
        content.extend(encoded+b'\n--- END CONTENT ---\n')
    output.write_bytes(content+b'\n--- END FILE SECTIONS ---\n')
    print(output.name, len(sections), SHA(output.read_bytes()))

if __name__=='__main__':
    for folder in sorted((CUSTOM/'candidates').glob('v*')):
        pack(folder)

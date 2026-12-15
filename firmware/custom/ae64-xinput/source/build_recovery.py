"""Rebuild all recovery candidates with the pinned compiler, offline only."""
import argparse
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
PROFILES = {
    'v0.16.2-Safe-Mode': ['--endgame-features', 'safe-mode', '--safe-mode-reference-revision', '1'],
    'v0.17.5.2-Endgame': ['--endgame-features', 'travel-math', 'input-concurrency', 'native-usb', 'safe-mode',
                         '--endgame-combined-candidate', '--safe-mode-reference-revision', '5'],
}
PROFILES['v0.17.6-beta'] = [*PROFILES['v0.17.5.2-Endgame'], '--rgb-overlap']

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--zig', required=True, type=Path)
    parser.add_argument('--only', choices=PROFILES)
    parser.add_argument('--stock', type=Path, default=ROOT.parents[2]/'XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin')
    parser.add_argument('--out', type=Path, default=ROOT.parent/'candidates')
    args = parser.parse_args()
    for profile, flags in PROFILES.items():
        if not args.only or profile == args.only:
            subprocess.run([sys.executable, ROOT/'build.py', '--zig', args.zig, '--stock', args.stock, '--out',
                            args.out/profile, '--safe-mode-fixed-pair-only', '--qol-controls', '--recovery-v2', *flags],
                           check=True)

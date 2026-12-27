"""Web Driver SOCD3 restore through linked RV32 deferred saves, in memory only.
SPDX-License-Identifier: MIT
"""
from collections import Counter
import json
from pathlib import Path
import subprocess

import verify_boundary as v
import verify_coalescing as c
import verify_lighting as l

assert __debug__
HERE = Path(__file__).resolve().parent
BRIDGE = HERE / 'dense-profiles.cjs'


def main():
    app = l.images()['candidate']
    elf = v.pinned(l.D/'AE64-Pro-v0.20.elf', v.PIN_ELF)
    flash = c.seed_flash(app)
    written, reloaded, erases = [], [], []
    counts = Counter()
    device = None
    saved = False
    finished = False
    with subprocess.Popen(['node', str(BRIDGE)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          text=True, cwd=l.D) as child:
        try:
            for line in child.stdout:
                command = line.strip()
                reply = 'ok'
                assert not finished
                if command.startswith(('write ', 'reload ')):
                    stage, index = command.split()
                    slot = int(index)
                    assert slot in range(4) and (device is None or saved)
                    if stage == 'write':
                        assert not reloaded and slot == len(written)
                        written.append(slot)
                        saved = False
                    else:
                        assert len(erases) == 4 and slot not in reloaded
                        reloaded.append(slot)
                    device = c.Device(app, flash, slot)
                    assert not device.ops
                elif command == 'save':
                    assert stage == 'write' and not saved
                    assert counts[stage, slot, 6, 2] == 63
                    device.advance(0)
                    device.advance(500)
                    assert not device.ops
                    device.advance(1)
                    assert c.erases(device) == [(hex(l.keymap(slot)), 8192)]
                    assert device.mem(app[1]['fn_save_ok'], 1) == b'\x01'
                    erases.append(len(c.erases(device)))
                    flash = device.flash()
                    saved = True
                elif command == 'done':
                    assert saved and reloaded == [2, 1, 0, 3]
                    finished = True
                else:
                    packet = bytes.fromhex(command)
                    family, op = packet[:2]
                    assert (family, op) in ((1, 2), (2, 3), (6, 1), (6, 2)), packet
                    if family == 2:
                        assert packet == bytes([2, 3, 1])
                    if (family, op) == (6, 2):
                        assert not saved and stage == 'write' and packet[4] == 10
                    counts[stage, slot, family, op] += 1
                    reply = device.request(packet).hex()
                child.stdin.write(reply+'\n')
                child.stdin.flush()
        finally:
            child.stdin.close()
        assert child.wait(timeout=10) == 0 and finished
    for slot in range(4):
        assert counts['write', slot, 6, 1] == 64 + 63
        assert counts['reload', slot, 6, 1] == 63
    report = dict(sha256=v.digest(app[0]), elf_sha256=v.digest(elf), hardware=False,
                  script_sha256=v.digest(Path(__file__).read_bytes()), bridge_sha256=v.digest(BRIDGE.read_bytes()),
                  profiles=len(written), groups_per_profile=21,
                  rows_written=sum(counts['write', p, 6, 2] for p in written),
                  rows_reloaded=sum(counts['reload', p, 6, 1] for p in reloaded),
                  profile_order=reloaded, erases_8192=erases, first_save_tick=501,
                  scope='JS advanced-key restore only. Synthetic slot selection, timer, USB and NOR.',
                  result='PASS')
    (HERE/'dense-results.json').write_bytes((json.dumps(report, indent=2)+'\n').encode())
    print(json.dumps(report))


if __name__ == '__main__':
    main()

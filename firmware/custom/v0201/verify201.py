"""Rebuild both overlays in memory and verify exact candidates. Offline only.
SPDX-License-Identifier: MIT
"""
import json
import struct
import zlib

import build201 as b

if not __debug__:
    raise SystemExit('Run with assertions enabled')


def images():
    linked = b.link()
    assert linked[0] == (b.D/'wake.elf').read_bytes()
    pair = []
    for i, name in enumerate(b.MANIFESTS):
        parent = b.parent(i)
        expected, manifest = b.make(parent, i, linked)
        assert json.loads((b.D/name).read_bytes()) == manifest
        data = (b.D/manifest['name']).read_bytes()
        assert data == expected and b.sha(data) == manifest['sha256']
        assert manifest['approved'] is False and manifest['verified_on_hardware'] is False
        assert manifest['static_bytes'] == 5624 and manifest['budget'] == 6144
        assert manifest['heap_bytes'] == 10240
        assert data[:12] == parent[:12] and data[20:4096] == parent[20:4096]
        assert data.count(b'AE64\x01\x00\x14\x01'+bytes([i])) == 1
        # Independent JAL decoding and byte-by-byte preservation of both parents.
        allowed = set(range(12,20))
        allowed.add(parent.index(b'AE64\x01\x00\x14\x00'+bytes([i]))+7)
        allowed.update(range(0x1170a,0x1170e))
        assert data[0x1170a:0x1170e] == bytes.fromhex('13000000')
        for pc, (_, label) in b.HOOKS.items():
            x = int.from_bytes(data[pc:pc+4], 'little')
            assert x & 0xfff == 0x6f and x < 2**31
            rel = (x & 0xff000) | ((x >> 20 & 1) << 11) | ((x >> 21 & 1023) << 1)
            assert b.BASE + pc + rel == manifest['symbols'][label]
            allowed.update(range(pc,pc+4))
        assert all(a == c or ix in allowed for ix,(a,c) in enumerate(zip(parent,data)))
        # A wrong variant or a parent modified and re-CRC'd must fail closed.
        corrupt = bytearray(parent)
        corrupt[0x11fce] ^= 1
        struct.pack_into('<I', corrupt, 16, zlib.crc32(corrupt[4096:]))
        for wrong in (b.parent(1-i), bytes(corrupt), data[:-4]):
            try:
                b.make(wrong,i,linked)
            except AssertionError:
                continue
            raise AssertionError('Unexpected parent accepted')
        pair.append((data,manifest))
    assert pair[0][0][b.SIZE:] == pair[1][0][b.SIZE:]
    return {m['version']: m['sha256'] for _,m in pair}


def main():
    output = b.D/'verification.json'
    output.write_bytes(b'{"result":"INCOMPLETE","hardware":false}\n')
    report = dict(hardware=False, candidates=images())
    import verify_usb201
    import verify_compare201
    import verify_startup201
    import verify_races201
    import verify_wake201
    import verify_recovery201
    for suite in (verify_compare201, verify_startup201, verify_wake201, verify_races201, verify_usb201, verify_recovery201):
        print('Running', suite.__name__, flush=True)
        report[suite.__name__] = suite.run()
    assert report['candidates'] == images()
    report['test_sources'] = {p.name:b.source(p.name) for p in sorted(b.D.glob('verify*.py'))}
    report['result'] = 'PASS'
    output.write_bytes((json.dumps(report,indent=2)+'\n').encode())
    print('PASS',report['candidates'])


if __name__ == '__main__':
    main()

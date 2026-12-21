"""Reproducible AE64 non-SOCDv2 delta from the exact published v0.19.4 image.
No compiler, device I/O, flash writes, bootloader or new memory regions.
"""
import hashlib
import json
import struct
import zlib
from pathlib import Path

D = Path(__file__).resolve().parent
BASE = D.parent / 'v0194' / 'AE64-Pro-v0.19.4.candidate'
OUTPUT = D / 'AE64-Pro-v0.19.4-non-SOCDv2.candidate'
PARENT_SHA = 'ef8cfb5e150ab73ba8679d163cdcc0277b37cdca3c0ee7f877fbbc3572c9c99b'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def check_header(image):
    length, crc = struct.unpack_from('<II', image, 12)
    if len(image) != 202520 or length != len(image)-4096 or crc != zlib.crc32(image[4096:]):
        raise ValueError('Invalid application size or payload CRC')


def jump(pc, target):
    # RV32 JAL x0, offset
    d = target - pc
    assert d % 2 == 0 and -(1 << 20) <= d < 1 << 20
    return struct.pack('<I', 0x6f | ((d >> 20 & 1) << 31) | ((d >> 1 & 1023) << 21)
                       | ((d >> 11 & 1) << 20) | ((d >> 12 & 255) << 12))


def redirect(op, pc, target):
    # Retain the comparison and registers, replace only the B-immediate.
    d = target - pc
    assert d % 2 == 0 and -4096 <= d < 4096
    word = int.from_bytes(bytes.fromhex(op), 'little')
    assert word & 127 == 0x63
    return struct.pack('<I', word & 0x01fff07f | ((d >> 12 & 1) << 31)
                       | ((d >> 5 & 63) << 25) | ((d >> 1 & 15) << 8) | ((d >> 11 & 1) << 7))


def build():
    if not __debug__:
        raise RuntimeError('Run with assertions enabled')
    original = BASE.read_bytes()
    assert sha(original) == PARENT_SHA, 'Requires the exact v0.19.4 release'
    check_header(original)
    out = bytearray(original)
    patches = []

    def edit(addr, original_hex, replacement, reason):
        old = bytes.fromhex(original_hex)
        assert len(old) == len(replacement)
        end = addr + len(old)
        assert addr >= 4096 and end <= len(out)
        assert out[addr:end] == original[addr:end] == old, hex(addr)
        out[addr:end] = replacement
        patches.append(dict(offset=hex(addr), before=old.hex(), after=replacement.hex(), purpose=reason))

    zero = bytes.fromhex('01458280')  # c.li a0,0 / c.jr ra
    edit(0x242f2, '797106d6', zero, 'Return inactive at the Endgame scan-time group builder')
    edit(0x641c, 'efe22ffc', zero, 'Return inactive at the native builder, including profile writes')
    edit(0x63d2, 'b7e70800', zero, 'No key is claimed by a three-key group')
    # Group-specific layer, dirty and arbitration passes occupy +6dd2..+70dc.
    # Carry the live record base in s1 across the skip using the two original
    # instructions at +6e5c and +6e72. Resume at the complete timed-key prepass.
    edit(0x6dd2, '814a09c783ca060093ba1a00',
         bytes.fromhex('b73408009384046d') + jump(0x6dda, 0x70de),
         'Initialize s1=0x836d0 and bypass the three group passes')
    # Stored type 10 records remain intact for rollback. In the normal Main
    # dispatch, only the existing out-of-table branch (>7) uses this island.
    # Type 10 takes the same layer resolution as an ordinary key; all other
    # types retain +73ec. Both destinations reinitialize a4 before use.
    edit(0x6dde, '370a080093090a6f93fafa0f',
         bytes.fromhex('2947') + redirect('6386e700', 0x6de0, 0x7332)
         + jump(0x6de4, 0x73ec) + bytes.fromhex('0100'),
         'Route dormant type 10 records to their ordinary layer bindings')
    edit(0x7216, '636bf71c', redirect('636bf71c', 0x7216, 0x6dde),
         'Check out-of-table actions without changing types 0 through 7')
    edit(0xf716, '6386e700', redirect('6386e700', 0xf716, 0xf70a),
         'Reject 06/02 type 10 before any configuration write using native error reply')
    # A stored triple must also follow ordinary event preservation in the RAM
    # ADC shortcut. Otherwise its early up edge can obscure the scanner's
    # matching release. Reuse only the retired builder body. Three tiny
    # load adapters preserve every other register, including the return PC.
    # Each executes the displaced lbu and maps only 10 -> 0 in its result.
    loads = [(0x2164a, '83451401', 11), (0x796c, '83c71501', 15), (0x295ac, '03c51401', 10)]
    islands = b''.join(
        bytes.fromhex(op)
        + struct.pack('<III', (0xff6 << 20) | rd << 15 | rd << 7 | 0x13,  # addi rd,rd,-10
                      rd << 15 | 0x463,                               # beqz rd,+8
                      (10 << 20) | rd << 15 | rd << 7 | 0x13)          # addi rd,rd,10
        + jump(0x24302+20*i+16, pc+4)
        for i, (pc, op, rd) in enumerate(loads))
    edit(0x24302, '5ac85ec662c466c237b508000345957411c5370500e68329050011a0fd59014a814c014537e90800b70508000546b7660800294b930a80062304c9d0',
         islands, 'Normalize the three advanced-type loads for retired type 10 in the ADC shortcut')
    for i, (pc, op, rd) in enumerate(loads):
        edit(pc, op, jump(pc,0x24302+20*i), 'Load ADC type, treating 10 as ordinary')
    assert original[0x3115e:0x31167] == b'AE64\x01\x00\x13\x04\x00'
    edit(0x31166, '00', b'\x01', 'Advertise custom firmware 0.19.4.1')
    struct.pack_into('<I', out, 16, zlib.crc32(out[4096:]))
    check_header(out)
    assert out[:16] == original[:16] and out[20:4096] == original[20:4096]
    return bytes(out), patches


if __name__ == '__main__':
    image, patches = build()
    manifest = dict(version='0.19.4.1', name=OUTPUT.name, sha256=sha(image), bytes=len(image),
                    base=BASE.name, base_sha256=PARENT_SHA, verified_on_hardware=False,
                    static_bytes=5776, budget=6144, crc32=hex(zlib.crc32(image[4096:])),
                    patches=patches, builder_sha256=sha(Path(__file__).read_bytes()))
    OUTPUT.write_bytes(image)
    (D / 'build-manifest.json').write_bytes((json.dumps(manifest, indent=2)+'\n').encode())
    print(OUTPUT.name, len(image), sha(image))

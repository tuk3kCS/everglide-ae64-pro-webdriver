"""v0.20 paired build. Rebase the reviewed v0.19.4 non-SOCDv2 delta on pinned linked symbols."""
import hashlib
import json
import struct
import zlib
from pathlib import Path

D = Path(__file__).resolve().parent
BASE=D/'AE64-Pro-v0.20.candidate'
OUTPUT=D/'AE64-Pro-v0.20-non-SOCDv2.candidate'
PARENT_SHA='e9bc385d1447895d4f9c112924dc146c2b0f087a86e6d31c654011dbefb5fda9'
VARIANT_SHA='9f6a25206fb7b61efd72ede300f87ac9cb7ba63a48219989b121351eb07ee25a'
def sha(data):
    return hashlib.sha256(data).hexdigest()


def check_header(image):
    length, crc = struct.unpack_from('<II', image, 12)
    if not 4096 < len(image) <= 262144 or length != len(image)-4096 or crc != zlib.crc32(image[4096:]):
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
    parent=json.loads((D/'build-manifest.json').read_bytes())
    assert parent['sha256']==PARENT_SHA and parent['version']=='0.20.0.0'
    symbols=parent['symbols']
    builder=symbols['input_rebuild']-0x80020000
    assert symbols['__state_end']-0x8ac7c==parent['static_bytes']
    dispatch=symbols['adc_dispatch192']-0x80020000
    press=symbols['adc_press194']-0x80020000
    assert sha(original) == PARENT_SHA, 'Requires the exact v0.20 parent'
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
    edit(builder, '797106d6', zero, 'Return inactive at the Endgame scan-time group builder')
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
    loads = [(dispatch+0x88, '83451401', 11), (0x796c, '83c71501', 15), (press+0x90, '03c51401', 10)]
    islands = b''.join(
        bytes.fromhex(op)
        + struct.pack('<III', (0xff6 << 20) | rd << 15 | rd << 7 | 0x13,  # addi rd,rd,-10
                      rd << 15 | 0x463,                               # beqz rd,+8
                      (10 << 20) | rd << 15 | rd << 7 | 0x13)          # addi rd,rd,10
        + jump(builder+16+20*i+16, pc+4)
        for i, (pc, op, rd) in enumerate(loads))
    assert len(islands)==60
    edit(builder+16,original[builder+16:builder+76].hex(),
         islands, 'Normalize the three advanced-type loads for retired type 10 in the ADC shortcut')
    for i, (pc, op, rd) in enumerate(loads):
        edit(pc, op, jump(pc,builder+16+20*i), 'Load ADC type, treating 10 as ordinary')
    marker=b'AE64\x01\x00\x14\x00\x00'
    assert original.count(marker)==1
    edit(original.index(marker)+8,'00',b'\x01','Advertise 0.20.0.1')
    struct.pack_into('<I', out, 16, zlib.crc32(out[4096:]))
    check_header(out)
    assert out[:16] == original[:16] and out[20:4096] == original[20:4096]
    return bytes(out), patches


def write_variant():
    image,patches=build()
    if sha(image)!=VARIANT_SHA:
        raise RuntimeError('Unexpected paired image '+sha(image))
    parent=json.loads((D/'build-manifest.json').read_bytes())
    report=dict(version='0.20.0.1',name=OUTPUT.name,sha256=sha(image),bytes=len(image),
                base=BASE.name,base_sha256=PARENT_SHA,approved=False,verified_on_hardware=False,
                builder_sha256=sha(Path(__file__).read_bytes()),patches=patches,
                static_bytes=parent['static_bytes'],budget=parent['budget'],crc32=hex(zlib.crc32(image[4096:])))
    OUTPUT.write_bytes(image)
    (D/'non-socdv2-manifest.json').write_bytes((json.dumps(report,indent=2)+'\n').encode())
    print(report['sha256'],len(image),OUTPUT.name)

if __name__=='__main__':
    write_variant()

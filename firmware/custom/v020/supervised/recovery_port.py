"""Endgame boot, QOL and Profile Cycle on the XS117 0.1.3.0 file map.

Offsets include the 4096-byte container header. v0.20 allows both confirmation steps
on Factory USB without changing the bootloader or persisted proof format. The only legacy format added
to a stock reader is the dense 0.1.0.0 calibration table used by v0.16.2.
"""
from pathlib import Path


def patches():
    return [
        (0x6d90, 'efe03027', 'board_dual_usb_publish_mouse', 1),
        (0x8aa0, 'efe09ff4', 'board_profile_scan_release', 1),
        (0xd5e0, 'e314f7f4', 'board_calibration_stamp', 0),
        (0x10610, 'efd02fbe', 'board_profile_deferred', 1),
        (0x106be, 'ef504036', 'board_power_on_startup', 1),
    ]


def pointer_patches():
    return [(0x1a8e8, '6c4f0280', 'board_profile_cycle')]


def substitutions():
    return []


def symbols():
    return dict(stock_power_on_rgb=0x80035a22, stock_recovery_uid=0x800309fe,
                stock_recovery_restart=0x80030492, stock_profile_deferred=0x8002d9f2,
                stock_profile_one=0x80024d18, stock_profile_two=0x80024d50,
                stock_profile_three=0x80024d88, stock_profile_four=0x80024dc2,
                stock_calibration_type=0x8002d5e4, stock_calibration_raw=0x8002d5f2,
                stock_calibration_reject=0x8002d528)


# +D524 has already validated word 0 (20250508). The 013 native reader
# accepts dense records at page +8, or tagged, packed records at page +16.
# The 010 writer at +C1A6 stores 126 records of 10 bytes at page +8. Its
# slot selector table matches 013 byte for byte. Never let an 010 stamp
# select the packed decoder. No RAM/stack expansion, writes or extra reads
# on the 013 fast path. Preserve the original loader's ra.
_CALIBRATION = """
    .balign 4
    .globl board_calibration_stamp
    .type board_calibration_stamp,@function
board_calibration_stamp:
    bne a4,a5,.Lcheck_legacy_calibration
    j stock_calibration_type
.Lcheck_legacy_calibration:
    li a5,0x20260929
    bne a4,a5,.Lbad_calibration
    lw a4,24(sp)
    li a5,0x584b4331
    beq a4,a5,.Lbad_calibration
    j stock_calibration_raw
.Lbad_calibration:
    j stock_calibration_reject
    .size board_calibration_stamp,.-board_calibration_stamp
"""

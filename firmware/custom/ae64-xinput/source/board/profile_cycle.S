/* Profile Cycle release observation. SPDX-License-Identifier: MIT */
.option norelax
.section .text.board_profile_scan_release,"ax",@progbits
.balign 4
.globl board_profile_scan_release
.type board_profile_scan_release,@function
board_profile_scan_release:
    /* The original target at 0x80026B9A was an immediate return. The caller
     * has resolved its logical event in s3 and passed the record in a0.
     * The native continuation reloads a5 before using it. */
    li a5,11
    bne s3,a5,.Lreturn
    addi sp,sp,-64
    sw ra,0(sp)
    sw t0,4(sp)
    sw t1,8(sp)
    sw t2,12(sp)
    sw t3,16(sp)
    sw t4,20(sp)
    sw t5,24(sp)
    sw t6,28(sp)
    sw a0,32(sp)
    sw a1,36(sp)
    sw a2,40(sp)
    sw a3,44(sp)
    sw a4,48(sp)
    sw a6,52(sp)
    sw a7,56(sp)
    jal ra,board_profile_note_release
    lw ra,0(sp)
    lw t0,4(sp)
    lw t1,8(sp)
    lw t2,12(sp)
    lw t3,16(sp)
    lw t4,20(sp)
    lw t5,24(sp)
    lw t6,28(sp)
    lw a0,32(sp)
    lw a1,36(sp)
    lw a2,40(sp)
    lw a3,44(sp)
    lw a4,48(sp)
    lw a6,52(sp)
    lw a7,56(sp)
    addi sp,sp,64
.Lreturn:
    ret
.size board_profile_scan_release, .-board_profile_scan_release

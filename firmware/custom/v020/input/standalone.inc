/* SPDX-License-Identifier: MIT
 * XS117 013 saves ra at +cc9e and +cd84. Replace just the lighting reads
 * of the shared USB state word. No USB status, timeout or input flags are
 * forged. Only bit 0 is consumed at each continuation.
 */
ENTRY lamp_online_a4
    lw a4,-0x1f0(a4)
    la t0,board_standalone_active
    lbu t0,0(t0)
    or a4,a4,t0
    ret

ENTRY lamp_online_a5
    lw a5,-0x1f0(a5)
    la t0,board_standalone_active
    lbu t0,0(t0)
    or a5,a5,t0
    ret

ENTRY lamp_render_a5
    lw a5,-0x1f0(a5)
    la t0,board_standalone_active
    lbu t0,0(t0)
    beqz t0,1f
    lui t1,0x8e
    lw t1,-0x1ec(t1)
    andi t1,t1,0x100
    bnez t1,1f
    ori a5,a5,1
1:  ret

/* +8d1c runs +7b16 only when the factory connection bit is clear. It
 * initializes t2=0 at +7b4c, sets t2=1 at +7bd0 on qualifying movement,
 * and leaves it intact through +7c06. +8d20 discards all caller-saved
 * registers. Keep the original scan and the original USB wake bit. */
ENTRY lamp_key_activity
    addi sp,sp,-16
    sw ra,12(sp)
    jal ra,stock_lamp_probe
    lw ra,12(sp)
    addi sp,sp,16
    la t0,board_standalone_active
    lbu t0,0(t0)
    beqz t0,1f
    mv a0,t2
    j board_lamp_sample
1:  ret

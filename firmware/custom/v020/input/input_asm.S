.macro save_callers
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
    sw a5,52(sp)
    sw a6,56(sp)
    sw a7,60(sp)
.endm
.macro restore_callers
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
    lw a5,52(sp)
    lw a6,56(sp)
    lw a7,60(sp)
    addi sp,sp,64
.endm

/* XS117 013 stock save area is live. Preserve caller registers at interior hooks. */
.macro ENTRY name
    .section .text.\name,"ax",@progbits
    .balign 4
    .globl \name
    .type \name,@function
\name:
.endm

ENTRY v19_dispatch
    save_callers
    mv a0,s11
    jal ra,v19_dispatch_kind
    beqz a0,1f
    li a1,2
    beq a0,a1,2f
    restore_callers
    j stock_key_dispatch_generic
1:
    restore_callers
    bnez a3,3f
    ret
3:  j stock_key_dispatch_generic
2:  restore_callers
    j stock_key_release_done

ENTRY v19_timed
    save_callers
    mv a0,s10
    jal ra,board_key_context
    restore_callers
    lbu a5,0x3c(s10)
    ret

ENTRY v19_action
    save_callers
    mv a0,s11
    lhu a1,0(a4)
    jal ra,board_key_action
    mv s6,a0
    restore_callers
    ret

ENTRY v19_release
    save_callers
    mv a0,s11
    lw a1,0x68(sp)
    jal ra,board_key_release_action
    beqz a0,1f
    restore_callers
    j v19_release_state
1:  restore_callers
    li s8,0x48
    ret

ENTRY v19_eligible
    save_callers
    mv a0,a3
    jal ra,v19_can_press
    sw a0,56(sp)
    restore_callers
    ret

ENTRY v19_group_press
    lbu a2,-12(s0)
    lbu a3,-8(s0)
    j v19_press_member

ENTRY v19_layer_release
    mv a2,s8
    j v19_release_member

ENTRY v19_group_transition
    lbu a5,14(s6)
    beq a5,s5,1f
    save_callers
    mv a0,s6
    mv a1,s7
    mv a2,s1
    jal ra,v19_defer_transition
    beqz a0,2f
    restore_callers
    mv a5,s5
1:  ret
2:  restore_callers
    ret

/* +6e92: lbu a5,0(s7). gp-0x510 is the native pending member
 * table, independent of group validity or physical state. The native
 * +6e96 branch must see the first slot for any occupied row. On an
 * empty row fold 20 iterations of +6eec..+6efe, then return the last
 * zero to +6e96. a1 is advanced modulo 256, just like the native loop.
 * s6 is the column, s7/s8/s11 advance by 1/72/46. ra saved at +6d9c. */
ENTRY input_dirty_row
    bnez s6, 2f
    .set dirty_offset,0
    .rept 21
    lbu a5,dirty_offset(s7)
    bnez a5,2f
    .set dirty_offset,dirty_offset+1
    .endr
    li s6,20
    addi s7,s7,20
    addi s8,s8,1440
    addi s11,s11,920
    mul a5,s6,a4
    add a1,a1,a5
    andi a1,a1,255
    li a5,0
    ret
2:  lbu a5,0(s7)
    ret

/* Interior JAL replacements. Only caller-saved a2 changes. The tail
 * branch preserves the caller's ra and original stack alignment. */
ENTRY board_key_press_action
    mv a2,s11
    j record_press194
ENTRY v194_fallback_up
    mv a2,s8
    j record_release194
ENTRY v194_adc_down
    mv a2,a6
    j adc_press194
ENTRY v194_adc_up
    mv a2,a6
    j adc_release194

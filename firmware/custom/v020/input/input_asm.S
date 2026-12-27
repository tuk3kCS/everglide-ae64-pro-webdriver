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

/* XS117 timed actions. All callers have already saved ra and t0/t1 are
 * dead at these sites. No extra stack, locks or clock reads.
 * A zero deadline denotes idle in native RAM. Represent a real deadline
 * of zero by 0x80000000. For this one ambiguous value shift the modular
 * difference left once: both possible epochs give the same signed order
 * within +/- 2^30 ticks. These waits are <= 65535 ticks. Branch deltas
 * below are relative to the original 4-byte instruction, not its link. */
.macro nonzero reg
    bnez \reg, 1f
    lui \reg, 0x80000
1:
.endm
.macro delta now,due
    sub t0,\now,\due
    slli t1,\due,1
    bnez t1,1f
    slli t0,t0,1
1:
.endm
.macro skip distance
    addi ra,ra,(\distance-4)
    ret
.endm
.macro pending now,due,distance
    delta \now,\due
    bgez t0,2f
    skip \distance
2:  ret
.endm

ENTRY timer_mt_arm
    nonzero s3
    sw s3,56(s0)
    /* A second physical press inside a release pulse ends the first
     * Tap or Hold once, before native code considers the new deadline.
     * Tail dispatch reuses the native +5f7a return and its saved frame. */
    lbu t0,60(s0)
    li t1,2
    mv a0,s4
    beq t0,t1,.Lmt_rearm
    li t1,3
    bne t0,t1,.Lmt_armed
    mv a0,s5
.Lmt_rearm:
    sb zero,60(s0)
    mv a1,s2
    j stock_key_release_action
.Lmt_armed:
    ret

/* Native phase 1 holds while down. If the first due scan is already a
 * release, immediate Hold up would erase Hold down before composition.
 * Phase 3 borrows the native 10-tick tap pulse and existing per-key timer.
 * Both the normal handler and the sibling prepass can commit a Hold. */
ENTRY timer_mt_hold_commit
    lbu t0,9(s0)
    li t1,11
    bne t0,t1,.Lmt_still_down
    addi a5,s1,10
    nonzero a5
    sw a5,56(s0)
    li a5,3
    sb a5,60(s0)
    ret
.Lmt_still_down:
    sw zero,56(s0)
    ret
ENTRY timer_mt_forced_commit
    lbu t0,9(s10)
    li t1,11
    bne t0,t1,.Lmt_forced_down
    lw a5,16(sp)
    nonzero a5
    li a4,3
    ret
.Lmt_forced_down:
    mv a4,s8
    li a5,0
    ret
ENTRY timer_mt_finish
    li t0,3
    beq a5,t0,.Lmt_pulse
    beq a3,a4,.Lmt_normal_up
    skip 84
.Lmt_normal_up:
    ret
.Lmt_pulse:
    lw t2,56(s0)
    delta s1,t2
    bgez t0,.Lmt_pulse_up
    skip 90
.Lmt_pulse_up:
    sw zero,56(s0)
    skip 10
ENTRY timer_mt_tail
    addi a5,s1,10
    nonzero a5
    ret
ENTRY timer_mt_forced_tail
    lw a5,16(sp)
    nonzero a5
    li a4,2
    ret
ENTRY timer_mt_wait
    pending s1,a5,28
ENTRY timer_mt_release
    beqz a4,2f
    delta s1,a4
    bltz t0,3f
2:  skip 50
3:  ret
ENTRY timer_mt_force
    pending a4,a5,-94

ENTRY timer_toggle_arm
    add a5,a5,s2
    nonzero a5
    sw a5,56(s0)
    ret
ENTRY timer_toggle
    pending s2,a5,22

/* END uses a separate phase byte. Zero is an ordinary timestamp. */
ENTRY timer_end_wait
    sub t0,s1,a5
    bgez t0,1f
    skip 22
1:  ret
ENTRY timer_end_tail
    sub t0,s1,a5
    bgez t0,1f
    skip -42
1:  ret

ENTRY timer_long_arm
    nonzero a5
    sw a5,52(s0)
    li a5,1
    ret
ENTRY timer_long_wait
    /* A released special key must never fire a stale factory reset. */
    lbu t0,9(s0)
    beqz t0,3f
    li t1,11
    bne t0,t1,4f
3:  sw zero,52(s0)
    andi a5,a5,-3
    sw a5,0(s0)
    skip 14
4:  pending a4,a3,14
ENTRY timer_macro_arm
    nonzero a5
    sw a5,0(s10)
    ret
ENTRY timer_macro_wait
    pending s3,a4,-22
ENTRY timer_repeat_arm
    nonzero s3
    sw s3,0(s1)
    ret
ENTRY timer_repeat_wait
    pending s4,a4,-36

/* Deferred RGB, advanced, macro and keymap writers wait strictly past
 * equality. Match keymap_due_next() in board/runtime/profile_install.h. */
ENTRY timer_save_arm
    addi a4,a4,500
    nonzero a4
    ret
ENTRY timer_save_wait
    delta a4,a3
    bgtz t0,1f
    skip 12
1:  ret

#include "timers20.inc"
#include "standalone.inc"

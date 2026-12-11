/* Original version-pinned trampolines. SPDX-License-Identifier: MIT */
.option norelax
.section .text.trampolines,"ax",@progbits
.balign 4
.globl stock_dispatch_original
.type stock_dispatch_original,@function
stock_dispatch_original:
    jal t0, stock_save3
    j stock_dispatch_continue
.size stock_dispatch_original, .-stock_dispatch_original
.balign 4
.globl stock_ep0_original
.type stock_ep0_original,@function
stock_ep0_original:
    jal t0, stock_save12
    j stock_ep0_continue
.size stock_ep0_original, .-stock_ep0_original
.balign 4
.globl stock_fn_load_original
.type stock_fn_load_original,@function
stock_fn_load_original:
    jal t0, stock_save8
    j stock_fn_load_continue
.size stock_fn_load_original, .-stock_fn_load_original
.balign 4
.globl stock_fn_save_original
.type stock_fn_save_original,@function
stock_fn_save_original:
    jal t0, stock_save3
    j stock_fn_save_continue
.size stock_fn_save_original, .-stock_fn_save_original

.balign 4
.globl stock_keyboard_press_original
.type stock_keyboard_press_original,@function
stock_keyboard_press_original:
    addi a5, a0, -4
    j stock_keyboard_press_continue
.size stock_keyboard_press_original, .-stock_keyboard_press_original
.balign 4
.globl stock_keyboard_release_original
.type stock_keyboard_release_original,@function
stock_keyboard_release_original:
    jal t0, stock_save3
    j stock_keyboard_release_continue
.size stock_keyboard_release_original, .-stock_keyboard_release_original
.balign 4
.globl stock_advanced_key_original
.type stock_advanced_key_original,@function
stock_advanced_key_original:
    jal t0, stock_save3
    j stock_advanced_key_continue
.size stock_advanced_key_original, .-stock_advanced_key_original

/* These injection sites are inside a native function. Preserve caller
 * registers unless the linked verifier proves they are dead at the native
 * continuation. The factory function keeps its caller's RA in its own frame. */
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
.balign 4
.globl board_key_context_active_trampoline
.type board_key_context_active_trampoline,@function
board_key_context_active_trampoline:
    /* Native 0x800266C0 already took the active edge. Replay the
     * displaced address calculation after establishing this key's owner. */
    save_callers
    mv a0,s0
    jal ra,board_key_context
    restore_callers
    mul a5,s2,a4
    ret
.size board_key_context_active_trampoline, .-board_key_context_active_trampoline
.balign 4
.globl board_timed_context_active_trampoline
.type board_timed_context_active_trampoline,@function
board_timed_context_active_trampoline:
    /* Native 0x80026740 admitted type 3. The timed cursor s11
     * identifies the record independently of the ordinary pass. */
    save_callers
    mv a0,s11
    jal ra,board_key_context
    restore_callers
    lbu a0,0x3c(s11)
    ret
.size board_timed_context_active_trampoline, .-board_timed_context_active_trampoline
.balign 4
.globl board_key_action_trampoline
.type board_key_action_trampoline,@function
board_key_action_trampoline:
    /* At 0x800267F8, a5 is overwritten immediately. The pinned native
     * continuation audit proves that a0, a2, t0 and t1 are also dead here.
     * a3 carries transparent-layer search state and a4 carries the layer
     * at entry. Preserve the other scratch and argument registers. */
    addi sp,sp,-48
    sw ra,0(sp)
    sw t2,4(sp)
    sw t3,8(sp)
    sw t4,12(sp)
    sw t5,16(sp)
    sw t6,20(sp)
    sw a1,24(sp)
    sw a3,28(sp)
    sw a4,32(sp)
    sw a6,36(sp)
    sw a7,40(sp)
    lhu a1,0(a5)
    mv a0,s0
    jal ra,board_key_action
    mv s3,a0
    lw ra,0(sp)
    lw t2,4(sp)
    lw t3,8(sp)
    lw t4,12(sp)
    lw t5,16(sp)
    lw t6,20(sp)
    lw a1,24(sp)
    lw a3,28(sp)
    lw a4,32(sp)
    lw a6,36(sp)
    lw a7,40(sp)
    addi sp,sp,48
    ret
.size board_key_action_trampoline, .-board_key_action_trampoline

.balign 4
.globl stock_keyboard_reset_original
.type stock_keyboard_reset_original,@function
stock_keyboard_reset_original:
    jal t0, stock_save3
    j stock_keyboard_reset_continue
.size stock_keyboard_reset_original, .-stock_keyboard_reset_original

/* A locked ordinary key can cross back to Main even when Main has an
 * advanced action at the same position. Keep the original dispatch class. */
.balign 4
.globl board_key_dispatch_trampoline
.type board_key_dispatch_trampoline,@function
board_key_dispatch_trampoline:
    bnez a4,2f
    save_callers
    jal ra,board_key_has_lock
    beqz a0,1f
    restore_callers
2:
    j stock_key_dispatch_generic
1:
    restore_callers
    ret
.size board_key_dispatch_trampoline, .-board_key_dispatch_trampoline

/* The release branch has already validated native logical event 11. */
.balign 4
.globl board_key_release_trampoline
.type board_key_release_trampoline,@function
board_key_release_trampoline:
    save_callers
    mv a0,s0
    lw a1,0x50(sp)
    jal ra,board_key_release_action
    beqz a0,1f
    restore_callers
    j stock_key_release_done
1:
    restore_callers
    addi s5,zero,0x48
    ret
.size board_key_release_trampoline, .-board_key_release_trampoline

.balign 4
.globl board_fn_release_trampoline
.type board_fn_release_trampoline,@function
board_fn_release_trampoline:
    save_callers
    jal ra,board_fn_release_cleanup
    restore_callers
    j stock_fn_release_continue
.size board_fn_release_trampoline, .-board_fn_release_trampoline

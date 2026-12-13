/* Immutable selection of managed or factory USB ownership. SPDX-License-Identifier: MIT */

.option norelax

/* t0 may still carry native state at a replaced instruction. Restore it and
 * the original stack before entering either transport. The selector is set
 * before application USB starts and these stubs never write it. Only 2
 * permits managed ownership. Factory zero-fill starts on the native path. */
.macro load_safe_selector
    addi sp, sp, -16
    sw t0, 12(sp)
    lla t0, board_power_on_safe_usb_selected
    lbu t0, 0(t0)
    xori t0, t0, 2
.endm

.macro restore_selector_tmp
    lw t0, 12(sp)
    addi sp, sp, 16
.endm

.macro entry name
    .section .text.\name,"ax",@progbits
    .balign 2
    .globl \name
    .type \name,@function
\name:
.endm

.macro transport_dispatch name, managed, native
    entry \name
    load_safe_selector
    bnez t0, 1f
    restore_selector_tmp
    j \managed
1:
    restore_selector_tmp
    j \native
    .size \name, .-\name
.endm

transport_dispatch board_dual_usb_consume, board_native_usb_consume, board_adc_report_consumer
transport_dispatch board_dual_usb_push_boot, board_native_usb_push, stock_native_usb_push
transport_dispatch board_dual_usb_push_nkro, board_native_usb_push_nkro, stock_native_usb_push
transport_dispatch board_dual_usb_capture_completion, board_native_usb_completion_capture, stock_native_usb_read_completion

/* The three factory auxiliary sites return through their own flag-clear
 * sequences. Managed publication claims the flag atomically, so return
 * straight to the scheduler epilogue in that mode. The factory scheduler
 * has already saved its caller's ra and the epilogue restores it. */
entry board_dual_usb_publish_aux
    load_safe_selector
    bnez t0, 1f
    restore_selector_tmp
    lla ra, stock_native_usb_scheduler_finish
    j board_native_usb_publish_aux
1:
    restore_selector_tmp
    j stock_native_usb_push
.size board_dual_usb_publish_aux, .-board_dual_usb_publish_aux

#ifdef AE64_QOL_CONTROLS
entry board_dual_usb_publish_mouse
    load_safe_selector
    bnez t0, 1f
    restore_selector_tmp
    lla ra, stock_native_usb_scheduler_finish
    j board_native_usb_publish_aux
1:
    restore_selector_tmp
    j board_qol_native_mouse
    .size board_dual_usb_publish_mouse, .-board_dual_usb_publish_mouse
#endif

/* These sites were NOPs in managed mode. Enter via JAL x0 so that resuming
 * that exact path leaves ra untouched. The native path recreates the
 * original JAL ra link before entering the factory ring writer. */
.macro history_dispatch name, resume
    entry \name
    load_safe_selector
    bnez t0, 1f
    restore_selector_tmp
    j \resume
1:
    restore_selector_tmp
    lla ra, \resume
    j stock_native_usb_push
    .size \name, .-\name
.endm

history_dispatch board_dual_usb_history_boot_press, stock_native_usb_history_boot_press_return
history_dispatch board_dual_usb_history_boot_release, stock_native_usb_history_boot_release_return
history_dispatch board_dual_usb_history_nkro_press, stock_native_usb_history_nkro_press_return
history_dispatch board_dual_usb_history_nkro_release, stock_native_usb_history_nkro_release_return

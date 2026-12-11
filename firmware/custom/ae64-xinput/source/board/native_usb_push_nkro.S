/* Preserve native NKRO dedup state if a managed push failed. SPDX-License-Identifier: MIT */
    .section .text.board_native_usb_push_nkro,"ax",@progbits
    .globl board_native_usb_push_nkro
    .type board_native_usb_push_nkro,@function
board_native_usb_push_nkro:
    addi sp, sp, -16
    sw ra, 12(sp)
    call board_native_usb_push
    lw ra, 12(sp)
    addi sp, sp, 16
    beqz a0, 1f
    ret
1:
    tail stock_nkro_skip_rejected_cache
    .size board_native_usb_push_nkro, .-board_native_usb_push_nkro

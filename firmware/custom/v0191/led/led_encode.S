/* XS117 013, +C856 restores the saved native frame before returning.
 * Native Main and strip LED symbol encoder. SPDX-License-Identifier: MIT */
#include "led_encode_lut.h"

.option norelax
.section .text.board_led_encode,"ax",@progbits
.balign 4
.globl board_led_encode
.type board_led_encode,@function

/* Shift to a four-byte LUT offset. At the hook a5 is already in the
 * factory wire order, including any bits outside the transmitted 24. */
.macro encode_nibble shift, offset
    srli a3, a5, \shift
    andi a3, a3, 60
    add a3, a3, a4
    lw a2, 0(a3)
    sw a2, \offset(a0)
.endm

board_led_encode:
    li a2, 23
    bne a4, a2, .Lbyte_loop
    andi a2, a0, 3
    bnez a2, .Lbyte_loop

    /* The complete store span must stay inside the encoded pixels.
     * The byte written by the native sender after each frame is excluded. */
    li a2, 0x8cb0c
    sub a3, a0, a2
    li a2, 37 * 24 + 1
    bltu a3, a2, .Lcheck_dma
    addi a3, a3, -(0x8cea0 - 0x8cb0c)
    li a2, 67 * 24 + 1
    bgeu a3, a2, .Lbyte_loop

.Lcheck_dma:
    /* Read-only HDMA CHEN. Use the original byte sequence if either
     * factory LED channel remains enabled from an earlier submission. */
    li a2, 0xf00c8000
    lw a2, 0x34(a2)
    andi a2, a2, 3
    bnez a2, .Lbyte_loop

    lla a4, led_encode_lut
    encode_nibble 18, 0
    encode_nibble 14, 4
    encode_nibble 10, 8
    encode_nibble 6, 12
    encode_nibble 2, 16
    andi a3, a5, 15
    slli a3, a3, 2
    add a3, a3, a4
    lw a2, 0(a3)
    sw a2, 20(a0)

    /* Preserve the native leaf's observable postcondition. */
    addi a0, a0, 24
    mv a4, a1
    andi a3, a5, 1
    li a2, 0xc0
    beqz a3, .Lreturn
    li a2, 0xf8
.Lreturn:
    j led_restore_native

    /* Exact native 0x8002c83a loop, with a private back-edge. */
.Lbyte_loop:
    sll a3, a6, a4
    and a3, a3, a5
    li a2, 0xc0
    beqz a3, .Lwrite_byte
    li a2, 0xf8
.Lwrite_byte:
    sb a2, 0(a0)
    addi a4, a4, -1
    addi a0, a0, 1
    bne a4, a1, .Lbyte_loop
    j led_restore_native
.size board_led_encode, .-board_led_encode

.section .rodata.led_encode_lut,"a",@progbits
.balign 4
.globl led_encode_lut
.type led_encode_lut,@object
led_encode_lut:
#define LED_ENCODE_ENTRY(n) .word LED_ENCODE_WORD(n);
    LED_ENCODE_LUT(LED_ENCODE_ENTRY)
#undef LED_ENCODE_ENTRY
.size led_encode_lut, .-led_encode_lut

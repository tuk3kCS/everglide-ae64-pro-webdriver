/* Inverse lookup for the native exceptional ADC handler. SPDX-License-Identifier: MIT */
.option norelax
.section .text.board_adc_lookup,"ax",@progbits
.balign 4
.globl board_adc_lookup
.type board_adc_lookup,@function

/* The factory prologue and first guard have run. s0/s6/s5/s4 are the
 * bank, mux position, channel and direction. The original frame owns
 * the callee-saved registers. Leave the native processing body intact. */
board_adc_lookup:
    mv s0,a0
    mv s4,a1
    mv s7,a2
    mv s6,a3
    sltiu a5, s0, 2
    beqz a5, .Lsearch
    sltiu a5, s4, 8
    beqz a5, .Lsearch
    sltiu a5, s7, 4
    beqz a5, .Lsearch

    slli a5, s0, 3
    add a5, a5, s4
    slli a5, a5, 2
    add a5, a5, s7
    lla a4, adc_sensor_to_slot
    add a4, a4, a5
    lbu a5, 0(a4)
    sltiu a2, a5, 126
    beqz a2, .Lsearch

    /* Validate the factory selector before using the runtime record. */
    slli a4, s0, 4
    or a4, a4, s4
    slli a4, a4, 8
    or a4, a4, s7
    li a3, 0x8003d5a0
    slli a2, a5, 1
    add a3, a3, a2
    lhu a2, 0(a3)
    bne a2, a4, .Lsearch

    li s5, 0x836d0
    li a4, 72
    mul s3, a5, a4
    add s3, s3, s5
    lw a4, 0(s3)
    andi a4, a4, 1
    beqz a4, .Ldisabled

    li a4, 21
    divu s1, a5, a4
    remu s2, a5, a4
    tail stock_adc_accept_sensor

.Ldisabled:
    /* The unique matching record is disabled. Match the no-hit a0
     * value left by the stock loop, and use its shared epilogue. */
    li a0, 0x5e8
    tail stock_adc_return

.Lsearch:
    /* Replay the displaced instruction and enter the stock search.
     * Invalid coordinates can include unusual native selector values. */
    lui a5, 0x8003d
    tail stock_adc_search_after_hook

.size board_adc_lookup, .-board_adc_lookup

.section .rodata.adc_sensor_to_slot,"a",@progbits
.globl adc_sensor_to_slot
.type adc_sensor_to_slot,@object
adc_sensor_to_slot:
#include "adc_sensor_table.inc"
.size adc_sensor_to_slot, .-adc_sensor_to_slot

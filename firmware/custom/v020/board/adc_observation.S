#include "adc_timing192.inc"
/* Count the native ADC helper boundaries without changing its wrapper. SPDX-License-Identifier: MIT */
.option norelax

.macro increment name, address, value
    lla \address, \name
    lw \value, 0(\address)
    addi \value, \value, 1
    sw \value, 0(\address)
.endm

.section .text.board_adc_observe_enter,"ax",@progbits
.globl board_adc_observe_enter
.type board_adc_observe_enter,@function
board_adc_observe_enter:
    /* The stock prologue uses t0 as its continuation and t1 as scratch.
     * This is the sole native caller path, through the IRQ34 wrapper. */
    increment adc_helper_invocations, t1, t0
    stamp192
    li t0, 0x12c
    tail stock_adc_helper_save
.size board_adc_observe_enter, .-board_adc_observe_enter

.section .text.board_adc_observe_publish,"ax",@progbits
.globl board_adc_observe_publish
.type board_adc_observe_publish,@function
board_adc_observe_publish:
    /* The original helper has finished all stores and discarded its
     * 16-byte local area. The IRQ wrapper owns both scratch registers. */
    fence w, w
    increment adc_filter_publications, t1, t0
    finish192
    tail stock_adc_helper_restore
.size board_adc_observe_publish, .-board_adc_observe_publish

.section .text.board_adc_observe_traversal,"ax",@progbits
.globl board_adc_observe_traversal
.type board_adc_observe_traversal,@function
board_adc_observe_traversal:
    /* a4 and a5 are redefined by the displaced and next stock instructions. */
    increment adc_scanner_traversals, a5, a4
    lhu a4, 78(sp)
    j stock_adc_traversal_continue
.size board_adc_observe_traversal, .-board_adc_observe_traversal

.section .bss.adc_observation,"aw",@nobits
.balign 4
.globl adc_helper_invocations, adc_filter_publications, adc_scanner_traversals
.type adc_helper_invocations,@object
.type adc_filter_publications,@object
.type adc_scanner_traversals,@object
adc_helper_invocations: .zero 4
adc_filter_publications: .zero 4
adc_scanner_traversals: .zero 4
.size adc_helper_invocations,4
.size adc_filter_publications,4
.size adc_scanner_traversals,4

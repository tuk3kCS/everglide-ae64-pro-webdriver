/* Version-pinned native travel fast path. SPDX-License-Identifier: MIT */
.option norelax
.section .text.scanner_math_positive_guard,"ax",@progbits
.balign 4
.globl scanner_math_positive_guard
.type scanner_math_positive_guard,@function
scanner_math_positive_guard:
    /* a0 holds the binary32 result of the unchanged native multiply.
     * Only a strictly positive finite value skips the three stock
     * classification/comparison calls. s5 and s8 match the native path.
     * The next native conversion takes s7 in a0 and defines a4 before use. */
    lui a4, 0x7f800
    bgeu a0, a4, .Loriginal
    beqz a0, .Loriginal
    mv s5, a0
    mv s8, a0
    j stock_scanner_math_positive
.Loriginal:
    /* Reproduce the displaced instruction before the exact stock fallback. */
    lui a4, 0x8003d
    j stock_scanner_math_fallback
.size scanner_math_positive_guard, .-scanner_math_positive_guard

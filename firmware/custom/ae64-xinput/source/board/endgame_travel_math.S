/* Scanner-local binary32 fast paths for the pinned RV32IMAC application.
 * SPDX-License-Identifier: MIT
 */
.option norelax

/* Exact positive integers use the factory byte-bit-length table. */
.section .text.endgame_u17_to_binary32,"ax",@progbits
.balign 4
.globl endgame_u17_to_binary32
.type endgame_u17_to_binary32,@function
endgame_u17_to_binary32:
    srli a2,a0,17
    bnez a2,.Lu32_fallback
    li a2,125
    j endgame_pack_exact
.Lu32_fallback:
    j stock_math_u32_to_binary32
.size endgame_u17_to_binary32,.-endgame_u17_to_binary32

.section .text.endgame_i16_to_binary32,"ax",@progbits
.balign 4
.globl endgame_i16_to_binary32
.type endgame_i16_to_binary32,@function
endgame_i16_to_binary32:
    srli a2,a0,16
    bnez a2,.Li32_fallback
    li a2,125
    j endgame_pack_exact
.Li32_fallback:
    j stock_math_i32_to_binary32
.size endgame_i16_to_binary32,.-endgame_i16_to_binary32

.section .text.endgame_pack_exact,"ax",@progbits
.balign 4
.globl endgame_pack_exact
.type endgame_pack_exact,@function
endgame_pack_exact:
    beqz a0,.Lpack_return
    srli a3,a0,16
    li a4,16
    bnez a3,.Lpack_lookup
    srli a3,a0,8
    li a4,8
    bnez a3,.Lpack_lookup
    mv a3,a0
    li a4,0
.Lpack_lookup:
    li a5,0x80038858
    add a5,a5,a3
    lbu a3,0(a5)
    add a3,a3,a4
    add a2,a2,a3
    li a4,24
    sub a3,a4,a3
    sll a0,a0,a3
    slli a2,a2,23
    add a0,a0,a2
.Lpack_return:
    ret
.size endgame_pack_exact,.-endgame_pack_exact

/* The normalized remainder is < a4. Shift by <=8 bits to fit RV32. */
.macro endgame_div_digit width, position
    slli a3,a3,\width
    divu a6,a3,a4
    mul a7,a6,a4
    sub a3,a3,a7
    .if \position
        slli a6,a6,\position
    .endif
    or a5,a5,a6
.endm

.section .text.endgame_binary32_divide,"ax",@progbits
.balign 4
.globl endgame_binary32_divide
.type endgame_binary32_divide,@function
endgame_binary32_divide:
    srli a2,a0,23
    srli a3,a1,23
    addi a4,a2,-1
    addi a5,a3,-1
    li a6,254
    bgeu a4,a6,.Ldivide_fallback
    bgeu a5,a6,.Ldivide_fallback
    sub a2,a2,a3

    lui a6,0x800
    slli a3,a0,9
    srli a3,a3,9
    or a3,a3,a6
    slli a4,a1,9
    srli a4,a4,9
    or a4,a4,a6

    sltu a5,a3,a4
    sub a2,a2,a5
    addi a2,a2,126
    li a7,253
    bgeu a2,a7,.Ldivide_fallback
    sll a3,a3,a5
    sub a3,a3,a4

    mv a5,a6                     /* Leading 1, followed by 8+8+7 bits. */
    endgame_div_digit 8,15
    endgame_div_digit 8,7
    endgame_div_digit 7,0

    slli a3,a3,1
    sltu a6,a4,a3
    bne a3,a4,.Ldivide_pack
    andi a6,a5,1
.Ldivide_pack:
    slli a2,a2,23
    add a5,a5,a6
    add a0,a2,a5
    ret
.Ldivide_fallback:
    j stock_math_binary32_divide
.size endgame_binary32_divide,.-endgame_binary32_divide

/* One minus a Hall-path root in [2^-8, 1]. The high half uses Sterbenz
 * subtraction on a common 2^-24 grid. In the low half round the aligned
 * subtrahend to the nearest grid point, then subtract it from an even base.
 */
.section .text.endgame_one_minus,"ax",@progbits
.balign 4
.globl endgame_one_minus
.type endgame_one_minus,@function
endgame_one_minus:
    lui a2,0x3f800
    bne a0,a2,.Lsubtract_fallback
    beqz a1,.Lsubtract_return
    lui a3,0x3b800
    bltu a1,a3,.Lsubtract_fallback
    bltu a2,a1,.Lsubtract_fallback
    beq a1,a2,.Lsubtract_zero

    srli a3,a1,23
    li a4,126
    sub a4,a4,a3
    slli a5,a1,9
    srli a5,a5,9
    lui a6,0x800
    or a5,a5,a6
    bnez a4,.Lsubtract_round
    lui a6,0x1000
    sub a0,a6,a5
    li a2,101
    j endgame_pack_exact
.Lsubtract_round:
    srl a6,a5,a4                 /* Integer part in output fraction units. */
    neg a4,a4
    sll a5,a5,a4                 /* Remainder left-aligned for half ULP. */
    lui a4,0x80000
    sltu a3,a4,a5
    bne a4,a5,.Lsubtract_pack
    andi a3,a6,1
.Lsubtract_pack:
    add a6,a6,a3
    sub a0,a2,a6
.Lsubtract_return:
    ret
.Lsubtract_zero:
    li a0,0
    ret
.Lsubtract_fallback:
    j stock_math_binary32_subtract
.size endgame_one_minus,.-endgame_one_minus

/* For a positive normal result, round the exact 48-bit significand
 * product. MULHU carries the upper sixteen useful bits.
 */
.section .text.endgame_binary32_multiply,"ax",@progbits
.balign 4
.globl endgame_binary32_multiply
.type endgame_binary32_multiply,@function
endgame_binary32_multiply:
    srli a2,a0,23
    srli a3,a1,23
    addi a4,a2,-1
    addi a5,a3,-1
    li a6,254
    bgeu a4,a6,.Lmultiply_fallback
    bgeu a5,a6,.Lmultiply_fallback
    add a2,a2,a3
    addi a2,a2,-128

    lui a6,0x800
    slli a3,a0,9
    srli a3,a3,9
    or a3,a3,a6
    slli a4,a1,9
    srli a4,a4,9
    or a4,a4,a6
    mulhu a5,a3,a4
    mul a3,a3,a4
    srli a4,a5,15
    add a2,a2,a4
    li a6,253
    bgeu a2,a6,.Lmultiply_fallback

    addi a4,a4,23
    neg a6,a4
    sll a5,a5,a6
    srl a7,a3,a4
    or a5,a5,a7
    sll a3,a3,a6                 /* Left-aligned remainder. */
    lui a4,0x80000
    sltu a6,a4,a3
    bne a3,a4,.Lmultiply_pack
    andi a6,a5,1
.Lmultiply_pack:
    slli a2,a2,23
    add a5,a5,a6
    add a0,a2,a5
    ret
.Lmultiply_fallback:
    j stock_math_binary32_multiply
.size endgame_binary32_multiply,.-endgame_binary32_multiply

/* Exact rounded sqrt for the native positive Hall quotient [2^-16, 1].
 * N = M << (7 + parity) is in [2^30, 2^32). The required 48-bit
 * radicand is N << 16. After two Newton steps the high root h is
 * floor(sqrt(N)) or one larger. Correct, then solve the low eight
 * bits using the exact residual and one bounded quotient correction.
 */
.section .text.endgame_binary32_sqrt,"ax",@progbits
.balign 4
.globl endgame_binary32_sqrt
.type endgame_binary32_sqrt,@function
endgame_binary32_sqrt:
    lui a2,0x37800
    lui a3,0x3f800
    bltu a0,a2,.Lsqrt_fallback
    bltu a3,a0,.Lsqrt_fallback

    srli a1,a0,23
    addi a1,a1,-127
    andi a2,a1,1
    srai a1,a1,1
    addi a2,a2,7
    slli a4,a0,9
    srli a4,a4,9
    lui a3,0x800
    or a4,a4,a3
    sll a4,a4,a2
    srli a3,a4,28
    addi a3,a3,-4
    slli a3,a3,1
    lla a2,.Lsqrt_seeds
    add a2,a2,a3
    lhu a3,0(a2)
    .rept 2
        divu a5,a4,a3
        add a3,a3,a5
        srli a3,a3,1
    .endr
    mul a5,a3,a3
    bgeu a4,a5,.Lsqrt_high_ready
    addi a3,a3,-1
    mul a5,a3,a3
.Lsqrt_high_ready:
    sub a4,a4,a5
    slli a4,a4,8
    slli a2,a3,1
    divu a6,a4,a2
    mul a7,a6,a2
    sub a7,a4,a7
    slli a7,a7,8
    mul a5,a6,a6
    sub a4,a7,a5
    bgeu a7,a5,.Lsqrt_low_ready
    slli a2,a2,8
    slli a7,a6,1
    add a2,a2,a7
    addi a2,a2,-1
    add a4,a4,a2
    addi a6,a6,-1
.Lsqrt_low_ready:
    slli a3,a3,8
    add a3,a3,a6
    sltu a4,a3,a4
    add a3,a3,a4
    addi a1,a1,126
    slli a1,a1,23
    add a0,a1,a3
    ret
.Lsqrt_fallback:
    j stock_math_binary32_sqrt
.size endgame_binary32_sqrt,.-endgame_binary32_sqrt

.section .rodata.endgame_sqrt_seeds,"a",@progbits
.balign 2
.Lsqrt_seeds:
    .half 36635,40132,43347,46340,49151,51810,54339,56755,59073,61303,63454,65535

/* At the original u32-to-binary32 JAL the native positive result is
 * in s5 and the travel limit is in a0/s7. Retain the stock comparison
 * continuation if either input is outside the established domain.
 */
.section .text.endgame_travel_clamp,"ax",@progbits
.balign 4
.globl endgame_travel_clamp
.type endgame_travel_clamp,@function
endgame_travel_clamp:
    srli a1,s5,23
    li a2,255
    bgeu a1,a2,.Lclamp_fallback
    srli a2,a0,16
    bnez a2,.Lclamp_fallback
    addi a1,a1,-127
    bltz a1,.Lclamp_zero
    li a2,16
    bgeu a1,a2,.Lclamp_limit
    slli a3,s5,9
    srli a3,a3,9
    lui a2,0x800
    or a3,a3,a2
    li a2,23
    sub a1,a2,a1
    srl a3,a3,a1
    bgeu a3,a0,.Lclamp_limit
    mv s5,a3
    j stock_math_travel_cutoff
.Lclamp_limit:
    mv s5,a0
    j stock_math_travel_cutoff
.Lclamp_zero:
    li s5,0
    j stock_math_travel_cutoff
.Lclamp_fallback:
    j stock_math_u32_to_binary32
.size endgame_travel_clamp,.-endgame_travel_clamp

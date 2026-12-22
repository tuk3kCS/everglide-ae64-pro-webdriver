/* Pinned factory ADC helper windows copied into instruction RAM at startup.
 * This code is position independent within each replaced window. The unchanged
 * helper supplies s6/s3/s4 = accumulator/raw/filtered bases, respectively.
 * SPDX-License-Identifier: MIT */
.option norelax
.option rvc

.section .ae64_adc_filter_only,"ax",@progbits
.Lfilter_only_start:
    c.mv a0, s6
    c.mv a1, s3
    c.mv a2, s4
    addi t0, a0, 64 * 4
    lui s1, 0x10
    addi s1, s1, -1
.Lfilter_only_loop:
    c.lw s0, 0(a0)
    c.lw a4, 0(a1)
    srli a5, s0, 2
    and a4, a4, s1
    c.add a4, s0
    c.sub a4, a5
    c.sw a4, 0(a0)
    c.srli a4, 2
    sh a4, 0(a2)
    c.addi a0, 4
    c.addi a1, 4
    c.addi a2, 2
    bne a0, t0, .Lfilter_only_loop
    c.j .Lfilter_only_done
    .org .Lfilter_only_start + 0x5c
    /* Factory countdown branch from payload 0x19e enters here at 0x21c. */
    c.j .Lfilter_only_start
    .org .Lfilter_only_start + 0x68
.Lfilter_only_done:
    /* a3 is the original countdown. The factory decrements and stores it. */

.section .ae64_adc_compare,"ax",@progbits
.Lcompare_start:
    lw a3, 0(s3)
    lhu a5, 0(s4)
    and a3, a3, s5
    c.sub a3, a5
    add a5, a3, s8
    c.j .Lcompare_done
    .org .Lcompare_start + 0x1e
.Lcompare_done:
    /* The native unsigned branch follows, then the callback if needed. */

.section .ae64_adc_update,"ax",@progbits
.Lupdate_start:
    lw a1, 0(s6)
    /* Retain the second word read after any exceptional native callback. */
    lw a5, 0(s3)
    srli a2, a1, 2
    and a5, a5, s5
    c.add a5, a1
    c.sub a5, a2
    sw a5, 0(s6)
    c.srli a5, 2
    sh a5, 0(s4)
    c.addi s6, 4
    c.addi s3, 4
    c.addi s4, 2
    c.addi s0, 1
    c.j .Lupdate_done
    .org .Lupdate_start + 0x32
.Lupdate_done:
    /* Native channel, mux and bank control remain at their original PCs. */

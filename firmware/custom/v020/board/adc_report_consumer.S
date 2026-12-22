/* Serialize native task and ADC report consumers. SPDX-License-Identifier: MIT */

.option norelax
.section .text.board_adc_report_consumer,"ax",@progbits
.balign 4
.globl board_adc_report_consumer
.type board_adc_report_consumer,@function
board_adc_report_consumer:
    lla t0, adc_report_consumer_busy
    csrrci t1, mstatus, 8
    lbu t2, 0(t0)
    bnez t2, .Lbusy
    li t2, 1
    sb t2, 0(t0)
    andi t1, t1, 8
    csrs mstatus, t1

    addi sp, sp, -16
    sw ra, 12(sp)
    call stock_adc_report_consumer
    lw ra, 12(sp)
    addi sp, sp, 16

    lla t0, adc_report_consumer_busy
    csrrci t1, mstatus, 8
    sb zero, 0(t0)
.Lbusy:
    /* Leave pending reports in the native queue. The next native visit
     * can consume them after the interrupted owner releases its scratch. */
    andi t1, t1, 8
    csrs mstatus, t1
    ret
.size board_adc_report_consumer, .-board_adc_report_consumer

.section .bss.adc_report_consumer_busy,"aw",@nobits
.type adc_report_consumer_busy,@object
adc_report_consumer_busy:
    .zero 1
.size adc_report_consumer_busy, .-adc_report_consumer_busy

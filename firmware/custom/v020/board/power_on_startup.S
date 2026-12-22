/* Keep the factory RGB call's incoming register and return context. */
    .section .text.board_power_on_startup,"ax",@progbits
    .globl board_power_on_startup
    .type board_power_on_startup,@function
board_power_on_startup:
    addi sp, sp, -64
    sw ra, 0(sp)
    sw t0, 4(sp)
    sw t1, 8(sp)
    sw t2, 12(sp)
    sw t3, 16(sp)
    sw t4, 20(sp)
    sw t5, 24(sp)
    sw t6, 28(sp)
    sw a0, 32(sp)
    sw a1, 36(sp)
    sw a2, 40(sp)
    sw a3, 44(sp)
    sw a4, 48(sp)
    sw a5, 52(sp)
    sw a6, 56(sp)
    sw a7, 60(sp)
    call board_power_on_detect
    lw ra, 0(sp)
    lw t0, 4(sp)
    lw t1, 8(sp)
    lw t2, 12(sp)
    lw t3, 16(sp)
    lw t4, 20(sp)
    lw t5, 24(sp)
    lw t6, 28(sp)
    lw a0, 32(sp)
    lw a1, 36(sp)
    lw a2, 40(sp)
    lw a3, 44(sp)
    lw a4, 48(sp)
    lw a5, 52(sp)
    lw a6, 56(sp)
    lw a7, 60(sp)
    addi sp, sp, 64
    j ns_init
    .size board_power_on_startup, .-board_power_on_startup

    .balign 4
    .globl board_calibration_stamp
    .type board_calibration_stamp,@function
board_calibration_stamp:
    bne a4,a5,.Lcheck_legacy_calibration
    j stock_calibration_type
.Lcheck_legacy_calibration:
    li a5,0x20260929
    bne a4,a5,.Lbad_calibration
    lw a4,24(sp)
    li a5,0x584b4331
    beq a4,a5,.Lbad_calibration
    j stock_calibration_raw
.Lbad_calibration:
    j stock_calibration_reject
    .size board_calibration_stamp,.-board_calibration_stamp

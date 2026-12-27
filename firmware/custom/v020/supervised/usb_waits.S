/* SPDX-License-Identifier: MIT
 * XS117 013 USB register waits. Tail shims use only caller scratch t0..t6, a6
 * and the native destination registers. +11c16 also borrows saved s2 and
 * replaces both original native calls. No patch adds stack or callbacks.
 * Timer, sample budget and retry budget are private to each invocation.
 */
.section .bss.usb_wait_fault,"aw",@nobits
.balign 4
.globl usb_wait_fault
.type usb_wait_fault,@object
usb_wait_fault:
    .zero 8                         /* code, endpoint mask (debugger only) */
.size usb_wait_fault,.-usb_wait_fault

.section .text.usb_wait_reset,"ax",@progbits
.balign 2
.macro begin_guard
    csrrci a6, mstatus, 8           /* no interrupt between sample and fault */
    andi a6, a6, 8
    li t0, 0xe6000000
    lw t1, 0(t0)                    /* MCHTMR low, works with MIE clear */
    li t2, 1048576                  /* independent backstop if timer freezes */
    li t3, 480000                   /* 20 x 24,000 ticks, shared across stages */
.endm
.macro continue_native pc
    csrs mstatus, a6                /* restore just the saved MIE bit */
    j \pc
.endm
/* Test AFTER reading hardware. A register clearing at deadline cannot
 * turn a timed-out operation into a success. a5/a3 keep the sampled value.
 * t5 is the fault code. A sample at fuel zero is rejected as well. */
.macro check_time fault
    li t5, \fault
    lw t4, 0(t0)
    sub t4, t4, t1
    addi t2, t2, -1
    bgeu t4, t3, .Lquarantine
    beqz t2, .Lquarantine
.endm

.globl usb_wait_reset
.type usb_wait_reset,@function
usb_wait_reset:
    begin_guard
    li t6, -1
.Lreset_prime:
    lw a5, 0x1b0(a0)
    check_time 1
    bnez a5, .Lreset_prime
    sw t6, 0x1b4(a0)              /* exactly one whole-controller FLUSH */
.Lreset_flush:
    lw a5, 0x1b4(a0)
    check_time 2
    bnez a5, .Lreset_flush
.Lreset_status:
    lw a5, 0x1b8(a0)
    check_time 3
    bnez a5, .Lreset_status
    lw a5, 0x1b0(a0)
    check_time 1
    bnez a5, .Lreset_flush
    fence iorw, iorw
    continue_native stock_reset_done
.size usb_wait_reset,.-usb_wait_reset

.globl usb_wait_close
.type usb_wait_close,@function
usb_wait_close:
    begin_guard
    li t6, 3                       /* native transport MAX_FLUSH_REQUESTS */
.Lclose_prime:
    lw a3, 0x1b0(a0)
    check_time 4
    and a3, a3, a5
    bnez a3, .Lclose_prime
    /* Write only the requested directional mask, as in managed USB.
     * Do not replay another endpoint's in-progress FLUSH command. */
    sw a5, 0x1b4(a0)
    addi t6, t6, -1
.Lclose_flush:
    lw a3, 0x1b4(a0)
    check_time 5
    and a3, a3, a5
    bnez a3, .Lclose_flush
.Lclose_status:
    lw a3, 0x1b8(a0)
    check_time 6
    and a3, a3, a5
    beqz a3, .Lclose_recheck
    bnez t6, .Lclose_prime
    j .Lclose_status
.Lclose_recheck:
    lw a3, 0x1b0(a0)
    check_time 4
    and a3, a3, a5
    bnez a3, .Lclose_flush
    fence iorw, iorw
    continue_native stock_close_done
.size usb_wait_close,.-usb_wait_close

.globl usb_wait_phy
.type usb_wait_phy,@function
usb_wait_phy:
    begin_guard
    li t6, 0
.Lphy:
    lw a5, 0x200(a0)
    check_time 7
    slli a4, a5, 20
    bgez a4, .Lphy
    continue_native stock_phy_done
.size usb_wait_phy,.-usb_wait_phy

.globl usb_wait_ready
.type usb_wait_ready,@function
usb_wait_ready:
    begin_guard
    li t6, 0
.Lready:
    lw a5, 0x224(s0)
    check_time 8
    bgez a5, .Lready
    continue_native stock_ready_done
.size usb_wait_ready,.-usb_wait_ready

.globl usb_wait_command
.type usb_wait_command,@function
usb_wait_command:
    begin_guard
    li t6, 0
.Lcommand:
    lw a5, 0x140(s0)
    check_time 9
    andi a5, a5, 2
    bnez a5, .Lcommand
    continue_native stock_command_done
.size usb_wait_command,.-usb_wait_command

.globl usb_wait_setup
.type usb_wait_setup,@function
usb_wait_setup:
    begin_guard
    li t6, 1
.Lsetup:
    lw a5, 0x1ac(a4)
    check_time 10
    andi a5, a5, 1
    bnez a5, .Lsetup
    continue_native stock_setup_done
.size usb_wait_setup,.-usb_wait_setup

/* +11074..+1107e and +11862..+1186c both call the shared +1709e gate with
 * a0=0x0134050d and a1=0. Specialize the native +170de arithmetic here
 * rather than changing the early-boot clock waits of unrelated devices. */
.macro enable_usb_clock
    li a1, 0xf4001010
    lw a6, -2048(a1)
    li a0, 0x100000
    or a6, a6, a0
    sw a6, -2048(a1)
    li a4, 0xf40004d0
    li a5, 0x40000000
.endm

.globl usb_wait_early_clock
.type usb_wait_early_clock,@function
usb_wait_early_clock:
    enable_usb_clock
    /* Before MCHTMR and custom BSS can be assumed. No timer or RAM access. */
    csrrci a6, mstatus, 8
    andi a6, a6, 8
    li t2, 1048576
.Learly:
    lw a0, 0(a4)
    and a0, a0, a5
    beqz a0, .Learly_success
    addi t2, t2, -1
    bnez t2, .Learly
    li t5, 0x10e
    j usb_wait_halt
.Learly_success:
    csrs mstatus, a6
    ret
.size usb_wait_early_clock,.-usb_wait_early_clock

.globl usb_wait_clock
.type usb_wait_clock,@function
usb_wait_clock:
    enable_usb_clock
    begin_guard
    li t6, 0
.Lclock:
    lw a0, 0(a4)
    check_time 12
    and a0, a0, a5
    bnez a0, .Lclock
    csrs mstatus, a6
    ret
.size usb_wait_clock,.-usb_wait_clock

/* +11c02 saved ra,s0,s1,s2 through +4c0e. s0 points at {usb,dqh},
 * s1 holds the requested interrupt mask, s2 is dead until +4c32.
 * Reorder the existing calls. A hot reinit at +e39a can still own DMA.
 * Keep MIE masked through the old reset, the fence and the original fill.
 * Only +11c20 onward may republish the queue head pointer and RUN. */
.globl usb_wait_init
.type usb_wait_init,@function
usb_wait_init:
    csrrci s2, mstatus, 8
    andi s2, s2, 8
    lw a0, 0(s0)
    jal ra, stock_controller_init
    lw a0, 0(s0)
    begin_guard
    li t6, -1
.Linit_idle:
    lw a1, 0x140(a0)
    andi a1, a1, 3
    lw a2, 0x1b0(a0)
    or a1, a1, a2
    lw a2, 0x1b4(a0)
    or a1, a1, a2
    lw a2, 0x1b8(a0)
    or a1, a1, a2
    check_time 13
    bnez a1, .Linit_idle
    fence iorw, iorw
    lw a0, 4(s0)
    li a2, 0x2800
    jal ra, stock_descriptor_fill   /* a1 already zero by the idle test */
    fence iorw, iorw
    csrs mstatus, s2
    j stock_init_resume
.size usb_wait_init,.-usb_wait_init

.globl usb_wait_resume
.type usb_wait_resume,@function
usb_wait_resume:
    /* A native -1 here arms a hot reinit, and a second caller falls
     * through to PPOR. Do not unwind into either on a stuck FPR. */
    begin_guard
    li t6, 0
.Lresume:
    lw a5, 0x184(a4)
    check_time 11
    andi a5, a5, 64
    bnez a5, .Lresume
    continue_native stock_resume_done
.size usb_wait_resume,.-usb_wait_resume

.Lquarantine:
    /* No error ABI or defensible controller restart. Freeze the whole
     * software domain before a caller can destroy or recycle a dTD.
     * Hardware may still own the DMA buffers. Never reset or detach. */
    csrci mstatus, 8
    fence iorw, iorw
    li t0, 4
    bltu t5, t0, .Lrecord
    li t0, 6
    bgtu t5, t0, .Lrecord
    mv t6, a5
.Lrecord:
    la t0, usb_wait_fault
    ori t5, t5, 256
    sw t6, 4(t0)
    sw t5, 0(t0)
    fence iorw, iorw
.globl usb_wait_halt
.type usb_wait_halt,@function
usb_wait_halt:
    wfi
    j usb_wait_halt                /* spurious wake never resumes the caller */
.size usb_wait_halt,.-usb_wait_halt

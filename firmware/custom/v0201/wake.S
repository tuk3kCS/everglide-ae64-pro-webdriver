/* SPDX-License-Identifier: MIT
 * XS117 v0.20.1. Leaf trampolines for the pinned paired v020 images.
 * All PCs and object bounds are checked in build201.py. No new stack frame.
 * The device controller owns FPR timing. Never clear it or acknowledge a
 * pending status change by copying back PORTSC W1C bits.
 */
.option norelax
.section .text.wake,"ax",@progbits
.equ W,        0x8c23c
.equ USB,      0xf300c000
.equ TICK,     0x8de40
.equ GRANT,    0       /* host SET_FEATURE since last reset */
.equ SLEEP,    1       /* suspend event, not software idle */
.equ DOWN,     2       /* latest native movement sample */
.equ TAKEN,    3       /* require a release before another attempt */
.equ TICKET,   4       /* valid across the native cleanup calls */
.equ COOLDOWN, 5
.equ SESSION,  6       /* 0 detached, 1 bus reset, 2 configured */
.equ START,    8
.equ LAST,    12
.equ SUSPENDS,16
.equ ATTEMPTS,20
.equ SIGNALS, 24
.equ DENIED,  28
.equ BUSY,    32
.equ INVALID, 36
.equ RESUMES, 40
.equ RESETS,  44
.equ RETRIES, 48
.equ DROPPED, 52
.equ SIZE,    56
.global wake_bytes
.set wake_bytes,SIZE
.macro lock
    csrrci t6,mstatus,8
    andi t6,t6,8
    fence iorw,iorw
.endm
.macro unlock
    fence iorw,iorw
    csrs mstatus,t6
.endm
.macro inc field
    lw t5,\field(t0)
    addi t5,t5,1
    sw t5,\field(t0)
.endm

/* No reliance on a BSS loader. Clear only private RAM. */
.global wake_init
wake_init:
    lock
    li t0,W
    .set i,0
    .rept SIZE/4
      sw zero,i(t0)
      .set i,i+4
    .endr
    unlock
    addi sp,sp,-64
    sw ra,60(sp)
    j after_init

/* Mirror lifecycle before forwarding every event with original arguments.
 * Events 9/10 are the actual remote-wakeup SET/CLEAR_FEATURE callbacks.
 * Do not infer permission from a possibly stale bit in native RAM. */
.global wake_event
wake_event:
    bnez a0,.Lforward
    lock
    li t0,W
    li t1,9
    beq a1,t1,.Lallow
    li t1,10
    beq a1,t1,.Ldeny
    li t1,5
    beq a1,t1,.Lsuspend
    li t1,6
    beq a1,t1,.Lresume
    li t1,7
    beq a1,t1,.Lconfigured
    li t1,1
    beq a1,t1,.Lreset
    li t1,4
    beq a1,t1,.Lreset
    li t1,12
    bne a1,t1,.Levent_done
.Lreset:
    addi t1,a1,-1
    seqz t1,t1
    sb t1,SESSION(t0)
    inc RESETS
    sb zero,GRANT(t0)
    j .Lend
.Lconfigured:
    li t1,2
    sb t1,SESSION(t0)
    j .Lend
.Lresume:
    inc RESUMES
.Lend:
    sb zero,SLEEP(t0)
    sb zero,TICKET(t0)
    j .Levent_done
.Lallow:
    lbu t1,SESSION(t0)
    li t2,2
    bne t1,t2,.Ldeny
    li t1,0x91a1c
    lbu t2,0(t1)
    addi t2,t2,-1
    bnez t2,.Ldeny
    li t1,1
    sb t1,GRANT(t0)
    j .Levent_done
.Ldeny:
    sb zero,GRANT(t0)
    sb zero,TICKET(t0)
    j .Levent_done
.Lsuspend:
    lbu t1,SLEEP(t0)
    bnez t1,.Levent_done
    inc SUSPENDS
    li t1,TICK
    lw t1,0(t1)
    sw t1,START(t0)
    sh zero,TICKET(t0)
    sh zero,DOWN(t0)
    li t1,1
    sb t1,SLEEP(t0)
.Levent_done:
    unlock
.Lforward:
    addi sp,sp,-32
    sw ra,28(sp)
    j after_event

/* At +2452c t2 is the result of the factory 126-slot probe. Leave
 * t2 and ra intact and reconstruct the displaced lamp address pair. */
.global wake_sample
wake_sample:
    li t0,W
    sb t2,DOWN(t0)
    bnez t2,1f
    sb zero,TAKEN(t0)
1:  li t0,0x8b80c
    j after_sample

/* Native +e438 consumed the activity bit. Preserve a4/a5 for +e44a.
 * A stale bit alone (e.g. during the startup guard) cannot send a signal. */
.global wake_begin
wake_begin:
    lock
    li t0,W
    lbu t1,SLEEP(t0)
    beqz t1,.Lskip
    lhu t1,DOWN(t0)
    li t2,1
    bne t1,t2,.Lskip
    li t3,TICK
    lw t3,0(t3)
    lw t4,START(t0)
    sub t4,t3,t4
    li t1,6
    bltu t4,t1,.Lskip
    sb t2,TAKEN(t0)
    lbu t1,COOLDOWN(t0)
    beqz t1,1f
    lw t4,LAST(t0)
    sub t4,t3,t4
    li t1,250
    bltu t4,t1,.Lskip
    inc RETRIES
1:  inc ATTEMPTS
    sb t2,COOLDOWN(t0)
    sw t3,LAST(t0)
    lbu t1,GRANT(t0)
    beqz t1,.Ldenied
    sb t2,TICKET(t0)
    unlock
    lui a3,0x8e
    j after_begin

/* Replace only the foreground key-wake call. Never return into +e46a
 * (1 s hot init / 5 s forced online). In particular do NOT change the
 * separate +159a6 PPOR caller, shared wait routines, or ownership fences. */
.global wake_issue
wake_issue:
    lock
    li t0,W
    lbu t1,TICKET(t0)
    sb zero,TICKET(t0)
    beqz t1,.Linvalid
    lhu t1,GRANT(t0)
    li t2,257
    bne t1,t2,.Ldenied
    lbu t1,SESSION(t0)
    li t2,2
    bne t1,t2,.Linvalid
    li t1,0x91a1d
    lbu t2,-1(t1)                /* current configuration */
    addi t2,t2,-1
    bnez t2,.Linvalid
    lbu t2,0(t1)
    beqz t2,.Linvalid
    lbu t2,2(t1)
    beqz t2,.Ldenied
    lbu t2,3(t1)
    beqz t2,.Ldenied
    lbu t2,4(t1)
    beqz t2,.Linvalid
    li t1,0x8058c
    lbu t1,0(t1)
    li t2,4
    bne t1,t2,.Linvalid
    li t1,0x8b604
    lhu t2,0(t1)
    li t3,257
    bne t2,t3,.Linvalid
    lbu t2,-239(t1)             /* usb_phase */
    bnez t2,.Linvalid
    lbu t2,-159(t1)             /* usb_reset_pending */
    bnez t2,.Linvalid
    li t2,USB
    lw t3,-268(t1)              /* usb_base */
    bne t3,t2,.Linvalid
    li t1,0x881f4
    lw t1,0(t1)
    li t3,0x8e800
    bne t1,t3,.Linvalid
    lw t1,0(t1)
    bne t1,t2,.Linvalid
    lw t3,0x140(t2)
    andi t3,t3,3
    li t4,1
    bne t3,t4,.Linvalid
    lw t3,0x144(t2)
    andi t3,t3,0x144
    bnez t3,.Linvalid
    lw t3,0x184(t2)
    andi t4,t3,64
    bnez t4,.Lbusy
    andi t4,t3,0x181
    li t1,0x81
    bne t4,t1,.Linvalid
    andi t3,t3,-43              /* ~(CSC | PEC | OCC) */
    ori t3,t3,64
    sw t3,0x184(t2)
    inc SIGNALS
    j .Lskip
.Ldenied:
    inc DENIED
    j .Lskip
.Lbusy:
    inc BUSY
    j .Lskip
.Linvalid:
    inc INVALID
.Lskip:
    unlock
    j native_tail

/* Ignore apparent resume IRQs while the port still indicates suspend,
 * forced signalling, disconnect or reset. Retain the factory suspend latch.
 * Interrupt processing continues at the factory completion handler. */
.global wake_port
wake_port:
    bnez s0,1f
    lbu a5,4(s3)
    beqz a5,1f                   /* ordinary connect, no resume latch */
    li t0,W
    lbu a5,SLEEP(t0)
    beqz a5,.Ldrop
    li t1,0x91a1c
    lbu a5,1(t1)
    beqz a5,.Ldrop
    lbu a5,5(t1)
    beqz a5,.Ldrop
    lbu t2,SESSION(t0)
    beqz t2,.Ldrop
    lbu a5,0(t1)
    addi a5,a5,1
    bne a5,t2,.Ldrop
    li a5,USB
    lw a5,0x184(a5)
    andi a5,a5,0x1c1
    addi a5,a5,-1
    beqz a5,1f
.Ldrop:
    inc DROPPED
    j irq_continue
1:  li a5,0x288
    j after_port

/* An addressed, unconfigured port may genuinely resume. Let event 6
 * restart the normal enumeration grace, but keep the factory state
 * offline until SET_CONFIGURATION. The native log prologue is intact. */
.global wake_online
wake_online:
    li t0,W
    lbu t0,SESSION(t0)
    li t1,1
    bne t0,t1,1f
    j native_offline
1:  lui a0,0x8003b
    j after_online

/* AGP1 42, zero operation and payload only. No buffer addresses or
 * board identity in the reply. Use the native vendor reply queue. */
.global wake_diag
wake_diag:
    li a0,0x8b604
    lbu a0,0(a0)
    beqz a0,.Lother
    li a0,0x81c74
    lhu t0,0(a0)
    li t1,0x4210
    bne t0,t1,.Lother
    lw t0,4(a0)
    li t1,0x31504741
    bne t0,t1,.Lother
    lbu t0,2(a0)
    addi t0,t0,-1
    bnez t0,.Lother
    lhu t0,8(a0)
    bnez t0,.Lother
    li a1,0x8b41a
    .set i,0
    .rept 4
      lhu t0,i(a0)
      sh t0,i(a1)
      .set i,i+2
    .endr
    li t0,44*256
    sh t0,8(a1)
    li t0,1
    sw t0,10(a1)
    li t0,W
    lock
    .set i,0
    .rept 10
      lw t1,16+i(t0)
      sw t1,14+i(a1)
      .set i,i+4
    .endr
    unlock
    sw zero,54(a1)
    sw zero,58(a1)
    sh zero,62(a1)
    mv a0,a1
    j vendor_reply
.Lother:
    lui a0,0x8b
    j after_dispatch

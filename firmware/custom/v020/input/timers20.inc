/* SPDX-License-Identifier: MIT
 * Included after input_asm.S. XS117 saves ra at +cd84 before these calls.
 * Only a bounded, strictly positive remaining interval means "not due".
 * This covers wrap, equality and arbitrarily stale deadlines after sleep.
 * +c3e8 returns 100 ms or 1000/rate. +ce00 schedules frames 10 ms apart.
 */
ENTRY timer_led_effect
    sub t0,a5,s0
    addi t0,t0,-1
    sltiu t0,t0,1000
    beqz t0,1f
    skip 28
1:  ret

ENTRY timer_led_frame
    sub t0,a5,s0
    addi t0,t0,-1
    sltiu t0,t0,10
    beqz t0,1f
    skip 18
1:  ret

/* Tail entry at +15a9e. Preserve a0, ra, sp and interrupt state. The five
 * direct callers request 4, 10 or 50 ms. Keep the stock millisecond clock
 * authoritative, with an independent MCHTMR limit and a final poll budget
 * if both clocks stop. Never restart either guard as the clocks advance.
 */
ENTRY timer_delay_guard
    lui a4,0x8e
    lw a5,-448(a4)
    li t0,0xe6000000
    lw t1,0(t0)
    li t2,50
    bgeu a0,t2,1f
    mv t2,a0
1:  addi t2,t2,1
    slli t3,t2,17
    li t4,24000
    mul t2,t2,t4
2:  lw a3,-448(a4)
    sub a3,a3,a5
    bgeu a3,a0,3f
    lw t4,0(t0)
    sub t4,t4,t1
    bgeu t4,t2,3f
    addi t3,t3,-1
    bnez t3,2b
3:  ret

/* XS117 +7d62 periodic scan flags. The native deadline advances by 5 or
 * 1000 ms only when now > deadline. At most 1000 ms can remain even when
 * the native warm-up and normal cadence paths share the same word. Preserve
 * strict equality and leave flag changes and interval selection to XS117. */
.macro scan_period distance
    sub t0,a5,s0
    sltiu t0,t0,1001
    beqz t0,1f
    skip \distance
1:  ret
.endm
ENTRY timer_scan_warm
    scan_period 12
ENTRY timer_scan_second
    scan_period 14
ENTRY timer_scan_steady
    scan_period -418

/* Zero in either timestamp can mean never armed. Encode a true zero deadline
 * as 0x80000000. Only this marker is interpreted modulo 2^31; the two
 * possible epochs give the same result within each short timer window. */
ENTRY timer_override_arm
    nonzero a4
    sw a4,68(s10)
    ret
ENTRY timer_rt_arm
    nonzero a3
    sw a3,48(s10)
    ret

/* The caller has excluded zero. a3 is dead after each comparison. */
.macro scan_remaining offset
    slli a3,a3,1
    bnez a3,1f
    neg a3,s0
    slli a3,a3,1
    srli a3,a3,1
    j 2f
1:  lw a3,\offset(s10)
    sub a3,a3,s0
2:
.endm

/* Rapid Trigger uses a phase flag and a shared +48 deadline. +8740 and
 * +8956 set 15 or 40 ms, +880c sets 20 ms. Keep the phase at equality.
 * a3 is replaced on both paths and no other scratch register is touched. */
.macro rt_phase distance
    beqz a3,3f
    scan_remaining 48
    sltiu a3,a3,41
    beqz a3,3f
    skip \distance
3:  ret
.endm
ENTRY timer_rt_down
    rt_phase 306
ENTRY timer_rt_up
    rt_phase 308

/* The same +48 word can hold a historical timestamp. Applying an 800 um
 * minimum to a stale value after rollover can suppress a shallow press.
 * Only the RT window can put this field in the future. Both destinations
 * replace a4 and reload a5 before use (+8354 or +8370). */
ENTRY timer_ap_gate
    beqz a4,1f
    sub a5,a4,s0
    slli a4,a4,1
    bnez a4,2f
    slli a5,a5,1
    srli a5,a5,1
2:  addi a5,a5,-1
    sltiu a5,a5,40
    bnez a5,3f
1:  jalr zero,570(ra)  /* +834c to +8586, before the next native call */
3:  ret

/* +83fc skips this hook on the common path where +68 equals now.
 * +7fb2 and +7fc8 are the only future writers (1000 ms, phase set).
 * Zeroed, inactive records must not appear armed just before wrap. */
ENTRY timer_scan_override
    beqz a3,3f
    scan_remaining 68
    addi a3,a3,-1
    sltiu a3,a3,1000
    or a4,a4,a3
3:  ret

/* XS117 +17468 tests Fn only for the layer overlay. The original compositor
 * still services Caps/Win lock and other status indications after +174fe.
 * +17456 saved ra, +1745a called the clock, and t0 is dead. Never mask
 * the shared input flags, even momentarily, while drawing the Main effect. */
ENTRY led_fn_gate
    andi a5,a5,0x20
    beqz a5,1f
    lui t0,%hi(board_lighting_options)
    lbu t0,%lo(board_lighting_options)(t0)
    andi t0,t0,1
    bnez t0,2f
    lui t0,%hi(board_standalone_active)
    lbu t0,%lo(board_standalone_active)(t0)
    beqz t0,1f
2:  li a5,0
1:  ret

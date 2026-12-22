/* IRQ34 only. t0 and t1 are already scratch at both probes. On the exit
 * path all s registers are about to be restored by stock +4c1a..+4c3c.
 * No new IRQ stack space, nested calls, polling or interrupt masking. */
.macro stamp192
    andi t0,t0,31
    bnez t0,1f
    lui t1,0xe6000
    lw t0,0(t1)
    lla t1,adc_stamp192
    sw t0,0(t1)
1:
.endm
.macro finish192
    lla t1,adc_helper_invocations
    lw t0,0(t1)
    andi t0,t0,31
    bnez t0,3f
    lui t1,0xe6000
    lw t0,0(t1)
    lla t1,adc_stamp192
    lw s0,0(t1)
    sub t0,t0,s0
    lla t1,adc_stats192
    lw s0,0(t1)
    sw t0,4(t1)
    lw s1,8(t1)
    beqz s0,1f
    bgeu t0,s1,2f
1:  sw t0,8(t1)
2:  lw s1,12(t1)
    bgeu s1,t0,1f
    sw t0,12(t1)
1:  lw s1,16(t1)
    add s2,s1,t0
    sw s2,16(t1)
    sltu s1,s2,s1
    lw s2,20(t1)
    add s2,s1,s2
    sw s2,20(t1)
    addi s0,s0,1
    sw s0,0(t1)
3:
.endm

/* SPDX-License-Identifier: MIT
 * XS117 0.1.3.0 only. Hot paths for a stable 3-key SOCD configuration.
 * Reuse native membership and history. Edits and arbitration remain native.
 */
#include <stdint.h>
__attribute__((used,section(".rodata.scan195")))
const int8_t sensor_offsets195[126]={
#include "offsets195.inc"
};
#include "profile192.h"
typedef uint8_t u8;
typedef uint32_t u32;

#define B(a) (*(volatile u8 *)(uintptr_t)(a))
#define CFG(k) (0x85a40u + 46u*(k))
#define PRESENT(k) (B(0x836d0u + 72u*(k)) & 1)
#define OWNER(k) B(0x80670u+(k))
#define RUNTIME(k) (0x806f0u + 20u*(k))
#define BUSY B(0x8dd08u)

/* The stock driver writes three anchors (one per member). The first
 * row-major anchor wins. Other records need only validate and cover
 * the same set. Native lookup does not compare their mode/actions/delay
 * against the winner. Keep support for older single-anchor configurations. */
static int partner(unsigned k, unsigned b, unsigned d) {
    const volatile u8 *c=(const volatile u8 *)CFG(b);
    if(!c[17])return 1;
    if(c[17]!=10 || b<k || c[42]>3 || c[31]>=21 || c[33]>=21 ||
       ((c[35]|c[37]|c[39])&0xf0))return 0;
    unsigned x=c[30]*21u+c[31], y=c[32]*21u+c[33];
    return (x==k && y==d) || (x==d && y==k);
}

/* A validated cache hit must still have 3 present, disjoint members, no
 * competing advanced actions and identical 13 bytes (including extra16).
 * Fall through to the manufacturer's full row-order validator on any doubt. */
static __attribute__((noinline)) int unchanged(unsigned k) {
    const volatile u8 *r=(const volatile u8 *)RUNTIME(k);
    const volatile u8 *c=(const volatile u8 *)CFG(k);
    if(r[13]!=1 || c[17]!=10 || r[12]>3 || r[0]>=6 || r[1]>=21 ||
       r[2]>=6 || r[3]>=21 || ((r[5]|r[7]|r[9])&0xf0))return 0;
    for(unsigned i=0;i<13;++i)if(c[i+30]!=r[i])return 0;
    unsigned b=r[0]*21u+r[1], d=r[2]*21u+r[3];
    if(b>=126 || d>=126 || b==k || d==k || b==d ||
       !PRESENT(k) || !PRESENT(b) || !PRESENT(d) ||
       OWNER(k) || OWNER(b) || OWNER(d) || !partner(k,b,d) || !partner(k,d,b))return 0;
    OWNER(k)=1; OWNER(b)=1; OWNER(d)=1;
    return 1;
}

/* Called from 0x80027d6a in place of the original JAL. This preserves both
 * 0x8dd08 and the active-result ABI. WebHID set still calls 0x8002641c.
 * A claimed mirror with no active runtime was validated at its owner. */
static inline u32 input_validate(void) {
    unsigned any=0;
    BUSY=1;
    /* 31 aligned words, then two bytes. Never touch the following table. */
    #pragma clang loop unroll(full)
    for(unsigned k=0;k<124;k+=4)
        *(volatile u32 *)(uintptr_t)(0x80670u+k)=0;
    OWNER(124)=0; OWNER(125)=0;
    /* Use constant displacements for one row at a time. Read exactly
     * the same live flags, in order, including all nonphysical slots.
     * No inter-scan validity bits or assumptions about profile writers. */
    /* Two rows keep both field offsets within the signed 12-bit displacement. */
    for(unsigned row=0;row<126;row+=42) {
        #pragma clang loop unroll(full)
        for(unsigned col=0;col<42;col++) {
            unsigned k=row+col;
            if(B(RUNTIME(k)+13) || (B(CFG(k)+17)==10 && !OWNER(k))) {
                if(!unchanged(k))return UINT32_MAX;
                any=1;
            }
        }
    }
    BUSY=0;
    return any && B(0x836ccu) && !B(0x836b5u);
}

u32 input_rebuild(void) {
    u32 start=profile_clock();
    u32 result=input_validate();
    /* Hand off with BUSY still set. Keep the native fallback as a tail
     * call so its release path does not inherit the validator frame.
     * Timing samples cover stable validation only. */
    if(result==UINT32_MAX)return ((u32 (*)(void))0x8002641cu)();
    if(start!=UINT32_MAX)profile_end(4,start);
    return result;
}

/* These are interior assembly hooks, not C call targets. The host function
 * saved ra at 0x80026d9c. At each first slot, inspect exactly 21 validity
 * bytes without entering 21 loop bodies. For an empty row, return the last zero at col 20,
 * with row cursors advanced by 20 records. The original end-of-row paths
 * reload these cursors. The event hook also filters stable groups. */
#define EMPTY_ROW(column,other) \
    "bnez " column ", 2f\n" \
    ".set offset,13\n" \
    ".rept 21\n" \
    "lbu a5,offset(s6)\n" \
    "bnez a5,2f\n" \
    ".set offset,offset+20\n" \
    ".endr\n" \
    "li " column ",20\n" \
    "addi s6,s6,400\n" \
    "addi " other "," other ",400\n" \
    "ret\n" \
    "2: lbu a5,13(s6)\n"

__attribute__((naked)) void input_layer_row(void) {
    __asm__ volatile(EMPTY_ROW("s1","s0") "ret\n");
}
__attribute__((naked)) void input_event_row(void) {
    /* +6f2c consumes a5 only. The native frame owns the saved registers.
     * Keep inactive anchors on +6f30 so the native flags still get set. */
    __asm__ volatile(EMPTY_ROW("s7","s8")
        "beqz a5,3f\n"
        "lbu a4,14(s6)\n"
        "beqz a4,3f\n"
        "mv a0,s6\n"
        "mv a1,s9\n"
        "mv a2,s7\n"
        "addi sp,sp,-16\n"
        "sw ra,12(sp)\n"
        "call v20_group_event\n"
        "lw ra,12(sp)\n"
        "addi sp,sp,16\n"
        "mv a5,a0\n"
        "andi a4,a5,8\n"
        "beqz a4,3f\n"
        /* Edge. Reproduce +6f44..6f6c in the restored native frame.
         * +6fca consumes only a5 mask, a2=3 and the two triples. */
        "andi a5,a5,7\n"
        "sb s9,100(sp)\n"
        "sb s7,104(sp)\n"
        "lbu a4,0(s6)\n"
        "sb a4,101(sp)\n"
        "lbu a4,1(s6)\n"
        "sb a4,105(sp)\n"
        "lbu a4,2(s6)\n"
        "sb a4,102(sp)\n"
        "lbu a4,3(s6)\n"
        "sb a4,106(sp)\n"
        "li a2,3\n"
        "li t0,0x80026fca\n"
        "jr t0\n"
        "3: ret\n");
}

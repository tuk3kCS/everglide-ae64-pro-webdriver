/* Development-only. No writes to the timer, no sampling buffers or USB in hot paths.
 * 32-bit modular differences apply to spans shorter than one timer wrap. */
#include "profile192.h"
enum { TIMING_SCAN, TIMING_COMPOSE, TIMING_SCHEDULE, DISPATCH192, BUILDER192,
       POLICY192, MAIN192, SPLIT192, XINPUT192, INTERVAL192, STAGES192 };
struct ticks192 { uint32_t n,last,low,high; uint64_t total; };
_Static_assert(sizeof(struct ticks192)==24 && __builtin_offsetof(struct ticks192,total)==16,"IRQ stats ABI");
volatile struct ticks192 adc_stats192;
volatile uint32_t adc_stamp192;
static struct ticks192 stages192[STAGES192];
uint8_t sample192;
static uint32_t last192;
static bool started192;
static void record192(unsigned i,uint32_t elapsed) {
    struct ticks192 *s=&stages192[i];
    if(!s->n || elapsed<s->low)s->low=elapsed;
    if(elapsed>s->high)s->high=elapsed;
    s->n++;
    s->last=elapsed;
    s->total+=elapsed;
}
void profile_end(unsigned i,uint32_t start) {
    if(start!=UINT32_MAX)record192(i,timer192()-start);
}
static inline void interval192(void) {
    uint32_t now=timer192();
    if(started192)record192(INTERVAL192,now-last192);
    last192=now; started192=true;
    sample192=(state.native_scan_invocations&31u)==1u;
}
#define START_STAGE(name) const uint32_t name=profile_clock()
#define FINISH_STAGE(stage,name) do { if(name!=UINT32_MAX)profile_end(stage,name); } while(0)
static void timing_snapshot(uint8_t *p) {
    uint32_t t=timer192(), overhead=timer192()-t;
    p[0]=1; p[1]=8;
    uint32_t saved=irq_lock();
    for(unsigned i=0;i<3;i++){
        const struct ticks192 *s=&stages192[i];
        if(s->n)p[1]|=1u<<i;
        usb_put32(p+4+12*i,s->n);
        usb_put32(p+8+12*i,s->last);
        usb_put32(p+12+12*i,s->high);
    }
    irq_unlock(saved);
    usb_put32(p+40,overhead);
}
static void detail192(uint8_t *p,unsigned page) {
    uint32_t t=timer192(), overhead=timer192()-t;
    const uint32_t saved=irq_lock();
    const struct ticks192 s=page==10 ? adc_stats192 : stages192[page?page-1:INTERVAL192];
    irq_unlock(saved);
    p[0]=1;
    usb_put32(p+4,s.n);usb_put32(p+8,s.last);
    usb_put32(p+12,s.low);usb_put32(p+16,s.high);
    usb_put32(p+20,(uint32_t)s.total);usb_put32(p+24,(uint32_t)(s.total>>32));
    usb_put32(p+28,overhead);
}

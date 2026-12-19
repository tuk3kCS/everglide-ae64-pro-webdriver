/* SPDX-License-Identifier: MIT
 * Ten spatial effects rendered on a staggered 10-row field. One unit = 16.
 * Advance on north only, so both banks sample the same logical instant.
 */
#include "../../nzysl-max/geometry.h"

struct ring { u8 x,y; uint16_t age; };
static struct {
    u32 last, phase;
    u32 previous[3],pending[3];
    u8 count;
    struct ring rings[12];
} motion;

static void reset_frame(void) {
    motion.last=MS;
    motion.phase=motion.count=0;
    for(unsigned i=0;i<3;i++)motion.previous[i]=motion.pending[i]=0;
}
static void sample_keys(void) {
    for(unsigned i=0;i<68;i++) {
        u32 k=grid[i].key;
        if(!k)continue;
        u8 event=U8(0x836d0u+72*k+9);
        bool down=event && event!=11;
        u32 bit=1u<<(i&31u),j=i>>5;
        if(down) {
            if(!(motion.previous[j]&bit))motion.pending[j]|=bit;
            motion.previous[j]|=bit;
        } else motion.previous[j]&=~bit;
    }
}
static void advance_frame(void) {
    u32 now=MS,dt=now-motion.last;
    motion.last=now;
    /* Q8 phase. Clamp after a scheduling stall. Zero speed is slowest. */
    u32 delta=(dt>100?100:dt)*(8+s.tune.speed*2/5);
    motion.phase+=delta;
    if(s.tune.effect!=20)return;
    unsigned n=0;
    for(unsigned i=0;i<motion.count;i++) {
        struct ring w=motion.rings[i];
        u32 age=w.age+delta;
        if(age<42000) {w.age=(uint16_t)age;motion.rings[n++]=w;}
    }
    for(unsigned i=0;i<68;i++)if(motion.pending[i>>5]&(1u<<(i&31u))) {
        motion.pending[i>>5]&=~(1u<<(i&31u));
        if(n<12)motion.rings[n++]=(struct ring){grid[i].x,grid[i].y+4,0};
    }
    motion.count=n;
}
static inline int mag(int v) {return v<0?-v:v;}
static inline int triangle(int v) {return 64-mag((v&255)-128);}
static inline int band(int v) {return 255-2*mag((v&255)-128);}
static u32 pixel(unsigned index,const volatile u8 *p) {
    const struct point *g=grid+index;
    int x=g->x,y=g->y,t=(motion.phase>>8)&255;
    int v=255,h=x+y+t;
    switch(s.tune.effect) {
    case 0:break;
    case 3: /* row sweep */
        v=band(3*y-t);h=y*2+t;break;
    case 4: /* concentric pulses */
        v=band(g->radius*4-t);h=g->radius*2+t;break;
    case 5: /* two rotating spiral arms */
        v=band(g->angle*2+g->radius*2-t);h=g->angle+t;break;
    case 6:
        v=band(x+y*3-t);break;
    case 7: /* bowed fronts */
        v=band(3*y+(x-120)*(x-120)/72-t);h=x-y+t;break;
    case 11: /* a smooth crest, parabolic approximation of sine */
    case 12: {
        int a=triangle(2*x-t),offset=(a*(128-mag(a)))/160;
        v=255-12*mag(y-40-offset);
        if(s.tune.effect==12) {
            int other=255-12*mag(y-40+offset);
            if(other>v){v=other;h+=128;}
        }
        break;
    }
    case 15: { /* staggered falling streaks */
        int seed=(x*37+(x>>3)*91)&255;
        int tail=(2*t+seed-3*y)&255;
        v=255-2*tail;h=seed+t;break;
    }
    case 16: {
        int dx=x-120-triangle(t)*7/4,dy=y-40-triangle(2*t+64)/2;
        v=255-(dx*dx+dy*dy)/5;
        break;
    }
    case 20: /* overlapping diamond fronts emitted at key centers */
        v=0;
        for(unsigned i=0;i<motion.count;i++) {
            const struct ring *w=motion.rings+i;
            int distance=mag(x-w->x)+mag(y-w->y);
            int power=255-14*mag(distance-(w->age>>7));
            if(power>v) {v=power;h=w->x+3*w->y+(w->age>>7);}
        }
        break;
    }
    if(v<=0||!s.tune.brightness)return 0;
    u32 red,green,blue;
    if(!s.tune.effect||s.tune.paint) {
        red=p[0];green=p[1];blue=p[2];
    } else {
        /* Saturated color wheel with six linear segments. */
        int a=(h&255)*6,b=a&255;
        switch(a>>8) {
            case 0:red=255;green=b;blue=0;break;
            case 1:red=255-b;green=255;blue=0;break;
            case 2:red=0;green=255;blue=b;break;
            case 3:red=0;green=255-b;blue=255;break;
            case 4:red=b;green=0;blue=255;break;
            default:red=255;green=0;blue=255-b;break;
        }
    }
    u32 gain=(u32)v*s.tune.brightness;
    return ((green*gain+12750)/25500<<16) | ((red*gain+12750)/25500<<8) |
           ((blue*gain+12750)/25500);
}

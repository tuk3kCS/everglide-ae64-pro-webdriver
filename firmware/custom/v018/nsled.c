/* SPDX-License-Identifier: MIT
 * AE64 Pro v0.18, ported from NzySL-Max to XS117 0.1.3.0. Complete native ABI is pinned by build.py.
 * The chip-level gate timing and the upper erase boundaries need bench testing.
 */
#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>

typedef uint8_t u8;
typedef uint32_t u32;
#define U8(p) (*(volatile u8 *)(uintptr_t)(p))
#define U32(p) (*(volatile u32 *)(uintptr_t)(p))
#define ACTIVE  U8(0x836c0u)
#define FLAGS   U32(0x8de14u)
#define ONLINE  (U32(0x8de10u)&1u)
#define MS      U32(0x8de40u)
#define MT      U32(0xe6000000u)
#define MAIN    ((u8 *)0x8cea0u)
#define STRIP   ((u8 *)0x8cb0cu)
#define S_CFG   ((u8 *)0x81b68u)
#define SET     U32(0xf00d0104u)
#define CLEAR   U32(0xf00d0108u)
#define NORTH   (1u<<11)
#define SOUTH   (1u<<10)
#define RIM     (1u<<9)
#define BITS    (NORTH|SOUTH)
#define SLOT    200000u  /* nominal 24 MHz machine timer, 120 half-cycles/s */
#define BREAK   2400u    /* 100 us provisional minimum dark interval */
#define SETTLE  14400u   /* 600 us provisional minimum power-up */
#define GUARD   72000u   /* allow 3 ms after submission, plus idle checks */
#define SECTOR  4096u
#define BASE    0x800c0000u
#define MAGIC   0x314c534eu /* NSL1 */
#define SEAL    0x74694d43u
#define N       408u
#define CHUNK   51u

extern void stock_init(void), stock_task(void), stock_sleep_check(void);
extern void stock_dispatch(void), stock_info(void);
extern int stock_reply(const u8 *);
extern void stock_erase(u32,u32), stock_program(u32,u32,const void *);
extern void stock_send(u32,u8 *,u32), stock_encode(u32,u32,u8 *);
extern u32 stock_effect(u8 *,void *);

struct tuning { u8 effect,brightness,speed,paint; };
static bool allowed(struct tuning a) {
    if(a.brightness>100 || a.speed>100 || a.paint>1)return false;
    switch(a.effect) {
        case 0:case 3:case 4:case 5:case 6:case 7:case 11:case 12:case 15:case 16:case 20:return true;
        default:return false;
    }
}
struct record {
    u32 magic, serial;
    u8 profile, enabled, version, reserved;
    u8 rgb[N]; /* 68 north, then 68 south. UI order with five Space cells. */
    struct tuning tune; /* v1 ends here with its CRC and seal instead. */
    u32 crc, seal;
};
_Static_assert(sizeof(struct record)==432,"record wire size");
enum {OK, BAD, CHANGED, ORDER, CRC, FOREIGN, IO, BUSY};
enum {IDLE, BLANK, STARTING, SENT};
static struct {
    struct record upload;
    struct tuning tune;
    u8 reply[64];
    volatile u8 chunks;
    u32 staged_at;
    volatile u32 revision;
    u8 bank, phase, profile;
    bool active, initialized;
    u32 next, phase_at, sent, strip_due, poll, cached;
    volatile bool writing;
    u8 ready, live[N];
    struct record carry;
    u32 frames[2][408];
} s;

static inline void fence(void) { __asm__ volatile("fence iorw,iorw" ::: "memory"); }
static void copy(u8 *to,const volatile u8 *from,u32 n) {
    while(n--)*to++=*from++;
}
static u32 crc(const volatile void *raw,u32 n) {
    /* Reflected IEEE CRC32, two 4-bit steps per byte. */
    static const u32 step[16]={
        0x00000000u,0x1db71064u,0x3b6e20c8u,0x26d930acu,
        0x76dc4190u,0x6b6b51f4u,0x4db26158u,0x5005713cu,
        0xedb88320u,0xf00f9344u,0xd6d6a3e8u,0xcb61b38cu,
        0x9b64c2b0u,0x86d3d2d4u,0xa00ae278u,0xbdbdf21cu
    };
    const volatile u8 *p=raw;
    u32 c=~0u;
    while(n--) {
        c^=*p++;
        c=(c>>4)^step[c&15];
        c=(c>>4)^step[c&15];
    }
    return ~c;
}
static bool erased(u32 addr,u32 n) {
    for(u32 i=0;i<n;i+=4)if(U32(addr+i)!=~0u)return false;
    return true;
}
#include "storage.h"

static u32 le(const u8 *p) {
    return p[0]|((u32)p[1]<<8)|((u32)p[2]<<16)|((u32)p[3]<<24);
}
static u8 handle(const u8 *q,u8 *r) {
    u8 op=q[1],p=q[2],chunk=q[3],enabled=q[4];
    if(le(q+5)!=0x324c534eu /* NSL2 */ || op>4 || enabled>1 || (op==1||op==2?chunk>=8:chunk!=0))
        return BAD;
    if(!s.initialized)return BUSY;
    if(!op && p==255)p=ACTIVE;
    r[2]=p;
    if(p>=4||p!=ACTIVE||switching()){s.chunks=0;return CHANGED;}
    if(op==4){s.chunks=0;return OK;}
    if(op==2) {
        if(!chunk) {
            s.upload.profile=p;s.upload.enabled=enabled;s.chunks=0;
        }
        if(chunk!=s.chunks||p!=s.upload.profile||enabled!=s.upload.enabled||
           (chunk && (u32)(MS-s.staged_at)>10000u)) {
            s.chunks=0;return ORDER;
        }
        copy(s.upload.rgb+CHUNK*chunk,q+9,CHUNK);
        s.staged_at=MS;++s.chunks;
        return OK;
    }
    struct slot t=inspect(p);
    if(t.foreign&&s.active)++s.revision;
    if(op==3) {
        bool complete=s.chunks==8&&s.upload.profile==p&&s.upload.enabled==enabled&&
            (u32)(MS-s.staged_at)<=10000u;
        s.chunks=0;
        if(!complete)return ORDER;
        copy((u8 *)&s.upload.tune,q+13,4);
        if(!allowed(s.upload.tune))return BAD;
        /* CRC covers the profile, enable flag, schema, reserved byte, pixels and tuning. */
        s.upload.version=2;s.upload.reserved=0;
        if(crc(&s.upload.profile,N+8)!=le(q+9))return CRC;
        s.writing=true;
        u8 status=persist(p,t);
        ++s.revision;
        s.writing=false;
        return status;
    }
    r[4]=t.head&&t.head->version==3&&!t.foreign?t.head->enabled:0;
    if(t.head)copy(r+60,(const volatile u8 *)&t.head->serial,4);
    if(!op) {
        r[9]=t.foreign?2:t.head?1:0;
        r[14]=t.foreign&&t.head; /* Recoverable through read chunks only. */
        struct tuning a=settings(t.head);
        copy(r+10,(const u8 *)&a,4);
    }
    else if(t.head)copy(r+9,t.head->rgb+CHUNK*chunk,CHUNK);
    return OK;
}
void ns_dispatch(void) {
    const u8 *q=(const u8 *)0x81c74;
    if(*q!=0x11){stock_dispatch();return;}
    u8 *r=s.reply;
    for(unsigned i=0;i<64;i++)r[i]=0;
    copy(r,q,5);r[6]='N';r[7]='S';r[8]=2;
    r[5]=handle(q,r);
    stock_reply(r);
}
void ns_info(void) {
    stock_info();
    copy((u8 *)0x81c34+48,(const u8 *)"NSLED\003",6);
}
void ns_init(void) {
    /* The application startup zero range includes our reserved heap tail. */
    volatile u8 *ptr=(volatile u8 *)&s;
    for(u32 i=0;i<sizeof(s);i++)ptr[i]=0;
    s.profile=255;
    stock_init();
    s.initialized=true;
}

/* Replaces the fixed-order GPIO loop. Always drop unrequested outputs first.
 * During NS operation stock wake/status must not briefly turn both sides on. */
void ns_select(u32 mask) {
    u32 live=0;
    if(!s.active)live=(mask&1?SOUTH:0)|(mask&2?NORTH:0);
    if(mask&4)live|=RIM;
    CLEAR=(BITS|RIM)&~live;
    fence();
    SET=live;
}

static inline bool idle(u32 ch) {
    return !(U32(0xf00c8034u)&(1u<<ch)) &&
           !(U32(ch?0xf0078034u:0xf007c034u)&1u);
}
static inline bool due(u32 now,u32 when) {return (int32_t)(now-when)>=0;}
#include "effects.h"
/* Little-endian 4-symbol table. Encode one byte with two aligned stores.
 * Static frames are cached separately from the DMA-owned native buffer. */
static const u32 nibbles[16]={
    0xc0c0c0c0u,0xf8c0c0c0u,0xc0f8c0c0u,0xf8f8c0c0u,
    0xc0c0f8c0u,0xf8c0f8c0u,0xc0f8f8c0u,0xf8f8f8c0u,
    0xc0c0c0f8u,0xf8c0c0f8u,0xc0f8c0f8u,0xf8f8c0f8u,
    0xc0c0f8f8u,0xf8c0f8f8u,0xc0f8f8f8u,0xf8f8f8f8u
};
static void encode(void) {
    u32 *out=(u32 *)MAIN;
    if(!s.tune.effect && (s.ready&(1u<<s.bank))) {
        for(unsigned i=0;i<408;i++)out[i]=s.frames[s.bank][i];
        MAIN[1632]=0;return;
    }
    if(!s.bank)advance_frame();
    static const u8 rows[5]={14,14,13,14,13};
    unsigned start=s.bank*68u;
    for(unsigned row=0;row<5;row++) {
        unsigned n=rows[row];
        for(unsigned j=0;j<n;j++) {
            unsigned index=start+(row&1?j:n-1-j);
            u32 x=pixel(index,s.live+3*index);
            for(unsigned shift=24;shift;) {
                shift-=4;*out++=nibbles[(x>>shift)&15u];
            }
        }
        start+=n;
    }
    MAIN[1632]=0;
    if(!s.tune.effect) {
        for(unsigned i=0;i<408;i++)s.frames[s.bank][i]=((u32 *)MAIN)[i];
        s.ready|=1u<<s.bank;
    }
}
static void strip(void) {
    u32 now=MS;
    if(!due(now,s.strip_due)||!idle(1))return;
    /* Dispatch the independent perimeter effect on its stock deadline.
     * Reproduce the one-row bar's override and status precedence. */
    if(due(now,U32(0x8dd90u)))
        U32(0x8dd90u)=now+stock_effect(S_CFG,(void *)0x81910u);
    s.strip_due=now+14;
    if(!S_CFG[5]){CLEAR=RIM;return;}
    SET=RIM;
    for(unsigned i=0;i<38;i++) {
        u32 color=U32(0x8d6ccu+4*i);
        u32 override=U32(0x8d634u+4*i),status=U32(0x8d59cu+4*i);
        if((FLAGS&0x400u)&&(override>>24))color=override;
        if(status>>24)color=status;
        stock_encode(i,color,S_CFG);
    }
    STRIP[912]=0;
    fence();
    stock_send(1,STRIP,913);
}
static void off(void) {
    CLEAR=BITS;fence();s.phase=IDLE;
    s.next=MT;s.bank=0;reset_frame();
}
void ns_task(void) {
    if(!s.initialized||s.writing)return;
    u8 p=ACTIVE;
    if(s.chunks && (p!=s.upload.profile||switching()))s.chunks=0;
    if(s.profile!=p||s.cached!=s.revision) {
        if(!idle(0)||!idle(1))return;
        if(s.active&&(u32)(MT-s.sent)<GUARD)return;
        if(s.active)off();
        u32 rev=s.revision;
        struct slot t=inspect(p);
        s.ready=0;s.profile=p;s.cached=rev;
        s.tune=settings(t.head);
        s.active=t.head&&t.head->version==3&&!t.foreign&&t.head->enabled;
        if(s.active)copy(s.live,t.head->rgb,N);
        if(s.active){off();s.strip_due=MS;s.poll=MS-1;}
        else U32(0x8dd88u)=0;
    }
    if(!s.active) {stock_task();return;}
    if(s.poll!=MS) {
        s.poll=MS;stock_sleep_check();
        if(s.tune.effect==20 && ONLINE && !(FLAGS&0x100u))sample_keys();
    }
    if((FLAGS&0x100u)||!ONLINE||switching()) {
        if(s.phase!=IDLE)off();
        return;
    }
    u32 now=MT;
    if(s.phase==IDLE||s.phase==SENT) {
        if(s.phase==SENT) {
            if((u32)(now-s.sent)<GUARD||!idle(0))return;
            /* Also service the strip when the loop missed the entire idle
             * window. SPI and DMA for the strip are independent of MAIN. */
            strip();
            now=MT;
        }
        /* Re-anchor after a paused task, including a half timer wrap asleep. */
        if(s.phase==IDLE||(u32)(now-s.sent)>=2*SLOT)s.next=now;
        if(!due(now,s.next)||!idle(0))return;
        CLEAR=BITS;
        fence();
        s.phase=BLANK;s.phase_at=MT;
        /* Keep absolute phase across slight scheduling slips. Never catch up
         * a missed slot with a burst or write a DMA-owned byte. */
        if((u32)(now-s.next)>SLOT/4)s.next=now;
        s.next+=SLOT;
        encode();
        return;
    }
    if(s.phase==BLANK) {
        if((u32)(now-s.phase_at)<BREAK)return;
        SET=s.bank?SOUTH:NORTH;
        fence();
        s.phase=STARTING;s.phase_at=MT;
        return;
    }
    if((u32)(now-s.phase_at)<SETTLE || !idle(0))return;
    fence();
    stock_send(0,MAIN,1633);
    s.sent=MT;
    /* A delayed call extends this slot. Resetting the bank here would
     * permanently starve one side on a slowly running foreground loop. */
    if((u32)(s.sent-s.phase_at)>=SLOT||(int32_t)(s.next-s.sent)<(int32_t)GUARD)
        s.next=s.sent+GUARD;
    s.phase=SENT;s.bank^=1;
}

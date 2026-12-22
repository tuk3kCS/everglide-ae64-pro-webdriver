/* SPDX-License-Identifier: MIT
 * Two-page profile log. This is the only writer. Native pages and the old
 * NS stores are never destinations. Erase only a demonstrably obsolete page.
 */
#define LOG 0x800d0000u
#define TAG 0x334c534eu /* NSL3 */
#define STEP 512u
#define PAGE_MASK (~(SECTOR-1u))
#define PAGE(a) ((u32)(a)&PAGE_MASK)
_Static_assert(LOG == 0x800d0000u && SECTOR == 4096u && STEP == 512u, "LED slot ABI");
_Static_assert(LOG+2u*SECTOR == 0x800d2000u && BASE+4*0x4000u == LOG, "LED journal bounds");
_Static_assert(offsetof(struct record,seal)==428 && sizeof(struct record)==432, "palette wire format");
_Static_assert(sizeof(struct record) <= STEP && SECTOR%STEP == 0, "LED record alignment");
struct slot {
    const volatile struct record *head;
    bool foreign;
};
struct catalog {
    const volatile struct record *head[4];
    u32 latest,page,free[2],torn_serial;
};
static bool valid(const volatile struct record *r,bool legacy) {
    if(r->profile>=4 || r->enabled>1 || r->reserved || !r->serial ||
       r->serial==~0u || r->magic!=(legacy?MAGIC:TAG))return false;
    if(!erased((u32)r+sizeof(*r),STEP-sizeof(*r)))return false;
    if(legacy && r->version==1) {
        const u32 n=offsetof(struct record,tune);
        return U32((u32)r+n)==crc(r,n) && U32((u32)r+n+4)==SEAL && U32((u32)r+n+8)==~0u;
    }
    return r->version==(legacy?2:3) && allowed(r->tune) &&
           r->seal==SEAL && r->crc==crc(r,offsetof(struct record,crc));
}
static struct tuning settings(const volatile struct record *r) {
    if(r && r->version>=2)return r->tune;
    return (struct tuning){0,r?100:35,50,0};
}
static bool switching(void) {
    return (U32(STOCK_DEFERRED_FLAGS)&STOCK_PROFILE_SWITCH_PENDING)||(U32(STOCK_FLAGS)&STOCK_PROFILE_ACTION_BLOCK);
}
static bool index_log(struct catalog *c) {
    c->latest=c->page=c->torn_serial=0;
    for(unsigned i=0;i<4;i++)c->head[i]=0;
    for(unsigned p=0;p<2;p++) {
        u32 first=LOG+p*SECTOR;
        c->free[p]=first;
        for(u32 a=first;a<first+SECTOR;a+=STEP) {
            if(erased(a,STEP))continue;
            const volatile struct record *r=(const volatile struct record *)a;
            if(a!=c->free[p])return false;
            if(!valid(r,false)) {
                /* A single interrupted NSL3 append at a contiguous tail can
                 * preserve raw readback of intact heads. Never write through,
                 * activate LEDs or automatically erase an ambiguous page. */
                if(c->torn_serial || r->magic!=TAG || r->version!=3 ||
                   r->reserved || r->profile>=4 || r->enabled>1 ||
                   !r->serial || r->serial==~0u || r->seal==SEAL ||
                   !erased(a+sizeof(*r),STEP-sizeof(*r)))return false;
                c->torn_serial=r->serial;
                continue;
            }
            for(u32 b=LOG;b<a;b+=STEP)if(U32(b+4)==r->serial)return false;
            c->free[p]+=STEP;
            u8 key=r->profile;
            if(!c->head[key]||r->serial>c->head[key]->serial)c->head[key]=r;
            if(r->serial>c->latest){c->latest=r->serial;c->page=p;}
        }
    }
    return !c->torn_serial||c->torn_serial==c->latest+1;
}
static struct slot inspect(u8 profile) {
    struct catalog c;
    if(profile>=4||!index_log(&c))return (struct slot){0,true};
    if(c.torn_serial||c.head[profile])return (struct slot){c.head[profile],!!c.torn_serial};
    /* Old journals are optional, read only. Never implicitly switch power
     * on from a prior firmware's profile or block the new log on old damage. */
    const volatile struct record *best=0;
    u32 base=BASE+profile*0x4000u;
    for(u32 a=base;a<base+0x4000;a+=STEP) {
        if(erased(a,STEP))continue;
        const volatile struct record *r=(const volatile struct record *)a;
        if(!valid(r,true)||r->profile!=profile){best=0;break;}
        if(!best || r->serial>best->serial)best=r;
    }
    return (struct slot){best,false};
}
static u8 append(u8 profile,struct catalog *c,struct record *r) {
    u32 addr=c->free[c->page];
    if(addr<LOG||addr>=LOG+2*SECTOR||PAGE(addr)!=LOG+c->page*SECTOR||
       (addr&(STEP-1)) || !erased(addr,STEP))return IO;
    r->serial=++c->latest;
    r->magic=TAG;r->version=3;r->reserved=0;
    r->crc=crc(r,offsetof(struct record,crc)); r->seal=SEAL;
    if(ACTIVE!=profile||switching())return CHANGED;
    /* The first program commits us to this slot, including carry records
     * during rotation. Its profile is frozen in the CRC-covered body. A
     * switch can stop the next append but must not strand this verified
     * one with an erased seal, which would quarantine the entire log. */
    stock_program(addr,offsetof(struct record,seal),r);
    fence();
    for(u32 i=0;i<offsetof(struct record,seal);i++)
        if(U8(addr+i)!=((u8 *)r)[i])return IO;
    if(!erased(addr+offsetof(struct record,seal),STEP-offsetof(struct record,seal)))return IO;
    stock_program(addr+offsetof(struct record,seal),4,&r->seal);
    fence();
    if(!valid((const volatile struct record *)addr,false))return IO;
    c->free[c->page]+=STEP;
    return ACTIVE!=profile||switching()?CHANGED:OK;
}
/* The factory staging loop also programs from a stack block (+d962).
 * Keep this RAM copy alive through both synchronous calls and readbacks.
 * A separate frame keeps regular saves small and never aliases live RGB. */
static __attribute__((noinline)) u8 carry_record(u8 profile,struct catalog *c,
                                                const volatile struct record *head) {
    struct record carry;
    copy((u8 *)&carry,(const volatile u8 *)head,sizeof(carry));
    return append(profile,c,&carry);
}
static u8 persist(u8 profile,struct slot t) {
    struct record *r=&s.upload;
    if(profile>=4||t.foreign)return FOREIGN;
    if(ACTIVE!=profile||switching())return CHANGED;
    if(t.head && (t.head->version>=3 && t.head->enabled)==r->enabled) {
        u32 i=0;
        while(i<N && r->rgb[i]==t.head->rgb[i])++i;
        struct tuning a=settings(t.head),b=r->tune;
        if(i==N && a.effect==b.effect && a.brightness==b.brightness &&
           a.speed==b.speed && a.paint==b.paint)return OK;
    }
    struct catalog c;
    if(!index_log(&c)||c.torn_serial||c.latest>=0xfffffffau)return FOREIGN;
    if(c.free[c.page]==LOG+(c.page+1)*SECTOR) {
        u32 target=LOG+(c.page^1)*SECTOR;
        for(unsigned k=0;k<4;k++)
            if(c.head[k] && PAGE(c.head[k])==target)return FOREIGN;
        if(!erased(target,SECTOR)) {
            if(ACTIVE!=profile||switching())return CHANGED;
            stock_erase(target,SECTOR);
            fence();
            if(!erased(target,SECTOR))return IO;
        }
        c.page^=1;c.free[c.page]=target;
    }
    /* Finish an interrupted rotation too. Highest serial per profile wins.
     * Old copies stay readable while each surviving head is replicated. */
    for(unsigned k=0;k<4;k++) {
        const volatile struct record *h=c.head[k];
        if(k==profile||!h||PAGE(h)==LOG+c.page*SECTOR)continue;
        u8 status=carry_record(profile,&c,h);
        if(status)return status;
    }
    return append(profile,&c,r);
}

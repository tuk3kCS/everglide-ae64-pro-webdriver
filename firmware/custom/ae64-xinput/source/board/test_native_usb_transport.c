/* Deterministic native keyboard USB and descriptor model. SPDX-License-Identifier: MIT */
#include "native_usb_transport.h"
#include "stock_runtime_abi.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

#define USB_BASE 0xf300c000u
#define CTX 0x8d800u
#define LIST 0x158u
#define CTRL 0x1c0u
#define ARMED (1u<<23)
#define STALL (1u<<16)
#define EP(i) (1u<<(17u+(i)))
#define TD(i) (0x8eb00u+(i)*0x200u)
#define QH(i) (0x8e0c0u+(i)*0x80u)
#define BUF(i) (0x8b800u+(i)*32u)
#define IOC 0x8000u
#define COMPLETE_COUNT 3u
#define ERROR_COUNT 4u
#define TIMEOUT_COUNT 6u
#define RECOVERY_COUNT 8u

void board_native_usb_model_reset(void);
void board_native_usb_model_generation(uint32_t value);

enum response { AIR, PRIME_STALL, ARM_DMA, SYNCHRONOUS_COMPLETION };

static _Alignas(32) uint8_t ram[0x92000];
static uint32_t usb[0x200/4], now;
static unsigned faults, tests, primes[2], flushes[2];
static enum response on_prime[2];
static bool model_owned[2], reset_during_staging, reenter_during_staging;
static unsigned status_reads_before_late_completion;
static bool injected_late_completion;
static uint8_t pinned_packet[2][17], pinned_descriptor[2][32];
static uint8_t wire[2][17], length[2];

static const uint32_t rings[]={0x8d224u,0x8d21cu,0x8d214u,0x8d20cu,0x8d204u};
static const uint32_t backing[]={0x80920u,0x80898u,0x8088cu,0x80880u,0x80858u};
static const uint8_t slots[]={16,8,4,4,8}, widths[]={8,17,3,3,5};

#define CHECK(value) do { ++tests; assert(value); } while(0)

void *test_stock_ram(uintptr_t a) {
    assert(a<sizeof(ram));
    return ram+a;
}
static void set32(uintptr_t a, uint32_t control) { memcpy(ram+a,&control,4); }
static uint32_t word(uintptr_t a) { uint32_t r; memcpy(&r,ram+a,4); return r; }
static uint16_t sample(unsigned offset) {
    uint8_t p[NATIVE_USB_SNAPSHOT_BYTES];
    board_native_usb_snapshot(p);
    CHECK(p[0]==2u);
    return p[offset]|(uint16_t)p[offset+1u]<<8;
}
static uint8_t flags(void) {
    uint8_t p[NATIVE_USB_SNAPSHOT_BYTES];
    board_native_usb_snapshot(p);
    return p[1];
}
static uint16_t stat(unsigned kind, unsigned n) { return sample(10u+20u*kind+2u*n); }
static void descriptor_unchanged(unsigned kind) {
    CHECK(!memcmp(pinned_descriptor[kind],ram+TD(kind),32));
    CHECK(!memcmp(pinned_packet[kind],ram+BUF(kind),length[kind]));
}
static void immutable(unsigned kind) {
    CHECK(model_owned[kind]);
    descriptor_unchanged(kind);
}
static void descriptor_writeback(unsigned kind, uint32_t token) {
    descriptor_unchanged(kind);
    set32(TD(kind)+4u,token);
    /* Retirement need not leave Current dTD in the hardware overlay. */
    set32(QH(kind)+4u,0);
    usb[USB_PRIME/4]&=~EP(kind);
    usb[USB_ENDPOINT_STATUS/4]&=~EP(kind);
    model_owned[kind]=false;
}
static void completion_irq(unsigned kind) {
    usb[USB_COMPLETE/4]|=EP(kind);
    CHECK((board_native_usb_completion_capture(CTX)&EP(kind))==0);
    CHECK(!(usb[USB_COMPLETE/4]&EP(kind)));
}
static void complete(unsigned kind, uint32_t token) {
    descriptor_writeback(kind,token);
    completion_irq(kind);
}
uint32_t stock_tick(void) { return now; }
void board_keyboard_transport_fault(void) { ++faults; }

uint32_t board_native_usb_model_read(uint32_t offset) {
    assert(offset<sizeof(usb));
    if(offset==USB_ENDPOINT_STATUS && status_reads_before_late_completion &&
       !--status_reads_before_late_completion) {
        usb[USB_COMPLETE/4]|=EP(1);
        injected_late_completion=true;
    }
    return usb[offset/4u];
}
void board_native_usb_model_write(uint32_t offset, uint32_t value) {
    assert(offset<sizeof(usb));
    if(offset==USB_COMPLETE) {
        CHECK(!(value&~(EP(0)|EP(1))));
        usb[offset/4u]&=~value;
        return;
    }
    if(offset==USB_FLUSH) {
        CHECK(value==EP(0)||value==EP(1));
        unsigned kind=value==EP(1);
        CHECK(!(usb[USB_PRIME/4]&value));
        ++flushes[kind];
        usb[offset/4u]|=value;
        return;
    }
    CHECK(offset==USB_PRIME&&(value==EP(0)||value==EP(1)));
    const unsigned i=value==EP(1), descriptor=TD(i), address=BUF(i);
    CHECK(!model_owned[i]);
    CHECK(!(usb[USB_FLUSH/4]&value));
    CHECK(!(usb[USB_ENDPOINT_STATUS/4]&value));
    CHECK(!(usb[USB_COMPLETE/4]&value));
    ++primes[i];
    length[i]=(uint8_t)word(descriptor+28u);
    CHECK(length[i]==(i?17u:8u)||(i&&(length[i]==3u||length[i]==5u)));
    CHECK(word(descriptor)==1u&&word(QH(i)+8u)==descriptor);
    CHECK(word(descriptor+4u)==((uint32_t)length[i]<<16|0x8080u));
    CHECK(word(descriptor+8u)==address);
    for(unsigned j=1;j<=4u;++j)
        CHECK(word(descriptor+8u+4u*j)==(address&~0xfffu)+0x1000u*j);
    memcpy(wire[i],ram+address,length[i]);
    memcpy(pinned_packet[i],ram+address,length[i]);
    memcpy(pinned_descriptor[i],ram+descriptor,32);
    if(on_prime[i]==AIR)return;
    model_owned[i]=true;
    if(on_prime[i]==PRIME_STALL) {
        usb[USB_PRIME/4]|=value;
        return;
    }
    set32(QH(i)+4u,descriptor);
    usb[USB_ENDPOINT_STATUS/4]|=value;
    if(on_prime[i]==SYNCHRONOUS_COMPLETION)complete(i,0x8000u);
}
void board_native_usb_model_staged(unsigned kind) {
    if(reenter_during_staging) {
        const unsigned before=primes[kind];
        board_native_usb_consume();
        CHECK(primes[kind]==before);
        reenter_during_staging=false;
    }
    if(reset_during_staging) {
        board_native_usb_bus_event(1);
        reset_during_staging=false;
    }
}
static void fixture(void) {
    memset(ram,0,sizeof(ram)); memset(usb,0,sizeof(usb));
    memset(primes,0,sizeof(primes)); memset(flushes,0,sizeof(flushes));
    memset(model_owned,0,sizeof(model_owned)); memset(wire,0,sizeof(wire));
    now=1; faults=0; reset_during_staging=false; reenter_during_staging=false;
    status_reads_before_late_completion=0;
    injected_late_completion=false;
    on_prime[0]=ARM_DMA; on_prime[1]=ARM_DMA;
    board_native_usb_model_reset();
    for(unsigned i=0;i<5u;++i) {
        set32(rings[i],(uint32_t)slots[i]<<16|(uint32_t)widths[i]<<24);
        set32(rings[i]+4u,backing[i]);
    }
    set32(CTX,USB_BASE); set32(CTX+4u,0x8e000u);
    ram[NATIVE_USB_STATE]=3u; set32(STOCK_FLAGS,STOCK_FLAG_KEYBOARD_READY);
    set32(0x8d2c4u,1);
    ram[0x876dcu+32u]=1u; ram[0x876dcu+52u]=1u;
    usb[USB_COMMAND/4]=1u; usb[0x184/4]=1u; usb[LIST/4]=0x8e000u;
    usb[(CTRL+4u)/4]=ARMED; usb[(CTRL+8u)/4]=ARMED;
}
static bool push(unsigned ring, uint8_t value) {
    uint8_t payload[17]={0};
    payload[0]=value;
    return board_native_usb_push(rings[ring],payload);
}
static bool publish_refresh(unsigned kind, uint8_t value) {
    board_native_usb_refresh_begin(kind);
    const bool admitted=push(kind,value);
    board_native_usb_refresh_end(kind);
    return admitted;
}
static void protocol(bool boot) {
    set32(STOCK_KEYBOARD_PROTOCOL,boot?0x100u:0u);
    board_native_usb_poll_protocol();
}
static void flush_complete(unsigned kind) {
    if(model_owned[kind])immutable(kind);
    model_owned[kind]=false;
    usb[USB_ENDPOINT_STATUS/4]&=~EP(kind);
    usb[USB_FLUSH/4]&=~EP(kind);
}
static void queue_and_priority(void) {
    fixture();
    for(unsigned i=0;i<15u;++i)CHECK(push(0,(uint8_t)(i+1u)));
    CHECK(!push(0,90)); CHECK(ram[rings[0]]==15u&&ram[rings[0]+1u]==0);
    CHECK(sample(2)==15u&&sample(4)==15u&&stat(0,9)==1u&&(flags()&4u));
    for(unsigned i=0;i<15u;++i) {
        if(i==0u)reenter_during_staging=true;
        board_native_usb_consume();
        CHECK(wire[0][0]==i+1u&&ram[rings[0]+1u]==i+1u);
        board_native_usb_consume(); immutable(0);
        CHECK(primes[0]==i+1u);
        complete(0,0x8000);
    }
    CHECK(push(0,19)); CHECK(push(0,20));
    CHECK(ram[rings[0]]==1u);
    board_native_usb_consume(); CHECK(wire[0][0]==19); complete(0,0x8000);
    board_native_usb_consume(); CHECK(wire[0][0]==20); complete(0,0x8000);
    CHECK(ram[rings[0]+1u]==1u&&stat(0,3)==17u);
    CHECK(push(4,4)&&push(3,2)&&push(2,3)&&push(1,1)&&push(0,24));
    board_native_usb_consume();
    CHECK(wire[0][0]==24u&&wire[1][0]==1u);
    complete(0,0x8000);
    const uint8_t order[]={1,3,2,4};
    for(unsigned i=0;i<sizeof(order);++i) {
        CHECK(wire[1][0]==order[i]); complete(1,0x8000);
        board_native_usb_consume();
    }
    CHECK(stat(1,3)==4u && sample(6)==0u && sample(8)==4u);
    for(unsigned i=0;i<3u;++i)CHECK(push(2,3));
    CHECK(!push(2,3)); CHECK(sample(50)==1u&&stat(1,9)==1u);
}
static void early_terminal_and_reconcile(void) {
    fixture();
    protocol(true);
    board_native_usb_bus_event(7);
    board_native_usb_refresh_begin(0); CHECK(push(0,9)); board_native_usb_refresh_end(0);
    on_prime[0]=SYNCHRONOUS_COMPLETION;
    board_native_usb_consume();
    CHECK(stat(0,0)==1u&&stat(0,1)==1u&&stat(0,3)==1u);
    CHECK(!(flags()&4u)&&ram[rings[0]+1u]==1u);
    usb[USB_COMPLETE/4]|=EP(0)|(1u<<19)|1u;
    CHECK(board_native_usb_completion_capture(CTX)==((1u<<19)|1u));
    CHECK(usb[USB_COMPLETE/4]==((1u<<19)|1u)&&stat(0,5)==1u);
    CHECK(push(0,30));
    on_prime[0]=ARM_DMA;
    board_native_usb_consume();
    usb[USB_COMPLETE/4]|=EP(0);
    CHECK(board_native_usb_completion_capture(CTX)==((1u<<19)|1u));
    CHECK(stat(0,5)==1u&&stat(0,3)==1u);
    immutable(0);
    complete(0,0x18000u);
    CHECK((flags()&0x44u)==0x44u&&stat(0,4)==1u&&faults==1u);
    CHECK(ram[rings[0]+1u]==2u);
}
static void watchdog_and_late_completion(void) {
    fixture();
    now=UINT32_MAX-50u;
    on_prime[0]=PRIME_STALL;
    CHECK(push(0,31)&&push(0,32));
    board_native_usb_consume();
    CHECK(ram[rings[0]+1u]==0u&&stat(0,1)==0u);
    now=50u; board_native_usb_consume();
    now=75u; board_native_usb_consume();
    CHECK((flags()&0x51u)==0x51u&&stat(0,6)==1u&&stat(0,2)==1u&&!flushes[0]);
    immutable(0);
    usb[USB_PRIME/4]&=~EP(0);
    board_native_usb_consume();
    CHECK(flushes[0]==1u&&ram[rings[0]+1u]==0u);
    now+=40u; board_native_usb_consume();
    CHECK((flags()&1u)&&primes[0]==1u&&stat(0,8)==0u);
    flush_complete(0);
    usb[USB_ENDPOINT_STATUS/4]|=EP(0);
    for(unsigned i=0;i<3u;++i)board_native_usb_consume();
    CHECK(primes[0]==1u&&flushes[0]==2u);
    flush_complete(0);
    board_native_usb_consume();
    usb[USB_COMPLETE/4]|=EP(0);
    CHECK(board_native_usb_completion_capture(CTX)==0);
    CHECK(stat(0,5)==1u);
    board_native_usb_consume();
    on_prime[0]=ARM_DMA;
    board_native_usb_consume();
    CHECK(primes[0]==2u&&stat(0,8)==1u&&wire[0][0]==31u);
    CHECK(ram[rings[0]+1u]==1u);
    complete(0,0x8000);
    board_native_usb_consume();
    CHECK(wire[0][0]==32u); complete(0,0x8000);
}
static void late_relative_report_is_not_replayed(void) {
    fixture();
    on_prime[1]=PRIME_STALL;
    CHECK(push(4,61)&&push(4,62));
    board_native_usb_consume();
    CHECK(stat(1,1)==0u&&ram[rings[4]+1u]==0u&&wire[1][0]==61u);
    now+=101u;
    board_native_usb_consume();
    CHECK(stat(1,6)==1u&&stat(1,8)==0u&&flushes[1]==0u);
    /* Hardware fetched and retired this descriptor after the watchdog but
     * before the software issued its endpoint flush. */
    set32(QH(1)+4u,TD(1));
    complete(1,0x8000u);
    CHECK(stat(1,1)==1u&&stat(1,3)==0u&&stat(1,5)==1u&&(flags()&8u));
    CHECK(ram[rings[4]+1u]==1u);
    board_native_usb_consume();
    CHECK(flushes[1]==1u&&primes[1]==1u);
    flush_complete(1);
    board_native_usb_consume();
    on_prime[1]=ARM_DMA;
    board_native_usb_consume();
    CHECK(primes[1]==2u&&wire[1][0]==62u&&ram[rings[4]+1u]==2u);
    complete(1,0x8000u);
}
static void lifecycle_and_acceptance(void) {
    fixture();
    protocol(true);
    CHECK(push(0,41)); reset_during_staging=true;
    board_native_usb_consume();
    CHECK(primes[0]==0u&&sample(2)==0u&&stat(0,2)==1u);
    CHECK(word(TD(0))==0u);
    board_native_usb_bus_event(7);
    board_native_usb_consume();
    CHECK(!flushes[0]&&!primes[0]);
    CHECK(!push(0,41));
    CHECK(publish_refresh(0,51));
    board_native_usb_consume();
    CHECK(primes[0]==1u&&wire[0][0]==51u&&sample(2)==0u);
    complete(0,IOC);
    CHECK(!board_native_usb_keyboard_sync_pending());
    CHECK(push(0,52));
    board_native_usb_consume();
    board_native_usb_bus_event(5);
    board_native_usb_consume(); immutable(0);
    CHECK(flushes[0]==0u);
    board_native_usb_bus_event(6);
    board_native_usb_consume(); CHECK(flushes[0]==1u);
    flush_complete(0);
    board_native_usb_consume(); board_native_usb_consume();
    CHECK(stat(0,8)==1u);
    CHECK(push(0,42)); board_native_usb_pause(true); board_native_usb_consume();
    CHECK(primes[0]==2u);
    board_native_usb_pause(false);
    usb[(CTRL+4u)/4]|=STALL;
    board_native_usb_consume();
    CHECK(primes[0]==2u);
    usb[(CTRL+4u)/4]&=~STALL;
    on_prime[0]=AIR;
    board_native_usb_consume();
    CHECK(primes[0]==3u&&sample(2)==1u&&stat(0,1)==2u);
    now+=101u;
    board_native_usb_consume(); CHECK(flushes[0]==2u);
    flush_complete(0);
    board_native_usb_consume(); on_prime[0]=ARM_DMA; board_native_usb_consume();
    CHECK(primes[0]==4u&&wire[0][0]==42u&&sample(2)==0u);
    complete(0,0x8040u);
    CHECK(stat(0,4)==1u&&!board_native_usb_idle(0));
}
static void lifecycle_invalidates_in_progress_refresh(void) {
    fixture();
    protocol(true);
    board_native_usb_bus_event(7);
    board_native_usb_refresh_begin(0);
    board_native_usb_bus_event(7);
    CHECK(!push(0,81));
    board_native_usb_refresh_end(0);
    on_prime[0]=SYNCHRONOUS_COMPLETION;
    board_native_usb_consume();
    CHECK(stat(0,3)==0u&&(flags()&4u));
    CHECK(publish_refresh(0,82));
    board_native_usb_consume();
    CHECK(stat(0,3)==1u&&!(flags()&4u));
}
static bool mouse(uint8_t buttons, uint8_t x, uint8_t wheel) {
    const uint8_t data[]={4,buttons,x,0,wheel};
    return board_native_usb_push(rings[4],data);
}

static void late_mouse_across_suspend(void) {
    fixture();
    on_prime[1]=PRIME_STALL;
    CHECK(mouse(1,4,1)&&mouse(0,8,2));
    board_native_usb_consume();
    CHECK(primes[1]==1u&&stat(1,1)==0u);
    board_native_usb_bus_event(5);
    complete(1,0x8000u);
    CHECK(ram[rings[4]+1u]==0u&&sample(52)==0u);
    board_native_usb_bus_event(6);
    board_native_usb_consume();
    CHECK(flushes[1]==1u&&primes[1]==1u);
    flush_complete(1);
    board_native_usb_consume();
    on_prime[1]=ARM_DMA;
    board_native_usb_consume();
    CHECK(primes[1]==2u&&wire[1][2]==8u&&wire[1][4]==2u);
    CHECK(sample(52)==1u);
    complete(1,0x8000u);
}

static void uncertain_motion_repairs_buttons_only(void) {
    fixture();
    on_prime[1]=PRIME_STALL;
    CHECK(mouse(1,10,3));
    board_native_usb_consume();
    CHECK(!stat(1,1));
    usb[USB_PRIME/4]&=~EP(1);
    now+=101u;
    board_native_usb_consume();
    CHECK(flushes[1]==1u);
    flush_complete(1);
    set32(QH(1)+12u,0x4a8000c0u);
    board_native_usb_consume();
    CHECK(word(QH(1)+12u)==0x4a8000c0u&&primes[1]==1u);
    on_prime[1]=ARM_DMA;
    board_native_usb_consume();
    CHECK(word(QH(1)+12u)==0x4a800000u&&primes[1]==2u);
    CHECK(!memcmp(wire[1],(uint8_t[]){4,1,0,0,0},5));
    CHECK(sample(52)==1u&&stat(1,1)==1u);
    complete(1,0x8000u);
}

static void bounded_reflush_does_not_touch_other_endpoints(void) {
    fixture();
    CHECK(mouse(0,9,0));
    board_native_usb_consume();
    now+=101u;
    board_native_usb_consume();
    for(unsigned retry=1;retry<=3u;++retry) {
        CHECK(flushes[1]==retry&&primes[1]==1u&&flushes[0]==0u);
        immutable(1);
        usb[USB_FLUSH/4]&=~EP(1);
        board_native_usb_consume();
    }
    CHECK((flags()&2u)&&stat(1,8)==0u);
    immutable(1);
    flush_complete(1);
    board_native_usb_consume();
    board_native_usb_consume();
    CHECK(flushes[1]==3u&&stat(1,8)==1u&&!(flags()&2u));
}

static void attachment_epoch_does_not_inherit_motion(void) {
    fixture();
    on_prime[1]=PRIME_STALL;
    CHECK(mouse(1,13,1)&&mouse(1,14,1));
    board_native_usb_consume();
    board_native_usb_bus_event(4);
    usb[0x184/4]=0;
    CHECK(!mouse(1,15,1)&&sample(6)==0u);
    immutable(1);
    board_native_usb_bus_event(6);
    usb[0x184/4]=1;
    board_native_usb_consume();
    CHECK(primes[1]==1u&&flushes[1]==0u);
    board_native_usb_bus_event(7);
    CHECK(mouse(0,26,0));
    complete(1,0x8000u);
    CHECK(sample(6)==1u&&sample(52)==1u);
    board_native_usb_consume();
    flush_complete(1);
    board_native_usb_consume();
    on_prime[1]=ARM_DMA;
    board_native_usb_consume();
    CHECK(primes[1]==1u&&board_native_usb_idle(1));
    CHECK(publish_refresh(1,1));
    board_native_usb_consume();
    CHECK(primes[1]==2u&&length[1]==17u);
    complete(1,IOC);
    board_native_usb_consume();
    CHECK(primes[1]==3u&&wire[1][2]==26u);
    complete(1,0x8000u);
}

static void saturation_and_fairness(void) {
    fixture();
    const uint8_t system_release[]={3,0,0};
    const uint8_t system_press[]={3,1,0};
    for(unsigned i=0;i<3u;++i)CHECK(board_native_usb_push(rings[2],system_press));
    CHECK(!board_native_usb_push(rings[2],system_release));
    for(unsigned i=0;i<7u;++i)CHECK(push(1,1));
    for(unsigned i=0;i<7u;++i)CHECK(mouse(1,(uint8_t)(i+1u),0));
    CHECK(!mouse(0,65,5));
    unsigned system_frames=0, mouse_frames=0, motion=0;
    for(unsigned i=0;i<24u;++i) {
        board_native_usb_consume();
        const uint8_t id=wire[1][0];
        if(!model_owned[1])break;
        if(i<4u)CHECK(id==1u);
        if(i==4u)CHECK(id==3u);
        if(i==8u)CHECK(id==4u);
        if(id==3u) {
            ++system_frames;
            CHECK(wire[1][1]==(system_frames<4u));
        }
        if(id==4u) {
            ++mouse_frames;
            CHECK(wire[1][1]==(mouse_frames<8u)&&wire[1][4]==0u);
            motion+=wire[1][2];
        }
        complete(1,0x8000u);
    }
    CHECK(sample(6)==0u&&sample(50)==2u);
    CHECK(system_frames==4u&&mouse_frames==8u&&motion==28u);
    CHECK(!memcmp(wire[1],(uint8_t[]){4,0,0,0,0},5));

    fixture();
    CHECK(push(1,1)&&mouse(0,6,0));
    ram[rings[1]+2u]=0; /* Invalid NKRO header must not starve mouse. */
    board_native_usb_consume();
    CHECK(primes[1]==1u&&wire[1][2]==6u);
    complete(1,0x8000u);
}

enum failure_stage {
    BEFORE_ACCEPTANCE, AFTER_ACCEPTANCE, TIMEOUT_NEED_FLUSH,
    WHILE_FLUSHING, WHILE_DRAINING, AFTER_RESUME, FAILURE_STAGES
};

static void prepare_failure(enum failure_stage stage) {
    fixture();
    if(stage!=AFTER_ACCEPTANCE && stage!=AFTER_RESUME)on_prime[1]=PRIME_STALL;
    CHECK(mouse(1,9,2));
    board_native_usb_consume();
    CHECK(primes[1]==1u&&stat(1,COMPLETE_COUNT)==0u);
    if(stage>=TIMEOUT_NEED_FLUSH && stage<=WHILE_DRAINING) {
        now+=101u;
        board_native_usb_consume();
        CHECK(stat(1,TIMEOUT_COUNT)==1u);
        CHECK(flushes[1]==0u);
        if(stage>=WHILE_FLUSHING) {
            usb[USB_PRIME/4]&=~EP(1);
            board_native_usb_consume();
            CHECK(flushes[1]==1u&&(usb[USB_FLUSH/4]&EP(1)));
        }
        if(stage==WHILE_DRAINING) {
            flush_complete(1);
            board_native_usb_consume();
            CHECK(stat(1,RECOVERY_COUNT)==0u&&!(usb[USB_FLUSH/4]&EP(1)));
        }
    }
    if(stage==AFTER_RESUME) {
        board_native_usb_bus_event(5);
        board_native_usb_consume();
        CHECK(!flushes[1]);
        board_native_usb_bus_event(6);
    }
}

static void failed_completion_matrix(void) {
    const uint32_t tokens[]={IOC|0x40u,IOC|0x08u,IOC|0x20u,
                             IOC|(5u<<16),IOC|(2u<<16)};
    for(unsigned stage=0;stage<FAILURE_STAGES;++stage) {
        for(unsigned i=0;i<sizeof(tokens)/sizeof(tokens[0]);++i) {
            prepare_failure((enum failure_stage)stage);
            const unsigned accepted=stat(1,1);
            CHECK(accepted==(stage==AFTER_ACCEPTANCE||stage==AFTER_RESUME));
            complete(1,tokens[i]);
            CHECK(stat(1,ERROR_COUNT)==1u&&stat(1,COMPLETE_COUNT)==0u);
            CHECK(stat(1,1)==accepted&&sample(52)==1u&&sample(6)==0u);
            usb[USB_COMPLETE/4]|=EP(1);
            CHECK(board_native_usb_completion_capture(CTX)==0);
            CHECK(stat(1,ERROR_COUNT)==1u&&stat(1,COMPLETE_COUNT)==0u&&sample(52)==1u);

            on_prime[1]=ARM_DMA;
            for(unsigned poll=0;poll<6u&&primes[1]==1u;++poll) {
                if(usb[USB_FLUSH/4]&EP(1))flush_complete(1);
                board_native_usb_consume();
            }
            CHECK(primes[1]==2u);
            CHECK(!memcmp(wire[1],(uint8_t[]){4,1,0,0,0},5));
            CHECK(stat(1,ERROR_COUNT)==1u&&stat(1,COMPLETE_COUNT)==0u);
            complete(1,IOC);
            CHECK(stat(1,COMPLETE_COUNT)==1u);
        }
    }
}

static void premature_completion_writeback(void) {
    fixture();
    CHECK(mouse(1,5,1));
    board_native_usb_consume();
    usb[USB_COMPLETE/4]|=EP(1);
    CHECK(board_native_usb_completion_capture(CTX)==0);
    board_native_usb_consume();
    CHECK(primes[1]==1u&&stat(1,COMPLETE_COUNT)==0u&&stat(1,ERROR_COUNT)==0u);
    immutable(1);

    /* Hardware retires after the early IRQ consumed its latch. This does
     * not establish successful delivery or authorize replay of the delta. */
    descriptor_writeback(1,IOC);
    for(unsigned poll=0;poll<2u;++poll)board_native_usb_consume();
    CHECK(stat(1,COMPLETE_COUNT)==0u);
    now+=101u;
    for(unsigned poll=0;poll<7u&&primes[1]==1u;++poll) {
        if(usb[USB_FLUSH/4]&EP(1))flush_complete(1);
        board_native_usb_consume();
    }
    CHECK(primes[1]==2u&&sample(52)==1u&&stat(1,COMPLETE_COUNT)==0u);
    CHECK(!memcmp(wire[1],(uint8_t[]){4,1,0,0,0},5));
    complete(1,IOC);

    fixture();
    CHECK(mouse(1,8,1));
    board_native_usb_consume();
    usb[USB_COMPLETE/4]|=EP(1);
    CHECK(board_native_usb_completion_capture(CTX)==0);
    immutable(1);
    CHECK(stat(1,ERROR_COUNT)==0u);
    descriptor_writeback(1,IOC|0x08u);
    board_native_usb_consume();
    CHECK(stat(1,ERROR_COUNT)==1u&&stat(1,COMPLETE_COUNT)==0u);
    usb[USB_COMPLETE/4]|=EP(1);
    CHECK(board_native_usb_completion_capture(CTX)==0);
    CHECK(stat(1,ERROR_COUNT)==1u&&sample(52)==1u);
}

static void late_irq_during_final_quiet_check(void) {
    prepare_failure(WHILE_DRAINING);
    /* Interrupt delivery is deferred during the poll. Hardware can set the
     * latch between the initial sample and the final quiet check. */
    status_reads_before_late_completion=2;
    board_native_usb_consume();
    CHECK(injected_late_completion&&primes[1]==1u);
    CHECK(stat(1,RECOVERY_COUNT)==0u&&(flags()&0x20u));
    descriptor_unchanged(1);
    const uint32_t unrelated=(1u<<19)|(1u<<16)|1u;
    descriptor_writeback(1,IOC|0x20u);
    usb[USB_COMPLETE/4]|=unrelated;
    CHECK(board_native_usb_completion_capture(CTX)==unrelated);
    CHECK(usb[USB_COMPLETE/4]==unrelated&&stat(1,ERROR_COUNT)==1u);
    board_native_usb_consume();
    CHECK(primes[1]==1u&&stat(1,RECOVERY_COUNT)==0u);
    on_prime[1]=ARM_DMA;
    board_native_usb_consume();
    CHECK(primes[1]==2u&&stat(1,RECOVERY_COUNT)==1u);
    CHECK(!memcmp(wire[1],(uint8_t[]){4,1,0,0,0},5));
    CHECK(usb[USB_COMPLETE/4]==unrelated);
}

static void endpoint_close_and_reopen_during_flush(void) {
    prepare_failure(WHILE_FLUSHING);
    CHECK(push(0,53));
    usb[(CTRL+8u)/4]=0;
    board_native_usb_consume();
    CHECK(primes[0]==1u&&primes[1]==1u&&model_owned[0]&&model_owned[1]);
    immutable(1);
    flush_complete(1);
    usb[(CTRL+8u)/4]=ARMED;
    board_native_usb_consume();
    CHECK(primes[1]==1u&&stat(1,RECOVERY_COUNT)==0u);
    on_prime[1]=ARM_DMA;
    board_native_usb_consume();
    CHECK(primes[1]==2u&&stat(1,RECOVERY_COUNT)==1u);
    immutable(0);
    CHECK(!memcmp(wire[1],(uint8_t[]){4,1,0,0,0},5));
}

static void hard_boundary_discards_keyboard_history(void) {
    const uint8_t hard_events[]={1,4,7,12};
    for(unsigned i=0;i<sizeof(hard_events);++i) {
        fixture();
        const unsigned selected=i&1u;
        protocol(selected==0u);
        CHECK(push(0,61)&&push(0,62)&&push(1,63)&&push(1,64));
        board_native_usb_consume();
        CHECK(primes[0]==1u&&primes[1]==1u);
        board_native_usb_bus_event(hard_events[i]);
        CHECK(sample(2)==0u&&sample(6)==0u);
        immutable(0); immutable(1);
        board_native_usb_bus_event(7);
        board_native_usb_consume();
        CHECK(primes[0]==1u&&primes[1]==1u);
        flush_complete(0); flush_complete(1);
        for(unsigned poll=0;poll<3u;++poll)board_native_usb_consume();
        CHECK(primes[0]==1u&&primes[1]==1u);
        CHECK(!push(0,65)&&!push(1,66));
        CHECK(!publish_refresh(1u-selected,67));
        CHECK(publish_refresh(selected,68));
        board_native_usb_consume();
        CHECK(primes[selected]==2u&&primes[1u-selected]==1u);
        CHECK(wire[selected][0]==68u&&board_native_usb_keyboard_sync_pending());
        complete(selected,IOC);
        CHECK(!board_native_usb_keyboard_sync_pending());
    }
}

static void protocol_change_preserves_auxiliary_queue(void) {
    fixture();
    protocol(true);
    CHECK(push(0,31)&&push(0,32));
    board_native_usb_consume();
    CHECK(push(1,33)&&mouse(1,7,1));
    protocol(false);
    CHECK(sample(2)==0u&&sample(6)==1u&&board_native_usb_keyboard_sync_pending());
    CHECK(!board_native_usb_idle(1)&&!push(1,34));
    immutable(0);
    board_native_usb_consume();
    CHECK(flushes[0]==1u&&!flushes[1]&&primes[1]==0u);
    flush_complete(0);
    board_native_usb_consume();
    board_native_usb_consume();
    CHECK(board_native_usb_idle(1)&&primes[1]==0u);
    CHECK(publish_refresh(1,35));
    board_native_usb_consume();
    CHECK(wire[1][0]==35u&&length[1]==17u);
    complete(1,IOC);
    CHECK(!board_native_usb_keyboard_sync_pending());
    board_native_usb_consume();
    CHECK(wire[1][0]==4u&&wire[1][2]==7u&&length[1]==5u);
    complete(1,IOC);
}

static void active_owner_survives_generation_wrap(void) {
    fixture();
    protocol(true);
    board_native_usb_model_generation(UINT32_MAX);
    CHECK(push(0,43)&&push(0,44));
    board_native_usb_consume();
    board_native_usb_publish_begin();
    board_native_usb_bus_event(1);
    board_native_usb_bus_event(7);
    CHECK(!publish_refresh(0,45));
    board_native_usb_publish_end();
    CHECK(sample(2)==0u&&board_native_usb_keyboard_sync_pending());
    immutable(0);
    board_native_usb_consume();
    CHECK(flushes[0]==1u&&primes[0]==1u);
    flush_complete(0);
    board_native_usb_consume();
    board_native_usb_consume();
    CHECK(primes[0]==1u&&board_native_usb_idle(0));
    CHECK(publish_refresh(0,46));
    board_native_usb_consume();
    CHECK(primes[0]==2u&&wire[0][0]==46u);
    complete(0,IOC);
    CHECK(!board_native_usb_keyboard_sync_pending());
}

static void initial_keyboard_reconciliation_recomposes(void) {
    fixture();
    protocol(true);
    board_native_usb_bus_event(7);
    CHECK(publish_refresh(0,51));
    on_prime[0]=PRIME_STALL;
    board_native_usb_consume();
    CHECK(primes[0]==1u&&!stat(0,1));
    complete(0,IOC|0x08u);
    CHECK(stat(0,ERROR_COUNT)==1u&&sample(2)==0u);
    CHECK(board_native_usb_keyboard_sync_pending());
    board_native_usb_consume();
    CHECK(flushes[0]==1u);
    flush_complete(0);
    board_native_usb_consume();
    on_prime[0]=ARM_DMA;
    board_native_usb_consume();
    CHECK(primes[0]==1u&&board_native_usb_idle(0));
    CHECK(!push(0,51)&&publish_refresh(0,52));
    board_native_usb_consume();
    CHECK(primes[0]==2u&&wire[0][0]==52u);
    complete(0,IOC);
    CHECK(!board_native_usb_keyboard_sync_pending());

    fixture();
    protocol(true);
    board_native_usb_bus_event(7);
    CHECK(publish_refresh(0,71));
    board_native_usb_bus_event(5);
    board_native_usb_bus_event(6);
    board_native_usb_consume();
    CHECK(!primes[0]&&sample(2)==0u&&board_native_usb_keyboard_sync_pending());
    CHECK(publish_refresh(0,72));
    board_native_usb_consume();
    CHECK(primes[0]==1u&&wire[0][0]==72u);
    complete(0,IOC);
    CHECK(!board_native_usb_keyboard_sync_pending());
}

#ifdef AE64_EP2_DIAGNOSTIC
static unsigned ep2_trace_header(unsigned stages) {
    uint8_t data[NATIVE_EP2_TRACE_PAGE_BYTES]={0};
    board_native_ep2_trace_page(0,data);
    CHECK(data[0]==2 && data[1]==0 && data[2]==2 && data[3]==stages);
    return data[4] | (unsigned)data[5]<<8;
}

static uint32_t ep2_trace_word(unsigned stage,unsigned index) {
    const unsigned page=1u+stage*2u+index/10u;
    uint8_t data[NATIVE_EP2_TRACE_PAGE_BYTES]={0};
    board_native_ep2_trace_page(page,data);
    CHECK(data[1]==page && data[2]==2);
    uint32_t value;
    memcpy(&value,data+4+(index%10u)*4u,4);
    return value;
}
#endif

static void reproduced_ep2_mutations(void) {
    for(unsigned mode=0;mode<3u;++mode) {
        fixture();
        for(unsigned transfer=0;transfer<3u;++transfer) {
            CHECK(push(1,(uint8_t)(1u+transfer)));
            board_native_usb_consume();
            CHECK(primes[1]==transfer+1u && model_owned[1]);
            if(mode==0)completion_irq(1);
            descriptor_writeback(1,IOC);
            if(mode!=0) {
                if(mode==1)set32(TD(1)+8u,BUF(1)+16u);
                else set32(TD(1)+28u,0xbaba0011u);
                completion_irq(1);
                board_native_usb_consume();
                now+=100;
            } else now+=2u;
            board_native_usb_consume();
            CHECK(flushes[1]==transfer+1u);
            flush_complete(1);
            board_native_usb_consume();
            board_native_usb_consume();
            CHECK(stat(1,COMPLETE_COUNT)==0 && stat(1,ERROR_COUNT)==0 && stat(1,9)==0);
            CHECK(stat(1,5)==transfer+1u && stat(1,RECOVERY_COUNT)==transfer+1u);
            CHECK(stat(1,TIMEOUT_COUNT)==(mode==0?0:transfer+1u));
#ifdef AE64_EP2_DIAGNOSTIC
            CHECK(ep2_trace_header(31)==(mode==0?(EP2_ACTIVE|EP2_PENDING_EXPIRED):mode==1?EP2_BUFFER:EP2_LENGTH_HIGH));
            CHECK(ep2_trace_word(0,2)==BUF(1) && ep2_trace_word(0,16)==BUF(1));
            CHECK(ep2_trace_word(2,14)&EP(1));
            CHECK(ep2_trace_word(2,2)==BUF(1)+(mode==1?16u:0u));
            CHECK(ep2_trace_word(2,7)==(mode==2?0xbaba0011u:17u));
            CHECK(ep2_trace_word(3,1)==IOC && !(ep2_trace_word(3,14)&EP(1)));
#endif
        }
    }
}

static void retirement_writeback_matrix(void) {
    for(unsigned ring=0;ring<5u;++ring) {
        const unsigned kind=ring!=0, width=widths[ring], dma=BUF(kind);
        for(unsigned after_stat=0;after_stat<2u;++after_stat) {
            /* Includes every intermediate offset, the containing allocation
             * boundary, and the start of the neighboring allocation. */
            for(int delta=-32;delta<=33;++delta) {
                fixture();
                on_prime[kind]=after_stat?ARM_DMA:PRIME_STALL;
                CHECK(push(ring,0x62));
                board_native_usb_consume();
                CHECK(primes[kind]==1 && stat(kind,1)==after_stat);
                immutable(kind);
                descriptor_writeback(kind,IOC);
                set32(TD(kind)+8u,dma+delta);
                completion_irq(kind);
                const bool clean=delta==0 || delta==(int)width;
                CHECK(stat(kind,COMPLETE_COUNT)==clean && stat(kind,5)==!clean);
                CHECK(ram[rings[ring]+1u]==(clean||after_stat));
                CHECK(!memcmp(pinned_packet[kind],ram+dma,width));
                if(clean) {
                    completion_irq(kind);
                    now+=101;
                    board_native_usb_consume();
                    CHECK(primes[kind]==1 && !flushes[kind] && !stat(kind,TIMEOUT_COUNT));
                    CHECK(stat(kind,COMPLETE_COUNT)==1 && stat(kind,5)==1);
                }
            }
        }
        const uint32_t invalid_tokens[]={IOC|0x80u,IOC|0x40u,IOC|0x08u,IOC|0x20u,
                                          IOC|0x10000u,IOC|0x7fff0000u};
        for(unsigned bad=0;bad<9u;++bad) {
            fixture();
            on_prime[kind]=PRIME_STALL;
            CHECK(push(ring,0x62));
            board_native_usb_consume();
            const uint32_t token=bad<sizeof(invalid_tokens)/sizeof(invalid_tokens[0])
                ? invalid_tokens[bad] : IOC;
            descriptor_writeback(kind,token);
            set32(TD(kind)+8u,dma+width);
            if(bad==6)set32(TD(kind)+28u,width+1u);
            if(bad==7)set32(TD(kind)+28u,width|0x55aa0000u);
            if(bad==8)set32(TD(kind),TD(kind)+32u);
            completion_irq(kind);
            CHECK(!stat(kind,COMPLETE_COUNT) && stat(kind,ERROR_COUNT)==(bad>0u && bad<6u));
            CHECK(stat(kind,5)==(bad==0u || bad>=6u));
            CHECK(ram[rings[ring]+1u]==(ring>=2u && bad>0u && bad<6u));
        }
        fixture();
        on_prime[kind]=PRIME_STALL;
        CHECK(push(ring,0x62));
        board_native_usb_consume();
        board_native_usb_model_generation(1);
        descriptor_writeback(kind,IOC);
        set32(TD(kind)+8u,dma+width);
        completion_irq(kind);
        CHECK(!stat(kind,COMPLETE_COUNT) && stat(kind,5)==1 && !ram[rings[ring]+1u]);
    }
}

static void physical_nkro_retirement(void) {
    /* Real dTD words from the two frozen 0.17.3.56 captures. Relocate only
     * buffer[0] to the host model's separate private DMA allocation. */
    static const uint32_t before[]={1,0x00118080,0x8b5e0,0x8c000,0x8d000,0x8e000,0x8f000,17};
    static const uint32_t irq[][8]={
        {1,0x00008000,0x8b5f1,0x8c3de,0x8d000,0x8e000,0x8f000,17},
        {1,0x00008000,0x8b5f1,0x8c43f,0x8d000,0x8e000,0x8f000,17},
    };
    for(unsigned i=0;i<2u;++i) {
        fixture();
        protocol(false);
        board_native_usb_bus_event(7);
        CHECK(board_native_usb_keyboard_sync_pending() && !push(1,0x12));
        CHECK(publish_refresh(1,0x54));
        on_prime[1]=i?ARM_DMA:PRIME_STALL;
        board_native_usb_consume();
        CHECK(stat(1,1)==i && model_owned[1]);
        CHECK(word(TD(1)+4u)==before[1] && length[1]==before[7]);
        descriptor_writeback(1,irq[i][1]);
        for(unsigned j=0;j<8u;++j)
            set32(TD(1)+4u*j,j==2u ? BUF(1)+(irq[i][j]-before[j]) : irq[i][j]);
        set32(QH(1)+4u,TD(1)); set32(QH(1)+8u,1u); set32(QH(1)+12u,IOC);
        completion_irq(1);
        CHECK(!board_native_usb_keyboard_sync_pending());
        CHECK(stat(1,COMPLETE_COUNT)==1 && stat(1,1)==1 && ram[rings[1]+1u]==1);
#ifdef AE64_EP2_DIAGNOSTIC
        uint8_t header[NATIVE_EP2_TRACE_PAGE_BYTES]={0};
        board_native_ep2_trace_page(0,header);
        CHECK(header[0]==2 && !header[4] && !header[5] && header[8]==1 && header[10]==17);
        CHECK(header[7]==(EP2_SUCCESS_ADVANCED|EP2_SUCCESS_INITIAL_SYNC));
#endif
        CHECK(push(1,0x57));
        on_prime[1]=ARM_DMA;
        board_native_usb_consume();
        CHECK(wire[1][0]==0x57 && primes[1]==2);
        complete(1,IOC);
        now+=101; board_native_usb_consume();
        CHECK(stat(1,COMPLETE_COUNT)==2 && !stat(1,TIMEOUT_COUNT) && !flushes[1]);
    }
}

static void advancement_needs_completion_irq(void) {
    for(unsigned second_irq=0;second_irq<2u;++second_irq) {
        fixture();
        CHECK(push(1,42));
        board_native_usb_consume();
        completion_irq(1); /* ACTIVE and still owned. */
        CHECK(!stat(1,COMPLETE_COUNT) && !stat(1,5));
        descriptor_writeback(1,IOC);
        set32(TD(1)+8u,BUF(1)+17u);
        if(second_irq)completion_irq(1);
        now+=101;
        board_native_usb_consume();
        CHECK(stat(1,COMPLETE_COUNT)==second_irq && !stat(1,TIMEOUT_COUNT));
        CHECK(flushes[1]==!second_irq);
    }
}

/* Explicit hardware writes update the assertion baseline. Software may not
 * subsequently mutate the dTD or the pinned payload while recovery owns it. */
static void hardware_word(unsigned kind, unsigned offset, uint32_t value) {
    descriptor_unchanged(kind);
    set32(TD(kind)+offset,value);
    memcpy(pinned_descriptor[kind]+offset,&value,4);
}

static void partial_writeback_matrix(void) {
    const unsigned errors[]={0u,0x08u,0x20u,0x40u,0x68u};
    for(unsigned ring=0;ring<5u;++ring) {
        const unsigned kind=ring!=0, width=widths[ring], start=BUF(kind);
        for(unsigned accepted=0;accepted<2u;++accepted) {
            for(unsigned left=0;left<=width+2u;++left) {
                const unsigned residual=left==width+2u?0x7fffu:left;
                const uint32_t offsets[]={0,width,left<=width?width-left:1u,1,31};
                for(unsigned pointer=0;pointer<sizeof(offsets)/sizeof(offsets[0]);++pointer) {
                    for(unsigned error=0;error<sizeof(errors)/sizeof(errors[0]);++error) {
                        fixture();
                        on_prime[kind]=accepted?ARM_DMA:PRIME_STALL;
                        CHECK(push(ring,0x62));
                        board_native_usb_consume();
                        CHECK(stat(kind,1)==accepted);
                        descriptor_writeback(kind,IOC | errors[error] | (residual<<16));
                        memcpy(pinned_descriptor[kind],ram+TD(kind),32);
                        hardware_word(kind,8,start+offsets[pointer]);
                        hardware_word(kind,12,0x8c3deu);
                        completion_irq(kind);
                        const bool failed=errors[error] || residual;
                        const bool clean=!failed && (offsets[pointer]==0 || offsets[pointer]==width);
                        CHECK(stat(kind,COMPLETE_COUNT)==clean && stat(kind,ERROR_COUNT)==failed);
                        CHECK(stat(kind,1)==(accepted||clean));
                        CHECK(ram[rings[ring]+1u]==(accepted||clean||(failed&&ring>=2u)));
                        descriptor_unchanged(kind);
                        if(failed) {
                            completion_irq(kind);
                            CHECK(stat(kind,ERROR_COUNT)==1 && !stat(kind,TIMEOUT_COUNT));
                            board_native_usb_consume();
                            CHECK(flushes[kind]==1 && primes[kind]==1);
                            descriptor_unchanged(kind);
                        }
                    }
                }
            }
            for(unsigned bad=0;bad<8u;++bad) {
                fixture();
                on_prime[kind]=accepted?ARM_DMA:PRIME_STALL;
                CHECK(push(ring,0x62));
                board_native_usb_consume();
                if(bad<6u) {
                    descriptor_writeback(kind,IOC|0x40u|(1u<<16));
                    if(bad==0u)set32(TD(kind)+8u,start-1u);
                    if(bad==1u)set32(TD(kind)+8u,start+33u);
                    if(bad==2u)set32(TD(kind)+8u,BUF(kind^1u));
                    if(bad==3u)set32(TD(kind),2u);
                    if(bad==4u)set32(TD(kind)+28u,width+1u);
                    if(bad==5u)set32(TD(kind)+28u,width|0x12340000u);
                } else if(bad==6u)hardware_word(kind,4,IOC|0x80u);
                completion_irq(kind);
                CHECK(!stat(kind,COMPLETE_COUNT) && !stat(kind,ERROR_COUNT));
                CHECK(stat(kind,5)==(bad<6u));
                CHECK(ram[rings[ring]+1u]==accepted && !flushes[kind]);
            }
        }
    }
}

static void delayed_writeback_matrix(void) {
    for(unsigned order=0;order<3u;++order) {
        for(unsigned delay=0;delay<4u;++delay) {
            fixture();
            now=UINT32_MAX;
            CHECK(push(1,42));
            board_native_usb_consume();
            completion_irq(1);
            if(order==0u)hardware_word(1,4,IOC);
            if(order==1u)hardware_word(1,8,BUF(1)+17u);
            if(order<2u) {
                board_native_usb_consume();
                CHECK(!stat(1,COMPLETE_COUNT) && !flushes[1]);
                immutable(1);
            }
            now+=delay==0u?0u:delay<=2u?1u:2u;
            if(delay==2u)completion_irq(1); /* A second early or mixed observation cannot extend the deadline. */
            descriptor_writeback(1,IOC);
            set32(TD(1)+8u,BUF(1)+17u);
            set32(QH(1)+8u,1u);
            set32(QH(1)+12u,IOC);
            board_native_usb_consume();
#ifdef AE64_USB_DEFERRED_PROBE
            const bool deferred=delay<3u && !(order==0u && delay==2u);
#else
            const bool deferred=false;
#endif
            /* A second IRQ may see the original pointer and a clean token,
             * which is already an individually verified terminal form. */
            const bool fresh=order==0u && delay==2u;
            CHECK(stat(1,COMPLETE_COUNT)==(deferred||fresh));
            CHECK(!stat(1,TIMEOUT_COUNT) && flushes[1]==(delay==3u));
            if(!deferred && !fresh && delay<3u) {
                now=1u; board_native_usb_consume();
                CHECK(flushes[1]==1 && !stat(1,COMPLETE_COUNT));
            }
        }
    }
    for(unsigned scenario=0;scenario<5u;++scenario) {
        fixture();
        if(scenario!=0u) {
            CHECK(push(1,42)); board_native_usb_consume();
            if(scenario==1u)hardware_word(1,28,0x12340011u);
            if(scenario==2u)board_native_usb_model_generation(1u);
            if(scenario==3u)usb[USB_STATUS/4]|=1u<<6;
            if(scenario!=4u)completion_irq(1);
            usb[USB_STATUS/4]=0;
            if(scenario==1u)hardware_word(1,28,17u);
            descriptor_writeback(1,IOC);
            set32(QH(1)+8u,1u);
        } else completion_irq(1);
        now+=2u; board_native_usb_consume();
        CHECK(!flushes[1] && !stat(1,COMPLETE_COUNT));
        if(scenario) {
            now+=98u; board_native_usb_consume();
            CHECK(flushes[1]==1 && stat(1,TIMEOUT_COUNT)==1);
        }
    }
    fixture();
    CHECK(push(0,41)&&push(1,42));
    board_native_usb_consume();
    usb[USB_COMPLETE/4]|=EP(0)|EP(1)|(1u<<21);
    CHECK(board_native_usb_completion_capture(CTX)==1u<<21);
    CHECK(usb[USB_COMPLETE/4]==1u<<21);
    complete(0,IOC);
    now+=2u; board_native_usb_consume(); immutable(1);
    CHECK(stat(0,COMPLETE_COUNT)==1 && !flushes[0] && flushes[1]==1 && !stat(1,COMPLETE_COUNT));

    fixture();
    CHECK(push(1,42)); board_native_usb_consume(); completion_irq(1);
    usb[USB_COMPLETE/4]|=EP(1); /* A latched second event cannot extend the deadline. */
    now+=2u; board_native_usb_consume(); immutable(1);
    CHECK(flushes[1]==1 && !stat(1,COMPLETE_COUNT) && !stat(1,TIMEOUT_COUNT));
}

static void pending_lifecycle_boundaries(void) {
    for(unsigned boundary=0;boundary<8u;++boundary) {
        fixture();
        protocol(false);
        board_native_usb_bus_event(7);
        CHECK(publish_refresh(1,42));
        board_native_usb_consume();
        completion_irq(1);
        switch(boundary) {
        case 0: board_native_usb_bus_event(1); break;
        case 1: board_native_usb_bus_event(4); break;
        case 2: board_native_usb_bus_event(5); break;
        case 3: board_native_usb_bus_event(5); board_native_usb_bus_event(6); break;
        case 4: protocol(true); break;
        case 5: board_native_usb_keyboard_reset(); break;
        case 6: board_native_usb_pause(true); board_native_usb_pause(false); break;
        default: board_native_usb_bus_event(7); break;
        }
        descriptor_writeback(1,IOC);
        set32(TD(1)+8u,BUF(1)+17u);
        set32(QH(1)+8u,1u);
        board_native_usb_consume();
        completion_irq(1);
        CHECK(!stat(1,COMPLETE_COUNT) && board_native_usb_keyboard_sync_pending());
        CHECK(primes[1]==1);
    }
}

#ifdef AE64_EP2_DIAGNOSTIC
static void ep2_predicate_matrix(void) {
    fixture();
    CHECK(push(1,1));
    board_native_usb_consume();
    set32(TD(1),0xdeadbeefu);
    set32(TD(1)+8u,BUF(1)+11u);
    set32(TD(1)+28u,0x9876000bu);
    board_native_usb_bus_event(5);
    completion_irq(1);
    board_native_usb_consume();
    CHECK(stat(1,COMPLETE_COUNT)==0 && stat(1,5)==1 && flushes[1]==0);
    board_native_usb_bus_event(6);
    board_native_usb_consume();
    CHECK(ep2_trace_header(31)==(EP2_OWNER_PHASE|EP2_NEXT|EP2_BUFFER|EP2_LENGTH_LOW|
          EP2_LENGTH_HIGH|EP2_ACTIVE|EP2_GENERATION|EP2_RECOVERY));

    fixture();
    CHECK(push(1,1));
    board_native_usb_consume();
    complete(1,IOC);
    completion_irq(1);
    board_native_usb_consume();
    CHECK(ep2_trace_header(15)==(EP2_NO_OWNER|EP2_OWNER_PHASE|EP2_DUPLICATE));
    CHECK(stat(1,COMPLETE_COUNT)==1 && !flushes[1]);

    fixture();
    CHECK(push(1,1));
    on_prime[1]=PRIME_STALL;
    board_native_usb_consume();
    ram[rings[1]+1u]=ram[rings[1]];
    complete(1,IOC);
    board_native_usb_consume();
    CHECK(ep2_trace_header(29)==EP2_QUEUE_COMMIT);
    CHECK(stat(1,ERROR_COUNT)==1 && stat(1,COMPLETE_COUNT)==0);

    fixture();
    CHECK(push(1,1));
    board_native_usb_consume();
    completion_irq(1);
    board_native_usb_consume();
    CHECK(!flushes[1]);
    now+=100;
    board_native_usb_consume();
    CHECK(ep2_trace_header(31)==(EP2_ACTIVE|EP2_PENDING_EXPIRED));
    CHECK(!stat(1,TIMEOUT_COUNT) && stat(1,COMPLETE_COUNT)==0);
}
#endif

int main(void) {
    queue_and_priority();
    failed_completion_matrix();
    early_terminal_and_reconcile();
    watchdog_and_late_completion();
    late_relative_report_is_not_replayed();
    lifecycle_and_acceptance();
    lifecycle_invalidates_in_progress_refresh();
    late_mouse_across_suspend();
    uncertain_motion_repairs_buttons_only();
    bounded_reflush_does_not_touch_other_endpoints();
    attachment_epoch_does_not_inherit_motion();
    saturation_and_fairness();
    premature_completion_writeback();
    late_irq_during_final_quiet_check();
    endpoint_close_and_reopen_during_flush();
    hard_boundary_discards_keyboard_history();
    protocol_change_preserves_auxiliary_queue();
    active_owner_survives_generation_wrap();
    initial_keyboard_reconciliation_recomposes();
    reproduced_ep2_mutations();
    retirement_writeback_matrix();
    physical_nkro_retirement();
    advancement_needs_completion_irq();
    partial_writeback_matrix();
    delayed_writeback_matrix();
    pending_lifecycle_boundaries();
#ifdef AE64_EP2_DIAGNOSTIC
    ep2_predicate_matrix();
#endif
    printf("PASS: %u managed native USB controller, ownership, wrap and recovery checks.\n",tests);
    return 0;
}

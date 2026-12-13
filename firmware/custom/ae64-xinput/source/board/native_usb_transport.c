/* Native one-dTD keyboard IN path and queue ownership. SPDX-License-Identifier: MIT */
#include "native_usb_transport.h"
#include "native_usb_aux.h"
#ifdef AE64_EP2_FACTORY_BUILDER
#include "power_on_safe_mode.h"
#endif
#ifdef AE64_QOL_CONTROLS
#include "qol_settings.h"
#endif

#include "board_port.h"
#include "stock_runtime_abi.h"

enum {
    USB_BASE = UINT32_C(0xf300c000), CONTROLLER = 0x8d800u, DESCRIPTORS = 0x8e000u,
    STOCK_ENDPOINT_TABLE = 0x876dcu, CONTROLLER_REQUEST = 0x8d2c4u,
    ENDPOINT_LIST = 0x158u, PORT_STATUS = 0x184u, PORT_ATTACHED = 1u, ENDPOINT_CONTROL = 0x1c0u, USB_RUN = 1u,
    ENDPOINT_TX_ENABLED = 1u << 23, ENDPOINT_TX_STALLED = 1u << 16,
    MANAGED_MASK = (1u << 17) | (1u << 18), TRANSFER_TIMEOUT = 100u,
    PENDING_WRITEBACK_TIMEOUT_MS = 2u, RECOVERY_TIMEOUT = 20u, MAX_FLUSH_REQUESTS = 3u, MAX_NKRO_BURST = 4u,
    DTD_ACTIVE = 0x80u, DTD_HALTED = 0x40u, DTD_ERRORS = 0x68u,
    DTD_INTERRUPT = 0x8000u, DTD_RESIDUAL = 0x7fffu,
    PENDING_BUS_CHANGE = (1u<<6)|(1u<<8), COMPLETION_BUS_CHANGE = PENDING_BUS_CHANGE | (1u<<2)
};

enum phase { IDLE, RESERVED, SUBMITTING, IN_FLIGHT, NEED_FLUSH, FLUSHING, DRAINING };
enum count_id { ATTEMPTED, ACCEPTED, REJECTED, COMPLETE, ERROR, STALE,
                TIMEOUT, FLUSH_COUNT, RECOVERED, FULL, COUNTERS };

struct ring_abi {
    uintptr_t control;
    uint32_t backing;
    uint8_t slots, width;
};
/* EP2 reads these in the factory priority order. */
static const struct ring_abi rings[] = {
    {0x8d224u, 0x80920u, 16, 8}, {0x8d21cu, 0x80898u, 8, 17},
    {0x8d214u, 0x8088cu, 4, 3}, {0x8d20cu, 0x80880u, 4, 3},
    {0x8d204u, 0x80858u, 8, 5},
};

struct endpoint_owner {
    volatile uint32_t started;
    uint32_t generation, pending_since;
    uint16_t count[COUNTERS];
    volatile uint8_t phase;
    uint8_t ring, slot, refresh_slot, peak, flush_requests;
    bool committed, has_descriptor, quarantined, refresh_owner, reconcile, tag_next, refresh_queued;
    bool queue_invalidated, terminal_accounted;
    volatile bool pending_writeback;
};

static struct {
    struct endpoint_owner endpoint[2];
    uint32_t generation, keyboard_epoch, publish_epoch, publish_generation;
    struct native_usb_aux auxiliary;
    uint16_t auxiliary_full, auxiliary_uncertain;
    uint8_t next_auxiliary, nkro_burst;
    bool consuming, bus_stopped, paused, needs_configuration;
    bool protocol_known, boot_protocol, keyboard_sync, publishing;
} transport;
/* These are private even when stock reconfiguration edits its old scratch. */
static _Alignas(32) uint8_t dma_reports[2][32];

#ifdef AE64_HOST_TEST
#ifdef AE64_NATIVE_USB_MODEL
uint32_t board_native_usb_model_read(uint32_t offset);
void board_native_usb_model_write(uint32_t offset, uint32_t value);
void board_native_usb_model_staged(unsigned kind);
#else
/* Existing board fixtures use test_stock_ram() for MMIO and exercise the
 * original settings paths without synthesizing low-level controller events. */
#define board_native_usb_model_read(offset) (*(volatile uint32_t *)RAM(USB_BASE+(offset)))
#define board_native_usb_model_write(offset,value) (*(volatile uint32_t *)RAM(USB_BASE+(offset))=(value))
#define board_native_usb_model_staged(kind) ((void)(kind))
#endif
#endif

static inline uint8_t read8(uintptr_t a) { return *(volatile uint8_t *)RAM(a); }
static inline uint32_t read32(uintptr_t a) { return *(volatile uint32_t *)RAM(a); }
static inline void write8(uintptr_t a, uint8_t v) { *(volatile uint8_t *)RAM(a)=v; }
static inline void write32(uintptr_t a, uint32_t v) { *(volatile uint32_t *)RAM(a)=v; }
static inline uint32_t reg(uint32_t a) {
#ifdef AE64_HOST_TEST
    return board_native_usb_model_read(a);
#else
    return read32(USB_BASE+a);
#endif
}
static inline void mmio(uint32_t a, uint32_t v) {
#ifdef AE64_HOST_TEST
    board_native_usb_model_write(a,v);
#else
    write32(USB_BASE+a,v);
#endif
}
static inline void io_fence(void) {
#ifndef AE64_HOST_TEST
    __asm__ volatile("fence iorw, iorw" ::: "memory");
#endif
}
static inline uint32_t ep_mask(unsigned kind) { return 1u << (17u+kind); }
static inline uintptr_t qh(unsigned kind) { return DESCRIPTORS+0xc0u+kind*0x80u; }
static inline uintptr_t td(unsigned kind) { return DESCRIPTORS+0xb00u+kind*0x200u; }
static inline uint32_t dma_address(unsigned kind) {
#ifdef AE64_HOST_TEST
    return 0x8b800u+kind*32u;
#else
    return (uint32_t)(uintptr_t)dma_reports[kind];
#endif
}
static inline unsigned next_slot(unsigned slot, unsigned slots) {
    return (slot+1u)&(slots-1u);
}
static inline unsigned endpoint_for_ring(unsigned ring) { return ring!=0; }

static unsigned transfer_width(unsigned kind, unsigned ring) {
    if(ring>=sizeof(rings)/sizeof(rings[0]) || endpoint_for_ring(ring)!=kind)return 0;
    return rings[ring].width;
}

static bool transfer_fits(uint32_t start, unsigned width) {
    /* The complete report and its terminal pointer stay inside the private
     * bounce buffer and on the page used at publication. */
    return width && width<sizeof(dma_reports[0]) && (start&0xfffu)+width<0x1000u;
}

#ifdef AE64_EP2_DIAGNOSTIC
enum ep2_stage { BEFORE_PRIME, ACCEPTANCE, COMPLETION_IRQ, NEXT_SERVICE, BEFORE_RECOVERY };
enum ep2_trace_state { TRACE_ARMED, TRACE_FAILURE, TRACE_FROZEN };
static struct {
    uint32_t stage[5][20];
    uint16_t predicates, successful;
    uint8_t available, state, irq_seen, factory_prime_skipped;
    volatile uint8_t pending_service;
    uint8_t success_width, success_flags, writeback_flags;
} ep2_trace;
_Static_assert(sizeof(ep2_trace)<=412u,"EP2 trace must fit the removed configuration workspace");

/* All writers run under the existing ownership lock. Reads are ordered
 * samples, not an atomic hardware snapshot. Each stage is captured once. */
static void ep2_stage(unsigned stage, uint32_t token, bool token_sampled) {
    const struct endpoint_owner *e=transport.endpoint+1;
    const unsigned bit=1u<<stage;
    if(ep2_trace.state==TRACE_FROZEN || (ep2_trace.available&bit))return;
    uint32_t *p=ep2_trace.stage[stage];
    for(unsigned i=0;i<8u;++i)p[i]=i==1u&&token_sampled ? token : read32(td(1)+4u*i);
    for(unsigned i=0;i<3u;++i)p[8u+i]=read32(qh(1)+4u+4u*i);
    p[11]=reg(USB_PRIME); p[12]=reg(USB_FLUSH); p[13]=reg(USB_ENDPOINT_STATUS);
    p[14]=reg(USB_COMPLETE); p[15]=reg(USB_STATUS);
    p[16]=dma_address(1); p[17]=e->generation; p[18]=transport.generation;
    const uint32_t flags=e->committed | (e->has_descriptor<<1) |
        (e->pending_writeback<<2) | (e->queue_invalidated<<3);
    p[19]=e->ring | ((uint32_t)e->slot<<8) | ((uint32_t)e->phase<<16) |
        (flags<<20) | ((uint32_t)transfer_width(1u,e->ring)<<24);
    ep2_trace.available|=(uint8_t)bit;
}

static void ep2_irq_sample(const struct endpoint_owner *e, uint32_t token,
                           uint32_t next, uint32_t buffer, uint32_t length, uint16_t descriptor) {
    if(ep2_trace.state!=TRACE_ARMED)return;
    ep2_trace.available&=(uint8_t)~((1u<<COMPLETION_IRQ)|(1u<<NEXT_SERVICE));
    ep2_stage(COMPLETION_IRQ,token,true);
    ep2_trace.stage[COMPLETION_IRQ][0]=next;
    ep2_trace.stage[COMPLETION_IRQ][2]=buffer;
    ep2_trace.stage[COMPLETION_IRQ][7]=length;
    ep2_trace.predicates=descriptor |
        (!e->has_descriptor ? EP2_NO_OWNER : 0u) |
        (e->phase!=SUBMITTING && e->phase!=IN_FLIGHT ? EP2_OWNER_PHASE : 0u) |
        (token&DTD_ACTIVE ? EP2_ACTIVE : 0u) |
        (e->generation!=transport.generation ? EP2_GENERATION : 0u) |
        (e->phase>=NEED_FLUSH ? EP2_RECOVERY : 0u) |
        (ep2_trace.irq_seen ? EP2_DUPLICATE : 0u) |
        (!(token&DTD_ACTIVE) && (token&DTD_ERRORS) ? EP2_TOKEN_ERROR : 0u) |
        (!(token&DTD_ACTIVE) && ((token>>16)&DTD_RESIDUAL) ? EP2_RESIDUAL : 0u);
    ep2_trace.irq_seen=1;
    ep2_trace.pending_service=1;
    if(ep2_trace.predicates)ep2_trace.state=TRACE_FAILURE;
}

static void ep2_retired(const struct endpoint_owner *e, bool advanced) {
    /* Keep a compact success summary separate from the first frozen failure. */
    if(ep2_trace.successful!=UINT16_MAX)++ep2_trace.successful;
    if(ep2_trace.state==TRACE_FAILURE && (ep2_trace.available&(1u<<NEXT_SERVICE)))
        ep2_trace.state=TRACE_FROZEN;
    ep2_trace.success_width=(uint8_t)transfer_width(1u,e->ring);
    ep2_trace.success_flags=(ep2_trace.success_flags&EP2_SUCCESS_INITIAL_SYNC) |
        (advanced ? EP2_SUCCESS_ADVANCED : 0u) |
        (e->refresh_owner && transport.keyboard_sync ? EP2_SUCCESS_INITIAL_SYNC : 0u);
}

static void ep2_queue_failure(unsigned kind) {
    if(kind==1u && ep2_trace.state!=TRACE_FROZEN) {
        ep2_trace.predicates|=EP2_QUEUE_COMMIT;
        ep2_trace.state=TRACE_FAILURE;
    }
}

static void ep2_before_recovery(unsigned kind) {
    if(kind==1u && ep2_trace.state!=TRACE_FROZEN) {
        ep2_stage(BEFORE_RECOVERY,0,false);
        ep2_trace.state=ep2_trace.pending_service ? TRACE_FAILURE : TRACE_FROZEN;
    }
}

static void ep2_next_service(void) {
    if(!ep2_trace.pending_service)return;
    const uint32_t saved=irq_lock();
    if(ep2_trace.pending_service && ep2_trace.state!=TRACE_FROZEN) {
        ep2_stage(NEXT_SERVICE,0,false);
        ep2_trace.pending_service=0;
        if(ep2_trace.state==TRACE_FAILURE &&
           ((ep2_trace.available&(1u<<BEFORE_RECOVERY)) ||
            (!transport.endpoint[1].has_descriptor && transport.endpoint[1].phase<NEED_FLUSH)))
            ep2_trace.state=TRACE_FROZEN;
    }
    irq_unlock(saved);
}

#ifdef AE64_EP2_FACTORY_BUILDER
unsigned stock_ep2_dtd_builder(uintptr_t controller, unsigned endpoint, uint32_t data, uint32_t bytes);
void stock_usb_prime(uintptr_t base, unsigned index);
void board_native_ep2_factory_prime(uintptr_t base, unsigned index) {
    if(base==USB_BASE && index==5u && board_power_on_managed_usb() &&
       transport.endpoint[1].phase==SUBMITTING &&
       transport.endpoint[1].has_descriptor) {
        ep2_stage(BEFORE_PRIME,0,false);
        io_fence();
        if(reg(USB_STATUS)&PENDING_BUS_CHANGE) {
            ep2_trace.factory_prime_skipped=1;
            return;
        }
    }
    stock_usb_prime(base,index);
}
#endif
#endif

static bool read_ring(unsigned index, unsigned *writer, unsigned *reader) {
    const struct ring_abi *r=rings+index;
    const uint32_t header=read32(r->control);
    *writer=(uint8_t)header; *reader=(uint8_t)(header>>8);
    return header>>16==((unsigned)r->width<<8|r->slots) &&
           *writer<r->slots && *reader<r->slots && read32(r->control+4u)==r->backing;
}

static void discard_ring(unsigned index) {
    unsigned in,out;
    if(read_ring(index,&in,&out))write8(rings[index].control+1u,(uint8_t)in);
}

static unsigned queue_depth(unsigned kind) {
    const unsigned first=kind?1u:0u, stop=kind?5u:1u;
    unsigned count=0;
    for(unsigned i=first; i<stop; ++i) {
        unsigned in, out;
        if(read_ring(i,&in,&out))count+=(in-out)&(rings[i].slots-1u);
    }
    return count;
}

static inline void mark_fault(struct endpoint_owner *e) {
    e->reconcile=true;
    e->tag_next=false;
    e->refresh_queued=false;
    e->refresh_owner=false;
}

bool board_native_usb_push(uintptr_t control, const uint8_t *report) {
    unsigned index=0;
    while(index<sizeof(rings)/sizeof(*rings) && rings[index].control!=control) ++index;
    if(index==sizeof(rings)/sizeof(*rings))return false;
    const struct ring_abi *r=rings+index;
    const unsigned kind=endpoint_for_ring(index);
    struct endpoint_owner *e=transport.endpoint+kind;
    const uint32_t saved=irq_lock();
    if(transport.needs_configuration ||
       (transport.publishing &&
        (transport.publish_generation!=transport.generation ||
         (index<2u && transport.publish_epoch!=transport.keyboard_epoch))) ||
       (index<2u && transport.keyboard_sync &&
        (!e->tag_next || index!=(transport.boot_protocol?0u:1u)))) {
        irq_unlock(saved);
        return false;
    }
    unsigned in, out;
    if(!read_ring(index,&in,&out)||next_slot(in,r->slots)==out) {
        ++e->count[FULL];
        if(index>=2u) {
            ++transport.auxiliary_full;
            native_usb_aux_note(&transport.auxiliary,index,report,false);
        } else mark_fault(e);
        irq_unlock(saved);
        if(index<2u)board_keyboard_transport_fault();
        return false;
    }
    volatile uint8_t *destination=RAM(r->backing+in*r->width);
    for(unsigned i=0; i<r->width; ++i)destination[i]=report[i];
    if(index>=2u)native_usb_aux_note(&transport.auxiliary,index,report,true);
    if(index<2u && e->tag_next) {
        e->tag_next=false;
        e->refresh_slot=(uint8_t)in;
        e->refresh_queued=true;
    }
    /* All callers execute on this one CPU. The IRQ critical section orders
     * complete payload writes before visibility to the other context. */
    write8(r->control,(uint8_t)next_slot(in,r->slots));
    irq_unlock(saved);
    const unsigned depth=queue_depth(kind);
    const uint32_t snapshot_lock=irq_lock();
    if(depth>e->peak)e->peak=(uint8_t)depth;
    irq_unlock(snapshot_lock);
    return true;
}

void board_native_usb_publish_aux(uintptr_t control, const uint8_t *report) {
    unsigned index=2u;
    while(index<NATIVE_USB_AUX_END && rings[index].control!=control)++index;
    if(index==NATIVE_USB_AUX_END)return;
    const uint8_t flag=(uint8_t)(1u<<index);
    const uint32_t saved=irq_lock();
    const uint8_t pending=read8(KEYBOARD_REPORT_FLAGS);
    if(pending&flag) {
        /* Snapshot the staging bytes and retire their flag together. The
         * patched scheduler skips its later, unprotected flag clear. */
        write8(KEYBOARD_REPORT_FLAGS,pending&(uint8_t)~flag);
#ifdef AE64_QOL_CONTROLS
        if(index==NATIVE_USB_AUX_MOUSE) {
            uint8_t shaped[5];
            for(unsigned i=0;i<sizeof(shaped);++i)shaped[i]=report[i];
            board_qol_motion(shaped,stock_tick());
            (void)board_native_usb_push(control,shaped);
        } else
#endif
        (void)board_native_usb_push(control,report);
    }
    irq_unlock(saved);
}

static inline uint32_t activity(uint32_t mask) {
    const uint32_t flush=reg(USB_FLUSH);
    const uint32_t prime=reg(USB_PRIME);
    return (flush|prime|reg(USB_ENDPOINT_STATUS))&mask;
}
static inline bool controller_ready(void) {
    return read32(CONTROLLER)==USB_BASE && read32(CONTROLLER+4u)==DESCRIPTORS &&
           (reg(ENDPOINT_LIST)&~0x7ffu)==DESCRIPTORS && (reg(USB_COMMAND)&USB_RUN) &&
           (reg(PORT_STATUS)&PORT_ATTACHED) && !(reg(USB_STATUS)&PENDING_BUS_CHANGE);
}
static inline bool can_send(unsigned kind) {
    return !transport.paused && !transport.bus_stopped && read8(NATIVE_USB_STATE)==3u &&
           (read32(CONTROLLER_REQUEST)&1u) &&
           (read32(STOCK_FLAGS)&STOCK_FLAG_KEYBOARD_READY) && controller_ready() &&
           read8(STOCK_ENDPOINT_TABLE+32u+kind*20u) &&
           (reg(ENDPOINT_CONTROL+4u+kind*4u)&(ENDPOINT_TX_ENABLED|ENDPOINT_TX_STALLED))==ENDPOINT_TX_ENABLED;
}

static void preserve_link_history(unsigned kind, unsigned index) {
    if(index>=2u)return;
    const uintptr_t history=kind?0x810c8u:0x8d294u;
    /* Aligned DMA bounce and native history are disjoint. Keep the native
     * reconnect history writer, which can safely clear this copy. */
    for(unsigned j=0; j<(kind?16u:8u); j+=4u) {
        const uint8_t *p=dma_reports[kind]+j;
        const uint32_t word=(uint32_t)p[0]|(uint32_t)p[1]<<8|
                            (uint32_t)p[2]<<16|(uint32_t)p[3]<<24;
        write32(history+j,word);
    }
    if(kind)write8(history+16u,dma_reports[kind][16]);
}

/* The transport or its completion owns the read cursor. A discarded
 * ambiguous auxiliary report advances the cursor without claiming acceptance. */
static bool commit_head(struct endpoint_owner *e, unsigned kind, bool accepted) {
    if(e->committed)return true;
    unsigned writer, reader;
    if(!read_ring(e->ring,&writer,&reader)||reader==writer||reader!=e->slot)return false;
    e->committed=true;
    if(accepted) {
        e->refresh_owner=e->ring<2u && e->refresh_queued && e->refresh_slot==reader;
        if(e->refresh_owner)e->refresh_queued=false;
        ++e->count[ACCEPTED];
        preserve_link_history(kind,e->ring);
    }
    write8(rings[e->ring].control+1u,(uint8_t)next_slot(reader,rings[e->ring].slots));
    return true;
}

static void forget_uncertain_auxiliary(struct endpoint_owner *e) {
    if(!e->has_descriptor || e->ring<2u || e->queue_invalidated || e->terminal_accounted)return;
    (void)commit_head(e,1u,false);
    ++transport.auxiliary_uncertain;
    native_usb_aux_request(&transport.auxiliary,e->ring);
}

static void begin_recovery(struct endpoint_owner *e, uint32_t now) {
    e->pending_writeback=false;
    if(e->phase<NEED_FLUSH) {
        if(transport.keyboard_sync && e->ring<2u && !e->queue_invalidated) {
            discard_ring(e->ring);
            e->queue_invalidated=true;
        }
        e->phase=NEED_FLUSH; e->started=now; e->flush_requests=0;
    }
    mark_fault(e);
}

/* Word 7 is software-owned in full. Hardware owns the token and buffer
 * writeback. The sample is ordered, not an atomic controller snapshot. */
struct descriptor_sample { uint32_t token, next, buffer, length; };

static inline struct descriptor_sample read_descriptor(unsigned kind) {
    const uintptr_t address=td(kind);
    const uint32_t token=read32(address+4u);
    const uint32_t next=read32(address);
    const uint32_t buffer=read32(address+8u);
    const uint32_t length=read32(address+28u);
    return (struct descriptor_sample){token,next,buffer,length};
}

static inline uint16_t immutable_predicates(struct descriptor_sample sample, unsigned width) {
    return (sample.next!=1u ? EP2_NEXT : 0u) |
        (!width ? EP2_INVALID_RING : 0u) |
        ((uint16_t)sample.length!=width ? EP2_LENGTH_LOW : 0u) |
        (sample.length>>16 ? EP2_LENGTH_HIGH : 0u);
}

static bool accepted_descriptor(unsigned kind, const struct endpoint_owner *e) {
    const unsigned width=transfer_width(kind,e->ring);
    const uint32_t start=dma_address(kind);
    const uintptr_t address=td(kind);
    const struct descriptor_sample sample={.next=read32(address), .buffer=read32(address+8u),
                                           .length=read32(address+28u)};
    return transfer_fits(start,width) && !immutable_predicates(sample,width) && sample.buffer==start;
}

static bool keyboard_owner_pending(void) {
    for(unsigned kind=0;kind<2u;++kind) {
        const struct endpoint_owner *e=transport.endpoint+kind;
        if(e->phase!=IDLE && e->ring<2u && e->queue_invalidated)return true;
    }
    return false;
}

enum transfer_result { ACTIVE_SAMPLE, CLEAN_RETIREMENT, FAILED_RETIREMENT, TERMINAL_ANOMALY, INVALID_DESCRIPTOR };

struct terminal_sample {
    enum transfer_result result;
    uint16_t predicates;
    bool advanced;
};

static inline struct terminal_sample check_terminal(struct descriptor_sample sample, unsigned kind, unsigned ring) {
    const unsigned width=transfer_width(kind,ring);
    const uint32_t start=dma_address(kind);
    const uint32_t offset=sample.buffer-start;
    uint16_t predicates=immutable_predicates(sample,width);
    const bool active=(sample.token&DTD_ACTIVE)!=0;
    const unsigned residual=(sample.token>>16)&DTD_RESIDUAL;
    const bool failed=residual || (sample.token&DTD_ERRORS);
    const bool valid_buffer=transfer_fits(start,width) && offset<sizeof(dma_reports[0]);
    if(!valid_buffer || (active && offset) || (!active && !failed && offset && offset!=width))
        predicates|=EP2_BUFFER;
    if(predicates)return (struct terminal_sample){INVALID_DESCRIPTOR,predicates,false};
    if(active)return (struct terminal_sample){ACTIVE_SAMPLE,0,false};
    if(!failed)return (struct terminal_sample){CLEAN_RETIREMENT,0,offset!=0};
    /* The original pointer marks a recognized failure. Even exact partial
     * progress is an anomaly until this controller's error writeback is known. */
    if(offset || residual>width)return (struct terminal_sample){TERMINAL_ANOMALY,EP2_UNVERIFIED_TERMINAL,false};
    return (struct terminal_sample){FAILED_RETIREMENT,0,false};
}

static inline bool current_owner(const struct endpoint_owner *e) {
    return e->has_descriptor && !e->queue_invalidated && e->generation==transport.generation &&
        (e->phase==SUBMITTING || e->phase==IN_FLIGHT);
}

static inline bool pending_expired(const struct endpoint_owner *e, uint32_t now) {
    return now-e->pending_since>=PENDING_WRITEBACK_TIMEOUT_MS || now-e->started>=TRANSFER_TIMEOUT;
}

static bool expire_pending(unsigned kind, struct endpoint_owner *e, uint32_t now) {
#ifdef AE64_EP2_DIAGNOSTIC
    if(kind==1u && ep2_trace.state!=TRACE_FROZEN)ep2_trace.predicates|=EP2_PENDING_EXPIRED;
#else
    (void)kind;
#endif
    ++e->count[STALE];
    begin_recovery(e,now);
    return true;
}

static bool fail_owned(unsigned kind, struct endpoint_owner *e, uint32_t now) {
#ifdef AE64_EP2_DIAGNOSTIC
    ep2_before_recovery(kind);
#else
    (void)kind;
#endif
    ++e->count[ERROR];
    forget_uncertain_auxiliary(e);
    e->terminal_accounted=true;
    begin_recovery(e,now);
    /* Hold the descriptor and DMA buffer through the quiescence fence. */
    return true;
}

static bool deliver_owned(unsigned kind, struct endpoint_owner *e, uint32_t now, bool advanced) {
    if(!commit_head(e,kind,true)) {
#ifdef AE64_EP2_DIAGNOSTIC
        ep2_queue_failure(kind);
#endif
        return fail_owned(kind,e,now);
    }
    ++e->count[COMPLETE];
#ifdef AE64_EP2_DIAGNOSTIC
    if(kind==1u)ep2_retired(e,advanced);
#else
    (void)advanced;
#endif
    if(e->refresh_owner) {
        e->reconcile=false;
        if(transport.keyboard_sync) {
            transport.keyboard_sync=false;
            /* Recompose input that changed while the initial report was owned. */
            write8(STOCK_KEYBOARD_LEDGER_DIRTY,1);
        }
    }
    e->pending_writeback=false;
    e->refresh_owner=false;
    e->has_descriptor=false;
    e->phase=IDLE;
    return false;
}

static bool capture_terminal(unsigned kind, uint32_t now, bool controller_session) {
    struct endpoint_owner *e=transport.endpoint+kind;
    const struct descriptor_sample sample=read_descriptor(kind);
    const struct terminal_sample terminal=check_terminal(sample,kind,e->ring);
    controller_session=controller_session && !(reg(USB_STATUS)&COMPLETION_BUS_CHANGE);
    const bool current=controller_session && current_owner(e);
#ifdef AE64_EP2_DIAGNOSTIC
    if(kind==1u)ep2_irq_sample(e,sample.token,sample.next,sample.buffer,sample.length,terminal.predicates);
#endif
    const bool failed=terminal.result==FAILED_RETIREMENT || terminal.result==TERMINAL_ANOMALY;
    if(current && failed)return fail_owned(kind,e,now);
    if(current && e->pending_writeback && pending_expired(e,now))
        return expire_pending(kind,e,now);
    if(current && terminal.result==ACTIVE_SAMPLE) {
        if(!e->pending_writeback) {
            e->pending_since=now;
            e->pending_writeback=true;
#ifdef AE64_EP2_DIAGNOSTIC
            if(kind==1u && ep2_trace.state!=TRACE_FROZEN)ep2_trace.writeback_flags|=EP2_WRITEBACK_TRUSTED;
#endif
        }
        return false;
    }
    if(current && terminal.result==CLEAN_RETIREMENT)return deliver_owned(kind,e,now,terminal.advanced);

    /* A retired descriptor in recovery is evidence about its old owner only.
     * Late accounting is restricted to a surviving queue and generation. */
    if(controller_session && e->has_descriptor && !e->terminal_accounted &&
       !e->queue_invalidated && e->phase>=NEED_FLUSH &&
       (e->generation==transport.generation || (failed && e->ring>=2u))) {
        if(terminal.result==CLEAN_RETIREMENT) {
            if(commit_head(e,kind,true))e->terminal_accounted=true;
            else {
#ifdef AE64_EP2_DIAGNOSTIC
                ep2_queue_failure(kind);
#endif
                (void)fail_owned(kind,e,now);
            }
        } else if(failed)(void)fail_owned(kind,e,now);
    }
    ++e->count[STALE];
    if(e->phase==DRAINING)e->phase=FLUSHING;
    return false;
}

uint32_t board_native_usb_completion_capture(uintptr_t controller) {
    const uint32_t base=read32(controller);
    /* The factory call provides the controller context, not MMIO itself. */
    if(controller!=CONTROLLER || base!=USB_BASE)
        return read32((uintptr_t)base+USB_COMPLETE);
    const uint32_t initial=reg(USB_COMPLETE);
    if(!(initial&MANAGED_MASK))return initial;
    const uint32_t saved=irq_lock();
    const uint32_t captured=reg(USB_COMPLETE);
    const uint32_t managed=captured&MANAGED_MASK;
    io_fence();
    const uint32_t now=stock_tick();
    bool fault=false;
    const bool controller_session=!transport.bus_stopped && !transport.paused;
    for(unsigned kind=0; kind<2u; ++kind)
        if(managed&ep_mask(kind))fault|=capture_terminal(kind,now,controller_session);
    /* A second event on the same latch can coalesce before W1C. Never
     * fabricate a successful completion from a later production poll. */
    mmio(USB_COMPLETE,managed);
    io_fence();
    irq_unlock(saved);
    if(fault)board_keyboard_transport_fault();
    /* The original ISR acknowledges and dispatches only other endpoints.
     * It never retains an old managed completion in its local bitmap. */
    return captured&~managed;
}

#ifdef AE64_USB_DEFERRED_PROBE
/* Qualification only. Backing-dTD retirement following an early IRQ needs
 * physical evidence before production can infer delivery this way. */
static __attribute__((noinline)) bool deferred_probe_quiet(unsigned kind, uint32_t mask) {
    if(activity(mask) || !controller_ready())return false;
    const uint32_t current=read32(qh(kind)+4u)&~31u;
    const uint32_t next=read32(qh(kind)+8u);
    const uint32_t overlay=read32(qh(kind)+12u);
    io_fence();
    return (!current || current==td(kind)) && next==1u &&
        !(overlay&(DTD_ACTIVE|DTD_ERRORS|(DTD_RESIDUAL<<16))) &&
        !activity(mask) && !(reg(USB_COMPLETE)&mask) && !(reg(USB_STATUS)&COMPLETION_BUS_CHANGE);
}
#endif

static bool advance_slow(unsigned kind) {
    struct endpoint_owner *e=transport.endpoint+kind;
    const uint32_t saved=irq_lock();
    const uint32_t now=stock_tick();
    const uint32_t mask=ep_mask(kind);
    bool fault=false;
    if(e->pending_writeback) {
        if(!current_owner(e) || transport.bus_stopped || transport.paused ||
           (reg(USB_STATUS)&COMPLETION_BUS_CHANGE)) {
            begin_recovery(e,now); fault=true;
        } else if(pending_expired(e,now)) {
            fault=expire_pending(kind,e,now);
        } else if(!(reg(USB_COMPLETE)&mask)) {
            io_fence();
            const struct descriptor_sample sample=read_descriptor(kind);
            const struct terminal_sample terminal=check_terminal(sample,kind,e->ring);
            if(!(reg(USB_COMPLETE)&mask) && !(reg(USB_STATUS)&COMPLETION_BUS_CHANGE)) {
                if(terminal.result==FAILED_RETIREMENT || terminal.result==TERMINAL_ANOMALY) {
#ifdef AE64_EP2_DIAGNOSTIC
                    if(kind==1u && ep2_trace.state!=TRACE_FROZEN)
                        ep2_trace.predicates|=terminal.predicates |
                            ((sample.token&DTD_ERRORS) ? EP2_TOKEN_ERROR : 0u) |
                            (((sample.token>>16)&DTD_RESIDUAL) ? EP2_RESIDUAL : 0u);
#endif
                    fault=fail_owned(kind,e,now);
                }
#ifdef AE64_USB_DEFERRED_PROBE
                else if(terminal.result==CLEAN_RETIREMENT && deferred_probe_quiet(kind,mask)) {
                    fault=deliver_owned(kind,e,now,terminal.advanced);
#ifdef AE64_EP2_DIAGNOSTIC
                    if(!fault && kind==1u)ep2_trace.writeback_flags|=EP2_WRITEBACK_DEFERRED;
#endif
                }
#endif
            }
        }
    }
    if(e->phase==SUBMITTING && !e->pending_writeback && (reg(USB_ENDPOINT_STATUS)&mask)) {
        io_fence();
#ifdef AE64_EP2_DIAGNOSTIC
        if(kind==1u)ep2_stage(ACCEPTANCE,0,false);
#endif
        if(e->generation==transport.generation &&
           (read32(qh(kind)+4u)&~31u)==td(kind) && accepted_descriptor(kind,e)) {
            if(commit_head(e,kind,true))e->phase=IN_FLIGHT;
            else {
                ++e->count[ERROR];
#ifdef AE64_EP2_DIAGNOSTIC
                ep2_queue_failure(kind);
#endif
                begin_recovery(e,now); fault=true;
            }
        }
    }
    if((e->phase==SUBMITTING || e->phase==IN_FLIGHT) && !e->pending_writeback) {
        if(now-e->started>=TRANSFER_TIMEOUT) {
#ifdef AE64_EP2_DIAGNOSTIC
            ep2_before_recovery(kind);
#endif
            if(!e->committed)++e->count[REJECTED];
            ++e->count[TIMEOUT];
            begin_recovery(e,now); fault=true;
        }
    }
    if(e->phase>=NEED_FLUSH && controller_ready() && !transport.bus_stopped && !transport.paused) {
        const uint32_t flush=reg(USB_FLUSH)&mask;
        const uint32_t prime=reg(USB_PRIME)&mask;
        const uint32_t status=reg(USB_ENDPOINT_STATUS)&mask;
        const uint32_t pending=reg(USB_COMPLETE)&mask;
        if(!flush && !prime && (e->phase==NEED_FLUSH || (e->phase==FLUSHING && status))) {
            if(e->flush_requests<MAX_FLUSH_REQUESTS) {
#ifdef AE64_EP2_DIAGNOSTIC
                ep2_before_recovery(kind);
#endif
                mmio(USB_FLUSH,mask); io_fence();
                ++e->flush_requests; ++e->count[FLUSH_COUNT];
                e->phase=FLUSHING;
            } else e->quarantined=true;
        } else if(e->phase==FLUSHING && !flush && !prime && !status && !pending) {
            e->phase=DRAINING;
        } else if(e->phase==DRAINING) {
            io_fence();
            if(flush || prime || status || pending || activity(mask) || (reg(USB_COMPLETE)&mask)) {
                e->phase=FLUSHING;
            } else {
                /* The ChipIdea overlay can retain ACTIVE/HALTED after a
                 * completed abort. Clear only those bits after quiescence. */
                const uintptr_t overlay=qh(kind)+12u;
                const uint32_t token=read32(overlay);
                io_fence();
                if(activity(mask) || (reg(USB_COMPLETE)&mask) || (reg(USB_STATUS)&PENDING_BUS_CHANGE)) {
                    e->phase=FLUSHING;
                } else {
                    if(token&(DTD_ACTIVE|DTD_HALTED))write32(overlay,token&~(DTD_ACTIVE|DTD_HALTED));
                    io_fence();
                    forget_uncertain_auxiliary(e);
                    e->phase=IDLE; e->has_descriptor=false; e->pending_writeback=false;
                    e->quarantined=false; ++e->count[RECOVERED];
                }
            }
        }
        if(e->phase>=NEED_FLUSH && now-e->started>=RECOVERY_TIMEOUT)e->quarantined=true;
    }
    const bool idle=e->phase==IDLE;
    irq_unlock(saved);
    if(fault)board_keyboard_transport_fault();
    return idle;
}

static inline bool advance(unsigned kind, uint32_t now) {
    const struct endpoint_owner *e=transport.endpoint+kind;
    const unsigned phase=e->phase;
    /* A completion racing the in-flight fast path can wait for the next
     * service pass: the ISR already released or quarantined that owner. */
    if(phase==IDLE)return true;
    if(phase==IN_FLIGHT && !e->pending_writeback && now-e->started<TRANSFER_TIMEOUT)return false;
    return advance_slow(kind);
}

static bool currently_writable(unsigned kind, uint32_t mask) {
    return can_send(kind) && !activity(mask) && !(reg(USB_COMPLETE)&mask);
}

static inline bool ring_has_entry(unsigned index) {
    const uint32_t header=read32(rings[index].control);
    unsigned in, out;
    return ((header^(header>>8))&0xffu)!=0 && read_ring(index,&in,&out);
}

static unsigned select_ring(unsigned kind) {
    if(!kind)return ring_has_entry(0)?0u:NATIVE_USB_AUX_END;
    if(transport.keyboard_sync&&!transport.boot_protocol)return ring_has_entry(1)?1u:NATIVE_USB_AUX_END;
    if(transport.nkro_burst<MAX_NKRO_BURST && ring_has_entry(1))return 1;
    unsigned next=transport.next_auxiliary;
    for(unsigned i=0;i<3u;++i) {
        if(ring_has_entry(2u+next))return 2u+next;
        if(++next==3u)next=0;
    }
    return ring_has_entry(1)?1u:NATIVE_USB_AUX_END;
}

static void promote_auxiliary_repair(void) {
    if(!transport.auxiliary.pending)return;
    const uint32_t saved=irq_lock();
    for(unsigned i=2u;i<NATIVE_USB_AUX_END;++i) {
        unsigned in, out;
        if(!native_usb_aux_pending(&transport.auxiliary,i) || !read_ring(i,&in,&out))continue;
        const struct ring_abi *r=rings+i;
        const unsigned next=next_slot(in,r->slots);
        if(next!=out && native_usb_aux_repair(&transport.auxiliary,i,RAM(r->backing+in*r->width)))
            write8(r->control,(uint8_t)next);
    }
    const unsigned depth=queue_depth(1);
    if(depth>transport.endpoint[1].peak)transport.endpoint[1].peak=(uint8_t)depth;
    irq_unlock(saved);
}

static void submit(unsigned kind) {
    struct endpoint_owner *e=transport.endpoint+kind;
    const uint32_t mask=ep_mask(kind);
    const unsigned index=select_ring(kind);
    unsigned in, out;
    if(!transfer_fits(dma_address(kind),transfer_width(kind,index)) || !currently_writable(kind,mask))return;
    const struct ring_abi *r=rings+index;
    const uint32_t reserve=irq_lock();
    if(e->phase!=IDLE || transport.paused || transport.bus_stopped ||
       activity(mask) || (reg(USB_COMPLETE)&mask) || !read_ring(index,&in,&out) || in==out) {
        irq_unlock(reserve); return;
    }
    e->generation=transport.generation;
    e->ring=(uint8_t)index; e->slot=(uint8_t)out; e->committed=false;
    e->queue_invalidated=false; e->pending_writeback=false; e->terminal_accounted=false;
    e->phase=RESERVED;
    irq_unlock(reserve);
    const volatile uint8_t *source=RAM(r->backing+out*r->width);
    for(unsigned i=0; i<r->width; ++i)dma_reports[kind][i]=source[i];
#ifdef AE64_HOST_TEST
    for(unsigned i=0;i<r->width;++i)write8(dma_address(kind)+i,dma_reports[kind][i]);
    board_native_usb_model_staged(kind);
#endif
    /* The bounded critical section copies only native descriptor words and
     * publishes ownership. No waits or native callbacks run in this section. */
    const uint32_t saved=irq_lock();
    if(e->phase!=RESERVED || e->generation!=transport.generation ||
       !currently_writable(kind,mask)) {
        if(e->phase==RESERVED)e->phase=IDLE;
        ++e->count[REJECTED]; irq_unlock(saved); return;
    }
    const uintptr_t desc=td(kind);
    const uint32_t address=dma_address(kind), page=address&~0xfffu;
    const uintptr_t status=STOCK_ENDPOINT_TABLE+20u+kind*20u;
    if(index>=2u) {
        transport.next_auxiliary=index==4u?0u:(uint8_t)(index-1u);
        transport.nkro_burst=0;
    } else if(index==1u && transport.nkro_burst<MAX_NKRO_BURST)++transport.nkro_burst;
    const uint32_t now=stock_tick();
    e->started=now; e->phase=SUBMITTING; e->has_descriptor=true;
    write32(status+16u,address);
    write32(status+20u,r->width);
    write32(status+24u,0);
#ifdef AE64_EP2_DIAGNOSTIC
    if(kind==1u && ep2_trace.state==TRACE_ARMED) {
        ep2_trace.available=0; ep2_trace.predicates=0; ep2_trace.irq_seen=0;
        ep2_trace.pending_service=0;
    }
#ifdef AE64_EP2_FACTORY_BUILDER
    if(kind==1u && !(reg(USB_STATUS)&PENDING_BUS_CHANGE)) {
        ep2_trace.factory_prime_skipped=0;
        io_fence();
        const bool published=stock_ep2_dtd_builder(CONTROLLER,0x82u,address,r->width)==1u &&
            !ep2_trace.factory_prime_skipped;
        if(!published) {
            e->has_descriptor=false;
            ++e->count[REJECTED];
            begin_recovery(e,now);
        } else ++e->count[ATTEMPTED];
        irq_unlock(saved);
        if(published)(void)advance(kind,now);
        else board_keyboard_transport_fault();
        return;
    }
#endif
#endif
    write32(desc,1u);
    write32(desc+8u,address);
    write32(desc+12u,page+0x1000u);
    write32(desc+16u,page+0x2000u);
    write32(desc+20u,page+0x3000u);
    write32(desc+24u,page+0x4000u);
    write32(desc+28u,r->width);
    write32(desc+4u,(uint32_t)r->width<<16|DTD_ACTIVE|DTD_INTERRUPT);
    write32(qh(kind)+8u,(uint32_t)desc);
    io_fence();
    if(reg(USB_STATUS)&PENDING_BUS_CHANGE) {
        /* Hardware can signal reset/suspend even with CPU IRQs masked.
         * Do not publish PRIME, and retain the prepared slot until a fence. */
        e->has_descriptor=false;
        ++e->count[REJECTED];
        begin_recovery(e,now);
        irq_unlock(saved);
        board_keyboard_transport_fault();
        return;
    }
    ++e->count[ATTEMPTED];
#ifdef AE64_EP2_DIAGNOSTIC
    if(kind==1u)ep2_stage(BEFORE_PRIME,0,false);
#endif
    mmio(USB_PRIME,mask);
    irq_unlock(saved);
    /* Controller STAT or a terminal owned descriptor provides acceptance.
     * PRIME alone represents a request and never retires a native queue. */
    (void)advance(kind,now);
}

void board_native_usb_consume(void) {
    board_native_usb_poll_protocol();
    const uint32_t saved=irq_lock();
    if(transport.consuming) { irq_unlock(saved); return; }
    transport.consuming=true;
    irq_unlock(saved);
    const uint32_t now=stock_tick();
#ifdef AE64_EP2_DIAGNOSTIC
    ep2_next_service();
#endif
    if(advance(0,now))submit(0);
    if(advance(1,now)) {
        if(!transport.bus_stopped && !transport.paused)promote_auxiliary_repair();
        submit(1);
    }
    const uint32_t end=irq_lock();
    transport.consuming=false;
    irq_unlock(end);
}

static void discard_auxiliary_session(void) {
    struct endpoint_owner *e=transport.endpoint+1;
    if(e->has_descriptor && e->ring>=2u && !e->queue_invalidated) {
        if(!e->terminal_accounted)++transport.auxiliary_uncertain;
        e->queue_invalidated=true;
    }
    for(unsigned i=2u;i<NATIVE_USB_AUX_END;++i)discard_ring(i);
    write8(KEYBOARD_REPORT_FLAGS,read8(KEYBOARD_REPORT_FLAGS)&(uint8_t)~0x1cu);
    transport.auxiliary=(struct native_usb_aux){0};
    transport.next_auxiliary=transport.nkro_burst=0;
}

static void invalidate_owners(uint32_t now) {
    ++transport.generation;
    if(transport.keyboard_sync)discard_ring(transport.boot_protocol?0u:1u);
    for(unsigned kind=0;kind<2u;++kind) {
        struct endpoint_owner *e=transport.endpoint+kind;
        e->pending_writeback=false;
        if(transport.keyboard_sync && e->phase!=IDLE && e->ring<2u)e->queue_invalidated=true;
        if(e->phase==RESERVED)e->phase=IDLE;
        if(e->phase!=IDLE) {
            e->phase=NEED_FLUSH; e->started=now; e->flush_requests=0;
        }
        mark_fault(e);
    }
}

static void discard_keyboard_session(uint32_t now) {
    ++transport.keyboard_epoch;
    transport.keyboard_sync=true;
    for(unsigned kind=0;kind<2u;++kind) {
        discard_ring(kind);
        struct endpoint_owner *e=transport.endpoint+kind;
        mark_fault(e);
        if(e->phase!=IDLE && e->ring<2u) {
            e->queue_invalidated=true;
            if(e->phase==RESERVED)e->phase=IDLE;
            else begin_recovery(e,now);
        }
    }
    write8(KEYBOARD_REPORT_FLAGS,read8(KEYBOARD_REPORT_FLAGS)&(uint8_t)~3u);
    write8(KEYBOARD_NKRO_CACHE_VALID,0);
    write8(STOCK_KEYBOARD_COMPOSED_PROTOCOL,0xffu);
    write8(STOCK_KEYBOARD_LEDGER_DIRTY,1);
}

void board_native_usb_keyboard_reset(void) {
    const uint32_t saved=irq_lock();
    discard_keyboard_session(stock_tick());
    irq_unlock(saved);
}

void board_native_usb_poll_protocol(void) {
    const uint32_t saved=irq_lock();
    const bool boot=(read32(STOCK_KEYBOARD_PROTOCOL)&0x100u)!=0;
    if(transport.protocol_known && boot!=transport.boot_protocol)
        discard_keyboard_session(stock_tick());
    transport.boot_protocol=boot;
    transport.protocol_known=true;
    irq_unlock(saved);
}

void board_native_usb_publish_begin(void) {
    board_native_usb_poll_protocol();
    const uint32_t saved=irq_lock();
    transport.publish_generation=transport.generation;
    transport.publish_epoch=transport.keyboard_epoch;
    transport.publishing=true;
    irq_unlock(saved);
}

void board_native_usb_publish_end(void) {
    const uint32_t saved=irq_lock();
    transport.publishing=false;
    irq_unlock(saved);
}

bool board_native_usb_keyboard_sync_pending(void) {
    return transport.keyboard_sync;
}

void board_native_usb_bus_event(uint8_t value) {
    if(value!=1u && value!=4u && value!=5u && value!=6u && value!=7u && value!=12u)return;
    const uint32_t saved=irq_lock();
    const bool hard=value==1u||value==4u||value==7u||value==12u;
    if(hard) {
        discard_auxiliary_session();
        discard_keyboard_session(stock_tick());
        transport.needs_configuration=value!=7u;
    }
    transport.bus_stopped=value==5u || transport.needs_configuration;
    if(value!=6u)invalidate_owners(stock_tick());
    irq_unlock(saved);
}

void board_native_usb_pause(bool paused) {
    const uint32_t saved=irq_lock();
    if(paused && !transport.paused)invalidate_owners(stock_tick());
    transport.paused=paused;
    irq_unlock(saved);
}

bool board_native_usb_idle(unsigned kind) {
    if(kind>=2u || transport.endpoint[kind].phase!=IDLE)return false;
    if(transport.keyboard_sync) {
        if(kind!=(transport.boot_protocol?0u:1u) || keyboard_owner_pending() || ring_has_entry(kind))return false;
    } else if(queue_depth(kind))return false;
    return currently_writable(kind,ep_mask(kind));
}

void board_native_usb_refresh_begin(unsigned kind) {
    transport.endpoint[kind].tag_next=true;
}

void board_native_usb_refresh_end(unsigned kind) {
    transport.endpoint[kind].tag_next=false;
}

static void put16(uint8_t *out, uint16_t value) {
    out[0]=(uint8_t)value; out[1]=(uint8_t)(value>>8);
}

#ifdef AE64_EP2_DIAGNOSTIC
void board_native_ep2_trace_page(unsigned page, uint8_t out[NATIVE_EP2_TRACE_PAGE_BYTES]) {
    const uint32_t saved=irq_lock();
    out[0]=2; out[1]=(uint8_t)page; out[2]=ep2_trace.state; out[3]=ep2_trace.available;
    if(!page) {
        put16(out+4,ep2_trace.predicates);
#ifdef AE64_EP2_FACTORY_BUILDER
        out[6]=1;
#endif
        out[7]=ep2_trace.success_flags;
        put16(out+8,ep2_trace.successful);
        out[10]=ep2_trace.success_width;
        out[11]=ep2_trace.writeback_flags;
    } else if(page<NATIVE_EP2_TRACE_PAGES && ep2_trace.state==TRACE_FROZEN) {
        const unsigned stage=(page-1u)/2u, offset=((page-1u)%2u)*10u;
        if(ep2_trace.available&(1u<<stage)) {
            const uint32_t *words=ep2_trace.stage[stage]+offset;
            for(unsigned i=0;i<10u;++i)
                for(unsigned b=0;b<4u;++b)out[4u+i*4u+b]=(uint8_t)(words[i]>>(b*8u));
        }
    }
    irq_unlock(saved);
}
#endif

void board_native_usb_snapshot(uint8_t out[NATIVE_USB_SNAPSHOT_BYTES]) {
    const uint32_t saved=irq_lock();
    out[0]=2; out[1]=0;
    for(unsigned i=0; i<2u; ++i) {
        const struct endpoint_owner *e=transport.endpoint+i;
        if(e->quarantined)out[1]|=(uint8_t)(1u<<i);
        if(e->reconcile)out[1]|=(uint8_t)(4u<<i);
        if(e->phase!=IDLE)out[1]|=(uint8_t)(16u<<i);
        if(e->phase>=NEED_FLUSH)out[1]|=(uint8_t)(64u<<i);
        put16(out+2u+i*4u,(uint16_t)queue_depth(i));
        put16(out+4u+i*4u,e->peak);
        for(unsigned j=0;j<COUNTERS;++j)put16(out+10u+i*20u+j*2u,e->count[j]);
    }
    put16(out+50u,transport.auxiliary_full);
    put16(out+52u,transport.auxiliary_uncertain);
    irq_unlock(saved);
}

#ifdef AE64_NATIVE_USB_MODEL
void board_native_usb_model_generation(uint32_t value) { transport.generation=value; }

void board_native_usb_model_reset(void) {
    for(unsigned i=0;i<sizeof(transport);++i)((uint8_t *)&transport)[i]=0;
#ifdef AE64_EP2_DIAGNOSTIC
    for(unsigned i=0;i<sizeof(ep2_trace);++i)((uint8_t *)&ep2_trace)[i]=0;
#endif
}
#endif

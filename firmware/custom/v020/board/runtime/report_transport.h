int board_keyboard_write(uint8_t bus,uint8_t endpoint,const uint8_t *bytes,uint32_t length) {
    const int status=stock_write(bus,endpoint,bytes,length);
    /* EP2 also carries mouse, consumer and system packets. The native API
     * return is distinct from dTD completion and applies only to this call. */
    if(state.initialized&&bus==0&&((endpoint==0x81u&&length==8u)||(endpoint==0x82u&&length==17u))) {
        const unsigned kind=endpoint-0x81u;
        if(status==0)state.keyboard_writes[kind]++;
        else {
            state.keyboard_write_rejections[kind]++;
            keyboard_reconcile_request();
        }
    }
    return status;
}

/* The two stock watchdog follow-ups are a jump to a return instruction.
 * Preserve the elapsed value in a0. These hooks never change endpoint state. */
uint32_t board_keyboard_boot_timeout(uint32_t elapsed) {
    state.native_keyboard_timeouts[0]++;
    return elapsed;
}
uint32_t board_keyboard_ep2_timeout(uint32_t elapsed) {
    state.native_keyboard_timeouts[1]++;
    return elapsed;
}

void board_keyboard_complete(uint8_t bus,uint8_t endpoint,uint32_t length) {
    /* Invoked by the stock ISR after successful descriptor status checks.
     * Report shape identifies the kind, while a late completion carries no
     * queued report identity. Never retire a refresh on this signal. */
    if(state.initialized&&bus==0&&((endpoint==0x81u&&length==8u)||(endpoint==0x82u&&length==17u)))
        state.keyboard_completions[endpoint-0x81u]++;
    stock_keyboard_complete(bus,endpoint,length);
}

static void keyboard_sample_queue(unsigned kind,uintptr_t ring) {
    const uint32_t control=load32(ring);
    const uint8_t write=(uint8_t)control, read=(uint8_t)(control>>8), capacity=(uint8_t)(control>>16);
    if(!capacity||write>=capacity||read>=capacity) {
        state.keyboard_queue[kind]=0xffu;
        return;
    }
    const uint8_t occupied=write>=read?write-read:(unsigned)write+capacity-read;
    state.keyboard_queue[kind]=occupied;
    if(occupied>state.keyboard_queue_peak[kind])state.keyboard_queue_peak[kind]=occupied;
}

#ifdef AE64_INPUT_CONCURRENCY
/* The three native composer callers and the link-history writer share
 * derived reports and caches. Claim the producer without masking its body. */
static bool report_producer_claim(void) {
    const uint32_t saved=irq_lock();
    const bool free=!state.report_producer_busy;
    if(free)state.report_producer_busy=true;
    irq_unlock(saved);
    return free;
}
static void report_producer_release(void) {
    state.report_producer_busy=false;
}

#define STOCK_BOOT_ACTIVITY UINT32_C(0x8057c)
#define STOCK_NKRO_ACTIVITY UINT32_C(0x8dd06)
static void compose_owned_report(void) {
    /* An already constructed image must reach its normal enqueue first.
     * A change during composition sets dirty for another native pass. */
    if(load8(KEYBOARD_REPORT_FLAGS)&3u)return;
    const uint8_t boot=load8(STOCK_BOOT_ACTIVITY),nkro=load8(STOCK_NKRO_ACTIVITY);
    const uint32_t epoch=state.report_reset_generation;
    const uint32_t mode=load32(STOCK_KEYBOARD_PROTOCOL)&0x100u;
    store8(STOCK_KEYBOARD_LEDGER_DIRTY,0);
    const uint32_t compose_stamp=timer192();
    stock_keyboard_compose();
    FINISH_STAGE(TIMING_COMPOSE,compose_stamp);
    if(!load8(STOCK_KEYBOARD_LEDGER_DIRTY)&&epoch==state.report_reset_generation&&
       mode==(load32(STOCK_KEYBOARD_PROTOCOL)&0x100u))return;

    const uint32_t saved=irq_lock();
    /* On overlap the scratch was speculative. Restore only relative
     * keyboard activity and leave auxiliary report bits intact. */
    if(epoch==state.report_reset_generation) {
        store8(STOCK_BOOT_ACTIVITY,boot);
        store8(STOCK_NKRO_ACTIVITY,nkro);
    }
    store8(KEYBOARD_REPORT_FLAGS,load8(KEYBOARD_REPORT_FLAGS)&(uint8_t)~3u);
    store8(STOCK_KEYBOARD_COMPOSED_PROTOCOL,0xffu);
    store8(STOCK_KEYBOARD_LEDGER_DIRTY,1);
    irq_unlock(saved);
}

void board_endgame_publish_now(void) {
    if(!report_producer_claim())return;
#ifdef AE64_NATIVE_USB
    const bool managed=managed_keyboard_usb();
    if(managed)board_native_usb_publish_begin();
    if(!managed||!board_native_usb_keyboard_sync_pending())
#endif
    compose_owned_report();
    stock_schedule();
#ifdef AE64_NATIVE_USB
    if(managed)board_native_usb_publish_end();
#endif
    report_producer_release();
}

void stock_link_reports(void);
void board_endgame_link_reports(void) {
    /* Sole stock caller is the polled link service, outside report
     * production. ADC cannot enter this task-only boundary. */
    if(!report_producer_claim())return;
    stock_link_reports();
    report_producer_release();
}
#endif

static bool keyboard_transport_idle(bool boot,bool managed) {
#ifdef AE64_NATIVE_USB
    if(managed)return board_native_usb_idle(boot?0u:1u);
#else
    (void)managed;
#endif
    const uint16_t ring=load16(boot?KEYBOARD_BOOT_RING:KEYBOARD_NKRO_RING);
    const uint32_t mask=1u<<(boot?17u:18u);
    return (uint8_t)ring==(uint8_t)(ring>>8)&&load8(KEYBOARD_ENDPOINT_READY+(boot?0u:1u))&&
        !((usb_transfer_activity(mask)|load32(state.usb_base+USB_COMPLETE))&mask);
}

#ifdef AE64_NATIVE_USB
void board_keyboard_transport_fault(void) {
    keyboard_reconcile_request();
}
#endif

static void keyboard_reconcile_tick(uint32_t now
#ifdef AE64_NATIVE_USB
                                    ,bool managed,unsigned *refresh_kind
#endif
) {
    const uint32_t age=now-state.last_keyboard_refresh;
#ifdef AE64_NATIVE_USB
    const bool initial_sync=managed&&board_native_usb_keyboard_sync_pending();
#else
    const bool initial_sync=false,managed=false;
#endif
    if(!initial_sync&&age<KEYBOARD_REFRESH_MS)return;
    uint32_t saved=irq_lock();
    const bool fast=state.keyboard_reconcile_attempts||keyboard_suppression();
    if(!(initial_sync||fast||age>=KEYBOARD_IDLE_REFRESH_MS)||state.suspended||state.usb_phase||
       load8(NATIVE_USB_STATE)!=3||!(load32(STOCK_FLAGS)&STOCK_FLAG_KEYBOARD_READY)) {
        irq_unlock(saved);
        return;
    }
    /* The native push has no full check. Yield to normal changes and avoid
     * adding refreshes behind an in-flight buffer or a late completion. */
    const uint32_t protocol=load32(STOCK_KEYBOARD_PROTOCOL)&0x100u;
    const bool boot=protocol!=0;
    const uint8_t format=boot?1u:2u;
    if((!initial_sync&&((load8(KEYBOARD_REPORT_FLAGS)&3u)||load8(STOCK_KEYBOARD_LEDGER_DIRTY)))||
       load32(STOCK_KEYBOARD_LEDGER_COUNT)>KEYBOARD_POLICY_CAPACITY||!keyboard_transport_idle(boot,managed)) {
        state.keyboard_deferred++;
        irq_unlock(saved);
        return;
    }
    const uint32_t generation=state.physical_generation;
    if(initial_sync) {
        store8(KEYBOARD_REPORT_FLAGS,load8(KEYBOARD_REPORT_FLAGS)&(uint8_t)~3u);
        store8(STOCK_KEYBOARD_LEDGER_DIRTY,0);
    }
    irq_unlock(saved);

    /* 0x25994 can clear working scratch then return early on an equal ledger.
     * Invalidate the last compose mode to force regeneration from live owners.
     * Scratch and the two comparison ledgers belong to this native task.
     * Keep IRQs enabled around the original composer, as on its normal path. */
    store8(STOCK_KEYBOARD_COMPOSED_PROTOCOL,0xffu);
    stock_keyboard_compose();

    saved=irq_lock();
    if(generation==state.physical_generation&&!state.suspended&&!state.usb_phase&&
       load8(NATIVE_USB_STATE)==3&&(load32(STOCK_FLAGS)&STOCK_FLAG_KEYBOARD_READY)&&
       (load32(STOCK_KEYBOARD_PROTOCOL)&0x100u)==protocol&&
       !load8(STOCK_KEYBOARD_LEDGER_DIRTY)&&keyboard_transport_idle(boot,managed)) {
        if(!boot)store8(KEYBOARD_NKRO_CACHE_VALID,0);
        /* The native empty-state latches may mark both formats. A refresh
         * should only enqueue the format the host currently selected. */
        store8(KEYBOARD_REPORT_FLAGS,(load8(KEYBOARD_REPORT_FLAGS)&(uint8_t)~3u)|format);
#ifdef AE64_NATIVE_USB
        if(managed) {
            *refresh_kind=boot?0u:1u;
            board_native_usb_refresh_begin(*refresh_kind);
        }
#endif
        state.last_keyboard_refresh=now;
        if(fast)state.keyboard_fast_refreshes++;
        else state.keyboard_idle_refreshes++;
        if(state.keyboard_reconcile_attempts)state.keyboard_reconcile_attempts--;
    } else {
        /* The precheck left both working report flags clear. Discard this
         * synthetic composition and let the normal pass rebuild current state. */
        store8(KEYBOARD_REPORT_FLAGS,load8(KEYBOARD_REPORT_FLAGS)&(uint8_t)~3u);
        store8(STOCK_KEYBOARD_COMPOSED_PROTOCOL,0xffu);
        store8(STOCK_KEYBOARD_LEDGER_DIRTY,1);
        state.keyboard_deferred++;
    }
    irq_unlock(saved);
}

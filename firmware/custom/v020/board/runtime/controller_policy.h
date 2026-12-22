static void mapping_changed(void) {
    /* Reconcile once after every install, including a round trip through mixed
     * mode between scans. A normal press may have reached the ledger meanwhile. */
    state.previous_suppression=0;
    uint64_t mask=0;
    for(unsigned s=0;s<2;s++) {
        const struct gp_physical_axis *axes[2]={&state.mapping.stick[s].x,&state.mapping.stick[s].y};
        for(unsigned a=0;a<2;a++) {
            uint8_t n=axes[a]->negative.key,p=axes[a]->positive.key;
            if(n<64)mask|=UINT64_C(1)<<n;
            if(p<64)mask|=UINT64_C(1)<<p;
        }
        uint8_t key=state.mapping.trigger[s].key;if(key<64)mask|=UINT64_C(1)<<key;
    }
    for(unsigned i=0;i<GP_BUTTON_COUNT;i++)if(state.mapping.button[i]<64)mask|=UINT64_C(1)<<state.mapping.button[i];
    for(unsigned i=0;i<4;i++)if(state.mapping.dpad[i]<64)mask|=UINT64_C(1)<<state.mapping.dpad[i];
    state.bound_keys=mask;
    capture_keyboard_rearm();
    keyboard_reconcile_request();
}
static void capture_keyboard_rearm(void) {
    uint32_t saved=irq_lock();
    const uint64_t blocked=state.usb_enabled && state.mapping.mode==GP_CONTROLLER_ONLY ? state.bound_keys : 0;
    uint64_t removed=state.controller_suppression&~blocked;
    state.controller_suppression=blocked;
    while(removed) {
        const unsigned key=pop_lowest_key(&removed);
        if(load8(key_record(key)+STOCK_RECORD_LATCH)&1u)
            state.keyboard_rearm|=UINT64_C(1)<<key;
    }
    irq_unlock(saved);
}
static inline uint64_t keyboard_suppression(void) {
    /* Input-task writes to these masks use the short interrupt lock. The
     * ADC advanced-action callback can observe a mask under a nested IRQ. */
#ifdef AE64_PROFILE_CYCLE
    return state.controller_suppression|state.keyboard_rearm|state.cycle.held;
#else
    return state.controller_suppression|state.keyboard_rearm;
#endif
}
static inline void keyboard_reconcile_request_locked(void) {
    if(state.initialized)state.keyboard_reconcile_attempts=KEYBOARD_RECONCILE_ATTEMPTS;
}
static void keyboard_reconcile_request(void) {
    uint32_t saved=irq_lock();
    keyboard_reconcile_request_locked();
    irq_unlock(saved);
}
static void keyboard_policy_update(void) {
    const uint64_t blocked=keyboard_suppression();
    if(blocked==state.previous_suppression)return;
    const uint64_t added=blocked&~state.previous_suppression;
    state.previous_suppression=blocked;
    if(!added)return;
    /* Native working ledger is usage/owner pairs; cached HID images, rings
     * and DMA-owned buffers are separate. Drain a newly suppressed source
     * once, regardless of its current layer/usage/event byte. */
    uint32_t saved=irq_lock();
    retire_owners_locked(added, false);
    socd_reconcile_suppression(blocked);
    uint32_t count=load32(STOCK_KEYBOARD_LEDGER_COUNT);
    uint32_t remaining=keyboard_policy_compact(RAM(STOCK_KEYBOARD_LEDGER),count,added);
    if(remaining!=count) {
        store32(STOCK_KEYBOARD_LEDGER_COUNT,remaining);store8(STOCK_KEYBOARD_LEDGER_DIRTY,1);
        keyboard_reconcile_request_locked();
    }
    irq_unlock(saved);
    fn_reconcile();fn_transition();
}

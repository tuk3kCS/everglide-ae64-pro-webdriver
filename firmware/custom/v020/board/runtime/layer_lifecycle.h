void board_keyboard_reset_hook(void) {
    /* This native routine clears both full ledgers on lifecycle/emergency
     * paths. Keep software action ownership in the same lifetime. */
#ifdef AE64_INPUT_CONCURRENCY
    const uint32_t saved=irq_lock();
    state.report_reset_generation++;
#endif
    reset_owners_locked();
    state.native_socd_release_owner=0;
    stock_keyboard_reset_original();
#ifdef AE64_NATIVE_USB
    if(managed_keyboard_usb())board_native_usb_keyboard_reset();
#endif
#ifdef AE64_INPUT_CONCURRENCY
    irq_unlock(saved);
#endif
}

void board_fn_release_cleanup(void) {
    /* Preserve tracked keyboard owners, including delegated SOCD. Report
     * queues and their cache remain with the stock composer and scheduler. */
    uint32_t saved=irq_lock();
    const uint64_t blocked=keyboard_suppression();
    retire_owners_locked(blocked, true);
    socd_reconcile_suppression(blocked);
    const uint64_t held=confirmed_owners_locked();
    volatile uint8_t *ledger=RAM(STOCK_KEYBOARD_LEDGER);
    const uint32_t count=load32(STOCK_KEYBOARD_LEDGER_COUNT);
    uint32_t kept=0;
    if(count<=KEYBOARD_POLICY_CAPACITY) {
        for(uint32_t i=0;i<count;i++) {
            const uint8_t owner=ledger[i*2u+1u];
            if(owner<1u||owner>64u||!(held&(UINT64_C(1)<<(owner-1u))))continue;
            if(kept!=i) {
                ledger[kept*2u]=ledger[i*2u];
                ledger[kept*2u+1u]=owner;
            }
            kept++;
        }
    }
    if(kept!=count) {
        store32(STOCK_KEYBOARD_LEDGER_COUNT,kept);
        store8(STOCK_KEYBOARD_LEDGER_DIRTY,1);
    }
    /* Retain the stock mouse/media/system release, without requesting a
     * keyboard report from its reset scratch. Skip the report ID bytes. */
    store8(KEYBOARD_REPORT_FLAGS+0x1bu,0);
    store8(KEYBOARD_REPORT_FLAGS+0x1cu,0);
    store16(KEYBOARD_REPORT_FLAGS+0x1eu,0);
    store8(KEYBOARD_REPORT_FLAGS+0x21u,0);
    store16(KEYBOARD_REPORT_FLAGS+0x22u,0);
    store8(KEYBOARD_REPORT_FLAGS+0x24u,0);
    store8(KEYBOARD_REPORT_FLAGS,load8(KEYBOARD_REPORT_FLAGS)|0x1cu);
    irq_unlock(saved);
    /* Cancel unrelated special actions as before. Preserve record state
     * for tracked ordinary and SOCD keys until their native release. */
    uintptr_t address=RECORD_BASE;
    for(unsigned slot=0;slot<STOCK_RECORD_SLOTS;slot++,address+=STOCK_RECORD_COLUMN_STRIDE) {
        const unsigned owner=physical_record_keys[slot];
        if(owner&&(held&(UINT64_C(1)<<(owner-1u))))continue;
        store32(address+0x34u,0);
        store16(address,load16(address)&(uint16_t)~2u);
    }
}

static inline void clear_fn_origin(unsigned key,uint64_t bit) {
    state.fn_origin[key]=0;
    state.fn_origin_keys&=~bit;
}

__attribute__((noinline)) static uint32_t resolve_tracked_action(uintptr_t address,uint32_t action,
                                                                 uint8_t key,uint8_t origin,
                                                                 uint64_t bit,uint64_t blocked) {
    if(state.socd_pressed&bit) {
        /* A new layer or advanced setting cannot reinterpret a held key. */
        if(load8(address+9)==11u)socd_end(key,blocked);
        return 0;
    }
    if(state.native_socd&bit) {
        if(load8(address+9)==11u)native_socd_end(address,key);
        return 0;
    }
    /* Leave scanner history intact, but do not dispatch a controller-only
     * source's packed Fn/media/mouse/macro action through the generic path. */
    if(blocked&bit) {
        if(origin)clear_fn_origin(key,bit);
        return 0;
    }
    if(origin) {
        /* Resolve release against the Fn action that was actually pressed,
         * even if the active layer now assigns this same key another action.
         * Native Fn release consumes idle 0, unlike ordinary key-up 11. */
        const uint8_t event=load8(address+9);
        if(!(load8(address+8)&1u) || event==11 || event==0) {
            store8(address+9,0);clear_fn_origin(key,bit);
        }
        return 0xf100u+origin;
    }
    const unsigned fn=action-0xf100u;
    if(fn<=3u) {
        /* The earlier policy snapshot already allowed this physical owner. */
        if(load8(address+9)==1u) {
            state.fn_tracking=true;
            if(!fn) {
                clear(state.fn_origin,sizeof(state.fn_origin));
                state.fn_origin_keys=0;
            } else {
                state.fn_origin[key]=(uint8_t)fn;
                state.fn_origin_keys|=bit;
            }
        }
    }
    return action;
}
uint32_t board_key_action(uintptr_t address,uint32_t action) {
    const uint8_t key=record_key(address);
    if(!state.initialized||key>=64)return action;
    const uint64_t bit=UINT64_C(1)<<key;
    const uint64_t blocked=keyboard_suppression();
    if((state.held_keys&bit)&&(!(blocked&bit)||load8(address+9)==11u))return state.held_action[key];
    const uint8_t origin=state.fn_origin[key];
    if(!((blocked|state.socd_pressed|state.native_socd)&bit)&&!origin&&action-0xf100u>3u)return action;
    return resolve_tracked_action(address,action,key,origin,bit,blocked);
}
__attribute__((noinline)) static void fn_reconcile_active(void) {
    uint8_t held=0;
    uint64_t pending=state.fn_origin_keys;
    const uint64_t blocked=pending?keyboard_suppression():0;
    while(pending) {
        const unsigned key=pop_lowest_key(&pending);
        const uint64_t bit=UINT64_C(1)<<key;
        if((blocked&bit)||!(load8(key_record(key)+STOCK_RECORD_LATCH)&1u))
            clear_fn_origin(key,bit);
        else held|=(uint8_t)(1u<<state.fn_origin[key]);
    }
    /* Four contiguous native RAM bytes, starting on a halfword boundary.
     * Fn0 clears owners. Only Fn1â€“3 can contribute held bits. */
    const uint16_t low=(uint16_t)((held&2u)<<7);
    const uint16_t high=(uint16_t)(((held>>2)&1u)|((held&8u)<<5));
    if(load16(STOCK_FN_HELD_BASE)!=low)store16(STOCK_FN_HELD_BASE,low);
    if(load16(STOCK_FN_HELD_BASE+2u)!=high)store16(STOCK_FN_HELD_BASE+2u,high);
    const uint8_t active=load8(STOCK_FN_ACTIVE_LAYER);
    if(active<1u||active>3u||!(held&(1u<<active))) {
        const uint8_t layer=(held&2u)?1u:(held&4u)?2u:(held&8u)?3u:0u;
        if(layer!=active)store8(STOCK_FN_ACTIVE_LAYER,layer);
    }
    const uint32_t flags=load32(STOCK_FLAGS);
    if((bool)(flags&STOCK_FLAG_FN_ACTIVE)!=(held!=0))
        store32(STOCK_FLAGS,flags^STOCK_FLAG_FN_ACTIVE);
    state.fn_tracking=held!=0;
}
static inline void fn_reconcile(void) {
    if(state.fn_tracking)fn_reconcile_active();
}
static void fn_transition(void) {
    /* Suppress only the display transition. Input still uses the real layer. */
    uint8_t layer=fn_display_enabled()?load8(STOCK_FN_ACTIVE_LAYER):0;
    if(layer!=state.fn_display_layer) {
        state.fn_display_layer=layer;
        /* Let the existing RGB task compose/send in its own DMA context. */
        store32(STOCK_RGB_REFRESH_AT,0);
    }
}
void board_key_process_hook(void) {
#ifdef AE64_PROFILE_CYCLE
    if(state.cycle.held)profile_cycle_mask_events();
#endif
    state.key_context=GP_NONE;START_STAGE(dispatch192);stock_key_process();FINISH_STAGE(DISPATCH192,dispatch192);state.key_context=GP_NONE;
    if(state.provisional194)expire_early194(true);
#ifdef AE64_PROFILE_CYCLE
    profile_cycle_rearm();
#endif
    if(state.initialized){
        /* Only input-task/profile code can set rearm bits. Keep the
         * native release observation and reconciliation request together. */
        if(state.keyboard_rearm) {
            uint32_t saved=irq_lock();
            const uint64_t rearm=state.keyboard_rearm;
            uint64_t pending=rearm;
            while(pending) {
                const unsigned key=pop_lowest_key(&pending);
                if(!(load8(key_record(key)+STOCK_RECORD_LATCH)&1u))
                    state.keyboard_rearm&=~(UINT64_C(1)<<key);
            }
            if(rearm!=state.keyboard_rearm)keyboard_reconcile_request_locked();
            irq_unlock(saved);
        }
        fn_reconcile();fn_transition();
    }
}

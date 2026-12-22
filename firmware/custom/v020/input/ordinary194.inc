/* A shortcut can see a down edge which the filtered scanner never latches.
 * Save just that action while it awaits confirmation. All mutations below
 * are serialized against the ADC IRQ. No walk of the whole keyboard. */
static inline void close_early194(unsigned k,uint32_t replacing) {
    const uint64_t bit=UINT64_C(1)<<k;
    if(!(state.provisional194&bit))return;
    const unsigned old=state.provisional_action194[k];
    state.provisional194&=~bit;
    if(old!=replacing)stock_key_release_action(old,PHYSICAL_TAG194+k);
}
static void expire_early194(void) {
    /* Age each pending edge independently on every scanner return. A live edit
     * to disabled/Fn can set a latch without any keyboard dispatch.
     * A torn snapshot can only defer a newly arrived bit to the next pass.
     * Recheck membership under the per-key lock before acting on it. */
    uint64_t keys=state.provisional194;
    while(keys) {
        const unsigned k=pop_lowest_key(&keys);
        const uint64_t bit=UINT64_C(1)<<k;
        const uint32_t saved=irq_lock();
        if((state.provisional194&bit) &&
           (tentative_elapsed(timer192(),state.started20[k]) || !--state.grace194[k]))
            close_early194(k,0);
        irq_unlock(saved);
    }
}
/* Both physical release entry points follow the same interruption contract. */
static inline void release_provisional(unsigned key,uint32_t action) {
    const uint32_t saved=irq_lock();
    close_early194(key,action);
    irq_unlock(saved);
}
/* +744c: s11 is the physical record. Publish the press-time action and
 * mask together, before entering the native key/packed-modifier code.
 * Never recover a physical owner from a mutable global or by HID usage. */
void record_press194(uint32_t action,uint32_t owner,uintptr_t address) {
    if(keyboard_action(action)) {
        const unsigned key=record_key(address);
        if(key>=64 || !state.initialized)return;
        const uint64_t bit=UINT64_C(1)<<key;
        const uint32_t saved=irq_lock();
        const bool allowed=!(keyboard_suppression()&bit);
        close_early194(key,allowed?action:0);
        if(allowed) {
            state.held_action[key]=(uint16_t)action;
            state.held_keys|=bit;
        }
        irq_unlock(saved);
        if(!allowed)return;
        owner=PHYSICAL_TAG194+key;
    }
    stock_key_press_action(action,owner);
}
/* Fallback +75c8 can release an early ADC-only press without held_keys. */
void record_release194(uint32_t action,uint32_t owner,uintptr_t address) {
    if(keyboard_action(action)) {
        const unsigned key=record_key(address);
        if(key>=64)return;
        release_provisional(key,action);
        owner=PHYSICAL_TAG194+key;
    }
    stock_key_release_action(action,owner);
}
/* +79b8/+79e2: a4 has been overwritten by the edge type. a6 still
 * points at the exact 46-byte configuration row passed to +7968. */
static inline unsigned settings_key194(uintptr_t settings) {
    const uintptr_t delta=settings-STOCK_ADVANCED_BASE;
    if(delta>=126u*STOCK_ADVANCED_COLUMN_STRIDE || delta%STOCK_ADVANCED_COLUMN_STRIDE)return GP_NONE;
    return physical_record_keys[delta/STOCK_ADVANCED_COLUMN_STRIDE]-1u;
}
void adc_press194(uint32_t action,uint32_t owner,uintptr_t settings) {
    if(keyboard_action(action)) {
        const unsigned key=settings_key194(settings);
        if(key>=64 || !state.initialized)return;
        const uint64_t bit=UINT64_C(1)<<key;
        if(!load8(settings+STOCK_ADVANCED_TYPE)) {
            if(state.held_keys&bit) {
                if(state.held_action[key]!=action)return;
            } else {
                const uint32_t saved=irq_lock();
                if((state.provisional194&bit) && state.provisional_action194[key]!=action)
                    close_early194(key,action);
                /* The ADC may repeat the same edge before confirmation.
                 * A repeat does not grant a fresh lifetime. */
                if(!(state.provisional194&bit)) {
                    state.provisional_action194[key]=(uint16_t)action;
                    state.started20[key]=timer192();
                    state.grace194[key]=EARLY_SCAN_CAP;
                    state.provisional194|=bit;
                }
                irq_unlock(saved);
            }
        }
        owner=PHYSICAL_TAG194+key;
    }
    stock_key_press_action(action,owner);
}
void adc_release194(uint32_t action,uint32_t owner,uintptr_t settings) {
    if(keyboard_action(action)) {
        const unsigned key=settings_key194(settings);
        if(key>=64)return;
        release_provisional(key,action);
        owner=PHYSICAL_TAG194+key;
    }
    stock_key_release_action(action,owner);
}

static unsigned pop_lowest_key(uint64_t *keys) {
    const uint64_t pending=*keys;
    const unsigned key=(unsigned)__builtin_ctzll(pending);
    *keys=pending&(pending-1u);
    return key;
}
#ifdef AE64_PROFILE_CYCLE
static bool profile_cycle_input_blocked(void) {
    return state.suspended || state.usb_phase || state.usb_reset_pending ||
        (load32(STOCK_FLAGS)&STOCK_PROFILE_ACTION_BLOCK);
}

static void profile_cycle_expire(uint32_t now) {
    if(state.cycle.lease_token&&(uint32_t)(now-state.cycle.lease_at)>CONFIG_TIMEOUT_MS)
        state.cycle.lease_token=0;
    if(state.cycle.native_write&&(uint32_t)(now-state.cycle.native_write_at)>CONFIG_TIMEOUT_MS)
        state.cycle.native_write=false;
}

static bool profile_cycle_protected(void) {
    const uint32_t now=stock_tick();
    profile_cycle_expire(now);
    config_expire(UPLOAD_WORKSPACE,now);
    /* The native deferred service clears these words only after its
     * delayed saves. Changing slots could otherwise save to a new slot. */
    return profile_cycle_input_blocked() || state.cycle.lease_token ||
        state.cycle.native_write || UPLOAD_ACTIVE ||
        (load32(STOCK_DEFERRED_FLAGS)&0xffu) || load32(STOCK_RGB_DEADLINE) ||
        load32(STOCK_ADVANCED_DEADLINE) || load32(STOCK_KEYMAP_DEADLINE) || load32(STOCK_MACRO_DEADLINE);
}

void board_profile_cycle(uintptr_t address) {
    const uint8_t key=record_key(address);
    if(!state.initialized||key>=GP_KEY_COUNT||load8(address+9u)!=1u ||
       !(load8(address+STOCK_RECORD_LATCH)&1u))return;
    const uint64_t bit=UINT64_C(1)<<key;
    const uint32_t saved=irq_lock();
    if(keyboard_suppression()&bit) {
        irq_unlock(saved);return;
    }
    state.cycle.held|=bit;
    irq_unlock(saved);
    /* All native callers of the special dispatcher run in the key task.
     * Consume a rejected press as well, so a held key cannot run later. */
    const uint8_t active=load8(STOCK_ACTIVE_PROFILE);
    if(active>=STOCK_PROFILE_COUNT||active!=state.profile||profile_cycle_protected())return;
    if(!state.cycle.pending)state.cycle.expected_slot=active;
    if(state.cycle.expected_slot==active&&state.cycle.pending<GP_KEY_COUNT)
        state.cycle.pending++;
}

void board_profile_note_release(uintptr_t address) {
    /* Reached only from the native scanner's event-11 publication.
     * An idle byte, an ADC exceptional callback or a cleared latch is
     * insufficient to finish a consumed press. */
    if(!state.cycle.held)return;
    const uint8_t key=record_key(address);
    if(key<GP_KEY_COUNT)state.cycle.released|=state.cycle.held&(UINT64_C(1)<<key);
}

static void profile_cycle_mask_events(void) {
    uint64_t pending=state.cycle.held;
    while(pending) {
        const uintptr_t address=key_record(pop_lowest_key(&pending));
        /* Disable the source's event and both timed dispatch gates in the
         * destination profile. Leave the scanner's latch and travel alone.
         * The ADC callback can still publish +9, but the suppressed advanced
         * entry cannot rearm the cleared dispatch flags or deadline. */
        store8(address+9u,0);
        store16(address,load16(address)&(uint16_t)~0x82u);
        store32(address+0x34u,0);
        store32(address+0x38u,0);
    }
}

static void profile_cycle_rearm(void) {
    if(!state.cycle.released)return;
    const uint32_t saved=irq_lock();
    state.cycle.held&=~state.cycle.released;
    state.cycle.released=0;
    irq_unlock(saved);
}

void board_profile_deferred(void) {
    if(state.cycle.pending) {
        const uint8_t active=load8(STOCK_ACTIVE_PROFILE);
        if(active>=STOCK_PROFILE_COUNT||active!=state.profile||active!=state.cycle.expected_slot||
           profile_cycle_protected())state.cycle.pending=0;
        else {
            const uint8_t next=(active+1u)&3u;
            /* Only the event byte is consumed. The vendor service has already
             * run in this iteration, and the normal deferred loader runs next. */
            const uint8_t press[10]={0,0,0,0,0,0,0,0,0,1};
            state.cycle.pending--;
            state.cycle.expected_slot=next;
            switch(next) {
                case 0: stock_profile_one(press);break;
                case 1: stock_profile_two(press);break;
                case 2: stock_profile_three(press);break;
                case 3: stock_profile_four(press);break;
            }
        }
    }
    stock_profile_deferred();
    /* A late rearm can skip +db2a. Never carry colors to a later
     * keymap write. Finish this due save or cancel on profile change. */
    if(due_main_owner)flush_due_main();
}

static bool profile_cycle_lease(const uint8_t *q,uint8_t *r) {
    if(q[0]!=0x10||q[1]!=PROFILE_CYCLE_LEASE_COMMAND||
       q[4]!='A'||q[5]!='G'||q[6]!='P'||q[7]!='1')return false;
    clear(r,64);copy(r,q,8);
    const uint8_t slot=q[10];
    const uint32_t token=(uint32_t)q[11]|((uint32_t)q[12]<<8)|((uint32_t)q[13]<<16)|((uint32_t)q[14]<<24);
    if(q[2]!=1||q[8]>1||q[9]!=5||slot>=STOCK_PROFILE_COUNT||!token) {
        r[8]=GP_VENDOR_FORMAT;return true;
    }
    const uint32_t now=stock_tick();
    profile_cycle_expire(now);
    config_expire(UPLOAD_WORKSPACE,now);
    const bool mine=state.cycle.lease_token==token&&state.cycle.lease_slot==slot;
    if(!q[8]) {
        if(mine)state.cycle.lease_token=0;
        else if(state.cycle.lease_token)r[8]=GP_VENDOR_CONFLICT;
    } else if((!mine&&(state.cycle.lease_token||state.cycle.native_write||
                       UPLOAD_ACTIVE))||slot!=load8(STOCK_ACTIVE_PROFILE)||
              slot!=state.profile||profile_cycle_input_blocked()||
              (load32(STOCK_DEFERRED_FLAGS)&STOCK_PROFILE_SWITCH_PENDING))r[8]=GP_VENDOR_CONFLICT;
    else {
        state.cycle.lease_slot=slot;
        state.cycle.lease_at=now;
        state.cycle.lease_token=token;
    }
    return true;
}

static void profile_cycle_observe_native_write(const uint8_t *request) {
    const unsigned family=request[0],command=request[1],sub=request[2];
    if((family==2u&&(command==2u||(command==3u&&sub==4u))) ||
       (family==3u&&(command==2u||command==4u)) ||
       ((family==4u||family==6u)&&command==2u) ||
       ((family==5u||family==7u)&&(command==2u||command==4u)) ||
       (family==8u&&command==1u)) {
        const uint32_t now=stock_tick();
        profile_cycle_expire(now);
        if(!state.cycle.lease_token) {
            state.cycle.native_write_at=now;
            state.cycle.native_write=true;
        }
    }
}
#endif

void board_key_context(uintptr_t address) { state.key_context=record_key(address); }
#include "owners194.inc"
void board_advanced_key_hook(uintptr_t address,uintptr_t settings,uint32_t owner) {
    uint8_t previous=state.key_context;board_key_context(address);
    if(!state.initialized || state.key_context>=64 ||
       !(keyboard_suppression()&(UINT64_C(1)<<state.key_context)))
        stock_advanced_key_original(address,settings,owner);
    state.key_context=previous;
}
static bool keyboard_action(uint32_t action);

static void socd_set_output(uint8_t key,bool pressed) {
    const uint64_t bit=UINT64_C(1)<<key;
    if(pressed==(bool)((state.socd_output&bit)!=0))return;
    const uint8_t previous=state.key_context;
    state.key_context=key;
    if(pressed) {
        stock_key_press_action(state.held_action[key],key+1u);
        state.socd_output|=bit;
    } else {
        stock_key_release_action(state.held_action[key],key+1u);
        state.socd_output&=~bit;
    }
    state.key_context=previous;
}

static bool socd_pair_live(uint8_t key,uint8_t partner) {
    return (state.socd_pressed&(UINT64_C(1)<<partner))&&state.socd_partner[partner]==key;
}

static void socd_end(uint8_t key,uint64_t blocked) {
    const uint64_t bit=UINT64_C(1)<<key;
    const bool was_output=(state.socd_output&bit)!=0;
    state.socd_pressed&=~bit;
    socd_set_output(key,false);
    const uint8_t partner=state.socd_partner[key];
    if(was_output&&socd_pair_live(key,partner)&&!(blocked&(UINT64_C(1)<<partner))&&
       (load8(key_record(partner)+STOCK_RECORD_LATCH)&1u))socd_set_output(partner,true);
}

static void socd_reconcile_suppression(uint64_t blocked) {
    uint64_t removed=state.socd_pressed&blocked;
    while(removed)socd_end((uint8_t)pop_lowest_key(&removed),blocked);
}

void board_native_socd_release(uint32_t action,uint32_t owner) {
    const uint8_t previous=state.key_context;
    if(state.native_socd_release_owner) {
        const uint8_t key=state.native_socd_release_owner-1u;
        if((state.held_keys|state.socd_pressed)&(UINT64_C(1)<<key))return;
        state.key_context=key;
    }
    stock_key_release_action(action,owner);
    state.key_context=previous;
}

static void native_socd_end(uintptr_t address,uint8_t key) {
    const uint8_t previous=state.key_context;
    state.native_socd&=~(UINT64_C(1)<<key);
    state.key_context=key;
    stock_key_release_action(state.held_action[key],key+1u);
    state.key_context=previous;
    /* Match the native event-11 path even when Fn bypasses its dispatcher. */
    store16(address,load16(address)&(uint16_t)~0x80u);
    store32(STOCK_FLAGS,load32(STOCK_FLAGS)|STOCK_FLAG_SCAN_EVENT);
}

static void socd_delegate(uintptr_t address,uintptr_t settings,uint32_t owner,uint8_t key,
                          uint8_t event,uint8_t strategy,uint64_t blocked) {
    const uint64_t bit=UINT64_C(1)<<key;
    if((blocked&bit)&&event!=11u)return;
    const unsigned row=load8(settings+STOCK_SOCD_PARTNER_ROW);
    const unsigned col=load8(settings+STOCK_SOCD_PARTNER_COLUMN);
    const uint8_t other_key=row<6u&&col<21u?matrix_record_key(row,col):GP_NONE;
    const uint8_t previous=state.key_context, previous_target=state.native_socd_release_owner;
    state.key_context=key;
    state.native_socd_release_owner=0;
    if(other_key<64&&other_key!=key) {
        if(event==1u&&strategy<2u)state.native_socd_release_owner=other_key+1u;
        if((event==1u||event==2u)&&!(state.native_socd&bit)) {
            const uint16_t action=load16(settings+STOCK_SOCD_ACTION);
            if(keyboard_action(action)) {
                state.held_action[key]=action;
                state.socd_partner[key]=other_key;
                state.native_socd|=bit;
            }
        }
    }
    stock_socd_action(address,settings,owner);
    state.native_socd_release_owner=previous_target;
    state.key_context=previous;
}

static void native_socd_cancel(uint64_t owners) {
    if(!owners)return;
    uint32_t saved=irq_lock();
    state.native_socd&=~owners;
    uint64_t pending=owners;
    while(pending) {
        const unsigned key=pop_lowest_key(&pending);
        if(load8(key_record(key)+STOCK_RECORD_LATCH)&1u)
            state.keyboard_rearm|=UINT64_C(1)<<key;
    }
    const uint32_t count=load32(STOCK_KEYBOARD_LEDGER_COUNT);
    const uint32_t kept=keyboard_policy_compact(RAM(STOCK_KEYBOARD_LEDGER),count,owners);
    if(kept!=count) {
        store32(STOCK_KEYBOARD_LEDGER_COUNT,kept);
        store8(STOCK_KEYBOARD_LEDGER_DIRTY,1);
        keyboard_reconcile_request_locked();
    }
    irq_unlock(saved);
}

uintptr_t board_advanced_config_copy(uintptr_t destination,uintptr_t source,uint32_t length) {
    /* The accepted 06:02 writer has just set the type byte and is replacing
     * its 16-byte advanced payload. Native SOCD uses that mutable payload.
     * End the affected delegated lifetimes before it changes. */
    if(state.native_socd&&(length==16u||length==13u)&&destination>=STOCK_ADVANCED_BASE+STOCK_SOCD_PARTNER_ROW) {
        const uintptr_t offset=destination-(STOCK_ADVANCED_BASE+STOCK_SOCD_PARTNER_ROW);
        const unsigned row=offset/STOCK_ADVANCED_ROW_STRIDE;
        const unsigned column_offset=offset%STOCK_ADVANCED_ROW_STRIDE;
        const unsigned col=column_offset/STOCK_ADVANCED_COLUMN_STRIDE;
        if(row<6u&&col<21u&&column_offset%STOCK_ADVANCED_COLUMN_STRIDE==0u) {
            const uintptr_t settings=destination-STOCK_SOCD_PARTNER_ROW;
            if(load8(settings+STOCK_ADVANCED_TYPE)==STOCK_ADVANCED_SOCD) {
                unsigned i=0;
                while(i<length&&load8(destination+i)==load8(source+i))i++;
                if(i==length)return stock_advanced_config_copy_original(destination,source,length);
            }
            const uint8_t target=matrix_record_key(row,col);
            uint64_t affected=0;
            uint64_t pending=state.native_socd;
            while(pending) {
                const unsigned key=pop_lowest_key(&pending);
                if(key==target||state.socd_partner[key]==target)affected|=UINT64_C(1)<<key;
            }
            native_socd_cancel(affected);
        }
    }
    return stock_advanced_config_copy_original(destination,source,length);
}

void board_socd_hook(uintptr_t address,uintptr_t settings,uint32_t owner) {
    if(!state.initialized) {
        stock_socd_action(address,settings,owner);
        return;
    }
    const uint8_t key=record_key(address);
    if(key>=64)return;
    const uint8_t event=load8(address+9);
    const uint64_t self=UINT64_C(1)<<key,blocked=keyboard_suppression();
    if(state.socd_pressed&self) {
        if(event==11u)socd_end(key,blocked);
        return;
    }
    if(event==11u&&(state.native_socd&self)) {
        native_socd_end(address,key);
        return;
    }
    const uint8_t strategy=load8(settings+STOCK_SOCD_STRATEGY);
    if(strategy!=0) {
        socd_delegate(address,settings,owner,key,event,strategy,blocked);
        return;
    }
    if(event!=1u&&event!=2u&&event!=11u)return;
    const unsigned row=load8(settings+STOCK_SOCD_PARTNER_ROW);
    const unsigned col=load8(settings+STOCK_SOCD_PARTNER_COLUMN);
    if(row<1u||row>=6u||col>=21u)return;
    const uint8_t other_key=matrix_record_key(row,col);
    if(other_key>=64||other_key==key)return;
    const uintptr_t other_settings=STOCK_ADVANCED_BASE+row*STOCK_ADVANCED_ROW_STRIDE+
                                   col*STOCK_ADVANCED_COLUMN_STRIDE;
    const uint16_t action=load16(settings+STOCK_SOCD_ACTION);
    const uint16_t other_action=load16(settings+STOCK_SOCD_PARTNER_ACTION);
    if(!keyboard_action(action)||!keyboard_action(other_action)) {
        socd_delegate(address,settings,owner,key,event,strategy,blocked);
        return;
    }
    if(event!=1u||(blocked&self))return;
    const unsigned other_row=load8(other_settings+STOCK_SOCD_PARTNER_ROW);
    const unsigned other_col=load8(other_settings+STOCK_SOCD_PARTNER_COLUMN);
    if(load8(other_settings+STOCK_ADVANCED_TYPE)!=STOCK_ADVANCED_SOCD||
       load8(other_settings+STOCK_SOCD_STRATEGY)!=0||other_row>=6u||other_col>=21u||
       matrix_record_key(other_row,other_col)!=key||load16(other_settings+STOCK_SOCD_ACTION)!=other_action||
       load16(other_settings+STOCK_SOCD_PARTNER_ACTION)!=action)return;

    /* Existing lifetimes keep their original action and partner. A newly
     * configured pair resolves only for new edges and cannot steal an old
     * partner from a different, still-held pair. */
    state.held_action[key]=action;
    state.socd_partner[key]=other_key;
    state.socd_pressed|=self;
    if(socd_pair_live(key,other_key))socd_set_output(other_key,false);
    socd_set_output(key,true);
}

/* Included by the generated board_port.c to share the Endgame owner state. */
unsigned v19_dispatch_kind(uintptr_t address) {
    board_key_context(address);
    const uint8_t k=state.key_context;
    if(!state.initialized || k>=64)return 0;
    const uint64_t bit=UINT64_C(1)<<k;
    if(keyboard_suppression()&bit)return 2;
    return board_key_has_lock() || state.fn_origin[k];
}

unsigned v19_can_press(uintptr_t address) {
    unsigned down=load8(address+8)&1u;
    if(!down || !state.initialized)return down;
    const uint8_t k=record_key(address);
    return k<64 && !(keyboard_suppression()&(UINT64_C(1)<<k));
}

void v19_press_member(unsigned action,unsigned owner,unsigned row,unsigned col) {
    const uint8_t previous=state.key_context;
    state.key_context=matrix_record_key(row,col);
    stock_key_press_action(action,owner);
    if(state.initialized && state.key_context<64 && keyboard_action(action))
        state.triple_output|=UINT64_C(1)<<state.key_context;
    state.key_context=previous;
}

/* +5b52 has one cached anchor and an output ordinal 1..3. Never
 * reconstruct the released owner's action from mutable configuration. */
void v19_group_release(unsigned row,unsigned col,uintptr_t group) {
    const unsigned member=load8(group+19)-1u;
    if(member<3u) {
        if(member) {
            row=load8(group+2u*member-2u);
            col=load8(group+2u*member-1u);
        }
        if(row<6 && col<21) {
            const uint8_t previous=state.key_context;
            state.key_context=matrix_record_key(row,col);
            stock_key_release_action(load16(group+4u+2u*member),(row+1u)*(col+1u));
            if(state.key_context<64)state.triple_output&=~(UINT64_C(1)<<state.key_context);
            state.key_context=previous;
        }
    }
    store8(group+19,0);
}

/* The native layer switch marks each affected record as newly pressed.
 * Avoid reinterpreting a held Fn action as a group member or vice versa. */
unsigned v19_defer_transition(uintptr_t group,unsigned row,unsigned col) {
    if(!state.initialized)return 0;
    if(load8(group+14))return load8(group+15)!=0;
    uint64_t held=state.held_keys|state.socd_pressed|state.native_socd|state.fn_origin_keys;
    if(!held)return 0;
    for(unsigned i=0;i<3;i++) {
        if(i) {
            row=load8(group+i*2u-2u);
            col=load8(group+i*2u-1u);
        }
        if(row<6 && col<21) {
            uint8_t k=matrix_record_key(row,col);
            if(k<64 && (held&(UINT64_C(1)<<k)))return 1;
        }
    }
    return 0;
}

void v19_release_member(unsigned action,unsigned owner,uintptr_t address) {
    const uint8_t previous=state.key_context;
    const uint8_t k=record_key(address);
    if(k<64 && ((state.held_keys|state.socd_pressed|state.native_socd)&(UINT64_C(1)<<k)))return;
    state.key_context=k;
    stock_key_release_action(action,owner);
    state.key_context=previous;
}

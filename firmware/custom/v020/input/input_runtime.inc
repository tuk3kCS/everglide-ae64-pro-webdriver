/* Included by the board runtime to share the Endgame owner state. */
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

/* The native scanner can change a latch without setting the dirty bit.
 * A dirty-only queue would miss RT, controller suppression and rearm.
 * Read the effective inputs, never infer a release from key travel. */
static inline unsigned group_sample20(unsigned slot,uint64_t blocked) {
    const uintptr_t a=RECORD_BASE+STOCK_RECORD_COLUMN_STRIDE*slot;
    unsigned down=load8(a+STOCK_RECORD_LATCH)&1u;
    if(down && blocked) {
        const unsigned key=physical_record_keys[slot]-1u;
        down=key<64 && !(blocked&(UINT64_C(1)<<key));
    }
    if(down && (load8(a)&0x10u))down=0;
    store8(a,load8(a)&0x7du);
    return down;
}

/* Two bits per ordinal. Only permutations with no gaps or duplicates
 * can be stable. Check the whole history in one lookup, even when the
 * winning member did not change. Empty history is checked separately. */
#define ORDER20(a,b,c) [(a)+4*(b)+16*(c)]
static const uint8_t group_masks20[64]={
    ORDER20(0,3,3)=1, ORDER20(1,3,3)=2, ORDER20(2,3,3)=4,
    ORDER20(0,1,3)=3, ORDER20(1,0,3)=3, ORDER20(0,2,3)=5,
    ORDER20(2,0,3)=5, ORDER20(1,2,3)=6, ORDER20(2,1,3)=6,
    ORDER20(0,1,2)=7, ORDER20(0,2,1)=7, ORDER20(1,0,2)=7,
    ORDER20(1,2,0)=7, ORDER20(2,0,1)=7, ORDER20(2,1,0)=7
};
#undef ORDER20

/* The validated native 13-byte group copy is the configuration cache.
 * The anchor and its two ordered slots give direct membership, and the
 * precomputed physical_record_keys table maps each slot to policy bits.
 * No duplicate routes survive a profile/config change. Pass 0 to skip,
 * 1 to retry through the complete native path, or 8 | mask to consume a
 * pending edge now. +6fca has no timer or extra16 read. Every SOCD edge
 * is due this scan. Timed actions keep their own native deadlines. */
unsigned v20_group_event(uintptr_t group,unsigned row,unsigned col) {
    const unsigned k=STOCK_RECORD_SLOT(row,col);
    const uint32_t coords=load32(group);
    const unsigned mode=load8(group+12);
    const unsigned x=coords&255u, y=(coords>>8)&255u;
    const unsigned z=(coords>>16)&255u, w=coords>>24;
    if(x>=6 || y>=21 || z>=6 || w>=21 || mode>3)return 1;
    const unsigned b=STOCK_RECORD_SLOT(x,y), d=STOCK_RECORD_SLOT(z,w);
    if(b==k || d==k || b==d || !physical_record_keys[k] ||
       !physical_record_keys[b] || !physical_record_keys[d])return 1;

    store32(STOCK_FLAGS,load32(STOCK_FLAGS)|1u);
    const uint64_t blocked=state.initialized ? keyboard_suppression() : 0;
    const unsigned a0=group_sample20(k,blocked);
    const unsigned a1=group_sample20(b,blocked);
    const unsigned a2=group_sample20(d,blocked);
    const unsigned mask=a0|(a1<<1)|(a2<<2);
    if(mask!=load8(group+15))return 8u|mask;

    /* A reset, inconsistent winner or missing history also needs a pass.
     * History contains zero-based ordinals padded with 3, winner is 1..3.
     * Leave reordering, actual actions, ownership and release to stock. */
    const uint32_t history=load32(group+16);
    if(!mask)return history==0x00030303u ? 0 : 8u;
    const unsigned order=(history&3u)|((history>>6)&12u)|((history>>12)&48u);
    if((history&0xfcfcfcu) || group_masks20[order]!=mask)return 8u|mask;
    unsigned expected=(history&3u)+1u;
    if(mode==1 && a0)expected=1;
    if(mode==2 && a1)expected=2;
    if(mode==3 && (mask&(mask-1)))expected=0;
    return expected==(history>>24) ? 0 : (8u|mask);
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

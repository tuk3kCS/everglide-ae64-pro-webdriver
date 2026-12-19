/* SPDX-License-Identifier: MIT
 * XS117 013 ordinary keyboard dispatch. The native owner at entry is a
 * non-unique row/column product. Carry the validated physical identity in
 * a1 through stock +597e/+5a8a and their modifier loops. The stock ABI
 * forwards all 32 bits for keyboard usages. Untagged callers retain their
 * existing context semantics (macros, groups, timed and special actions).
 * Strip the private tag BEFORE entering either native byte ledger. */
#define PHYSICAL_TAG194 0x100u
static inline unsigned owner_key194(uint32_t owner) {
    const unsigned id=owner-PHYSICAL_TAG194;
    if(id<64)return id;
    return state.initialized?state.key_context:GP_NONE;
}
void board_keyboard_press_hook(uint32_t usage,uint32_t owner) {
    const unsigned key=owner_key194(owner);
    if(key<64) {
        if(state.initialized && (keyboard_suppression()&(UINT64_C(1)<<key)))return;
        owner=key+1u;
    }
    const uint32_t saved=irq_lock();
    if(load32(STOCK_KEYBOARD_LEDGER_COUNT)<=KEYBOARD_POLICY_CAPACITY)
        stock_keyboard_press_original(usage,owner);
    irq_unlock(saved);
}
void board_keyboard_release_hook(uint32_t usage,uint32_t owner) {
    const unsigned key=owner_key194(owner);
    if(key<64)owner=key+1u;
    const uint32_t saved=irq_lock();
    if(load32(STOCK_KEYBOARD_LEDGER_COUNT)<=KEYBOARD_POLICY_CAPACITY)
        stock_keyboard_release_original(usage,owner);
    irq_unlock(saved);
}

static bool keyboard_action(uint32_t action) {
    const uint8_t usage=(uint8_t)action;
    const uint32_t kind=action&0xf000u;
    const bool emits_usage=(usage>=4u&&usage<=0x73u) ||
        (usage>=0x87u&&usage<=0x98u) || (usage>=0xe0u&&usage<=0xe7u);
    return (kind==0&&emits_usage) || (kind==0x1000u&&(emits_usage||(action&0xf00u)));
}

#include "ordinary194.inc"
bool board_key_has_lock(void) {
    const uint8_t key=state.key_context;
    if(!state.initialized||key>=64)return false;
    const uint64_t bit=UINT64_C(1)<<key;
    /* Native strategies still drive their Main-layer down/hold decisions. */
    return ((state.held_keys|state.socd_pressed)&bit) ||
        ((state.native_socd&bit)&&load8(key_record(key)+9)==11u);
}

bool board_key_release_action(uintptr_t address,uint32_t owner) {
    const uint8_t key=record_key(address);
    if(!state.initialized||key>=64)return false;
    const uint64_t bit=UINT64_C(1)<<key;
    if(!(state.held_keys&bit)||address!=key_record(key))return false;
    state.held_keys&=~bit;
    (void)owner;stock_key_release_action(state.held_action[key],PHYSICAL_TAG194+key);
    return true;
}

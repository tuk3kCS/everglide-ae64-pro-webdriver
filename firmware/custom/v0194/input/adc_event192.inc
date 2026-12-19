/* Preserve the scanner's event byte across the IRQ shortcut. At +7ccc
 * the enclosing frame saved ra. a3 is dead until +7ce8. Its incoming value
 * is not part of the original three-argument call. */
__attribute__((naked)) void adc_save_event192(void) {
    __asm__ volatile("lbu a3,9(a0)\n sb a4,9(a0)\n ret\n");
}
void adc_dispatch192(uintptr_t address,uintptr_t settings,unsigned owner,unsigned previous) {
    /* An IRQ can arrive during USB state construction. The early helper
     * must not publish a factory token before physical ownership exists.
     * Leave the pending scanner event intact for normal processing. */
    if(!state.initialized){store8(address+9,previous);return;}
    const uint8_t k=record_key(address);
    const uint8_t edge=load8(address+9);
    bool preserve=false;
    if(k<64 && !load8(settings+STOCK_ADVANCED_TYPE)) {
        const uint64_t bit=UINT64_C(1)<<k;
        const unsigned bank=load8(0x836c1u),layer=load8(0x836b4u);
        /* Limit the new press path to ordinary keyboard and packed modifier usages. The factory
         * deduplicates an exact (usage, owner) pair at +5964. Leave macros,
         * advanced actions and other native side effects alone. */
        if(bank<2 && layer<4) {
            unsigned action=load16(settings+8*bank+2*layer);
            preserve=keyboard_action(action);
            /* A deeper excursion after a live remap must not add the new
             * usage to an existing press. Its old usage stays scanner-owned.
             * Do not swallow releases or the enclosing USB consumer call. */
            if(preserve && edge==1 && (state.held_keys&bit) && state.held_action[k]!=action) {
                store8(address+9,previous);
                return;
            }
        }
        if(edge==11 && (state.held_keys&bit))preserve=true;
    }
    board_advanced_key_hook(address,settings,owner);
    if(preserve && load8(address+9)==edge)store8(address+9,previous);
}

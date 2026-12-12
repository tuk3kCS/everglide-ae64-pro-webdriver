/* SPDX-License-Identifier: MIT */
#include "power_on_keymap.h"
#include "stock_physical_records.h"
#include "stock_profile_abi.h"

#define STOCK_OS_BANK UINT32_C(0x82ba9)
#define STOCK_MAC_MAIN_OFFSET 8u
#define STOCK_ADC_SELECTORS UINT32_C(0x8003b638)
#define STOCK_ADC_ABSENT UINT16_MAX

uint8_t board_power_on_keymap_profile(void) {
    const uint8_t profile=*(const volatile uint8_t *)(uintptr_t)STOCK_ACTIVE_PROFILE;
    return profile<STOCK_PROFILE_COUNT?profile:POWER_ON_KEYMAP_UNKNOWN_INDEX;
}

uint8_t board_power_on_keymap_bank(void) {
    const uint8_t bank=*(const volatile uint8_t *)(uintptr_t)STOCK_OS_BANK;
    return bank<=1u?bank:POWER_ON_KEYMAP_UNKNOWN_INDEX;
}

uint8_t board_power_on_keymap_slot(void) {
    const uint8_t profile=board_power_on_keymap_profile();
    const uint8_t bank=board_power_on_keymap_bank();
    if(profile==POWER_ON_KEYMAP_UNKNOWN_INDEX||bank==POWER_ON_KEYMAP_UNKNOWN_INDEX)return POWER_ON_KEYMAP_NO_SLOT;

    /* The native loader has already selected and validated the stored profile.
     * If its keymap signatures are missing, it installs the factory defaults,
     * which contain no POWER_ON_SAFE_MODE_ACTION in either bank. */
    const uintptr_t main_base=STOCK_ADVANCED_BASE+bank*STOCK_MAC_MAIN_OFFSET;
    const volatile uint16_t *selectors=(const volatile uint16_t *)(uintptr_t)STOCK_ADC_SELECTORS;
    uint8_t selected=POWER_ON_KEYMAP_NO_SLOT;
    for(unsigned slot=0;slot<STOCK_RECORD_SLOTS;slot++) {
        if(selectors[slot]==STOCK_ADC_ABSENT)continue;
        const volatile uint16_t *action=(const volatile uint16_t *)(main_base+slot*STOCK_ADVANCED_COLUMN_STRIDE);
        if(*action!=POWER_ON_SAFE_MODE_ACTION)continue;
        if(selected!=POWER_ON_KEYMAP_NO_SLOT)return POWER_ON_KEYMAP_NO_SLOT;
        selected=(uint8_t)slot;
    }
    return selected;
}

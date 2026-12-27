/* SPDX-License-Identifier: MIT */
#ifndef AE64_POWER_ON_KEYMAP_H
#define AE64_POWER_ON_KEYMAP_H

#include <stdint.h>

#define POWER_ON_SAFE_MODE_ACTION UINT16_C(0xF20B)
#define POWER_ON_KEYMAP_NO_SLOT UINT8_MAX
#define POWER_ON_KEYMAP_UNKNOWN_INDEX UINT8_MAX
#define POWER_ON_ESCAPE_SLOT 21u
#define POWER_ON_SPACE_SLOT 111u

/* Snapshots of the validated native indices, or UNKNOWN_INDEX. */
uint8_t board_power_on_keymap_profile(void);
uint8_t board_power_on_keymap_bank(void);

/* Native matrix slot for the only designated key in the selected Main map.
 * Call after the pinned native persistent configuration loader returns. */
uint8_t board_power_on_keymap_slot(void);

#endif

/* Profile layout from the pinned AE64 Pro v0.1.0.0 application.
 * See docs/firmware-research/releases/V013_RELIABILITY.md. */
#ifndef AE64_STOCK_PROFILE_ABI_H
#define AE64_STOCK_PROFILE_ABI_H
#include <stdint.h>

#define STOCK_PROFILE_COUNT 4u
#define STOCK_ACTIVE_PROFILE 0x82ba8u
#define STOCK_KEYMAP_BASE UINT32_C(0x800b2000)
#define STOCK_PROFILE_STRIDE 0x4000u
#define STOCK_KEYMAP_ERASE_BYTES 0x2000u
#define STOCK_KEYMAP_BYTES (8u+0x16a4u)

static inline uintptr_t stock_keymap_address(uint8_t profile) {
    return STOCK_KEYMAP_BASE+(uintptr_t)profile*STOCK_PROFILE_STRIDE;
}
#endif

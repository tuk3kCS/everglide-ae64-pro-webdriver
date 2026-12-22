/* Profile layout from the pinned AE64 Pro v0.1.3.0 application.
 * See docs/firmware-research/releases/V013_RELIABILITY.md. */
#ifndef AE64_STOCK_PROFILE_ABI_H
#define AE64_STOCK_PROFILE_ABI_H
#include <stdint.h>

#define STOCK_PROFILE_COUNT 4u
/* Shared by the scanner, recovery, profile cycle and lighting journal. */
#define STOCK_DEFERRED_FLAGS 0x8de20u
#define STOCK_PROFILE_SWITCH_PENDING 0x80u
#define STOCK_PROFILE_ACTION_BLOCK 0x84u
#define STOCK_ACTIVE_PROFILE 0x836c0u
#define STOCK_KEYMAP_BASE UINT32_C(0x800b2000)
#define STOCK_PROFILE_STRIDE 0x4000u
#define STOCK_KEYMAP_ERASE_BYTES 0x2000u
#define STOCK_KEYMAP_BYTES (8u+0x16a4u)

static inline uintptr_t stock_keymap_address(uint8_t profile) {
    return STOCK_KEYMAP_BASE+(uintptr_t)profile*STOCK_PROFILE_STRIDE;
}
#endif

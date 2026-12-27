/* Version-pinned persistent gamepad trailer. SPDX-License-Identifier: MIT */
#ifndef AE64_GP_STORAGE_H
#define AE64_GP_STORAGE_H
#include "ae64_gamepad_protocol.h"
#include "stock_profile_abi.h"

#define GP_STORAGE_PROFILES STOCK_PROFILE_COUNT
#define GP_STORAGE_OFFSET 0x1c00u
#define GP_STORAGE_HEADER 32u
#define GP_STORAGE_BYTES (GP_STORAGE_HEADER+GP_WIRE_BYTES)
#define GP_USB_STORAGE_OFFSET 0x1d00u
#define GP_USB_STORAGE_BYTES 16u

typedef void (*gp_storage_program_fn)(uintptr_t,uint32_t,const uint8_t *);
extern const uint16_t gp_storage_ceiling[GP_KEY_COUNT];
bool gp_storage_restore(const uint8_t *image,uint8_t profile,uint8_t wire[GP_WIRE_BYTES],
                        struct gp_physical_config *mapping,uint8_t *transport);
uintptr_t gp_storage_address(uint8_t profile);
/* Missing, malformed or corrupt trailers return false without changing outputs.
 * Validation uses the protocol's 10000um ceiling, not live calibration. The board
 * must still validate the restored mapping against actual switch limits. */
bool gp_storage_read(const uint8_t *image,uint8_t profile,
                     uint8_t wire[GP_WIRE_BYTES],bool *usb_enabled,uint32_t *revision);
/* The caller has already validated this wire image for the active mapping. */
bool gp_storage_matches(const uint8_t *image,uint8_t profile,const uint8_t wire[GP_WIRE_BYTES]);
/* Validate a private snapshot before erasing any settings. The serialized
 * writer must pass that same snapshot unchanged to the append step. */
struct gp_checked_wire { _Alignas(4) uint8_t data[GP_WIRE_BYTES]; uint32_t revision; };
bool gp_prepare_wire(struct gp_checked_wire *,const uint8_t *,uint32_t);
/* Caller has erased/saved the active native keymap and preserved its Fn trailer.
 * No erase, profile switch, heap allocation or device operation happens here.
 * Payload is word-aligned and programmed first; the validating header is last.
 * Call only from the serialized configuration task with normal IRQ state. */
bool gp_append_checked(uint8_t profile,const struct gp_checked_wire *checked,
                       bool usb_enabled,
                       gp_storage_program_fn program,const uint8_t *mapped_image);
/* Independent of the gamepad record format. The newest valid sequence across
 * all four profiles is the keyboard-wide USB choice. */
uintptr_t gp_usb_storage_address(uint8_t profile);
bool gp_usb_storage_read(const uint8_t *image,uint8_t profile,bool *enabled,uint32_t *revision);
bool gp_usb_storage_append(uint8_t profile,bool enabled,uint32_t revision,
                           gp_storage_program_fn program,const uint8_t *mapped_image);
#endif

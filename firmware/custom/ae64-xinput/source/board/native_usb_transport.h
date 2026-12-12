/* Managed EP1 and EP2 native keyboard transport. SPDX-License-Identifier: MIT */
#ifndef AE64_NATIVE_USB_TRANSPORT_H
#define AE64_NATIVE_USB_TRANSPORT_H

#include <stdbool.h>
#include <stdint.h>

#define NATIVE_USB_SNAPSHOT_BYTES 54u

/* kind 0 is boot / EP1. kind 1 is NKRO and auxiliary reports / EP2. */
void board_native_usb_consume(void);
bool board_native_usb_push(uintptr_t control, const uint8_t *report);
uint32_t board_native_usb_completion_capture(uintptr_t controller);
void board_native_usb_bus_event(uint8_t value);
void board_native_usb_keyboard_reset(void);
void board_native_usb_poll_protocol(void);
void board_native_usb_publish_begin(void);
void board_native_usb_publish_end(void);
bool board_native_usb_keyboard_sync_pending(void);
void board_native_usb_pause(bool paused);
bool board_native_usb_idle(unsigned kind);
void board_native_usb_refresh_begin(unsigned kind);
void board_native_usb_refresh_end(unsigned kind);
void board_native_usb_snapshot(uint8_t reply[NATIVE_USB_SNAPSHOT_BYTES]);
/* Called outside the USB ownership critical section. */
void board_keyboard_transport_fault(void);

#endif

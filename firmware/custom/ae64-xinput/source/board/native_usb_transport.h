/* Managed EP1 and EP2 native keyboard transport. SPDX-License-Identifier: MIT */
#ifndef AE64_NATIVE_USB_TRANSPORT_H
#define AE64_NATIVE_USB_TRANSPORT_H

#include <stdbool.h>
#include <stdint.h>

#define NATIVE_USB_SNAPSHOT_BYTES 54u
enum ep2_completion_predicate {
    EP2_NO_OWNER=1u<<0, EP2_OWNER_PHASE=1u<<1, EP2_NEXT=1u<<2,
    EP2_BUFFER=1u<<3, EP2_LENGTH_LOW=1u<<4, EP2_LENGTH_HIGH=1u<<5,
    EP2_ACTIVE=1u<<6, EP2_GENERATION=1u<<7, EP2_RECOVERY=1u<<8,
    EP2_DUPLICATE=1u<<9, EP2_QUEUE_COMMIT=1u<<10, EP2_TOKEN_ERROR=1u<<11,
    EP2_RESIDUAL=1u<<12, EP2_INVALID_RING=1u<<13,
    EP2_UNVERIFIED_TERMINAL=1u<<14, EP2_PENDING_EXPIRED=1u<<15
};
#ifdef AE64_EP2_DIAGNOSTIC
#define NATIVE_EP2_TRACE_COMMAND 0x3eu
#define NATIVE_EP2_TRACE_PAGE_BYTES 44u
#define NATIVE_EP2_TRACE_PAGES 11u
enum ep2_success_flag { EP2_SUCCESS_ADVANCED=1u, EP2_SUCCESS_INITIAL_SYNC=2u };
enum ep2_writeback_flag { EP2_WRITEBACK_TRUSTED=1u, EP2_WRITEBACK_DEFERRED=2u };
void board_native_ep2_trace_page(unsigned page, uint8_t reply[NATIVE_EP2_TRACE_PAGE_BYTES]);
#endif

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

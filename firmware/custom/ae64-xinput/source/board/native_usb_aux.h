/* Repair state for the native shared HID endpoint. SPDX-License-Identifier: MIT */
#ifndef AE64_NATIVE_USB_AUX_H
#define AE64_NATIVE_USB_AUX_H

#include <stdbool.h>
#include <stdint.h>

enum { NATIVE_USB_AUX_SYSTEM = 2, NATIVE_USB_AUX_CONSUMER, NATIVE_USB_AUX_MOUSE, NATIVE_USB_AUX_END };

struct native_usb_aux {
    uint8_t absolute[3][2];
    uint8_t known;
    uint8_t pending;
};

static inline uint8_t native_usb_aux_id(unsigned ring) {
    if(ring==NATIVE_USB_AUX_SYSTEM) return 3;
    if(ring==NATIVE_USB_AUX_CONSUMER) return 2;
    if(ring==NATIVE_USB_AUX_MOUSE) return 4;
    return 0;
}

static inline bool native_usb_aux_pending(const struct native_usb_aux *aux, unsigned ring) {
    return ring>=NATIVE_USB_AUX_SYSTEM && ring<NATIVE_USB_AUX_END &&
           (aux->pending & (1u << (ring-NATIVE_USB_AUX_SYSTEM)));
}

/* Invoked in the same critical section as publication. A newer admitted
 * packet already delivers the desired absolute state after older FIFO entries. */
static inline void native_usb_aux_note(struct native_usb_aux *aux, unsigned ring,
                                      const uint8_t *report, bool queued) {
    const uint8_t id=native_usb_aux_id(ring);
    if(!id || report[0]!=id) return;
    const unsigned kind=ring-NATIVE_USB_AUX_SYSTEM;
    const uint8_t mask=(uint8_t)(1u << kind);
    aux->absolute[kind][0]=report[1];
    if(ring!=NATIVE_USB_AUX_MOUSE) aux->absolute[kind][1]=report[2];
    aux->known|=mask;
    if(queued) aux->pending&=(uint8_t)~mask;
    else aux->pending|=mask;
}

/* A failed transfer can invalidate the last delivery, even if its ring
 * entry was consumed at submission. Only a captured input state is eligible. */
static inline void native_usb_aux_request(struct native_usb_aux *aux, unsigned ring) {
    if(ring>=NATIVE_USB_AUX_SYSTEM && ring<NATIVE_USB_AUX_END) {
        const uint8_t mask=(uint8_t)(1u << (ring-NATIVE_USB_AUX_SYSTEM));
        aux->pending|=aux->known & mask;
    }
}

/* The caller provides an unpublished writable slot at the tail. Auxiliary
 * reports are absolute except mouse X, Y, and wheel; those bytes are never
 * reconstructed from delivery state or a timed-out DMA buffer. */
static inline bool native_usb_aux_repair(struct native_usb_aux *aux, unsigned ring,
                                        volatile uint8_t *slot) {
    if(!native_usb_aux_pending(aux,ring)) return false;
    const unsigned kind=ring-NATIVE_USB_AUX_SYSTEM;
    slot[0]=native_usb_aux_id(ring);
    slot[1]=aux->absolute[kind][0];
    if(ring==NATIVE_USB_AUX_MOUSE) {
        slot[2]=0;
        slot[3]=0;
        slot[4]=0;
    } else {
        slot[2]=aux->absolute[kind][1];
    }
    aux->pending&=(uint8_t)~(1u << kind);
    return true;
}

#endif

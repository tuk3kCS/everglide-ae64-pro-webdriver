/* Test the auxiliary state independently of the USB controller model. SPDX-License-Identifier: MIT */
#include "native_usb_aux.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

static unsigned assertions;
#define CHECK(x) do { ++assertions; assert(x); } while(0)

static void check_repair(struct native_usb_aux *aux, unsigned ring, uint8_t first, uint8_t second) {
    uint8_t output[7];
    memset(output,0x5a,sizeof(output));
    CHECK(native_usb_aux_repair(aux,ring,output+1));
    CHECK(output[0]==0x5a && output[1]==native_usb_aux_id(ring) && output[2]==first);
    if(ring==NATIVE_USB_AUX_MOUSE) {
        CHECK(output[3]==0 && output[4]==0 && output[5]==0 && output[6]==0x5a);
    } else {
        CHECK(output[3]==second && output[4]==0x5a);
    }
    CHECK(!native_usb_aux_pending(aux,ring));
    CHECK(!native_usb_aux_repair(aux,ring,output+1));
}

static void transition_cases(void) {
    struct native_usb_aux aux={0};
    const uint8_t system_press[]={3,1,0}, system_release[]={3,0,0};
    const uint8_t consumer_press[]={2,0xe9,0x01}, consumer_release[]={2,0,0};
    const uint8_t mouse_press[]={4,3,0x7f,0x81,1}, mouse_release[]={4,0,0x81,0x7f,0x80};

    for(unsigned ring=0; ring<=NATIVE_USB_AUX_END; ++ring) {
        native_usb_aux_request(&aux,ring);
        CHECK(!native_usb_aux_pending(&aux,ring));
    }
    native_usb_aux_note(&aux,NATIVE_USB_AUX_SYSTEM,system_press,true);
    native_usb_aux_note(&aux,NATIVE_USB_AUX_CONSUMER,consumer_press,true);
    native_usb_aux_note(&aux,NATIVE_USB_AUX_MOUSE,mouse_press,true);
    native_usb_aux_note(&aux,NATIVE_USB_AUX_SYSTEM,system_release,false);
    native_usb_aux_note(&aux,NATIVE_USB_AUX_CONSUMER,consumer_release,false);
    native_usb_aux_note(&aux,NATIVE_USB_AUX_MOUSE,mouse_release,false);

    check_repair(&aux,NATIVE_USB_AUX_CONSUMER,0,0);
    check_repair(&aux,NATIVE_USB_AUX_SYSTEM,0,0);
    check_repair(&aux,NATIVE_USB_AUX_MOUSE,0,0);
    native_usb_aux_note(&aux,NATIVE_USB_AUX_MOUSE,mouse_press,false);
    check_repair(&aux,NATIVE_USB_AUX_MOUSE,3,0);

    native_usb_aux_note(&aux,NATIVE_USB_AUX_CONSUMER,consumer_release,false);
    native_usb_aux_note(&aux,NATIVE_USB_AUX_CONSUMER,consumer_press,true);
    CHECK(!native_usb_aux_pending(&aux,NATIVE_USB_AUX_CONSUMER));
    native_usb_aux_request(&aux,NATIVE_USB_AUX_CONSUMER);
    native_usb_aux_note(&aux,NATIVE_USB_AUX_CONSUMER,system_press,true);
    check_repair(&aux,NATIVE_USB_AUX_CONSUMER,0xe9,0x01);
}

/* Exercise each 6-event sequence of successful publication, dropped
 * publication, transfer failure, and repair. Other streams stay isolated. */
static void enumerate_sequences(unsigned ring) {
    for(unsigned sequence=0; sequence<4096; ++sequence) {
        struct native_usb_aux aux={0};
        bool known=false, pending=false;
        uint8_t first=0,second=0;
        for(unsigned step=0; step<6; ++step) {
            const unsigned action=(sequence >> (step*2u)) & 3u;
            if(action<2) {
                first=(uint8_t)(sequence ^ (step*0x1du));
                second=(uint8_t)(first^0xa5);
                const uint8_t report[]={native_usb_aux_id(ring),first,second,1,0xff};
                native_usb_aux_note(&aux,ring,report,action==0);
                known=true;
                pending=action!=0;
            } else if(action==2) {
                native_usb_aux_request(&aux,ring);
                pending=known;
            } else if(pending) {
                check_repair(&aux,ring,first,second);
                pending=false;
            }
            CHECK(native_usb_aux_pending(&aux,ring)==pending);
            for(unsigned other=NATIVE_USB_AUX_SYSTEM; other<NATIVE_USB_AUX_END; ++other)
                if(other!=ring) CHECK(!native_usb_aux_pending(&aux,other));
        }
    }
}

int main(void) {
    transition_cases();
    for(unsigned ring=NATIVE_USB_AUX_SYSTEM; ring<NATIVE_USB_AUX_END; ++ring) enumerate_sequences(ring);
    printf("PASS: %u auxiliary absolute-state and motion exclusion assertions.\n",assertions);
    return 0;
}

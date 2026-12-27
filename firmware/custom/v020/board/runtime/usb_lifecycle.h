#include "standalone.h"

static bool usb_start(void *user,uint8_t endpoint,const uint8_t *data,size_t length) {
    (void)user;return stock_write(0,endpoint,data,(uint32_t)length)==0;
}
static void read_maxima(uint16_t *maximums) {
    for(unsigned key=0;key<GP_KEY_COUNT;key++) {
        uint16_t maximum=load16(key_performance(key)+STOCK_PERFORMANCE_MAXIMUM);
        maximums[key]=(maximum>=10 && maximum<=10000)?maximum:0;
    }
}
static bool install(void *user,const struct gp_physical_config *mapping,uint8_t transport,const uint8_t wire[GP_WIRE_BYTES]) {
    (void)user;
    if(transport!=GP_CAP_XINPUT && mapping->mode!=GP_OFF)return false;
    if(!state.profile_valid||state.profile!=load8(STOCK_ACTIVE_PROFILE)||state.usb_phase)return false;
    /* A byte-identical, valid on-disk mapping needs no erase. The live AGP1
     * transaction revision still follows the usual optimistic concurrency rule. */
    unsigned i=0;
    while(i<GP_WIRE_BYTES&&wire[i]==state.vendor.active[i])i++;
    if(i==GP_WIRE_BYTES&&gp_storage_matches(RAM(gp_storage_address(state.profile)),state.profile,wire))return true;
    /* Save the native keymap once, preserving both independent trailers.
     * Install only after mapped flash readback confirms the complete record. */
    if(!save_profile(wire,mapping->revision,state.usb_preference_enabled,state.usb_saved_revision))return false;
    uint32_t saved=irq_lock();state.mapping=*mapping;mapping_changed();
    reset_physical();irq_unlock(saved);
    return true;
}
static void arm_out(uint32_t now) {
    if(!xbox_active() || !state.xusb.configured || state.suspended || state.out_armed || state.usb_reset_pending)return;
    if(state.out_retry_pending && (uint32_t)(now-state.last_out_attempt)<XUSB_OUT_RETRY_MS)return;
    state.last_out_attempt=now;
    state.out_armed=true;
    state.out_retry_pending=false;
    if(stock_read(0,XUSB_OUT,state.out,XUSB_OUT_PACKET_BYTES)!=0) {
        state.out_armed=false;state.out_retry_pending=true;state.out_rejections++;
    }
}
static void in_complete(uint8_t bus,uint8_t endpoint,uint32_t count) {
    (void)bus;
    if(endpoint!=XUSB_IN || !state.xusb.in_flight || state.usb_reset_pending ||
       state.in_health==IN_FLUSHING || state.in_health==IN_QUARANTINED_FLUSH) {
        state.unexpected_completions++;return;
    }
    uint32_t latency=stock_tick()-state.last_submit;
    if(latency>state.in_max_latency)state.in_max_latency=latency;
    state.in_health=IN_READY;
    ae64_xusb_in_complete(&state.xusb,endpoint);
    if(count!=AE64_XUSB_INPUT_BYTES) {
        state.unexpected_completions++;
        reset_physical();state.neutral_pending=true;return;
    }
    if(state.queued_in_flight) {
        state.digital_head=(state.digital_head+1)%DIGITAL_QUEUE_CAPACITY;
        state.digital_count--;state.queued_in_flight=false;
    }
    state.completions++;
    state.xusb_traffic|=1u;
}
static void out_complete(uint8_t bus,uint8_t endpoint,uint32_t count) {
    (void)bus;
    if(endpoint!=XUSB_OUT || !state.out_armed || state.usb_reset_pending) {
        state.unexpected_completions++;return;
    }
    state.out_armed=false;
    if(count<=XUSB_OUT_PACKET_BYTES && ae64_xusb_out(&state.xusb,endpoint,state.out,count))state.xusb_traffic|=2u;
    arm_out(stock_tick());
}
static uint32_t usb_transfer_activity(uint32_t mask) {
    uint32_t active=load32(state.usb_base+USB_FLUSH);
    active|=load32(state.usb_base+USB_PRIME);
    active|=load32(state.usb_base+USB_ENDPOINT_STATUS);
    return active&mask;
}
static bool usb_completions_drained(uint32_t mask) {
    /* ENDPTCOMPLETE is W1C. Preserve all native HID completion bits. The
     * native IRQ snapshots this latch and calls endpoints in the same ISR.
     * IRQ exclusion plus later readback keeps the old EP5 callback retired. */
    uint32_t pending=load32(state.usb_base+USB_COMPLETE)&mask;
    if(pending)store32(state.usb_base+USB_COMPLETE,pending);
    return !pending;
}
static void usb_finish_reset(void) {
    if(!state.usb_reset_pending)return;
    uint32_t mask=USB_XUSB_IN|USB_XUSB_OUT;
    if(usb_transfer_activity(mask) || !usb_completions_drained(mask))return;
    ae64_xusb_in_complete(&state.xusb,XUSB_IN);
    state.out_armed=false;state.out_retry_pending=false;
    state.in_health=IN_READY;state.usb_reset_pending=false;
}
static void usb_in_watchdog(uint32_t now) {
    if(!state.xusb.in_flight)return;
    if(state.in_health==IN_READY) {
        if((uint32_t)(now-state.last_submit)<XUSB_IN_TIMEOUT_MS)return;
        state.in_timeouts++;state.in_health=IN_WAIT_PRIME;state.in_recovery_at=now;
        reset_physical();state.neutral_pending=true;
    }
    if(state.in_health==IN_FLUSHING || state.in_health==IN_QUARANTINED_FLUSH) {
        if(!usb_transfer_activity(USB_XUSB_IN) && usb_completions_drained(USB_XUSB_IN)) {
            ae64_xusb_in_complete(&state.xusb,XUSB_IN);
            state.in_health=IN_READY;return;
        }
    }
    if(state.in_health<IN_QUARANTINED_FLUSH &&
       (uint32_t)(now-state.in_recovery_at)>=XUSB_FLUSH_TIMEOUT_MS) {
        state.in_recovery_failures++;
        state.in_health=state.in_health==IN_FLUSHING?IN_QUARANTINED_FLUSH:IN_QUARANTINED_PRIME;
    }
    if((state.in_health==IN_WAIT_PRIME || state.in_health==IN_QUARANTINED_PRIME) &&
       !(load32(state.usb_base+USB_PRIME)&USB_XUSB_IN)) {
        /* PRIME clearance permits an IN-only flush. DMA ownership continues
         * until the flush, activity and completion latch all drain. A late
         * flush receives its own deadline and is issued only once. */
        if(state.in_health==IN_QUARANTINED_PRIME)state.in_recovery_at=now;
        store32(state.usb_base+USB_FLUSH,USB_XUSB_IN);
        state.in_flushes++;state.in_health=IN_FLUSHING;
    }
}
static void event(uint8_t bus,uint8_t value) {
    if(bus==0)lamp_usb_event(value);
#ifdef AE64_NATIVE_USB
    if(bus==0&&managed_keyboard_usb())board_native_usb_bus_event(value);
#endif
    if(value==1 || value==4 || value==5 || value==6 || value==7 || value==12)keyboard_reconcile_request();
    if(value==1) {
        /* A bus reset is evidence of a host, unlike VBUS power alone.
         * Repeated resets while awake share the original deadline. */
        if(state.usb_startup==USB_STARTUP_WAIT_BUS ||
           (state.usb_startup==USB_STARTUP_WAIT_CONFIG && state.suspended)) {
            state.usb_startup=USB_STARTUP_WAIT_CONFIG;state.usb_startup_at=stock_tick();
        }
        /* Native reset invokes this event before the controller flush.
         * Check the fence from the scheduler after the IRQ has returned. */
        state.suspended=false;state.xusb.configured=false;state.xusb_traffic=0;
        state.usb_reset_pending=state.xusb.in_flight||state.out_armed;
        state.out_retry_pending=false;
        state.submitted_active=false;
        reset_physical();
    } else if(value==5 || value==12) {
        /* Suspend/disconnect notifications and native event 4 (port change)
         * do not certify that DMA has stopped. Keep both transfer owners. */
        state.suspended=true;reset_physical();
    } else if(value==6) {
        uint32_t now=stock_tick();
        if(state.suspended&&state.usb_startup==USB_STARTUP_WAIT_CONFIG)state.usb_startup_at=now;
        state.suspended=false;arm_out(now);
    } else if(value==7) {
        state.suspended=false;
        if(state.usb_startup==USB_STARTUP_WAIT_BUS || state.usb_startup==USB_STARTUP_WAIT_CONFIG) {
            state.usb_startup=USB_STARTUP_NORMAL;
        } else if(state.usb_startup==USB_STARTUP_RETRY) {
            if(state.usb_phase==3) {
                /* The host completed configuration before physical detach. */
                state.usb_startup=USB_STARTUP_NORMAL;
                state.usb_target=state.usb_enabled;state.usb_phase=0;state.usb_outcome=USB_CONFIGURED;
            } else if(state.usb_phase==4) {
                state.usb_startup=USB_STARTUP_KEYBOARD;
            }
        }
        if(state.usb_phase==4 || state.usb_outcome==USB_ENUMERATION_TIMEOUT) {
            state.usb_phase=0;state.usb_outcome=USB_CONFIGURED;
        }
        /* Replayed SET_CONFIGURATION does not prove old DMA was cancelled. */
        if(!state.xusb.configured && state.usb_enabled) {
            state.xusb.configured=true;
            reset_physical();
        }
        /* The ISR may already have read an old completion bitmap before
         * dispatching this SET_CONFIGURATION. Only the scheduler drains it. */
        arm_out(stock_tick());
    }
    if(state.original_event)state.original_event(bus,value);
}
static void make_configuration(uint8_t *bytes,uint8_t type) {
    /* Preserve the stock interval bytes adjusted by its settings callback. */
    copy(bytes,RAM(STOCK_CONFIGURATION_DESCRIPTOR),91);
    bytes[1]=type;bytes[2]=state.usb_enabled?CONFIG_LENGTH:91;bytes[3]=0;bytes[4]=state.usb_enabled?4:3;
    if(state.usb_enabled)ae64_xusb_interface_descriptor(&usb_config,bytes+91);
    else clear(bytes+91,CONFIG_LENGTH-91);
}
const uint8_t *board_device_descriptor(uint8_t speed) { (void)speed;return state.device_descriptor; }
const uint8_t *board_configuration(uint8_t speed) {
    (void)speed;make_configuration(state.configuration,2);return state.configuration;
}
const uint8_t *board_other_speed(uint8_t speed) {
    (void)speed;make_configuration(state.other,7);return state.other;
}
int board_usb_initialize(uint8_t bus,uintptr_t base,void (*original_event)(uint8_t,uint8_t)) {
    const uint32_t init_irq=irq_lock();
    state.initialized=false;
    lamp_init();
    irq_unlock(init_irq);
    clear(&state,sizeof(state));state.original_event=original_event;state.usb_base=base;
    state.keyboard_queue[0]=state.keyboard_queue[1]=0xffu;
    state.report_interval=1;
    state.key_context=GP_NONE;
    state.usb_preference_enabled=true;
    bool preference_found=false;
    for(uint8_t profile=0;profile<GP_STORAGE_PROFILES;profile++) {
        bool enabled;uint32_t revision;
        if(gp_usb_storage_read(RAM(gp_usb_storage_address(profile)),profile,&enabled,&revision)&&
           (!preference_found||(revision!=state.usb_revision&&(uint32_t)(revision-state.usb_revision)<UINT32_C(0x80000000)))) {
            state.usb_preference_enabled=enabled;state.usb_revision=revision;preference_found=true;
        }
    }
    state.usb_saved_revision=state.usb_revision;
    state.usb_target=state.usb_preference_enabled;
#ifdef AE64_POWER_ON_SAFE_MODE
    if(boot_keyboard_only())state.usb_target=false;
#endif
    usb_persona(state.usb_target);
    /* 10000 is a temporary protocol-validation ceiling, not sensor calibration.
     * Scan frames use each native calibrated maximum; missing calibration is neutral.
     */
    for(unsigned i=0;i<64;i++)state.maximum[i]=10000;
    const bool defer_profiles=boot_keyboard_only();
    if(!defer_profiles)gp_load_current();
    fn_rgb_init(&fn_protocol,fn_read_metadata,rgb_storage_read_range,fn_install,0,true);
    fn_protocol.main_per_profile=true;
    if(!defer_profiles){fn_load_current();main_rgb_load_current();}
    const struct ae64_xusb_io io={usb_start,0,0,0};
    ae64_xusb_init(&state.xusb,&usb_config,&io);
    ae64_xusb_ms_string(&usb_config,state.os_string);
    state.endpoint_in=(struct stock_endpoint){XUSB_IN,in_complete};
    state.endpoint_out=(struct stock_endpoint){XUSB_OUT,out_complete};
    stock_add_interface(bus,&state.interface);
    stock_add_endpoint(bus,&state.endpoint_in);stock_add_endpoint(bus,&state.endpoint_out);
    state.usb_startup=state.usb_enabled?USB_STARTUP_WAIT_BUS:USB_STARTUP_OFF;
    state.initialized=true;
    int status=stock_usb_initialize(bus,base,event);
    if(status)state.usb_startup=USB_STARTUP_OFF;
    else if(defer_profiles){gp_load_current();fn_load_current();main_rgb_load_current();}
    lamp_initialized(!status && bus==0);
    return status;
}
bool board_ep0_hook(uint8_t bus,const struct ae64_usb_setup *setup,uint8_t **data,uint32_t *length) {
    if(state.initialized && setup && data && length) {
        if(setup->request_type==0x80 && setup->request==6 && setup->value==0x03ee &&
           (setup->index==0 || setup->index==0x0409)) {
            *data=state.os_string;*length=setup->length<18?setup->length:18;return true;
        }
        if((setup->request_type & 0x60u)==0x40u && setup->request==MS_VENDOR) {
            if(setup->request_type==0xc0 && setup->value==0 && setup->index==4) {
                uint32_t size=state.usb_enabled?40:16;
                *data=state.compatible;*length=setup->length<size?setup->length:size;return true;
            }
            /* No unchecked indexing through the stock MS properties handler. */
            return false;
        }
    }
#ifdef AE64_NATIVE_USB
    const bool handled=stock_ep0_original(bus,setup,data,length);
    if(bus==0 && handled && setup && setup->request_type==0x21 && setup->request==0x0b && managed_keyboard_usb())
        board_native_usb_poll_protocol();
    return handled;
#else
    return stock_ep0_original(bus,setup,data,length);
#endif
}

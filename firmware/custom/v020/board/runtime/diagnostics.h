#include "timing192.inc"
/* Optional AGP1 diagnostics, leaving INFO and all legacy replies intact. */
#ifdef AE64_EP2_DIAGNOSTIC
static bool ep2_trace_request(const uint8_t *q,uint8_t *r) {
    if(q[0]!=0x10 || q[1]!=NATIVE_EP2_TRACE_COMMAND ||
       q[4]!='A'||q[5]!='G'||q[6]!='P'||q[7]!='1')return false;
    clear(r,64);copy(r,q,8);
    if(q[2]!=1 || q[8] || q[9]!=1 || q[10]>=NATIVE_EP2_TRACE_PAGES)r[8]=GP_VENDOR_FORMAT;
    else if(!managed_keyboard_usb())r[8]=GP_VENDOR_UNSUPPORTED;
    else {
        r[9]=NATIVE_EP2_TRACE_PAGE_BYTES;
        board_native_ep2_trace_page(q[10],r+10);
    }
    return true;
}
#endif
static bool controller_diagnostics(const uint8_t *q,uint8_t *r) {
#ifdef AE64_ADC_OBSERVATION
    const bool adc_request=q[1]==ADC_SNAPSHOT_COMMAND;
#else
    const bool adc_request=false;
#endif
#ifdef AE64_NATIVE_USB
    const bool transport_request=q[1]==0x39u;
#else
    const bool transport_request=false;
#endif
#ifdef AE64_ENDGAME_TIMING
    const bool timing_request=q[1]==0x3au;
#else
    const bool timing_request=false;
#endif
#ifdef AE64_POWER_ON_SAFE_MODE
    const bool startup_request=q[1]==POWER_ON_STATUS_COMMAND || q[1]==POWER_ON_CAPTURE_COMMAND;
#else
    const bool startup_request=false;
#endif
    if(q[0]!=0x10||(!adc_request && !transport_request && !timing_request && !startup_request && q[1]!=0x28 && q[1]!=0x2a && q[1]!=0x2c && q[1]!=0x2d && q[1]!=0x2e && q[1]!=0x2f && q[1]!=0x36 && q[1]!=0x37)||q[4]!='A'||q[5]!='G'||q[6]!='P'||q[7]!='1')return false;
    clear(r,64);copy(r,q,8);
    if(q[2]!=1||q[8]||q[9]) { r[8]=GP_VENDOR_FORMAT;return true; }
#ifdef AE64_POWER_ON_SAFE_MODE
    if(startup_request) {
        if(q[1]==POWER_ON_STATUS_COMMAND) {
            r[9]=POWER_ON_STATUS_BYTES;
            board_power_on_status(r+10);
        } else {
            r[9]=POWER_ON_CAPTURE_BYTES;
            board_power_on_capture(r+10);
        }
        return true;
    }
#endif
#ifdef AE64_NATIVE_USB
    if(transport_request) {
        if(managed_keyboard_usb()) {
            r[9]=NATIVE_USB_SNAPSHOT_BYTES;
            board_native_usb_snapshot(r+10);
        } else r[8]=GP_VENDOR_UNSUPPORTED;
        return true;
    }
#endif
    uint32_t saved=irq_lock();
    uint8_t *p=r+10;p[0]=1;
#ifdef AE64_ENDGAME_TIMING
    if(timing_request) {
        irq_unlock(saved);
        r[9]=44;
        timing_snapshot(p);
        return true;
    }
#endif
#ifdef AE64_ADC_OBSERVATION
    if(adc_request) {
        const uint32_t invocations=adc_helper_invocations,publications=adc_filter_publications,
                       scans=state.native_scan_invocations,traversals=adc_scanner_traversals,
                       overlap=state.adc_scan_overlaps,tick=stock_tick();
        irq_unlock(saved);
        r[9]=36;
        p[1]=0x1fu; /* Counts 0â€“4 available. Physical acquisition bit 5 is clear. */
        usb_put32(p+4,invocations);
        usb_put32(p+8,publications);
        usb_put32(p+12,scans);
        usb_put32(p+16,traversals);
        usb_put32(p+20,overlap);
        usb_put32(p+24,tick);
#ifndef AE64_HOST_TEST
        /* Diagnostic only. Read high-low-high and retry once on rollover. */
        for(unsigned attempt=0;attempt<2;attempt++) {
            const uint32_t high=load32(0xe6000004u),low=load32(0xe6000000u);
            if(high==load32(0xe6000004u)) {
                p[1]|=0x40u;
                usb_put32(p+28,low);
                usb_put32(p+32,high);
                break;
            }
        }
#endif
        return true;
    }
#endif
    if(q[1]==0x36) {
        const uint32_t scans=state.native_scan_invocations, tick=stock_tick();
        irq_unlock(saved);
        r[9]=12;
        p[1]=1; /* Native invocation count available; complete sweep unavailable. */
        usb_put32(p+4,scans);
        usb_put32(p+8,tick);
        return true;
    }
    if(q[1]==0x37) {
        r[9]=12;
#ifdef AE64_NATIVE_USB
        if(!managed_keyboard_usb())
#endif
        p[1]=1; /* Software watchdog expiry, independent of hardware completion. */
        usb_put32(p+4,state.native_keyboard_timeouts[0]);
        usb_put32(p+8,state.native_keyboard_timeouts[1]);
        irq_unlock(saved);
        return true;
    }
    if(q[1]==0x2f) {
        r[9]=54;
#ifdef AE64_NATIVE_USB
        /* Managed endpoints have their own counters in command 0x39. */
        p[1]=(managed_keyboard_usb()?0x07u:0xb7u)|(state.min_task_sp?8u:0u);
#else
        p[1]=0xb7u|(state.min_task_sp?8u:0u);
#endif
        for(unsigned i=0;i<2;i++) {
            p[2u+2u*i]=state.keyboard_queue[i];
            p[3u+2u*i]=state.keyboard_queue[i]==0xffu?0xffu:state.keyboard_queue_peak[i];
        }
        usb_put32(p+8,state.keyboard_idle_refreshes);
        usb_put32(p+12,state.keyboard_fast_refreshes);
        usb_put32(p+16,state.keyboard_deferred);
        usb_put16(p+6,state.max_scan_ms);
        usb_put16(p+20,state.max_schedule_ms);
        usb_put32(p+22,state.min_task_sp);
        usb_put32(p+26,state.keyboard_writes[0]);
        usb_put32(p+30,state.keyboard_writes[1]);
        usb_put32(p+34,state.keyboard_write_rejections[0]);
        usb_put32(p+38,state.keyboard_write_rejections[1]);
        usb_put32(p+46,state.keyboard_completions[0]);
        usb_put32(p+50,state.keyboard_completions[1]);
        if(load32(STOCK_HEAP_MANAGER)==STOCK_HEAP_CONTROL&&
           load32(STOCK_HEAP_CONTROL+0x24u)==STOCK_HEAP_CAPACITY) {
            const uint32_t used=load32(STOCK_HEAP_CONTROL+0x28u);
            const uint32_t peak=load32(STOCK_HEAP_CONTROL+0x2cu);
            if(used<=peak&&peak<=STOCK_HEAP_CAPACITY) {
                const uint16_t minimum=(uint16_t)(STOCK_HEAP_CAPACITY-peak);
                p[1]|=0x40u;
                usb_put16(p+42,(uint16_t)peak);
                usb_put16(p+44,minimum);
            }
        }
        irq_unlock(saved);return true;
    }
    if(q[1]==0x2e) {
        /* Schema 1, no device storage backend. All transaction statistics
         * are unavailable while physical flash ownership is unverified. */
        r[9]=2;p[1]=0;
        irq_unlock(saved);return true;
    }
    if(q[1]==0x2d) {
        /* Separate current evaluated fault from history in AGP1 0x2b. */
        bool fault=state.scan_observed&&state.consecutive_invalid_frames;
        r[9]=9;p[1]=state.xusb_traffic;p[2]=state.scan_observed?(fault?2:1):0;
        p[3]=fault?state.scan_fault_reason:0;p[4]=fault?state.scan_fault_key:GP_NONE;
        usb_put32(p+5,state.usb_saved_revision);
        irq_unlock(saved);return true;
    }
    if(q[1]==0x2c) {
        r[9]=2;p[1]=state.usb_startup;
        irq_unlock(saved);return true;
    }
    if(q[1]==0x2a) {
        uint32_t now=stock_tick();
        r[9]=32;p[1]=state.in_health;
        p[2]=(state.xusb.in_flight?1u:0u)|(state.out_armed?2u:0u)|
             (state.usb_reset_pending?4u:0u)|(state.out_retry_pending?8u:0u);
        usb_put32(p+4,state.in_timeouts);usb_put32(p+8,state.in_flushes);
        usb_put32(p+12,state.in_recovery_failures);usb_put32(p+16,state.in_max_latency);
        usb_put32(p+20,state.out_rejections);
        usb_put32(p+24,state.xusb.in_flight?now-state.last_submit:0);
        usb_put32(p+28,state.out_armed?now-state.last_out_attempt:0);
        irq_unlock(saved);return true;
    }
    r[9]=45;p[1]=state.profile;p[2]=state.mapping.mode;
    p[3]=state.usb_enabled;p[4]=state.usb_target;p[5]=state.usb_preference_enabled;
    p[6]=state.usb_phase;p[7]=state.usb_outcome;p[8]=state.physical_rearming;
    usb_put32(p+9,state.evaluations);usb_put32(p+13,state.invalid_frames);
    usb_put32(p+17,state.submissions);usb_put32(p+21,state.completions);
    usb_put32(p+25,state.busy_slots);usb_put32(p+29,state.rejected_submissions);
    usb_put32(p+33,state.unexpected_completions);usb_put32(p+37,state.watchdogs);
    usb_put32(p+41,state.usb_revision);
    irq_unlock(saved);return true;
}
static bool controller_report_tuning(const uint8_t *q,uint8_t *r) {
    if(q[0]!=0x10||q[1]!=0x29||q[4]!='A'||q[5]!='G'||q[6]!='P'||q[7]!='1')return false;
    clear(r,64);copy(r,q,8);
    if(q[2]!=1||q[8]||q[9]>1) { r[8]=GP_VENDOR_FORMAT;return true; }
    uint32_t saved=irq_lock();
    if(q[9]) {
        uint8_t interval=q[10];
        if(interval!=1 && interval!=2 && interval!=4)r[8]=GP_VENDOR_FORMAT;
        else if(state.usb_phase)r[8]=GP_VENDOR_CONFLICT;
        else state.report_interval=interval;
    }
    if(!r[8]) {
        uint8_t *p=r+10;r[9]=24;p[0]=1;p[1]=state.report_interval;p[2]=state.digital_count;p[3]=state.digital_high_water;
        usb_put32(p+4,state.queue_overflows);usb_put32(p+8,state.discarded_transitions);usb_put32(p+12,state.expired_transitions);
        usb_put32(p+16,state.completions);usb_put32(p+20,stock_tick());
    }
    irq_unlock(saved);return true;
}
static bool controller_sensor_diagnostics(const uint8_t *q,uint8_t *r) {
    if(q[0]!=0x10||q[1]!=0x2b||q[4]!='A'||q[5]!='G'||q[6]!='P'||q[7]!='1')return false;
    clear(r,64);copy(r,q,8);
    if(q[2]!=1||q[8]||q[9]) { r[8]=GP_VENDOR_FORMAT;return true; }
    uint32_t saved=irq_lock();
    r[9]=5;r[10]=1;r[11]=state.scan_fault_reason;
    r[12]=state.scan_fault_reason?state.scan_fault_key:GP_NONE;
    r[13]=(uint8_t)state.consecutive_invalid_frames;
    r[14]=(uint8_t)(state.consecutive_invalid_frames>>8);
    irq_unlock(saved);return true;
}

/* Original experimental AE64 Pro v0.1.0.0 patch. SPDX-License-Identifier: MIT
 * Stock addresses/layouts are static RE evidence, not hardware validation.
 */
#include "board_port.h"
#include "stock_runtime_abi.h"
#include "stock_physical_records.h"
#include "default_profile.h"
#include "fn_storage.h"
#include "gp_storage.h"
#include "keyboard_policy.h"
#include "ae64_rgb565.h"
#ifdef AE64_QOL_CONTROLS
#include "qol_settings.h"
#include "power_on_keymap.h"
#define QOL_COMMAND 0x3fu
#ifdef AE64_RECOVERY_V2
#include "recovery.h"
void stock_recovery_restart(void);
static bool profile_cycle_protected(void);
#endif
#endif
#ifdef AE64_POWER_ON_SAFE_MODE
#include "power_on_safe_mode.h"
#endif
#ifdef AE64_NATIVE_USB
#include "native_usb_transport.h"

static inline bool managed_keyboard_usb(void) {
#ifdef AE64_DUAL_USB
    return board_power_on_managed_usb();
#else
    return true;
#endif
}
#endif

#ifdef AE64_POWER_ON_SAFE_MODE
static inline bool boot_keyboard_only(void) {
#ifdef AE64_DUAL_USB
    /* Until startup commits a mode, keep the keyboard-only persona. */
#ifdef AE64_RECOVERY_V2
    if(board_power_on_safe_usb_selected==1u)return board_power_on_safe_usb();
#endif
    return !board_power_on_managed_usb();
#else
    return board_power_on_safe_usb();
#endif
}
#endif

#define KEYBOARD_REFRESH_MS 50u
#define KEYBOARD_IDLE_REFRESH_MS 250u
#define KEYBOARD_RECONCILE_ATTEMPTS 3u
#define XUSB_IN 0x85u
#define XUSB_OUT 0x05u
#define MS_VENDOR 0x20u
#define CONFIG_LENGTH 131u
#define USB_XUSB_IN (1u<<(16u+(XUSB_IN&15u)))
#define USB_XUSB_OUT (1u<<XUSB_OUT)
#define XUSB_IN_TIMEOUT_MS 100u
#define XUSB_FLUSH_TIMEOUT_MS 20u
#define XUSB_OUT_RETRY_MS 8u
#define XUSB_OUT_PACKET_BYTES 32u
#ifndef AE64_CUSTOM_MINOR
#define AE64_CUSTOM_MINOR 16u
#endif
#ifndef AE64_CUSTOM_PATCH
#define AE64_CUSTOM_PATCH 0u
#endif
#ifdef AE64_ADC_OBSERVATION
#define ADC_SNAPSHOT_COMMAND 0x38u
extern volatile uint32_t adc_helper_invocations,adc_filter_publications,adc_scanner_traversals;
#endif
#ifndef AE64_V016_VARIANT
#define AE64_V016_VARIANT 0u
#endif
#define USB_STARTUP_GRACE_MS 5000u
enum usb_startup_state {
    USB_STARTUP_OFF, USB_STARTUP_WAIT_BUS, USB_STARTUP_WAIT_CONFIG,
    USB_STARTUP_RETRY, USB_STARTUP_NORMAL, USB_STARTUP_KEYBOARD, USB_STARTUP_FAILED
};
enum usb_outcome { USB_IDLE, USB_PENDING, USB_CONFIGURED, USB_ACK_TIMEOUT,
                   USB_FLUSH_FAILED, USB_ENUMERATION_TIMEOUT, USB_STORAGE_FAILED };
enum in_health { IN_READY, IN_WAIT_PRIME, IN_FLUSHING, IN_QUARANTINED_FLUSH, IN_QUARANTINED_PRIME };
#define DIGITAL_QUEUE_CAPACITY 8u
#define DIGITAL_QUEUE_AGE_MS 40u
struct digital_transition { uint32_t captured_at; uint16_t buttons; uint8_t dpad; };
enum scan_fault_reason {
    SCAN_NO_FAULT, SCAN_INACTIVE_RECORD, SCAN_CALIBRATING, SCAN_CALIBRATION_MISSING,
    SCAN_MAXIMUM_INVALID, SCAN_TRAVEL_OUT_OF_RANGE, SCAN_WINDOW_OUT_OF_RANGE,
    SCAN_MAPPING_REJECTED,
};
#ifdef AE64_PROFILE_CYCLE
/* This native word also carries report and service bits above the low byte. */
#define STOCK_DEFERRED_FLAGS 0x8d2d4u
#define STOCK_PROFILE_SWITCH_PENDING 0x80u
#define STOCK_PROFILE_ACTION_BLOCK 0x84u
#define PROFILE_CYCLE_LEASE_COMMAND 0x3du
struct profile_cycle {
    uint64_t held,released;
    uint32_t lease_token,lease_at,native_write_at;
    uint8_t lease_slot,expected_slot,pending;
    bool native_write;
};
/* The four factory handlers only read the argument's event byte at +9. */
void stock_profile_one(const uint8_t *record);
void stock_profile_two(const uint8_t *record);
void stock_profile_three(const uint8_t *record);
void stock_profile_four(const uint8_t *record);
void stock_profile_deferred(void);
#endif
static const struct ae64_xusb_config usb_config={3,XUSB_IN,XUSB_OUT,1,1,MS_VENDOR};

struct board_state {
    struct gp_vendor_context vendor;
    struct gp_physical_config mapping;
    /* The native input task alone evaluates this context. USB callbacks
     * invalidate publication without modifying the task's working data. */
    struct gp_physical_context physical;
    struct ae64_xusb xusb;
    struct gp_report report;
    uint16_t travel[64], maximum[64];
    uint64_t bound_keys,previous_suppression;
    /* The input task publishes these masks under the short interrupt lock.
     * Native ADC advanced dispatch can read them through the keyboard hooks. */
    uint64_t controller_suppression,keyboard_rearm;
    uint64_t held_keys,socd_pressed,socd_output,native_socd;
    uint64_t fn_origin_keys;
    uint16_t held_action[64];
    uint8_t socd_partner[64],native_socd_release_owner;
    struct stock_interface interface;
    struct stock_endpoint endpoint_in,endpoint_out;
    uint8_t configuration[CONFIG_LENGTH], other[CONFIG_LENGTH];
    uint8_t os_string[18],compatible[40];
    uint8_t device_descriptor[18];
    uint8_t reply[64];
    /* HPM endpoint storage remains live through asynchronous completion. */
    _Alignas(64) uint8_t out[64];
    uint32_t last_submit,last_keyboard_refresh,physical_generation,physical_frame_tick;
    uint32_t keyboard_idle_refreshes,keyboard_fast_refreshes,keyboard_deferred;
#ifdef AE64_INPUT_CONCURRENCY
    volatile uint32_t report_reset_generation;
    volatile bool report_producer_busy;
#endif
    uint32_t min_task_sp, native_scan_invocations;
#ifdef AE64_ADC_OBSERVATION
    uint32_t adc_scan_overlaps;
#endif
    uint32_t keyboard_writes[2],keyboard_write_rejections[2],keyboard_completions[2],native_keyboard_timeouts[2];
    uint16_t max_scan_ms,max_schedule_ms;
    uint8_t keyboard_queue[2],keyboard_queue_peak[2];
    uintptr_t usb_base;
    uint32_t usb_revision,usb_saved_revision,usb_requested_at,usb_phase_at,usb_interrupt_mask;
    uint32_t usb_startup_at;
    uint8_t usb_startup;
    uint8_t usb_phase;
    uint8_t usb_native_status;
    uint8_t usb_outcome;
    bool usb_was_suspended;
    uint32_t evaluations, invalid_frames, submissions, completions, busy_slots;
    uint8_t scan_fault_key,scan_fault_reason;
    uint16_t consecutive_invalid_frames;
    bool scan_observed,physical_reset_pending,physical_frame_published,physical_rearming;
    uint8_t xusb_traffic;
    uint32_t rejected_submissions, unexpected_completions, watchdogs;
    uint32_t in_recovery_at,last_out_attempt;
    uint32_t in_timeouts,in_flushes,in_recovery_failures,out_rejections,in_max_latency;
    uint8_t in_health;
    bool usb_reset_pending,out_retry_pending;
    struct digital_transition digital_queue[DIGITAL_QUEUE_CAPACITY];
    uint32_t queue_overflows,discarded_transitions,expired_transitions;
    uint8_t digital_head,digital_count,digital_high_water,report_interval;
    bool queued_in_flight,neutral_pending,submitted_active;
    uint8_t profile;
    uint8_t keyboard_reconcile_attempts;
    uint8_t key_context,fn_display_layer;
    uint8_t fn_origin[64];
    bool fn_tracking;
    bool profile_valid;
    bool usb_enabled,usb_target,usb_preference_enabled;
    bool initialized,suspended,out_armed;
    void (*original_event)(uint8_t,uint8_t);
#ifdef AE64_PROFILE_CYCLE
    struct profile_cycle cycle;
#endif
};
static struct board_state state;
static struct fn_rgb_context fn_protocol;
#ifdef AE64_EP2_DIAGNOSTIC
/* These two development images use the upload workspace for EP2 snapshots.
 * Both custom protocols keep readback. Their staged writes are unavailable. */
#define UPLOAD_WORKSPACE ((struct config_workspace *)0)
#define UPLOAD_ACTIVE false
#else
static struct config_workspace config_upload;
#define UPLOAD_WORKSPACE (&config_upload)
#define UPLOAD_ACTIVE (config_upload.owner!=CONFIG_NONE)
#endif
static struct fn_storage fn_colors;
static bool fn_save_ok;
static uint8_t main_rgb_loaded_profile;
static void gp_load_current(void);
static void mapping_changed(void);
static void keyboard_policy_update(void);
static void keyboard_reconcile_request(void);
static inline void keyboard_reconcile_request_locked(void);
static void native_socd_cancel(uint64_t owners);
static bool install(void *,const struct gp_physical_config *,uint8_t,const uint8_t[GP_WIRE_BYTES]);
static inline uint64_t keyboard_suppression(void);
static void capture_keyboard_rearm(void);
static void fn_transition(void);
static inline void fn_reconcile(void);
static bool save_profile(const uint8_t *,uint32_t,bool,uint32_t);
#ifndef AE64_HOST_TEST
_Static_assert(sizeof(struct stock_interface)==28,"Stock RV32 interface ABI");
_Static_assert(sizeof(struct stock_endpoint)==8,"Stock RV32 endpoint ABI");
_Static_assert(offsetof(struct stock_interface,number)==24,"Stock interface number field");
_Static_assert(offsetof(struct stock_endpoint,callback)==4,"Stock endpoint callback field");
_Static_assert(offsetof(struct board_state,out)%64==0,"Controller OUT buffer alignment");
_Static_assert(sizeof(struct board_state)<=4096,"Reserved state memory");
#endif

static uint8_t load8(uintptr_t a) { return *(volatile uint8_t *)RAM(a); }
static uint16_t load16(uintptr_t a) { return *(volatile uint16_t *)RAM(a); }
static uint32_t load32(uintptr_t a) { return *(volatile uint32_t *)RAM(a); }
static void store8(uintptr_t a,uint8_t v) { *(volatile uint8_t *)RAM(a)=v; }
static void store16(uintptr_t a,uint16_t v) { *(volatile uint16_t *)RAM(a)=v; }
static void store32(uintptr_t a,uint32_t v) { *(volatile uint32_t *)RAM(a)=v; }
static void copy(void *dst,const void *src,size_t n) {
    uint8_t *d=dst;const uint8_t *s=src;while(n--)*d++=*s++;
}
static void clear(void *dst,size_t n) { uint8_t *d=dst;while(n--)*d++=0; }
static void discard_digital_queue(void) {
    /* The pending DMA packet retains its own bytes and may still complete. */
    state.discarded_transitions+=state.digital_count-(unsigned)state.queued_in_flight;
    state.digital_count=0;state.digital_head=0;state.queued_in_flight=false;
}
static void capture_digital_transition(const struct gp_report *report,uint32_t now) {
    if(report->buttons==state.report.buttons && report->dpad==state.report.dpad)return;
    if(state.digital_count==DIGITAL_QUEUE_CAPACITY) {
        state.queue_overflows++;discard_digital_queue();return;
    }
    unsigned tail=(state.digital_head+state.digital_count)%DIGITAL_QUEUE_CAPACITY;
    state.digital_queue[tail]=(struct digital_transition){now,report->buttons,report->dpad};
    if(++state.digital_count>state.digital_high_water)state.digital_high_water=state.digital_count;
}
static void reset_physical(void) {
    uint32_t saved=irq_lock();
    state.physical_generation++;
    state.consecutive_invalid_frames=0;state.scan_observed=false;
    discard_digital_queue();
    state.neutral_pending|=state.submitted_active;
    state.physical_reset_pending=true;
    state.physical_frame_published=false;state.physical_rearming=true;
    state.report=(struct gp_report){0};
    irq_unlock(saved);
}
static bool xbox_active(void) { return state.usb_enabled && state.usb_phase==0; }
static void usb_persona(bool enabled) {
    state.usb_enabled=enabled;state.xusb_traffic=0;
    capture_keyboard_rearm();
    state.previous_suppression=0;
    keyboard_reconcile_request();
    /* Keep stock VID/PID/strings and distinguish Windows OS-descriptor caches. */
    copy(state.device_descriptor,RAM(STOCK_DEVICE_DESCRIPTOR),18);
    state.device_descriptor[12]=enabled?13:14;state.device_descriptor[13]=1;
    ae64_xusb_ms_compatible_id(&usb_config,state.compatible);
    if(!enabled) { clear(state.compatible,40);state.compatible[0]=16;state.compatible[5]=1;state.compatible[6]=4; }
}
static void usb_begin_detach(uint32_t now) {
    /* HPM DCD disconnect sequence: first bring the PHY to full speed.
     * The scheduler waits for SOF or a bounded fallback before detaching. */
    store32(state.usb_base+USB_COMMAND,load32(state.usb_base+USB_COMMAND)&~1u);
    store32(state.usb_base+USB_COMMAND,load32(state.usb_base+USB_COMMAND)|1u);
    store32(state.usb_base+USB_STATUS,USB_SOF);
    state.usb_phase=3;state.usb_phase_at=now;
}
static void usb_switch_tick(uint32_t now) {
    if(state.usb_phase==0) {
        if(state.usb_startup!=USB_STARTUP_WAIT_CONFIG || state.suspended ||
           (uint32_t)(now-state.usb_startup_at)<USB_STARTUP_GRACE_MS)return;
        /* The host attempted enumeration but never selected a configuration.
         * This is a session-only persona change. Preserve the saved preference
         * and use the same endpoint ownership fence as a manual switch. */
        state.usb_startup=USB_STARTUP_RETRY;
        state.usb_target=false;state.usb_outcome=USB_PENDING;
        reset_physical();
        usb_begin_detach(now);
    } else if(state.usb_phase==1) {
        /* Replies are queued by stock_vendor_reply, then submitted asynchronously
         * on EP3. Never unplug the ACK while it is queued or owned by USB DMA. */
        if((uint32_t)(now-state.usb_requested_at)>1500) {
            state.usb_outcome=USB_ACK_TIMEOUT;
            state.usb_target=state.usb_enabled;state.usb_phase=0;return;
        }
        if((uint32_t)(now-state.usb_requested_at)<30 ||
           load8(STOCK_VENDOR_RING_READ)!=load8(STOCK_VENDOR_RING_WRITE) ||
           ((load32(state.usb_base+USB_PRIME)|load32(state.usb_base+USB_ENDPOINT_STATUS))&USB_VENDOR_IN))return;
        usb_begin_detach(now);
    } else if(state.usb_phase==3) {
        if(!(load32(state.usb_base+USB_STATUS)&USB_SOF) && (uint32_t)(now-state.usb_phase_at)<20)return;
        state.usb_interrupt_mask=load32(state.usb_base+USB_INTERRUPTS);
        /* Native keyboard/vendor writers require state 3. Stop new priming
         * while all endpoints are being flushed, without invoking reset twice. */
        state.usb_native_status=load8(NATIVE_USB_STATE);store8(NATIVE_USB_STATE,1);
        store32(state.usb_base+USB_INTERRUPTS,0);
        store32(state.usb_base+USB_COMMAND,load32(state.usb_base+USB_COMMAND)&~1u);
        state.usb_was_suspended=state.suspended;state.suspended=true;
        store32(state.usb_base+USB_FLUSH,UINT32_MAX);
        state.usb_phase=2;state.usb_phase_at=now;
        /* Do not clear/reuse asynchronous transfer buffers here. Native host
         * bus-reset cleanup quiesces endpoints before event() releases them. */
    } else if(state.usb_phase==2 && (uint32_t)(now-state.usb_phase_at)>=250) {
        /* Wait for the entire old persona to detach, including control
         * replies staged in the native EP0 buffer. Failed flushes keep it. */
        uint32_t active=load32(state.usb_base+USB_FLUSH)|load32(state.usb_base+USB_PRIME)|load32(state.usb_base+USB_ENDPOINT_STATUS);
        if(active && (uint32_t)(now-state.usb_phase_at)<1000)return;
        if(active) {
            state.usb_target=state.usb_enabled;store8(NATIVE_USB_STATE,state.usb_native_status);
            state.suspended=state.usb_was_suspended;
            state.usb_outcome=USB_FLUSH_FAILED;state.usb_phase=0;
            if(state.usb_startup==USB_STARTUP_RETRY)state.usb_startup=USB_STARTUP_FAILED;
        } else {
#ifdef AE64_NATIVE_USB
            if(managed_keyboard_usb())board_native_usb_bus_event(4);
#endif
            usb_persona(state.usb_target);
            /* Keep old XUSB ownership until native reset and completion drain. */
            state.xusb.configured=false;
            state.usb_reset_pending=state.xusb.in_flight||state.out_armed;
            state.usb_phase=4;state.usb_phase_at=now;
        }
        store32(state.usb_base+USB_INTERRUPTS,state.usb_interrupt_mask);
        store32(state.usb_base+USB_COMMAND,load32(state.usb_base+USB_COMMAND)|1u);
    } else if(state.usb_phase==4 && (uint32_t)(now-state.usb_phase_at)>=10000) {
        state.usb_outcome=USB_ENUMERATION_TIMEOUT;state.usb_phase=0;
        if(state.usb_startup==USB_STARTUP_RETRY)state.usb_startup=USB_STARTUP_FAILED;
    }
}
static void usb_put32(uint8_t *p,uint32_t v) { for(unsigned i=0;i<4;i++)p[i]=(uint8_t)(v>>(8*i)); }
static void usb_put16(uint8_t *p,uint16_t v) { p[0]=(uint8_t)v;p[1]=(uint8_t)(v>>8); }
static uint32_t get32(const uint8_t *p) { return (uint32_t)p[0]|(uint32_t)p[1]<<8|(uint32_t)p[2]<<16|(uint32_t)p[3]<<24; }
static bool usb_switch_request(const uint8_t *q,uint8_t *r,uint32_t now) {
    if(q[0]!=0x10 || (q[1]!=0x26 && q[1]!=0x27) ||
       q[4]!='A'||q[5]!='G'||q[6]!='P'||q[7]!='1')return false;
    clear(r,64);copy(r,q,8);uint8_t status=GP_VENDOR_OK;
    if(q[2]!=1||q[8]||q[9]!=(q[1]==0x26?0:10))status=GP_VENDOR_FORMAT;
    else if(q[1]==0x27) {
        if(get32(q+10)!=STOCK_BOARD_ID||q[14]>1||q[15])status=GP_VENDOR_FORMAT;
#ifdef AE64_POWER_ON_SAFE_MODE
        else if(boot_keyboard_only())status=GP_VENDOR_CONFLICT;
#endif
        else if(get32(q+16)!=state.usb_revision||state.usb_phase)status=GP_VENDOR_CONFLICT;
        else {
            config_expire(UPLOAD_WORKSPACE,now);
            if(UPLOAD_ACTIVE)status=GP_VENDOR_CONFLICT;
            else if(state.usb_enabled!=(bool)q[14] || state.usb_preference_enabled!=(bool)q[14]) {
                const bool enabled=(bool)q[14],persist=state.usb_preference_enabled!=enabled;
                if(!state.initialized||!state.profile_valid||state.profile!=load8(STOCK_ACTIVE_PROFILE))status=GP_VENDOR_CONFLICT;
                else if(persist&&!save_profile(state.vendor.active,state.vendor.revision,enabled,state.usb_saved_revision+1u)) {
                    state.usb_outcome=USB_STORAGE_FAILED;status=GP_VENDOR_STORAGE;
                }
                else {
                    if(state.usb_startup==USB_STARTUP_WAIT_BUS||state.usb_startup==USB_STARTUP_WAIT_CONFIG)
                        state.usb_startup=USB_STARTUP_OFF;
                    if(persist) {
                        state.usb_preference_enabled=enabled;state.usb_saved_revision++;
                    }
                    /* Each accepted live transition gets a new host revision.
                     * Retrying the durable choice does not change its generation. */
                    state.usb_target=enabled;state.usb_revision++;
                    state.usb_requested_at=stock_tick();state.usb_phase=1;state.usb_outcome=USB_PENDING;
                    reset_physical();
                }
            }
        }
    }
    r[8]=status;
    if(!status) {
        r[9]=12;usb_put32(r+10,STOCK_BOARD_ID);r[14]=1;r[15]=state.usb_enabled;
        r[16]=state.usb_target;r[17]=state.usb_phase==3?1:state.usb_phase==4?2:state.usb_phase;usb_put32(r+18,state.usb_revision);
    }
    return true;
}
#ifdef AE64_ENDGAME_TIMING
enum { TIMING_SCAN, TIMING_COMPOSE, TIMING_SCHEDULE, TIMING_STAGE_COUNT };
struct stage_ticks { uint32_t samples,last,maximum; };
static struct stage_ticks stage_timing[TIMING_STAGE_COUNT];

static bool machine_stamp(uint64_t *ticks) {
#ifdef AE64_HOST_TEST
    (void)ticks;
#else
    for(unsigned attempt=0;attempt<3;attempt++) {
        const uint32_t high=load32(0xe6000004u),low=load32(0xe6000000u);
        if(high==load32(0xe6000004u)) {
            *ticks=(uint64_t)high<<32|low;
            return true;
        }
    }
#endif
    return false;
}
static uint64_t timing_begin(void) {
    uint64_t ticks=0;
    return machine_stamp(&ticks)?ticks:UINT64_MAX;
}
static void timing_end(unsigned stage,uint64_t start) {
    uint64_t end;
    if(start==UINT64_MAX||!machine_stamp(&end)||end-start>=UINT32_MAX)return;
    const uint32_t elapsed=(uint32_t)(end-start),saved=irq_lock();
    struct stage_ticks *s=&stage_timing[stage];
    s->samples++;
    s->last=elapsed;
    if(elapsed>s->maximum)s->maximum=elapsed;
    irq_unlock(saved);
}
static void timing_snapshot(uint8_t *p) {
    p[0]=1;
    const uint64_t start=timing_begin(),end=timing_begin();
    const uint32_t saved=irq_lock();
    for(unsigned i=0;i<TIMING_STAGE_COUNT;i++) {
        struct stage_ticks *s=&stage_timing[i];
        p[1]|=(s->samples||s->maximum)?1u<<i:0;
        usb_put32(p+4+12*i,s->samples);
        usb_put32(p+8+12*i,s->last);
        usb_put32(p+12+12*i,s->maximum);
    }
    irq_unlock(saved);
    if(start!=UINT64_MAX&&end!=UINT64_MAX&&end-start<UINT32_MAX) {
        p[1]|=8u;
        usb_put32(p+40,(uint32_t)(end-start));
    }
}
#define START_STAGE(name) const uint64_t name=timing_begin()
#define FINISH_STAGE(stage,name) timing_end(stage,name)
#else
#define START_STAGE(name) ((void)0)
#define FINISH_STAGE(stage,name) ((void)0)
#endif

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
static const uint8_t *fn_image(uint8_t profile) { return RAM(fn_storage_address(profile)); }
static void fn_load_current(void) {
    uint8_t profile=load8(STOCK_ACTIVE_PROFILE);
    if(profile<4)fn_storage_decode(&fn_colors,profile,fn_image(profile));
    else fn_colors.loaded=false;
}
static void fn_ensure_current(void) {
    if(!fn_colors.loaded||fn_colors.profile!=load8(STOCK_ACTIVE_PROFILE))fn_load_current();
}
static const uint8_t *main_rgb_image(uint8_t profile) { return RAM(main_rgb_address(profile)); }
static void main_rgb_legacy(uint8_t *colors) {
    if(load32(SHARED_RGB_FLASH)==UINT32_C(0x20250508)&&load32(SHARED_RGB_FLASH+4)==UINT32_C(0x20260929))
        copy(colors,RAM(SHARED_RGB_FLASH+0x200u),MAIN_RGB_BYTES);
    else clear(colors,MAIN_RGB_BYTES);
}
static void main_rgb_load_current(void) {
    uint8_t profile=load8(STOCK_ACTIVE_PROFILE);
    main_rgb_loaded_profile=profile;
    if(profile>=FN_RGB_PROFILES)return;
    uint8_t *matrix=RAM(MAIN_RGB_MATRIX);uint32_t revision;
    if(!main_rgb_read(main_rgb_image(profile),profile,matrix,&revision))main_rgb_legacy(matrix);
}
void board_rgb_save_shared(void) {
    /* The native strip save erases and rewrites both areas. Save the original
     * shared Main colors there so unconfigured slots keep the same baseline. */
    uint8_t active[MAIN_RGB_BYTES],*matrix=RAM(MAIN_RGB_MATRIX);
    copy(active,matrix,sizeof(active));main_rgb_legacy(matrix);
    stock_rgb_save_original();
    copy(matrix,active,sizeof(active));
}
void board_fn_load_hook(void) {
    if(state.initialized)native_socd_cancel(state.native_socd);
    stock_fn_load_original();fn_load_current();main_rgb_load_current();
    /* A profile switch while Fn is held must still release its original
     * physical press, even if the newly loaded layer maps that key differently. */
    fn_reconcile();fn_transition();
    store32(STOCK_RGB_REFRESH_AT,0);
    if(state.initialized)gp_load_current();
}
static void program_active_trailer(uintptr_t address,uint32_t bytes,const uint8_t *data) {
    const uint8_t profile=load8(STOCK_ACTIVE_PROFILE);
    if(profile>=STOCK_PROFILE_COUNT||((uintptr_t)data&3u))return;
    /* Exact word-aligned writes in the active, native-owned keymap erase pair. */
    const uintptr_t offset=address-stock_keymap_address(profile);
    if((offset==FN_STORAGE_OFFSET&&bytes==FN_STORAGE_HEADER)||
       (offset==FN_STORAGE_OFFSET+FN_STORAGE_HEADER&&bytes==FN_STORAGE_BYTES)||
       (offset==GP_STORAGE_OFFSET&&bytes==GP_STORAGE_HEADER)||
       (offset==GP_STORAGE_OFFSET+GP_STORAGE_HEADER&&bytes==GP_WIRE_BYTES)||
       (offset==GP_USB_STORAGE_OFFSET&&bytes==GP_USB_STORAGE_BYTES)||
#ifdef AE64_QOL_CONTROLS
       (offset==QOL_OFFSET&&bytes==QOL_BYTES)||
#ifdef AE64_RECOVERY_V2
       (profile==0&&offset==RECOVERY_OFFSET&&bytes==sizeof(struct recovery_record))||
#endif
#endif
       (offset==MAIN_RGB_OFFSET&&bytes==16u)||
       (offset==MAIN_RGB_OFFSET+16u&&bytes==MAIN_RGB_BYTES))stock_flash_program(address,bytes,data);
}
static bool save_active_trailers_impl(const uint8_t *wire,uint32_t revision,bool enabled,uint32_t usb_revision,
                                 const uint8_t *new_rgb,uint32_t rgb_revision
#ifdef AE64_QOL_CONTROLS
                                 ,const struct qol_settings *controls
#ifdef AE64_RECOVERY_V2
                                 ,const struct recovery_record *proof
#endif
#endif
                                 ) {
    fn_ensure_current();
    const uint8_t profile=load8(STOCK_ACTIVE_PROFILE);
    if(!fn_colors.loaded||fn_colors.profile!=profile)return false;
    _Alignas(4) uint8_t previous_rgb[MAIN_RGB_BYTES];
    if(!new_rgb&&main_rgb_read(main_rgb_image(profile),profile,previous_rgb,&rgb_revision))new_rgb=previous_rgb;
#ifdef AE64_QOL_CONTROLS
    struct qol_settings previous_controls;
    if(!controls&&qol_read(profile,&previous_controls))controls=&previous_controls;
#ifdef AE64_RECOVERY_V2
    struct recovery_record previous_proof;
    if(!profile&&!proof&&controls&&recovery_read(&previous_proof,controls))proof=&previous_proof;
#endif
#endif
    stock_fn_save_original();
    /* Verify each trailer independently. An earlier failure must not skip
     * the other records after the native erase. */
    bool fn_ok=fn_storage_append(&fn_colors,program_active_trailer,fn_image(profile));
    bool gp_ok=!wire||gp_storage_append(profile,wire,enabled,revision,program_active_trailer,RAM(gp_storage_address(profile)));
    bool usb_ok=!wire||gp_usb_storage_append(profile,enabled,usb_revision,program_active_trailer,RAM(gp_usb_storage_address(profile)));
    bool rgb_ok=!new_rgb||main_rgb_append(profile,new_rgb,rgb_revision,program_active_trailer,main_rgb_image(profile));
#ifdef AE64_QOL_CONTROLS
    bool qol_ok=!controls||qol_append(profile,controls,program_active_trailer);
    bool ok=fn_ok&&gp_ok&&usb_ok&&rgb_ok&&qol_ok;
#ifdef AE64_RECOVERY_V2
    /* Publish authority last, after readback of all the adjacent records. */
    if(ok&&proof)ok=!profile&&recovery_append(proof,program_active_trailer);
#endif
    return ok;
#else
    return fn_ok&&gp_ok&&usb_ok&&rgb_ok;
#endif
}
#if defined(AE64_RECOVERY_V2)
#define save_active_trailers(...) save_active_trailers_impl(__VA_ARGS__,0,0)
#elif defined(AE64_QOL_CONTROLS)
#define save_active_trailers(...) save_active_trailers_impl(__VA_ARGS__,0)
#else
#define save_active_trailers save_active_trailers_impl
#endif

#ifdef AE64_QOL_CONTROLS
static uint16_t qol_get16(const uint8_t *p) { return (uint16_t)(p[0]|(unsigned)p[1]<<8); }
static void qol_put16(uint8_t *p,uint16_t v) { p[0]=(uint8_t)v;p[1]=(uint8_t)(v>>8); }
static bool qol_request(const uint8_t *q,uint8_t *r) {
    if(q[0]!=0x10||q[1]!=QOL_COMMAND||get32(q+4)!=UINT32_C(0x31504741))return false;
    clear(r,64);copy(r,q,8);
    const uint8_t bytes=q[9];
#ifdef AE64_RECOVERY_V2
    if(q[2]!=1||q[8]||(bytes!=0&&bytes!=12)) { r[8]=GP_VENDOR_FORMAT;return true; }
    struct qol_settings saved=qol_latest();
    struct recovery_record proof;
    recovery_read(&proof,&saved);
#ifndef AE64_DUAL_USB
    /* Use the same effective limits as startup, including for mouse-only
     * saves. A user may explicitly enter the same numbers as a legacy pair. */
    saved.pressed_max=proof.pressed;
    saved.released_min=proof.released;
#endif
    const uint8_t profile=load8(STOCK_ACTIVE_PROFILE);
    if(bytes) {
        struct qol_settings next={get32(q+10),qol_get16(q+14),qol_get16(q+16),qol_get16(q+18)};
        const uint8_t pref=q[20],op=q[21];
        const bool edit=next.pressed_max!=saved.pressed_max || next.released_min!=saved.released_min ||
            pref!=proof.preference;
        const bool speed=next.mouse_speed!=saved.mouse_speed;
#ifdef AE64_DUAL_USB
        const bool install=false;
#else
        const bool install=op==RECOVERY_INSTALL_RESET;
#endif
        /* The install command echoes all current fields. Only firmware can
         * substitute the sentinel. Normal edits still require real limits. */
        if(!qol_valid(&next)||pref>USB_MANAGED||(op>4&&!install)||(op&&(edit||speed)))r[8]=GP_VENDOR_CONFIG;
        else if(next.revision!=saved.revision||state.usb_phase||UPLOAD_ACTIVE||!state.profile_valid||
                state.profile!=profile||state.suspended||state.usb_reset_pending||
                (install&&(profile_cycle_protected()||state.cycle.pending))||
                ((edit||(op&&op!=4))&&profile!=0)||(load32(STOCK_DEFERRED_FLAGS)&STOCK_PROFILE_SWITCH_PENDING))
            r[8]=GP_VENDOR_CONFLICT;
        else if(op==4) {
            /* This handler is serialized with all flash calls. Do not enter
             * the updater, rewrite a marker, or allow a warm reset to provide
             * either of the mandatory startup samples. The pinned factory
             * tail only writes PPOR.SOFTWARE_RESET and waits for reset. */
            const uint32_t mask=irq_lock();
            if(proof.progress!=RECOVERY_PROVEN || profile_cycle_protected() || state.cycle.pending ||
               load8(STOCK_VENDOR_RING_READ)!=load8(STOCK_VENDOR_RING_WRITE))r[8]=GP_VENDOR_CONFLICT;
            else stock_recovery_restart();
            irq_unlock(mask); /* reachable on rejection or a host mock only */
        }
        else if(edit||speed||(op&&!(op==3&&proof.progress<RECOVERY_REST))) {
            if(install)next.pressed_max=next.released_min=UINT16_MAX;
            if(!++next.revision)next.revision=1;
            if(!profile&&!recovery_edit(&proof,&next,pref,op,board_recovery_capture())) {
                r[8]=GP_VENDOR_CONFIG;return true;
            }
            recovery_consume();
            const bool ok=save_active_trailers_impl(state.vendor.active,state.vendor.revision,state.usb_preference_enabled,
                                                   state.usb_saved_revision,0,0,&next,profile?0:&proof);
            saved=qol_latest();
            board_qol_set_speed(saved.mouse_speed);
            const bool intact=recovery_read(&proof,&saved);
            if(!ok||(!profile&&!intact)||saved.revision!=next.revision||
               saved.pressed_max!=next.pressed_max||saved.released_min!=next.released_min||
               saved.mouse_speed!=next.mouse_speed||proof.preference!=pref)r[8]=GP_VENDOR_STORAGE;
        }
        if(r[8])return true;
    }
    r[9]=24;r[10]=2;r[26]=proof.preference;r[27]=USB_FACTORY;
#ifdef AE64_DUAL_USB
    if(board_power_on_managed_usb())r[27]=USB_MANAGED;
#endif
    r[28]=proof.progress;
    uint8_t status[POWER_ON_STATUS_BYTES];
    board_power_on_status(status);
    r[29]=status[2];r[30]=recovery_confirmable();
    r[32]=profile;r[33]=recovery_at_boot();
    for(unsigned i=0;i<2;i++) {
        const unsigned slot=i?POWER_ON_SPACE_SLOT:POWER_ON_ESCAPE_SLOT;
        const uintptr_t addr=PERFORMANCE_BASE+slot*STOCK_PERFORMANCE_COLUMN_STRIDE;
        const uint16_t raw=load16(RECORD_BASE+slot*STOCK_RECORD_COLUMN_STRIDE+0x18u);
        const uint16_t bottom=load16(addr+6u);
        if(raw&&raw!=UINT16_MAX&&bottom&&bottom!=UINT16_MAX&&load8(addr+STOCK_PERFORMANCE_CALIBRATION)==1)
            r[31]|=(uint8_t)(1u<<i);
        qol_put16(r+22+2*i,raw);
    }
#else
    if(q[2]!=1||q[8]||(bytes!=0&&bytes!=10)) { r[8]=GP_VENDOR_FORMAT;return true; }
    struct qol_settings saved=qol_latest();
    if(bytes) {
        struct qol_settings next={get32(q+10),qol_get16(q+14),qol_get16(q+16),qol_get16(q+18)};
        if(!qol_valid(&next))r[8]=GP_VENDOR_CONFIG;
        else if(next.revision!=saved.revision||state.usb_phase||UPLOAD_ACTIVE||!state.profile_valid||
                state.profile!=load8(STOCK_ACTIVE_PROFILE)||(load32(STOCK_DEFERRED_FLAGS)&STOCK_PROFILE_SWITCH_PENDING))
            r[8]=GP_VENDOR_CONFLICT;
        else if(next.pressed_max!=saved.pressed_max||next.released_min!=saved.released_min||next.mouse_speed!=saved.mouse_speed) {
            if(!++next.revision)next.revision=1;
            const bool ok=save_active_trailers_impl(state.vendor.active,state.vendor.revision,state.usb_preference_enabled,
                                                   state.usb_saved_revision,0,0,&next);
            saved=qol_latest();
            board_qol_set_speed(saved.mouse_speed);
            if(!ok||saved.revision!=next.revision)r[8]=GP_VENDOR_STORAGE;
        }
        if(r[8])return true;
    }
    r[9]=16;r[10]=1;
#endif
    qol_put16(r+12,saved.pressed_max);qol_put16(r+14,saved.released_min);qol_put16(r+16,saved.mouse_speed);
    for(unsigned i=0;i<4;++i)r[18+i]=(uint8_t)(saved.revision>>(8*i));
#ifndef AE64_RECOVERY_V2
    /* Native axis query 04:03 reads these halfwords and shifts them by four.
     * Read the published scanner values directly without reprogramming ADC. */
    qol_put16(r+22,load16(RECORD_BASE+POWER_ON_ESCAPE_SLOT*STOCK_RECORD_COLUMN_STRIDE+0x18u));
    qol_put16(r+24,load16(RECORD_BASE+POWER_ON_SPACE_SLOT*STOCK_RECORD_COLUMN_STRIDE+0x18u));
#endif
    return true;
}

void stock_native_usb_push(uintptr_t control,const uint8_t *report);
void board_qol_native_mouse(uintptr_t control,const uint8_t *report) {
    uint8_t shaped[5];
    const uint32_t saved=irq_lock();
    copy(shaped,report,sizeof(shaped));
    board_qol_motion(shaped,stock_tick());
    irq_unlock(saved);
    stock_native_usb_push(control,shaped);
}
#endif
void board_fn_save_hook(void) {
    if(state.initialized && state.profile!=load8(STOCK_ACTIVE_PROFILE))gp_load_current();
    const uint8_t *wire=state.initialized&&state.profile_valid?state.vendor.active:0;
    fn_save_ok=save_active_trailers(wire,state.vendor.revision,state.usb_preference_enabled,state.usb_saved_revision,0,0);
}
static bool save_profile(const uint8_t *wire,uint32_t revision,bool enabled,uint32_t usb_revision) {
    return state.profile_valid&&state.profile==load8(STOCK_ACTIVE_PROFILE)&&
        save_active_trailers(wire,revision,enabled,usb_revision,0,0);
}
static void gp_load_current(void) {
    const uint8_t profile=load8(STOCK_ACTIVE_PROFILE);
    _Alignas(4) uint8_t wire[GP_WIRE_BYTES];
    uint32_t disk_revision=1;bool reserved_usb_default;
    bool restored=profile<4 && gp_storage_read(RAM(gp_storage_address(profile)),profile,wire,&reserved_usb_default,&disk_revision);
    if(!restored)copy(wire,default_profile,GP_WIRE_BYTES);
    uint16_t ceiling[GP_KEY_COUNT];for(unsigned i=0;i<GP_KEY_COUNT;i++)ceiling[i]=10000;
    uint32_t revision=state.vendor.initialized?state.vendor.revision+1u:disk_revision;
    struct gp_physical_config mapping;uint8_t transport;
    if(!gp_wire_decode(wire,revision,ceiling,&mapping,&transport) || (transport!=GP_CAP_XINPUT&&mapping.mode!=GP_OFF)) {
        copy(wire,default_profile,GP_WIRE_BYTES);
        gp_wire_decode(wire,revision,ceiling,&mapping,&transport);
    }
    uint32_t saved=irq_lock();
#ifndef AE64_EP2_DIAGNOSTIC
    config_upload.owner=CONFIG_NONE;
#endif
    const uint64_t previous_owners=state.held_keys|state.socd_pressed|state.native_socd;
    if(state.initialized&&profile!=state.profile&&previous_owners) {
        const uint32_t count=load32(STOCK_KEYBOARD_LEDGER_COUNT);
        const uint32_t kept=keyboard_policy_compact(RAM(STOCK_KEYBOARD_LEDGER),count,previous_owners);
        if(kept!=count) {
            store32(STOCK_KEYBOARD_LEDGER_COUNT,kept);
            store8(STOCK_KEYBOARD_LEDGER_DIRTY,1);
        }
        state.held_keys=0;
        state.socd_pressed=0;state.socd_output=0;state.native_socd=0;
    }
    state.mapping=mapping;mapping_changed();state.profile=profile;state.profile_valid=profile<4;
    gp_vendor_publish(&state.vendor,wire,revision,GP_CAP_XINPUT|GP_CAP_USB_SWITCH|GP_CAP_USB_PERSISTENT|GP_CAP_PERSISTENT|GP_CAP_CURVE_POINTS|GP_CAP_DIAGNOSTICS|GP_CAP_REPORT_TUNING,ceiling,install,0);
    reset_physical();
    irq_unlock(saved);
}
static bool fn_read_metadata(void *user,uint8_t profile,uint8_t layer,struct rgb_metadata *metadata) {
    (void)user;
    if(layer==0&&profile<FN_RGB_PROFILES) {
        if(!main_rgb_metadata(main_rgb_image(profile),profile,metadata)) {
            *metadata=(struct rgb_metadata){.length=MAIN_RGB_BYTES,.enabled=true,.legacy=true};
            if(load32(SHARED_RGB_FLASH)==UINT32_C(0x20250508)&&load32(SHARED_RGB_FLASH+4)==UINT32_C(0x20260929))
                metadata->source=RAM(SHARED_RGB_FLASH+0x200u);
        }
        return true;
    }
    return fn_storage_metadata(fn_image(profile),profile,layer,metadata);
}
static bool fn_install(void *user,uint8_t profile,uint8_t layer,const uint8_t *colors,bool enabled,uint32_t revision) {
    (void)user;
    /* The native save serializes the active keymap. Never change this index
     * merely to save another profile, which would overwrite its keymap. */
    if(profile!=load8(STOCK_ACTIVE_PROFILE)||profile>=4||layer>3)return false;
    if(layer==0) {
        if(!enabled||main_rgb_loaded_profile!=profile||!state.profile_valid||state.profile!=profile)return false;
        for(unsigned i=3;i<MAIN_RGB_BYTES;i+=4)if(colors[i]&&colors[i]!=255)return false;
        struct rgb_metadata stored;
        if(main_rgb_metadata(main_rgb_image(profile),profile,&stored)&&stored.revision==revision) {
            unsigned i=0;
            while(i<MAIN_RGB_BYTES&&stored.source[i]==colors[i])i++;
            if(i==MAIN_RGB_BYTES)return true;
        }
        if(!save_active_trailers(state.vendor.active,state.vendor.revision,state.usb_preference_enabled,state.usb_saved_revision,colors,revision+1u))return false;
        copy(RAM(MAIN_RGB_MATRIX),colors,MAIN_RGB_BYTES);
        store32(STOCK_RGB_REFRESH_AT,0);
        return true;
    }
    fn_ensure_current();
    if(!fn_colors.loaded||fn_colors.revision!=revision)return false;
    uint8_t bit=(uint8_t)(1u<<(layer-1u));
    uint8_t *layer_colors=fn_colors.data+(layer-1u)*FN_RGB_BYTES;
    if(enabled==((fn_colors.data[FN_STORAGE_COLORS]&bit)!=0)) {
        unsigned i=0;while(i<FN_RGB_BYTES&&layer_colors[i]==colors[i])i++;
        if(i==FN_RGB_BYTES)return true; /* A legacy record migrates on the next actual save. */
    }
    copy(layer_colors,colors,FN_RGB_BYTES);
    if(enabled)fn_colors.data[FN_STORAGE_COLORS]|=bit;
    else fn_colors.data[FN_STORAGE_COLORS]&=(uint8_t)~bit;
    fn_colors.revision++;
    /* Native flash helpers manage interrupts themselves. Keep this outside
     * irq_lock: one native helper unconditionally reenables interrupts. */
    board_fn_save_hook();
    if(!fn_save_ok)fn_load_current();
    store32(STOCK_RGB_REFRESH_AT,0);
    return fn_save_ok;
}
void board_fn_render_hook(void) {
    stock_fn_render();fn_ensure_current();
#ifdef AE64_POWER_ON_SAFE_MODE
    if(board_power_on_safe_usb() && board_power_on_amber(stock_tick())) {
        for(unsigned i=0;i<FN_RGB_LED_COUNT;i++)
            store32(STOCK_FN_PIXEL_BASE+4u*i,0xffff8c00u);
        return;
    }
#endif
    uint8_t layer=load8(STOCK_FN_ACTIVE_LAYER);
    if(!fn_colors.loaded||!(load32(STOCK_FLAGS)&STOCK_FLAG_FN_ACTIVE)||layer<1||layer>3||
       !(fn_colors.data[FN_STORAGE_COLORS]&(1u<<(layer-1u))))return;
    _Static_assert(FN_RGB_BYTES%4u==0 && _Alignof(struct fn_storage)>=4 &&
                   offsetof(struct fn_storage,data)%4u==0,"Aligned Fn color pairs");
    _Static_assert(__BYTE_ORDER__==__ORDER_LITTLE_ENDIAN__,"Native Fn color pair byte order");
    const uint8_t *colors=fn_colors.data+(layer-1u)*FN_RGB_BYTES;
#ifdef __clang__
#pragma clang loop unroll_count(3)
#endif
    for(unsigned i=0;i<FN_RGB_LED_COUNT;i+=2u) {
        uint32_t packed;
        /* Only the aligned byte array is accessed. The builtin copy keeps
         * the effective types independent and lowers to a native LW. */
        __builtin_memcpy(&packed,__builtin_assume_aligned(colors+2u*i,4),sizeof(packed));
        const struct rgb565_native_pair pixels=rgb565_pair_to_native(packed);
        store32(STOCK_FN_PIXEL_BASE+4u*i,pixels.first);
        store32(STOCK_FN_PIXEL_BASE+4u*i+4u,pixels.second);
    }
}
static unsigned pop_lowest_key(uint64_t *keys) {
    const uint64_t pending=*keys;
    const unsigned key=(unsigned)__builtin_ctzll(pending);
    *keys=pending&(pending-1u);
    return key;
}
#ifdef AE64_PROFILE_CYCLE
static bool profile_cycle_input_blocked(void) {
    return state.suspended || state.usb_phase || state.usb_reset_pending ||
        (load32(STOCK_FLAGS)&STOCK_PROFILE_ACTION_BLOCK);
}

static void profile_cycle_expire(uint32_t now) {
    if(state.cycle.lease_token&&(uint32_t)(now-state.cycle.lease_at)>CONFIG_TIMEOUT_MS)
        state.cycle.lease_token=0;
    if(state.cycle.native_write&&(uint32_t)(now-state.cycle.native_write_at)>CONFIG_TIMEOUT_MS)
        state.cycle.native_write=false;
}

static bool profile_cycle_protected(void) {
    const uint32_t now=stock_tick();
    profile_cycle_expire(now);
    config_expire(UPLOAD_WORKSPACE,now);
    /* The native deferred service clears these words only after its
     * delayed saves. Changing slots could otherwise save to a new slot. */
    return profile_cycle_input_blocked() || state.cycle.lease_token ||
        state.cycle.native_write || UPLOAD_ACTIVE ||
        (load32(STOCK_DEFERRED_FLAGS)&0xffu) || load32(0x8d26cu) ||
        load32(0x8d270u) || load32(0x8d274u) || load32(0x8d278u);
}

void board_profile_cycle(uintptr_t address) {
    const uint8_t key=record_key(address);
    if(!state.initialized||key>=GP_KEY_COUNT||load8(address+9u)!=1u ||
       !(load8(address+STOCK_RECORD_LATCH)&1u))return;
    const uint64_t bit=UINT64_C(1)<<key;
    const uint32_t saved=irq_lock();
    if(keyboard_suppression()&bit) {
        irq_unlock(saved);return;
    }
    state.cycle.held|=bit;
    irq_unlock(saved);
    /* All native callers of the special dispatcher run in the key task.
     * Consume a rejected press as well, so a held key cannot run later. */
    const uint8_t active=load8(STOCK_ACTIVE_PROFILE);
    if(active>=STOCK_PROFILE_COUNT||active!=state.profile||profile_cycle_protected())return;
    if(!state.cycle.pending)state.cycle.expected_slot=active;
    if(state.cycle.expected_slot==active&&state.cycle.pending<GP_KEY_COUNT)
        state.cycle.pending++;
}

void board_profile_note_release(uintptr_t address) {
    /* Reached only from the native scanner's event-11 publication.
     * An idle byte, an ADC exceptional callback or a cleared latch is
     * insufficient to finish a consumed press. */
    if(!state.cycle.held)return;
    const uint8_t key=record_key(address);
    if(key<GP_KEY_COUNT)state.cycle.released|=state.cycle.held&(UINT64_C(1)<<key);
}

static void profile_cycle_mask_events(void) {
    uint64_t pending=state.cycle.held;
    while(pending) {
        const uintptr_t address=key_record(pop_lowest_key(&pending));
        /* Disable the source's event and both timed dispatch gates in the
         * destination profile. Leave the scanner's latch and travel alone.
         * The ADC callback can still publish +9, but the suppressed advanced
         * entry cannot rearm the cleared dispatch flags or deadline. */
        store8(address+9u,0);
        store16(address,load16(address)&(uint16_t)~0x82u);
        store32(address+0x34u,0);
        store32(address+0x38u,0);
    }
}

static void profile_cycle_rearm(void) {
    if(!state.cycle.released)return;
    const uint32_t saved=irq_lock();
    state.cycle.held&=~state.cycle.released;
    state.cycle.released=0;
    irq_unlock(saved);
}

void board_profile_deferred(void) {
    if(state.cycle.pending) {
        const uint8_t active=load8(STOCK_ACTIVE_PROFILE);
        if(active>=STOCK_PROFILE_COUNT||active!=state.profile||active!=state.cycle.expected_slot||
           profile_cycle_protected())state.cycle.pending=0;
        else {
            const uint8_t next=(active+1u)&3u;
            /* Only the event byte is consumed. The vendor service has already
             * run in this iteration, and the normal deferred loader runs next. */
            const uint8_t press[10]={0,0,0,0,0,0,0,0,0,1};
            state.cycle.pending--;
            state.cycle.expected_slot=next;
            switch(next) {
                case 0: stock_profile_one(press);break;
                case 1: stock_profile_two(press);break;
                case 2: stock_profile_three(press);break;
                case 3: stock_profile_four(press);break;
            }
        }
    }
    stock_profile_deferred();
}

static bool profile_cycle_lease(const uint8_t *q,uint8_t *r) {
    if(q[0]!=0x10||q[1]!=PROFILE_CYCLE_LEASE_COMMAND||
       q[4]!='A'||q[5]!='G'||q[6]!='P'||q[7]!='1')return false;
    clear(r,64);copy(r,q,8);
    const uint8_t slot=q[10];
    const uint32_t token=(uint32_t)q[11]|((uint32_t)q[12]<<8)|((uint32_t)q[13]<<16)|((uint32_t)q[14]<<24);
    if(q[2]!=1||q[8]>1||q[9]!=5||slot>=STOCK_PROFILE_COUNT||!token) {
        r[8]=GP_VENDOR_FORMAT;return true;
    }
    const uint32_t now=stock_tick();
    profile_cycle_expire(now);
    config_expire(UPLOAD_WORKSPACE,now);
    const bool mine=state.cycle.lease_token==token&&state.cycle.lease_slot==slot;
    if(!q[8]) {
        if(mine)state.cycle.lease_token=0;
        else if(state.cycle.lease_token)r[8]=GP_VENDOR_CONFLICT;
    } else if((!mine&&(state.cycle.lease_token||state.cycle.native_write||
                       UPLOAD_ACTIVE))||slot!=load8(STOCK_ACTIVE_PROFILE)||
              slot!=state.profile||profile_cycle_input_blocked()||
              (load32(STOCK_DEFERRED_FLAGS)&STOCK_PROFILE_SWITCH_PENDING))r[8]=GP_VENDOR_CONFLICT;
    else {
        state.cycle.lease_slot=slot;
        state.cycle.lease_at=now;
        state.cycle.lease_token=token;
    }
    return true;
}

static void profile_cycle_observe_native_write(const uint8_t *request) {
    const unsigned family=request[0],command=request[1],sub=request[2];
    if((family==2u&&(command==2u||(command==3u&&sub==4u))) ||
       (family==3u&&(command==2u||command==4u)) ||
       ((family==4u||family==6u)&&command==2u) ||
       ((family==5u||family==7u)&&(command==2u||command==4u)) ||
       (family==8u&&command==1u)) {
        const uint32_t now=stock_tick();
        profile_cycle_expire(now);
        if(!state.cycle.lease_token) {
            state.cycle.native_write_at=now;
            state.cycle.native_write=true;
        }
    }
}
#endif
void board_key_context(uintptr_t address) { state.key_context=record_key(address); }
void board_keyboard_press_hook(uint32_t usage,uint32_t owner) {
    /* Native owner bytes collide between physical positions. Only the exact
     * record context can distinguish a mapped A from an unbound A alias. */
    if(state.initialized && state.key_context<64 &&
       (keyboard_suppression()&(UINT64_C(1)<<state.key_context)))return;
    if(state.initialized && state.key_context<64)owner=state.key_context+1u;
#ifdef AE64_INPUT_CONCURRENCY
    /* This stock helper searches at most 128 usage/owner pairs and appends
     * one pair. Serialize only its ledger transaction with ADC writers. */
    const uint32_t saved=irq_lock();
    if(load32(STOCK_KEYBOARD_LEDGER_COUNT)<=KEYBOARD_POLICY_CAPACITY)
        stock_keyboard_press_original(usage,owner);
    irq_unlock(saved);
#else
    stock_keyboard_press_original(usage,owner);
#endif
}
void board_keyboard_release_hook(uint32_t usage,uint32_t owner) {
    /* Give each physical source its own ledger identity on both edges.
     * Suppressed releases then cannot remove an unbound alias with the same
     * usage and a colliding native row/column product token. */
    if(state.initialized && state.key_context<64)owner=state.key_context+1u;
#ifdef AE64_INPUT_CONCURRENCY
    /* Removal searches and shifts the same bounded, ordered ledger. */
    const uint32_t saved=irq_lock();
    if(load32(STOCK_KEYBOARD_LEDGER_COUNT)<=KEYBOARD_POLICY_CAPACITY)
        stock_keyboard_release_original(usage,owner);
    irq_unlock(saved);
#else
    stock_keyboard_release_original(usage,owner);
#endif
}
void board_advanced_key_hook(uintptr_t address,uintptr_t settings,uint32_t owner) {
    uint8_t previous=state.key_context;board_key_context(address);
    if(!state.initialized || state.key_context>=64 ||
       !(keyboard_suppression()&(UINT64_C(1)<<state.key_context)))
        stock_advanced_key_original(address,settings,owner);
    state.key_context=previous;
}
static bool keyboard_action(uint32_t action);

static void socd_set_output(uint8_t key,bool pressed) {
    const uint64_t bit=UINT64_C(1)<<key;
    if(pressed==(bool)((state.socd_output&bit)!=0))return;
    const uint8_t previous=state.key_context;
    state.key_context=key;
    if(pressed) {
        stock_key_press_action(state.held_action[key],key+1u);
        state.socd_output|=bit;
    } else {
        stock_key_release_action(state.held_action[key],key+1u);
        state.socd_output&=~bit;
    }
    state.key_context=previous;
}

static bool socd_pair_live(uint8_t key,uint8_t partner) {
    return (state.socd_pressed&(UINT64_C(1)<<partner))&&state.socd_partner[partner]==key;
}

static void socd_end(uint8_t key,uint64_t blocked) {
    const uint64_t bit=UINT64_C(1)<<key;
    const bool was_output=(state.socd_output&bit)!=0;
    state.socd_pressed&=~bit;
    socd_set_output(key,false);
    const uint8_t partner=state.socd_partner[key];
    if(was_output&&socd_pair_live(key,partner)&&!(blocked&(UINT64_C(1)<<partner))&&
       (load8(key_record(partner)+STOCK_RECORD_LATCH)&1u))socd_set_output(partner,true);
}

static void socd_reconcile_suppression(uint64_t blocked) {
    uint64_t removed=state.socd_pressed&blocked;
    while(removed)socd_end((uint8_t)pop_lowest_key(&removed),blocked);
}

void board_native_socd_release(uint32_t action,uint32_t owner) {
    const uint8_t previous=state.key_context;
    if(state.native_socd_release_owner) {
        const uint8_t key=state.native_socd_release_owner-1u;
        if((state.held_keys|state.socd_pressed)&(UINT64_C(1)<<key))return;
        state.key_context=key;
    }
    stock_key_release_action(action,owner);
    state.key_context=previous;
}

static void native_socd_end(uintptr_t address,uint8_t key) {
    const uint8_t previous=state.key_context;
    state.native_socd&=~(UINT64_C(1)<<key);
    state.key_context=key;
    stock_key_release_action(state.held_action[key],key+1u);
    state.key_context=previous;
    /* Match the native event-11 path even when Fn bypasses its dispatcher. */
    store16(address,load16(address)&(uint16_t)~0x80u);
    store32(STOCK_FLAGS,load32(STOCK_FLAGS)|STOCK_FLAG_SCAN_EVENT);
}

static void socd_delegate(uintptr_t address,uintptr_t settings,uint32_t owner,uint8_t key,
                          uint8_t event,uint8_t strategy,uint64_t blocked) {
    const uint64_t bit=UINT64_C(1)<<key;
    if((blocked&bit)&&event!=11u)return;
    const unsigned row=load8(settings+STOCK_SOCD_PARTNER_ROW);
    const unsigned col=load8(settings+STOCK_SOCD_PARTNER_COLUMN);
    const uint8_t other_key=row<6u&&col<21u?matrix_record_key(row,col):GP_NONE;
    const uint8_t previous=state.key_context, previous_target=state.native_socd_release_owner;
    state.key_context=key;
    state.native_socd_release_owner=0;
    if(other_key<64&&other_key!=key) {
        if(event==1u&&strategy<2u)state.native_socd_release_owner=other_key+1u;
        if((event==1u||event==2u)&&!(state.native_socd&bit)) {
            const uint16_t action=load16(settings+STOCK_SOCD_ACTION);
            if(keyboard_action(action)) {
                state.held_action[key]=action;
                state.socd_partner[key]=other_key;
                state.native_socd|=bit;
            }
        }
    }
    stock_socd_action(address,settings,owner);
    state.native_socd_release_owner=previous_target;
    state.key_context=previous;
}

static void native_socd_cancel(uint64_t owners) {
    if(!owners)return;
    uint32_t saved=irq_lock();
    state.native_socd&=~owners;
    uint64_t pending=owners;
    while(pending) {
        const unsigned key=pop_lowest_key(&pending);
        if(load8(key_record(key)+STOCK_RECORD_LATCH)&1u)
            state.keyboard_rearm|=UINT64_C(1)<<key;
    }
    const uint32_t count=load32(STOCK_KEYBOARD_LEDGER_COUNT);
    const uint32_t kept=keyboard_policy_compact(RAM(STOCK_KEYBOARD_LEDGER),count,owners);
    if(kept!=count) {
        store32(STOCK_KEYBOARD_LEDGER_COUNT,kept);
        store8(STOCK_KEYBOARD_LEDGER_DIRTY,1);
        keyboard_reconcile_request_locked();
    }
    irq_unlock(saved);
}

uintptr_t board_advanced_config_copy(uintptr_t destination,uintptr_t source,uint32_t length) {
    /* The accepted 06:02 writer has just set the type byte and is replacing
     * its 16-byte advanced payload. Native SOCD uses that mutable payload.
     * End the affected delegated lifetimes before it changes. */
    if(state.native_socd&&length==16u&&destination>=STOCK_ADVANCED_BASE+STOCK_SOCD_PARTNER_ROW) {
        const uintptr_t offset=destination-(STOCK_ADVANCED_BASE+STOCK_SOCD_PARTNER_ROW);
        const unsigned row=offset/STOCK_ADVANCED_ROW_STRIDE;
        const unsigned column_offset=offset%STOCK_ADVANCED_ROW_STRIDE;
        const unsigned col=column_offset/STOCK_ADVANCED_COLUMN_STRIDE;
        if(row<6u&&col<21u&&column_offset%STOCK_ADVANCED_COLUMN_STRIDE==0u) {
            const uintptr_t settings=destination-STOCK_SOCD_PARTNER_ROW;
            if(load8(settings+STOCK_ADVANCED_TYPE)==STOCK_ADVANCED_SOCD) {
                unsigned i=0;
                while(i<length&&load8(destination+i)==load8(source+i))i++;
                if(i==length)return stock_advanced_config_copy_original(destination,source,length);
            }
            const uint8_t target=matrix_record_key(row,col);
            uint64_t affected=0;
            uint64_t pending=state.native_socd;
            while(pending) {
                const unsigned key=pop_lowest_key(&pending);
                if(key==target||state.socd_partner[key]==target)affected|=UINT64_C(1)<<key;
            }
            native_socd_cancel(affected);
        }
    }
    return stock_advanced_config_copy_original(destination,source,length);
}

void board_socd_hook(uintptr_t address,uintptr_t settings,uint32_t owner) {
    if(!state.initialized) {
        stock_socd_action(address,settings,owner);
        return;
    }
    const uint8_t key=record_key(address);
    if(key>=64)return;
    const uint8_t event=load8(address+9);
    const uint64_t self=UINT64_C(1)<<key,blocked=keyboard_suppression();
    if(state.socd_pressed&self) {
        if(event==11u)socd_end(key,blocked);
        return;
    }
    if(event==11u&&(state.native_socd&self)) {
        native_socd_end(address,key);
        return;
    }
    const uint8_t strategy=load8(settings+STOCK_SOCD_STRATEGY);
    if(strategy!=0) {
        socd_delegate(address,settings,owner,key,event,strategy,blocked);
        return;
    }
    if(event!=1u&&event!=2u&&event!=11u)return;
    const unsigned row=load8(settings+STOCK_SOCD_PARTNER_ROW);
    const unsigned col=load8(settings+STOCK_SOCD_PARTNER_COLUMN);
    if(row<1u||row>=6u||col>=21u)return;
    const uint8_t other_key=matrix_record_key(row,col);
    if(other_key>=64||other_key==key)return;
    const uintptr_t other_settings=STOCK_ADVANCED_BASE+row*STOCK_ADVANCED_ROW_STRIDE+
                                   col*STOCK_ADVANCED_COLUMN_STRIDE;
    const uint16_t action=load16(settings+STOCK_SOCD_ACTION);
    const uint16_t other_action=load16(settings+STOCK_SOCD_PARTNER_ACTION);
    if(!keyboard_action(action)||!keyboard_action(other_action)) {
        socd_delegate(address,settings,owner,key,event,strategy,blocked);
        return;
    }
    if(event!=1u||(blocked&self))return;
    const unsigned other_row=load8(other_settings+STOCK_SOCD_PARTNER_ROW);
    const unsigned other_col=load8(other_settings+STOCK_SOCD_PARTNER_COLUMN);
    if(load8(other_settings+STOCK_ADVANCED_TYPE)!=STOCK_ADVANCED_SOCD||
       load8(other_settings+STOCK_SOCD_STRATEGY)!=0||other_row>=6u||other_col>=21u||
       matrix_record_key(other_row,other_col)!=key||load16(other_settings+STOCK_SOCD_ACTION)!=other_action||
       load16(other_settings+STOCK_SOCD_PARTNER_ACTION)!=action)return;

    /* Existing lifetimes keep their original action and partner. A newly
     * configured pair resolves only for new edges and cannot steal an old
     * partner from a different, still-held pair. */
    state.held_action[key]=action;
    state.socd_partner[key]=other_key;
    state.socd_pressed|=self;
    if(socd_pair_live(key,other_key))socd_set_output(other_key,false);
    socd_set_output(key,true);
}

static bool keyboard_action(uint32_t action) {
    const uint8_t usage=(uint8_t)action;
    const uint32_t kind=action&0xf000u;
    const bool emits_usage=(usage>=4u&&usage<=0x73u) ||
        (usage>=0x87u&&usage<=0x98u) || (usage>=0xe0u&&usage<=0xe7u);
    return (kind==0&&emits_usage) || (kind==0x1000u&&(emits_usage||(action&0xf00u)));
}

void board_key_press_action(uint32_t action,uint32_t owner) {
    const uint8_t key=state.key_context;
    /* This call site is the final native event-1 dispatch after transparent
     * resolution and the native press veto. Other native callers stay intact. */
    if(state.initialized&&key<64&&keyboard_action(action)) {
        const uint64_t bit=UINT64_C(1)<<key;
        if(!(keyboard_suppression()&bit)) {
            state.held_action[key]=(uint16_t)action;
            state.held_keys|=bit;
        }
    }
    stock_key_press_action(action,owner);
}

bool board_key_has_lock(void) {
    const uint8_t key=state.key_context;
    if(!state.initialized||key>=64)return false;
    const uint64_t bit=UINT64_C(1)<<key;
    /* Native strategies still drive their Main-layer down/hold decisions. */
    return ((state.held_keys|state.socd_pressed)&bit) ||
        ((state.native_socd&bit)&&load8(key_record(key)+9)==11u);
}

bool board_key_release_action(uintptr_t address,uint32_t owner) {
    const uint8_t key=state.key_context;
    if(!state.initialized||key>=64)return false;
    const uint64_t bit=UINT64_C(1)<<key;
    if(!(state.held_keys&bit)||address!=key_record(key))return false;
    state.held_keys&=~bit;
    stock_key_release_action(state.held_action[key],owner);
    return true;
}

void board_keyboard_reset_hook(void) {
    /* This native routine clears both full ledgers on lifecycle/emergency
     * paths. Keep software action ownership in the same lifetime. */
#ifdef AE64_INPUT_CONCURRENCY
    const uint32_t saved=irq_lock();
    state.report_reset_generation++;
#endif
    state.held_keys=0;
    state.socd_pressed=0;state.socd_output=0;state.native_socd=0;
    state.native_socd_release_owner=0;
    stock_keyboard_reset_original();
#ifdef AE64_NATIVE_USB
    if(managed_keyboard_usb())board_native_usb_keyboard_reset();
#endif
#ifdef AE64_INPUT_CONCURRENCY
    irq_unlock(saved);
#endif
}

void board_fn_release_cleanup(void) {
    /* Preserve tracked keyboard owners, including delegated SOCD. Report
     * queues and their cache remain with the stock composer and scheduler. */
    uint32_t saved=irq_lock();
    const uint64_t blocked=keyboard_suppression();
    state.held_keys&=~blocked;
    state.native_socd&=~blocked;
    socd_reconcile_suppression(blocked);
    const uint64_t held=state.held_keys|state.socd_pressed|state.native_socd;
    volatile uint8_t *ledger=RAM(STOCK_KEYBOARD_LEDGER);
    const uint32_t count=load32(STOCK_KEYBOARD_LEDGER_COUNT);
    uint32_t kept=0;
    if(count<=KEYBOARD_POLICY_CAPACITY) {
        for(uint32_t i=0;i<count;i++) {
            const uint8_t owner=ledger[i*2u+1u];
            if(owner<1u||owner>64u||!(held&(UINT64_C(1)<<(owner-1u))))continue;
            if(kept!=i) {
                ledger[kept*2u]=ledger[i*2u];
                ledger[kept*2u+1u]=owner;
            }
            kept++;
        }
    }
    if(kept!=count) {
        store32(STOCK_KEYBOARD_LEDGER_COUNT,kept);
        store8(STOCK_KEYBOARD_LEDGER_DIRTY,1);
    }
    /* Retain the stock mouse/media/system release, without requesting a
     * keyboard report from its reset scratch. Skip the report ID bytes. */
    store8(KEYBOARD_REPORT_FLAGS+0x1bu,0);
    store8(KEYBOARD_REPORT_FLAGS+0x1cu,0);
    store16(KEYBOARD_REPORT_FLAGS+0x1eu,0);
    store8(KEYBOARD_REPORT_FLAGS+0x21u,0);
    store16(KEYBOARD_REPORT_FLAGS+0x22u,0);
    store8(KEYBOARD_REPORT_FLAGS+0x24u,0);
    store8(KEYBOARD_REPORT_FLAGS,load8(KEYBOARD_REPORT_FLAGS)|0x1cu);
    irq_unlock(saved);
    /* Cancel unrelated special actions as before. Preserve record state
     * for tracked ordinary and SOCD keys until their native release. */
    uintptr_t address=RECORD_BASE;
    for(unsigned slot=0;slot<STOCK_RECORD_SLOTS;slot++,address+=STOCK_RECORD_COLUMN_STRIDE) {
        const unsigned owner=physical_record_keys[slot];
        if(owner&&(held&(UINT64_C(1)<<(owner-1u))))continue;
        store32(address+0x34u,0);
        store16(address,load16(address)&(uint16_t)~2u);
    }
}

static inline void clear_fn_origin(unsigned key,uint64_t bit) {
    state.fn_origin[key]=0;
    state.fn_origin_keys&=~bit;
}

__attribute__((noinline)) static uint32_t resolve_tracked_action(uintptr_t address,uint32_t action,
                                                                 uint8_t key,uint8_t origin,
                                                                 uint64_t bit,uint64_t blocked) {
    if(state.socd_pressed&bit) {
        /* A new layer or advanced setting cannot reinterpret a held key. */
        if(load8(address+9)==11u)socd_end(key,blocked);
        return 0;
    }
    if(state.native_socd&bit) {
        if(load8(address+9)==11u)native_socd_end(address,key);
        return 0;
    }
    /* Leave scanner history intact, but do not dispatch a controller-only
     * source's packed Fn/media/mouse/macro action through the generic path. */
    if(blocked&bit) {
        if(origin)clear_fn_origin(key,bit);
        return 0;
    }
    if(origin) {
        /* Resolve release against the Fn action that was actually pressed,
         * even if the active layer now assigns this same key another action.
         * Native Fn release consumes idle 0, unlike ordinary key-up 11. */
        const uint8_t event=load8(address+9);
        if(!(load8(address+8)&1u) || event==11 || event==0) {
            store8(address+9,0);clear_fn_origin(key,bit);
        }
        return 0xf100u+origin;
    }
    const unsigned fn=action-0xf100u;
    if(fn<=3u) {
        /* The earlier policy snapshot already allowed this physical owner. */
        if(load8(address+9)==1u) {
            state.fn_tracking=true;
            if(!fn) {
                clear(state.fn_origin,sizeof(state.fn_origin));
                state.fn_origin_keys=0;
            } else {
                state.fn_origin[key]=(uint8_t)fn;
                state.fn_origin_keys|=bit;
            }
        }
    }
    return action;
}
uint32_t board_key_action(uintptr_t address,uint32_t action) {
    const uint8_t key=state.key_context;
    if(!state.initialized||key>=64)return action;
    const uint64_t bit=UINT64_C(1)<<key;
    const uint64_t blocked=keyboard_suppression();
    if((state.held_keys&bit)&&(!(blocked&bit)||load8(address+9)==11u))return state.held_action[key];
    const uint8_t origin=state.fn_origin[key];
    if(!((blocked|state.socd_pressed|state.native_socd)&bit)&&!origin&&action-0xf100u>3u)return action;
    return resolve_tracked_action(address,action,key,origin,bit,blocked);
}
__attribute__((noinline)) static void fn_reconcile_active(void) {
    uint8_t held=0;
    uint64_t pending=state.fn_origin_keys;
    const uint64_t blocked=pending?keyboard_suppression():0;
    while(pending) {
        const unsigned key=pop_lowest_key(&pending);
        const uint64_t bit=UINT64_C(1)<<key;
        if((blocked&bit)||!(load8(key_record(key)+STOCK_RECORD_LATCH)&1u))
            clear_fn_origin(key,bit);
        else held|=(uint8_t)(1u<<state.fn_origin[key]);
    }
    /* Four contiguous native RAM bytes, starting on a halfword boundary.
     * Fn0 clears owners. Only Fn1â€“3 can contribute held bits. */
    const uint16_t low=(uint16_t)((held&2u)<<7);
    const uint16_t high=(uint16_t)(((held>>2)&1u)|((held&8u)<<5));
    if(load16(STOCK_FN_HELD_BASE)!=low)store16(STOCK_FN_HELD_BASE,low);
    if(load16(STOCK_FN_HELD_BASE+2u)!=high)store16(STOCK_FN_HELD_BASE+2u,high);
    const uint8_t active=load8(STOCK_FN_ACTIVE_LAYER);
    if(active<1u||active>3u||!(held&(1u<<active))) {
        const uint8_t layer=(held&2u)?1u:(held&4u)?2u:(held&8u)?3u:0u;
        if(layer!=active)store8(STOCK_FN_ACTIVE_LAYER,layer);
    }
    const uint32_t flags=load32(STOCK_FLAGS);
    if((bool)(flags&STOCK_FLAG_FN_ACTIVE)!=(held!=0))
        store32(STOCK_FLAGS,flags^STOCK_FLAG_FN_ACTIVE);
    state.fn_tracking=held!=0;
}
static inline void fn_reconcile(void) {
    if(state.fn_tracking)fn_reconcile_active();
}
static void fn_transition(void) {
    uint8_t layer=(load32(STOCK_FLAGS)&STOCK_FLAG_FN_ACTIVE)?load8(STOCK_FN_ACTIVE_LAYER):0;
    if(layer!=state.fn_display_layer) {
        state.fn_display_layer=layer;
        /* Let the existing RGB task compose/send in its own DMA context. */
        store32(STOCK_RGB_REFRESH_AT,0);
    }
}
void board_key_process_hook(void) {
#ifdef AE64_PROFILE_CYCLE
    if(state.cycle.held)profile_cycle_mask_events();
#endif
    state.key_context=GP_NONE;stock_key_process();state.key_context=GP_NONE;
#ifdef AE64_PROFILE_CYCLE
    profile_cycle_rearm();
#endif
    if(state.initialized){
        /* Only input-task/profile code can set rearm bits. Keep the
         * native release observation and reconciliation request together. */
        if(state.keyboard_rearm) {
            uint32_t saved=irq_lock();
            const uint64_t rearm=state.keyboard_rearm;
            uint64_t pending=rearm;
            while(pending) {
                const unsigned key=pop_lowest_key(&pending);
                if(!(load8(key_record(key)+STOCK_RECORD_LATCH)&1u))
                    state.keyboard_rearm&=~(UINT64_C(1)<<key);
            }
            if(rearm!=state.keyboard_rearm)keyboard_reconcile_request_locked();
            irq_unlock(saved);
        }
        fn_reconcile();fn_transition();
    }
}
static void mapping_changed(void) {
    /* Reconcile once after every install, including a round trip through mixed
     * mode between scans. A normal press may have reached the ledger meanwhile. */
    state.previous_suppression=0;
    uint64_t mask=0;
    for(unsigned s=0;s<2;s++) {
        const struct gp_physical_axis *axes[2]={&state.mapping.stick[s].x,&state.mapping.stick[s].y};
        for(unsigned a=0;a<2;a++) {
            uint8_t n=axes[a]->negative.key,p=axes[a]->positive.key;
            if(n<64)mask|=UINT64_C(1)<<n;
            if(p<64)mask|=UINT64_C(1)<<p;
        }
        uint8_t key=state.mapping.trigger[s].key;if(key<64)mask|=UINT64_C(1)<<key;
    }
    for(unsigned i=0;i<GP_BUTTON_COUNT;i++)if(state.mapping.button[i]<64)mask|=UINT64_C(1)<<state.mapping.button[i];
    for(unsigned i=0;i<4;i++)if(state.mapping.dpad[i]<64)mask|=UINT64_C(1)<<state.mapping.dpad[i];
    state.bound_keys=mask;
    capture_keyboard_rearm();
    keyboard_reconcile_request();
}
static void capture_keyboard_rearm(void) {
    uint32_t saved=irq_lock();
    const uint64_t blocked=state.usb_enabled && state.mapping.mode==GP_CONTROLLER_ONLY ? state.bound_keys : 0;
    uint64_t removed=state.controller_suppression&~blocked;
    state.controller_suppression=blocked;
    while(removed) {
        const unsigned key=pop_lowest_key(&removed);
        if(load8(key_record(key)+STOCK_RECORD_LATCH)&1u)
            state.keyboard_rearm|=UINT64_C(1)<<key;
    }
    irq_unlock(saved);
}
static inline uint64_t keyboard_suppression(void) {
    /* Input-task writes to these masks use the short interrupt lock. The
     * ADC advanced-action callback can observe a mask under a nested IRQ. */
#ifdef AE64_PROFILE_CYCLE
    return state.controller_suppression|state.keyboard_rearm|state.cycle.held;
#else
    return state.controller_suppression|state.keyboard_rearm;
#endif
}
static inline void keyboard_reconcile_request_locked(void) {
    if(state.initialized)state.keyboard_reconcile_attempts=KEYBOARD_RECONCILE_ATTEMPTS;
}
static void keyboard_reconcile_request(void) {
    uint32_t saved=irq_lock();
    keyboard_reconcile_request_locked();
    irq_unlock(saved);
}
static void keyboard_policy_update(void) {
    const uint64_t blocked=keyboard_suppression();
    if(blocked==state.previous_suppression)return;
    const uint64_t added=blocked&~state.previous_suppression;
    state.previous_suppression=blocked;
    if(!added)return;
    /* Native working ledger is usage/owner pairs; cached HID images, rings
     * and DMA-owned buffers are separate. Drain a newly suppressed source
     * once, regardless of its current layer/usage/event byte. */
    uint32_t saved=irq_lock();
    state.held_keys&=~added;
    state.native_socd&=~added;
    socd_reconcile_suppression(blocked);
    uint32_t count=load32(STOCK_KEYBOARD_LEDGER_COUNT);
    uint32_t remaining=keyboard_policy_compact(RAM(STOCK_KEYBOARD_LEDGER),count,added);
    if(remaining!=count) {
        store32(STOCK_KEYBOARD_LEDGER_COUNT,remaining);store8(STOCK_KEYBOARD_LEDGER_DIRTY,1);
        keyboard_reconcile_request_locked();
    }
    irq_unlock(saved);
    fn_reconcile();fn_transition();
}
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
    gp_load_current();
    fn_rgb_init(&fn_protocol,fn_read_metadata,rgb_storage_read_range,fn_install,0,true);
    fn_protocol.main_per_profile=true;
    fn_load_current();main_rgb_load_current();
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
/* Disambiguate a changed calibration that still passes the native record
 * checks but makes an installed analog window physically unreachable. */
static uint8_t invalid_window_key(const struct gp_physical_config *mapping) {
    for(unsigned s=0;s<2;s++) {
        const struct gp_physical_stick *stick=&mapping->stick[s];
        const struct gp_physical_analog_key *bindings[]={
            &stick->x.negative,&stick->x.positive,&stick->y.negative,&stick->y.positive,
            &mapping->trigger[s],
        };
        for(unsigned i=0;i<5;i++) {
            const struct gp_physical_analog_key *binding=bindings[i];
            if(binding->key<GP_KEY_COUNT && binding->end_um>state.maximum[binding->key])
                return binding->key;
        }
    }
    return GP_NONE;
}
/* Profile decoding and evaluation use separate frames. Mapping installers
 * run at initialization or on the input task between evaluations. */
__attribute__((noinline)) static void board_scan_evaluate(void) {
    uint32_t saved=irq_lock();
    if(state.usb_phase || state.suspended || state.usb_reset_pending || state.in_health!=IN_READY) {
        irq_unlock(saved);return;
    }
    const uint32_t generation=state.physical_generation;
    const bool reset=state.physical_reset_pending;
    state.physical_reset_pending=false;
    irq_unlock(saved);

    const struct gp_physical_config *mapping=&state.mapping;
    struct gp_physical_context *next=&state.physical;
    if(reset)gp_physical_reset(next);
    const bool was_rearming=next->needs_release;
    uint64_t valid=0,pressed=0;
    uint8_t fault=SCAN_NO_FAULT,fault_key=GP_NONE;
    uint64_t pending=state.bound_keys;
    while(pending) {
        unsigned key=(unsigned)__builtin_ctzll(pending);
        uint64_t remaining=pending&(pending-UINT64_C(1)),bit=pending^remaining;
        pending=remaining;
        uintptr_t r=key_record(key),p=key_performance(key);
        uint16_t flags=load16(r),maximum=load16(p+STOCK_PERFORMANCE_MAXIMUM);
        uint16_t travel=load16(r+STOCK_RECORD_TRAVEL);
        state.maximum[key]=maximum;state.travel[key]=travel;
        uint8_t reason=SCAN_NO_FAULT;
        if(!(flags&1u))reason=SCAN_INACTIVE_RECORD;
        else if(flags&8u)reason=SCAN_CALIBRATING;
        else if(load8(p+STOCK_PERFORMANCE_CALIBRATION)!=1)reason=SCAN_CALIBRATION_MISSING;
        else if(maximum<GP_PHYSICAL_MIN_STROKE_UM || maximum>GP_PHYSICAL_MAX_STROKE_UM)
            reason=SCAN_MAXIMUM_INVALID;
        else if(travel>maximum)reason=SCAN_TRAVEL_OUT_OF_RANGE;
        if(!reason)valid|=bit;
        else if(!fault) { fault=reason;fault_key=(uint8_t)key; }
        if(load8(r+STOCK_RECORD_LATCH)&1u)pressed|=bit;
    }
    struct gp_physical_frame frame={state.travel,state.maximum,valid,pressed,true,stock_tick()};
    /* An asynchronous reset clears the published state immediately. A
     * superseded evaluation cannot publish and must reset before reuse. */
    struct gp_report report;
    bool valid_frame=gp_physical_update_cached(next,mapping,&frame,&report);
    /* Native 0x6bce raises bit 0 when it exits after an event change; the
     * caller clears it at 0x6e1c. A later record may still show old zero
     * travel here. Keep release-to-rearm pending for this scan. */
    if(next->rearmed_on_frame && (load32(STOCK_FLAGS)&STOCK_FLAG_SCAN_EVENT)) {
        next->needs_release=true;next->rearmed_on_frame=false;gp_reset(&next->analog);
    }
    if(!valid_frame && !fault) {
        fault_key=invalid_window_key(mapping);
        fault=fault_key==GP_NONE?SCAN_MAPPING_REJECTED:SCAN_WINDOW_OUT_OF_RANGE;
    }
#ifdef AE64_HOST_TEST
    board_test_evaluation_hook();
#endif
    saved=irq_lock();
    if(generation==state.physical_generation) {
        state.evaluations++;state.scan_observed=true;
        if(valid_frame)state.consecutive_invalid_frames=0;
        else {
            state.invalid_frames++;
            state.scan_fault_reason=fault;state.scan_fault_key=fault_key;
            if(state.consecutive_invalid_frames<UINT16_MAX)state.consecutive_invalid_frames++;
        }
        if(!valid_frame || next->needs_release || was_rearming) {
            discard_digital_queue();
            if(!valid_frame || next->needs_release)state.neutral_pending|=state.submitted_active;
        } else capture_digital_transition(&report,frame.now_ms);
        state.physical_frame_tick=frame.now_ms;
        state.physical_frame_published=valid_frame;
        state.physical_rearming=next->needs_release;
        state.report=report;
    }
    irq_unlock(saved);
}
static inline void observe_task_stack(void) {
#ifndef AE64_HOST_TEST
    uintptr_t sp;
    __asm__ volatile("mv %0,sp" : "=r"(sp));
    if(!state.min_task_sp||sp<state.min_task_sp)state.min_task_sp=sp;
#endif
}

void board_scan_hook(void) {
    state.native_scan_invocations++;
    const uint32_t started=stock_tick();
#ifdef AE64_ADC_OBSERVATION
    const uint32_t publication=adc_filter_publications;
#endif
    START_STAGE(scan_stamp);
    stock_scan();
    FINISH_STAGE(TIMING_SCAN,scan_stamp);
#ifdef AE64_ADC_OBSERVATION
    if(adc_filter_publications!=publication)state.adc_scan_overlaps++;
#endif
    if(!state.initialized)return;
    const uint32_t elapsed=stock_tick()-started;
    if(elapsed>state.max_scan_ms)state.max_scan_ms=elapsed>UINT16_MAX?UINT16_MAX:(uint16_t)elapsed;
    observe_task_stack();
    if(state.profile!=load8(STOCK_ACTIVE_PROFILE))gp_load_current();
    keyboard_policy_update();
    if(state.usb_enabled && state.mapping.mode!=GP_OFF && state.bound_keys)board_scan_evaluate();
}
int board_keyboard_write(uint8_t bus,uint8_t endpoint,const uint8_t *bytes,uint32_t length) {
    const int status=stock_write(bus,endpoint,bytes,length);
    /* EP2 also carries mouse, consumer and system packets. The native API
     * return is distinct from dTD completion and applies only to this call. */
    if(state.initialized&&bus==0&&((endpoint==0x81u&&length==8u)||(endpoint==0x82u&&length==17u))) {
        const unsigned kind=endpoint-0x81u;
        if(status==0)state.keyboard_writes[kind]++;
        else {
            state.keyboard_write_rejections[kind]++;
            keyboard_reconcile_request();
        }
    }
    return status;
}

/* The two stock watchdog follow-ups are a jump to a return instruction.
 * Preserve the elapsed value in a0. These hooks never change endpoint state. */
uint32_t board_keyboard_boot_timeout(uint32_t elapsed) {
    state.native_keyboard_timeouts[0]++;
    return elapsed;
}
uint32_t board_keyboard_ep2_timeout(uint32_t elapsed) {
    state.native_keyboard_timeouts[1]++;
    return elapsed;
}

void board_keyboard_complete(uint8_t bus,uint8_t endpoint,uint32_t length) {
    /* Invoked by the stock ISR after successful descriptor status checks.
     * Report shape identifies the kind, while a late completion carries no
     * queued report identity. Never retire a refresh on this signal. */
    if(state.initialized&&bus==0&&((endpoint==0x81u&&length==8u)||(endpoint==0x82u&&length==17u)))
        state.keyboard_completions[endpoint-0x81u]++;
    stock_keyboard_complete(bus,endpoint,length);
}

static void keyboard_sample_queue(unsigned kind,uintptr_t ring) {
    const uint32_t control=load32(ring);
    const uint8_t write=(uint8_t)control, read=(uint8_t)(control>>8), capacity=(uint8_t)(control>>16);
    if(!capacity||write>=capacity||read>=capacity) {
        state.keyboard_queue[kind]=0xffu;
        return;
    }
    const uint8_t occupied=write>=read?write-read:(unsigned)write+capacity-read;
    state.keyboard_queue[kind]=occupied;
    if(occupied>state.keyboard_queue_peak[kind])state.keyboard_queue_peak[kind]=occupied;
}

#ifdef AE64_INPUT_CONCURRENCY
/* The three native composer callers and the link-history writer share
 * derived reports and caches. Claim the producer without masking its body. */
static bool report_producer_claim(void) {
    const uint32_t saved=irq_lock();
    const bool free=!state.report_producer_busy;
    if(free)state.report_producer_busy=true;
    irq_unlock(saved);
    return free;
}
static void report_producer_release(void) {
    state.report_producer_busy=false;
}

#define STOCK_BOOT_ACTIVITY UINT32_C(0x80574)
#define STOCK_NKRO_ACTIVITY UINT32_C(0x8d1f2)
static void compose_owned_report(void) {
    /* An already constructed image must reach its normal enqueue first.
     * A change during composition sets dirty for another native pass. */
    if(load8(KEYBOARD_REPORT_FLAGS)&3u)return;
    const uint8_t boot=load8(STOCK_BOOT_ACTIVITY),nkro=load8(STOCK_NKRO_ACTIVITY);
    const uint32_t epoch=state.report_reset_generation;
    const uint32_t mode=load32(STOCK_KEYBOARD_PROTOCOL)&0x100u;
    store8(STOCK_KEYBOARD_LEDGER_DIRTY,0);
    START_STAGE(compose_stamp);
    stock_keyboard_compose();
    FINISH_STAGE(TIMING_COMPOSE,compose_stamp);
    if(!load8(STOCK_KEYBOARD_LEDGER_DIRTY)&&epoch==state.report_reset_generation&&
       mode==(load32(STOCK_KEYBOARD_PROTOCOL)&0x100u))return;

    const uint32_t saved=irq_lock();
    /* On overlap the scratch was speculative. Restore only relative
     * keyboard activity and leave auxiliary report bits intact. */
    if(epoch==state.report_reset_generation) {
        store8(STOCK_BOOT_ACTIVITY,boot);
        store8(STOCK_NKRO_ACTIVITY,nkro);
    }
    store8(KEYBOARD_REPORT_FLAGS,load8(KEYBOARD_REPORT_FLAGS)&(uint8_t)~3u);
    store8(STOCK_KEYBOARD_COMPOSED_PROTOCOL,0xffu);
    store8(STOCK_KEYBOARD_LEDGER_DIRTY,1);
    irq_unlock(saved);
}

void board_endgame_publish_now(void) {
    if(!report_producer_claim())return;
#ifdef AE64_NATIVE_USB
    const bool managed=managed_keyboard_usb();
    if(managed)board_native_usb_publish_begin();
    if(!managed||!board_native_usb_keyboard_sync_pending())
#endif
    compose_owned_report();
    stock_schedule();
#ifdef AE64_NATIVE_USB
    if(managed)board_native_usb_publish_end();
#endif
    report_producer_release();
}

void stock_link_reports(void);
void board_endgame_link_reports(void) {
    /* Sole stock caller is the polled link service, outside report
     * production. ADC cannot enter this task-only boundary. */
    if(!report_producer_claim())return;
    stock_link_reports();
    report_producer_release();
}
#endif

static bool keyboard_transport_idle(bool boot,bool managed) {
#ifdef AE64_NATIVE_USB
    if(managed)return board_native_usb_idle(boot?0u:1u);
#else
    (void)managed;
#endif
    const uint16_t ring=load16(boot?KEYBOARD_BOOT_RING:KEYBOARD_NKRO_RING);
    const uint32_t mask=1u<<(boot?17u:18u);
    return (uint8_t)ring==(uint8_t)(ring>>8)&&load8(KEYBOARD_ENDPOINT_READY+(boot?0u:1u))&&
        !((usb_transfer_activity(mask)|load32(state.usb_base+USB_COMPLETE))&mask);
}

#ifdef AE64_NATIVE_USB
void board_keyboard_transport_fault(void) {
    keyboard_reconcile_request();
}
#endif

static void keyboard_reconcile_tick(uint32_t now
#ifdef AE64_NATIVE_USB
                                    ,bool managed,unsigned *refresh_kind
#endif
) {
    const uint32_t age=now-state.last_keyboard_refresh;
#ifdef AE64_NATIVE_USB
    const bool initial_sync=managed&&board_native_usb_keyboard_sync_pending();
#else
    const bool initial_sync=false,managed=false;
#endif
    if(!initial_sync&&age<KEYBOARD_REFRESH_MS)return;
    uint32_t saved=irq_lock();
    const bool fast=state.keyboard_reconcile_attempts||keyboard_suppression();
    if(!(initial_sync||fast||age>=KEYBOARD_IDLE_REFRESH_MS)||state.suspended||state.usb_phase||
       load8(NATIVE_USB_STATE)!=3||!(load32(STOCK_FLAGS)&STOCK_FLAG_KEYBOARD_READY)) {
        irq_unlock(saved);
        return;
    }
    /* The native push has no full check. Yield to normal changes and avoid
     * adding refreshes behind an in-flight buffer or a late completion. */
    const uint32_t protocol=load32(STOCK_KEYBOARD_PROTOCOL)&0x100u;
    const bool boot=protocol!=0;
    const uint8_t format=boot?1u:2u;
    if((!initial_sync&&((load8(KEYBOARD_REPORT_FLAGS)&3u)||load8(STOCK_KEYBOARD_LEDGER_DIRTY)))||
       load32(STOCK_KEYBOARD_LEDGER_COUNT)>KEYBOARD_POLICY_CAPACITY||!keyboard_transport_idle(boot,managed)) {
        state.keyboard_deferred++;
        irq_unlock(saved);
        return;
    }
    const uint32_t generation=state.physical_generation;
    if(initial_sync) {
        store8(KEYBOARD_REPORT_FLAGS,load8(KEYBOARD_REPORT_FLAGS)&(uint8_t)~3u);
        store8(STOCK_KEYBOARD_LEDGER_DIRTY,0);
    }
    irq_unlock(saved);

    /* 0x25994 can clear working scratch then return early on an equal ledger.
     * Invalidate the last compose mode to force regeneration from live owners.
     * Scratch and the two comparison ledgers belong to this native task.
     * Keep IRQs enabled around the original composer, as on its normal path. */
    store8(STOCK_KEYBOARD_COMPOSED_PROTOCOL,0xffu);
    stock_keyboard_compose();

    saved=irq_lock();
    if(generation==state.physical_generation&&!state.suspended&&!state.usb_phase&&
       load8(NATIVE_USB_STATE)==3&&(load32(STOCK_FLAGS)&STOCK_FLAG_KEYBOARD_READY)&&
       (load32(STOCK_KEYBOARD_PROTOCOL)&0x100u)==protocol&&
       !load8(STOCK_KEYBOARD_LEDGER_DIRTY)&&keyboard_transport_idle(boot,managed)) {
        if(!boot)store8(KEYBOARD_NKRO_CACHE_VALID,0);
        /* The native empty-state latches may mark both formats. A refresh
         * should only enqueue the format the host currently selected. */
        store8(KEYBOARD_REPORT_FLAGS,(load8(KEYBOARD_REPORT_FLAGS)&(uint8_t)~3u)|format);
#ifdef AE64_NATIVE_USB
        if(managed) {
            *refresh_kind=boot?0u:1u;
            board_native_usb_refresh_begin(*refresh_kind);
        }
#endif
        state.last_keyboard_refresh=now;
        if(fast)state.keyboard_fast_refreshes++;
        else state.keyboard_idle_refreshes++;
        if(state.keyboard_reconcile_attempts)state.keyboard_reconcile_attempts--;
    } else {
        /* The precheck left both working report flags clear. Discard this
         * synthetic composition and let the normal pass rebuild current state. */
        store8(KEYBOARD_REPORT_FLAGS,load8(KEYBOARD_REPORT_FLAGS)&(uint8_t)~3u);
        store8(STOCK_KEYBOARD_COMPOSED_PROTOCOL,0xffu);
        store8(STOCK_KEYBOARD_LEDGER_DIRTY,1);
        state.keyboard_deferred++;
    }
    irq_unlock(saved);
}
void board_schedule_hook(void) {
#ifdef AE64_INPUT_CONCURRENCY
    if(!report_producer_claim())return;
#endif
    uint32_t now=stock_tick();
    if(state.initialized)fn_transition();
#ifdef AE64_NATIVE_USB
    const bool managed=managed_keyboard_usb();
    if(managed) {
        board_native_usb_pause(state.usb_phase!=0);
        board_native_usb_publish_begin();
    }
    if((!managed||!board_native_usb_keyboard_sync_pending())&&load8(STOCK_KEYBOARD_LEDGER_DIRTY))compose_owned_report();
#elif defined(AE64_INPUT_CONCURRENCY)
    if(load8(STOCK_KEYBOARD_LEDGER_DIRTY))compose_owned_report();
#endif
#ifdef AE64_NATIVE_USB
    unsigned refresh_kind=2;
    if(state.initialized)keyboard_reconcile_tick(now,managed,&refresh_kind);
#else
    if(state.initialized)keyboard_reconcile_tick(now);
#endif
    const uint32_t started=stock_tick();
    START_STAGE(schedule_stamp);
    stock_schedule();
    FINISH_STAGE(TIMING_SCHEDULE,schedule_stamp);
#ifdef AE64_NATIVE_USB
    if(managed) {
        if(refresh_kind<2u)board_native_usb_refresh_end(refresh_kind);
        board_native_usb_publish_end();
    }
#endif
#ifdef AE64_INPUT_CONCURRENCY
    report_producer_release();
#endif
    if(!state.initialized)return;
    now=stock_tick();
    const uint32_t elapsed=now-started;
    if(elapsed>state.max_schedule_ms)state.max_schedule_ms=elapsed>UINT16_MAX?UINT16_MAX:(uint16_t)elapsed;
    observe_task_stack();
    keyboard_sample_queue(0,KEYBOARD_BOOT_RING);
    keyboard_sample_queue(1,KEYBOARD_NKRO_RING);
    uint32_t saved=irq_lock();
    usb_switch_tick(now);
    if(state.physical_frame_published && (uint32_t)(now-state.physical_frame_tick)>50u) {
        reset_physical();
        state.watchdogs++;
    }
    if(xbox_active() && !state.suspended && state.xusb.configured) {
        usb_finish_reset();
        arm_out(now);
        if(state.usb_reset_pending) { irq_unlock(saved);return; }
        usb_in_watchdog(now);
    }
    if(xbox_active() && !state.suspended && state.xusb.configured && (uint32_t)(now-state.last_submit)>=state.report_interval) {
        if(state.xusb.in_flight)state.busy_slots++;
        else {
            struct gp_report report=state.report;
            if(state.digital_count && (uint32_t)(now-state.digital_queue[state.digital_head].captured_at)>DIGITAL_QUEUE_AGE_MS) {
                state.expired_transitions++;
                discard_digital_queue();
            }
            if(state.neutral_pending)report=(struct gp_report){0};
            else if(state.digital_count) {
                report.buttons=state.digital_queue[state.digital_head].buttons;
                report.dpad=state.digital_queue[state.digital_head].dpad;
                state.queued_in_flight=true;
            }
            state.last_submit=now;
            if(ae64_xusb_submit(&state.xusb,&report)) {
                state.submissions++;state.neutral_pending=false;
                state.submitted_active=report.buttons||report.dpad||report.lt||report.rt||report.lx||report.ly||report.rx||report.ry;
            }
            else { state.queued_in_flight=false;state.rejected_submissions++; }
        }
    }
    irq_unlock(saved);
}
void board_dispatch_hook(void) {
    if(state.initialized) {
        const uint8_t *request=RAM(STOCK_VENDOR_REQUEST);
#ifdef AE64_QOL_CONTROLS
        if(qol_request(request,state.reply)) { stock_vendor_reply(state.reply);return; }
#endif
#ifdef AE64_EP2_DIAGNOSTIC
        if(ep2_trace_request(request,state.reply)) { stock_vendor_reply(state.reply);return; }
#endif
#ifdef AE64_PROFILE_CYCLE
        if(profile_cycle_lease(request,state.reply)) { stock_vendor_reply(state.reply);return; }
        profile_cycle_observe_native_write(request);
#endif
        if(controller_diagnostics(request,state.reply)||controller_report_tuning(request,state.reply)||
           controller_sensor_diagnostics(request,state.reply)) {
            stock_vendor_reply(state.reply);return;
        }
        /* Reject legacy Main writes on this build. Strip writes and all
         * native lighting reads remain available. */
        if(request[0]==0x05&&request[1]==0x04&&request[2]==0) {
            clear(state.reply,64);state.reply[0]=0x05;state.reply[1]=0x04;state.reply[2]=0xff;
            stock_vendor_reply(state.reply);return;
        }
        if(request[0]==0x10) {
            const uint32_t now=stock_tick();
            if(usb_switch_request(request,state.reply,now)) { stock_vendor_reply(state.reply);return; }
            if(state.usb_phase && request[1]>=0x21 && request[1]<=0x35) {
                clear(state.reply,64);copy(state.reply,request,8);state.reply[8]=GP_VENDOR_CONFLICT;
                stock_vendor_reply(state.reply);return;
            }
            if(fn_rgb_handle(&fn_protocol,UPLOAD_WORKSPACE,request,state.reply,now)) {
                stock_vendor_reply(state.reply);return;
            }
            /* Only an AGP1 commit decodes physical windows against live maxima. */
            if(request[1]==0x23&&request[2]==1&&!request[8]&&request[9]==16&&
               request[4]=='A'&&request[5]=='G'&&request[6]=='P'&&request[7]=='1')
                read_maxima(state.vendor.max_travel_um);
            if(gp_vendor_handle(&state.vendor,UPLOAD_WORKSPACE,request,state.reply,now)) {
                /* Native reply function copies into its persistent vendor-report queue. */
                stock_vendor_reply(state.reply);return;
            }
        }
    }
    stock_dispatch_original();
}
void board_device_info(void) {
    /* Native 01:02 uses bytes 0â€“44 of its cleared 64-byte reply.
     * Keep the factory version and UID, then add a versioned tail marker. */
    static const uint8_t identity[]={'A','E','6','4',1,0,AE64_CUSTOM_MINOR,AE64_CUSTOM_PATCH,AE64_V016_VARIANT};
    stock_device_info();
    copy(RAM(STOCK_VENDOR_REPLY+48u),identity,sizeof(identity));
}
#ifdef AE64_HOST_TEST
const struct gp_report *board_test_report(void) { return &state.report; }
void board_test_seed_scan_count(uint32_t count) { state.native_scan_invocations=count; }
bool board_test_install(const uint8_t *wire) {
    struct gp_physical_config c;uint8_t t;read_maxima(state.maximum);
    if(!gp_wire_decode(wire,state.mapping.revision+1,state.maximum,&c,&t) || (t!=GP_CAP_XINPUT&&c.mode!=GP_OFF))return false;
    state.mapping=c;mapping_changed();reset_physical();return true;
}
#endif

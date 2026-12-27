/* XS117 v0.20 on factory v0.1.3.0. SPDX-License-Identifier: MIT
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
#ifdef AE64_ADC_OBSERVATION
#define ADC_SNAPSHOT_COMMAND 0x38u
extern volatile uint32_t adc_helper_invocations,adc_filter_publications,adc_scanner_traversals;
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
    uint64_t fn_origin_keys,triple_output;
    uint16_t held_action[64];
    uint8_t socd_partner[64],native_socd_release_owner;
    struct stock_interface interface;
    struct stock_endpoint endpoint_in,endpoint_out;
    uint8_t configuration[CONFIG_LENGTH], other[CONFIG_LENGTH];
    uint8_t os_string[18],compatible[40];
    uint8_t device_descriptor[18];
    uint8_t reply[64];
    /* Use the existing alignment gap before OUT. Each endpoint counter is
     * CPU owned, and the descriptor buffer stays at the same address. */
    uint32_t keyboard_writes[2],keyboard_write_rejections[2],keyboard_completions[2],native_keyboard_timeouts[2];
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
    volatile uint64_t provisional194;
    uint16_t provisional_action194[64];
    uint8_t grace194[64];
    uint32_t started20[64];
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

/* SPDX-License-Identifier: MIT
 * XS117 013 lighting permission. The USB online word at 0x8de10 also gates
 * key dispatch, vendor traffic and reports. Never write it for lighting.
 * Native USB event labels are in the +115e4 jump table and +1b030 strings.
 */
#define LAMP_GRACE_MS 1500u
#define LAMP_WAKE_MS 12u
#define LAMP_SAMPLE_LIMIT_MS 32u

volatile uint8_t board_standalone_active;
static volatile struct {
    uint32_t quiet_since, last_sample, press_at;
    bool ready, quiet, released, qualifying, wake;
} lamp;

static void lamp_init(void) {
    lamp.ready=false;
    lamp.quiet=true;
    board_standalone_active=0;
}

static void lamp_usb_event(uint8_t value) {
    /* Reset or connection already proves host activity, even if configuration
     * later fails. In particular, a suspended host must stay dark. Only an
     * actual disconnect may start a new grace period. An intentional USB
     * persona change and controller teardown are never lamp entry points. */
    if(value==4 && !state.usb_phase) {
        if(!lamp.quiet) {
            lamp.quiet_since=stock_tick();
            lamp.quiet=true;
        }
    } else if(value==1 || value==3 || value==4 || value==5 ||
              value==6 || value==7 || value==12) {
        if(value==12)lamp.ready=false;
        lamp.quiet=false;
        board_standalone_active=0;
    }
}

static void lamp_initialized(bool ok) {
    uint32_t saved=irq_lock();
    /* Do not discard bus events observed inside stock_usb_initialize(). */
    lamp.quiet_since=stock_tick();
    lamp.ready=ok;
    irq_unlock(saved);
}

/* Called only from the native offline movement probe. One edge per press,
 * never a synthetic keyboard action. Ignore held-at-entry, brief spikes and
 * long gaps in sampling. No array scan or additional ADC access. */
void board_lamp_sample(unsigned down) {
    uint32_t now=load32(0x8de40u);
    if(!down) {
        lamp.released=true;
        lamp.qualifying=false;
    } else if(lamp.released) {
        if(!lamp.qualifying || now-lamp.last_sample>LAMP_SAMPLE_LIMIT_MS) {
            lamp.press_at=now;
            lamp.qualifying=true;
        } else if(now-lamp.press_at>=LAMP_WAKE_MS) {
            lamp.released=false;
            lamp.wake=true;
        }
    }
    lamp.last_sample=now;
}

static __attribute__((noinline)) bool lamp_host_present(void) {
    return state.usb_phase || (load32(0x8de10u)&1u) || load8(NATIVE_USB_STATE)>1u;
}

/* Called by ns_task before selecting the native or split compositor. The
 * native +cc9e timeout observes the wake bit once, updates its own last
 * activity timestamp, and powers down the rails at the configured timeout.
 * Never renew the timer merely because another LED frame is due. */
void board_lamp_poll(void) {
    if(!board_standalone_active) {
        if(!lamp.ready || !lamp.quiet || !(board_lighting_options&2u) ||
           load8(STOCK_ACTIVE_PROFILE)>=STOCK_PROFILE_COUNT ||
           (uint32_t)(load32(0x8de40u)-lamp.quiet_since)<LAMP_GRACE_MS)return;
    } else if(!lamp.wake && (board_lighting_options&2u) &&
              load8(STOCK_ACTIVE_PROFILE)<STOCK_PROFILE_COUNT && !lamp_host_present())return;
    uint32_t saved=irq_lock();
    /* Catch a direct native state change even if the event was missed.
     * Cede until the next actual disconnect, without masking IRQs again. */
    if(lamp_host_present())lamp.quiet=false;
    if(!lamp.ready || !lamp.quiet || !state.initialized ||
       !(board_lighting_options&2u) || load8(STOCK_ACTIVE_PROFILE)>=STOCK_PROFILE_COUNT ||
       (!board_standalone_active &&
        (uint32_t)(load32(0x8de40u)-lamp.quiet_since)<LAMP_GRACE_MS)) {
        board_standalone_active=0;
    } else {
        if(!board_standalone_active) {
            lamp.released=false;
            lamp.qualifying=false;
            board_standalone_active=1;
        }
        lamp.wake=false;
        store32(0x8de14u,load32(0x8de14u)|0x200u);
    }
    irq_unlock(saved);
}

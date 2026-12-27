/* SPDX-License-Identifier: MIT */
#include "power_on_safe_mode.h"
#include "power_on_keymap.h"
#include "power_on_sensor.h"
#include "stock_physical_records.h"
#ifdef AE64_QOL_CONTROLS
#include "qol_settings.h"
#ifdef AE64_RECOVERY_V2
#include "recovery.h"
#endif
#endif

uint32_t stock_tick(void);

/* Cold-start state survives USB resets. Only the LED completion flag changes
 * after startup. */
static struct {
    struct power_on_sensor_capture capture;
    bool amber_complete;
    uint32_t started;
    uint8_t profile, bank, key, reason;
    enum power_on_boot_mode mode;
} boot;
#ifdef AE64_DUAL_USB
/* Read by the assembly patch entries. Set before the first USB call and
 * kept outside the board and transport state owned by USB lifecycle events. */
#ifdef AE64_HOST_TEST
volatile uint8_t board_power_on_safe_usb_selected = 2u;
#else
volatile uint8_t board_power_on_safe_usb_selected;
#endif
#endif

#if !defined(AE64_QOL_CONTROLS)
#ifndef AE64_HOST_TEST
#include "power_on_references.inc"
#else
extern const struct power_on_reference *power_on_references;
extern unsigned power_on_reference_count;
#endif
#endif

enum depth { DEPTH_UNKNOWN, DEPTH_REST, DEPTH_PRESSED };

static enum depth classify_key(const struct power_on_sensor_range *samples,
    uint8_t slot, const struct power_on_reference *references, unsigned count)
{
    if (samples->slot != slot || !samples->minimum || samples->minimum > samples->maximum ||
        samples->maximum == UINT16_MAX || samples->status != 1 ||
        !samples->bottom || samples->bottom == UINT16_MAX)
        return DEPTH_UNKNOWN;

    for (unsigned i = 0; i < count; ++i) {
        const struct power_on_reference *ref = &references[i];
        if (ref->slot != slot)
            continue;
        if (ref->bottom != samples->bottom || ref->status != samples->status ||
            ref->pressed_min > ref->pressed_max || ref->rest_min > ref->rest_max ||
            (ref->pressed_max >= ref->rest_min && ref->rest_max >= ref->pressed_min))
            return DEPTH_UNKNOWN;
        if (samples->minimum >= ref->pressed_min && samples->maximum <= ref->pressed_max)
            return DEPTH_PRESSED;
        if (samples->minimum >= ref->rest_min && samples->maximum <= ref->rest_max)
            return DEPTH_REST;
        return DEPTH_UNKNOWN;
    }
    return DEPTH_UNKNOWN;
}

#ifdef AE64_QOL_CONTROLS
static enum depth classify_recovery(const struct power_on_sensor_range *samples,
    uint8_t slot, const struct qol_settings *limits)
{
    if (samples->slot != slot || !samples->minimum || samples->minimum > samples->maximum ||
        samples->maximum == UINT16_MAX || samples->status != 1 ||
        !samples->bottom || samples->bottom == UINT16_MAX || limits->pressed_max>=limits->released_min)
        return DEPTH_UNKNOWN;
    if (samples->maximum <= limits->pressed_max) return DEPTH_PRESSED;
    if (samples->minimum >= limits->released_min) return DEPTH_REST;
    return DEPTH_UNKNOWN;
}
#endif

enum power_on_boot_reason power_on_classify(const struct power_on_sensor_capture *capture,
    uint8_t assigned, const struct power_on_reference *references, unsigned count
#ifdef AE64_QOL_CONTROLS
    , const struct qol_settings *controls
#endif
    )
{
    const unsigned required = POWER_ON_SENSOR_CONFIG_VALID | POWER_ON_SENSOR_BANKS_ADVANCED |
        POWER_ON_SENSOR_COMPLETE;
    const unsigned rejected = POWER_ON_SENSOR_TIMEOUT | POWER_ON_SENSOR_ADC_FAULT;
    if ((capture->flags & required) != required || (capture->flags & rejected) || capture->fresh_cycles < 8u)
        return BOOT_INDETERMINATE;

    const bool fixed_fresh = (capture->flags & POWER_ON_SENSOR_FIXED_COMPLETE) != 0;
#ifdef AE64_QOL_CONTROLS
    const enum depth escape = fixed_fresh ?
        classify_recovery(&capture->keys[POWER_ON_SENSOR_ESCAPE], POWER_ON_ESCAPE_SLOT, controls) : DEPTH_UNKNOWN;
    const enum depth space = fixed_fresh ?
        classify_recovery(&capture->keys[POWER_ON_SENSOR_SPACE], POWER_ON_SPACE_SLOT, controls) : DEPTH_UNKNOWN;
#else
    const enum depth escape = fixed_fresh ?
        classify_key(&capture->keys[POWER_ON_SENSOR_ESCAPE], POWER_ON_ESCAPE_SLOT, references, count) : DEPTH_UNKNOWN;
    const enum depth space = fixed_fresh ?
        classify_key(&capture->keys[POWER_ON_SENSOR_SPACE], POWER_ON_SPACE_SLOT, references, count) : DEPTH_UNKNOWN;
#endif
    if (escape == DEPTH_PRESSED && space == DEPTH_PRESSED)
        return BOOT_ESCAPE_SPACE;

    enum depth key = assigned == POWER_ON_KEYMAP_NO_SLOT ? DEPTH_REST : DEPTH_UNKNOWN;
    if (assigned != POWER_ON_KEYMAP_NO_SLOT && (capture->flags & POWER_ON_SENSOR_ASSIGNED_COMPLETE))
        key = classify_key(&capture->keys[POWER_ON_SENSOR_CONFIGURED], assigned, references, count);
    if (key == DEPTH_PRESSED)
        return BOOT_ASSIGNED_KEY;
#ifdef AE64_DUAL_USB
    /* Managed USB requires a confirmed released reading from both recovery keys. */
    if (key == DEPTH_REST && escape == DEPTH_REST && space == DEPTH_REST)
#else
    if (key == DEPTH_REST && (escape == DEPTH_REST || space == DEPTH_REST))
#endif
        return BOOT_NORMAL;
    return BOOT_INDETERMINATE;
}

void board_power_on_detect(void)
{
    boot.profile = board_power_on_keymap_profile();
    boot.bank = board_power_on_keymap_bank();
#ifdef AE64_POWER_ON_FIXED_PAIR_ONLY
    const uint8_t slot = POWER_ON_KEYMAP_NO_SLOT;
#else
    const uint8_t slot = board_power_on_keymap_slot();
#endif
    boot.key = slot < STOCK_RECORD_SLOTS ? physical_record_keys[slot] : 0;
    power_on_sensor_probe(slot, &boot.capture);
#ifdef AE64_QOL_CONTROLS
    const struct qol_settings controls = qol_latest();
    board_qol_set_speed(controls.mouse_speed);
#ifdef AE64_RECOVERY_V2
#ifdef AE64_DUAL_USB
    const bool verified = recovery_start(&boot.capture,&controls,true,&boot.reason);
#else
    recovery_start(&boot.capture,&controls,false,&boot.reason);
#endif
#else
    boot.reason = power_on_classify(&boot.capture, slot, 0, 0, &controls);
#endif
#else
    boot.reason = power_on_classify(&boot.capture, slot, power_on_references, power_on_reference_count);
#endif
    boot.mode = boot.reason == BOOT_ASSIGNED_KEY || boot.reason == BOOT_ESCAPE_SPACE
        ? BOOT_MODE_SAFE_USB : BOOT_MODE_NORMAL;
#ifdef AE64_DUAL_USB
#ifdef AE64_RECOVERY_V2
    if (!verified || boot.reason!=BOOT_NORMAL)boot.mode=BOOT_MODE_SAFE_USB;
    board_power_on_safe_usb_selected=boot.mode==BOOT_MODE_NORMAL && recovery_at_boot()==USB_MANAGED ? 2u:1u;
#else
    if (boot.reason == BOOT_INDETERMINATE)
        boot.mode = BOOT_MODE_SAFE_USB;
    board_power_on_safe_usb_selected = boot.mode == BOOT_MODE_SAFE_USB ? 1u : 2u;
#endif
#endif
    boot.amber_complete = false;
    boot.started = stock_tick();
}

bool board_power_on_safe_usb(void)
{
    return boot.mode == BOOT_MODE_SAFE_USB;
}

void board_power_on_status(uint8_t *payload)
{
    payload[0] = 1;
    payload[1] = (uint8_t)boot.mode;
    payload[2] = boot.reason;
    payload[3] = boot.profile;
    payload[4] = boot.bank;
    payload[5] = boot.key;
    payload[6] = boot.capture.flags;
    payload[7] = 0;
}

static void put16(uint8_t *p, uint16_t value)
{
    p[0] = (uint8_t)value;
    p[1] = (uint8_t)(value >> 8);
}

void board_power_on_capture(uint8_t *payload)
{
    payload[0] = 1;
    payload[1] = boot.capture.flags;
    payload[2] = boot.capture.fresh_cycles;
    payload[3] = 0;
    for (unsigned i = 0; i < POWER_ON_SENSOR_KEY_COUNT; ++i) {
        const struct power_on_sensor_range *range = &boot.capture.keys[i];
        uint8_t *p = payload + 4 + 8*i;
        put16(p, range->minimum);
        put16(p + 2, range->maximum);
        put16(p + 4, range->bottom);
        p[6] = range->status;
        p[7] = range->slot;
    }
}

bool board_power_on_amber(uint32_t now)
{
    if (!board_power_on_safe_usb() || boot.amber_complete)
        return false;
    const uint32_t elapsed = now - boot.started;
    /* Do not repeat the startup signal when the millisecond counter wraps. */
    if (elapsed >= 820u) {
        boot.amber_complete = true;
        return false;
    }
    return elapsed < 180u || (elapsed >= 320u && elapsed < 500u) || elapsed >= 640u;
}

#ifdef AE64_RECOVERY_V2
const struct power_on_sensor_capture *board_recovery_capture(void) { return &boot.capture; }
#endif

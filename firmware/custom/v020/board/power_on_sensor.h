/* SPDX-License-Identifier: MIT */
#ifndef AE64_POWER_ON_SENSOR_H
#define AE64_POWER_ON_SENSOR_H

#include <stdint.h>

enum power_on_sensor_capture_flags {
    POWER_ON_SENSOR_CONFIG_VALID = 1u << 0,
    POWER_ON_SENSOR_BANKS_ADVANCED = 1u << 1,
    POWER_ON_SENSOR_COMPLETE = 1u << 2,
    POWER_ON_SENSOR_TIMEOUT = 1u << 3,
    POWER_ON_SENSOR_ADC_FAULT = 1u << 4,
    POWER_ON_SENSOR_FIXED_COMPLETE = 1u << 5,
    POWER_ON_SENSOR_ASSIGNED_COMPLETE = 1u << 6,
};

enum power_on_sensor_key {
    POWER_ON_SENSOR_ESCAPE,
    POWER_ON_SENSOR_SPACE,
    POWER_ON_SENSOR_CONFIGURED,
    POWER_ON_SENSOR_KEY_COUNT,
};

struct power_on_sensor_range {
    uint16_t minimum;
    uint16_t maximum;
    uint16_t bottom;
    uint8_t status;
    uint8_t slot;
};

struct power_on_sensor_capture {
    uint8_t flags;
    uint8_t fresh_cycles;
    struct power_on_sensor_range keys[POWER_ON_SENSOR_KEY_COUNT];
};

/* Slots are native row * 21 + column. UINT8_MAX designates no configured key.
 * COMPLETE means at least one independent observation completed. Its per-group
 * flag identifies the corresponding range. These are raw ADC counts. A
 * minimum of UINT16_MAX designates a range with no accepted samples. */
void power_on_sensor_probe(uint8_t configured_slot, struct power_on_sensor_capture *capture);

#endif

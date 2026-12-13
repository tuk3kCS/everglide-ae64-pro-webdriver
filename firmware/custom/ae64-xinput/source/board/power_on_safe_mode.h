/* SPDX-License-Identifier: MIT */
#ifndef AE64_POWER_ON_SAFE_MODE_H
#define AE64_POWER_ON_SAFE_MODE_H

#include <stdbool.h>
#include <stdint.h>

#define POWER_ON_STATUS_COMMAND 0x3bu
#define POWER_ON_CAPTURE_COMMAND 0x3cu
#define POWER_ON_STATUS_BYTES 8u
#define POWER_ON_CAPTURE_BYTES 28u

enum power_on_boot_mode { BOOT_MODE_NORMAL, BOOT_MODE_SAFE_USB };
enum power_on_boot_reason { BOOT_NORMAL, BOOT_ASSIGNED_KEY, BOOT_ESCAPE_SPACE, BOOT_INDETERMINATE };

/* Absolute raw ADC ranges from separate cold-boot measurements of the same
 * sensors. Partially depressed readings must fit neither held nor rest. */
struct power_on_reference {
    uint16_t bottom;
    uint16_t pressed_min,pressed_max,rest_min,rest_max;
    uint8_t slot,status;
};

struct power_on_sensor_capture;
#ifdef AE64_QOL_CONTROLS
struct qol_settings;
enum power_on_boot_reason power_on_classify(const struct power_on_sensor_capture *capture,
    uint8_t assigned, const struct power_on_reference *references, unsigned count,
    const struct qol_settings *controls);
#else
enum power_on_boot_reason power_on_classify(const struct power_on_sensor_capture *capture,
    uint8_t assigned, const struct power_on_reference *references, unsigned count);
#endif
void board_power_on_detect(void);
bool board_power_on_safe_usb(void);
#ifdef AE64_DUAL_USB
/* Factory startup clears the byte before ADC starts. Only the exact managed
 * value can enter the managed transport from C or an assembly patch. */
extern volatile uint8_t board_power_on_safe_usb_selected;
static inline bool board_power_on_managed_usb(void)
{
    return board_power_on_safe_usb_selected == 2u;
}
#endif
void board_power_on_status(uint8_t *payload);
void board_power_on_capture(uint8_t *payload);
bool board_power_on_amber(uint32_t now);

#endif

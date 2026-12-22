/* Device-wide controls in the native keymap tail. SPDX-License-Identifier: MIT */
#ifndef AE64_QOL_SETTINGS_H
#define AE64_QOL_SETTINGS_H
#include "gp_storage.h"

#define QOL_OFFSET 0x1d10u
#define QOL_BYTES 16u
#ifdef AE64_RECOVERY_V2
#define QOL_DEFAULT_PRESSED UINT16_MAX
#define QOL_DEFAULT_RELEASED UINT16_MAX
#else
#define QOL_DEFAULT_PRESSED 27000u
#define QOL_DEFAULT_RELEASED 50000u
#endif
#define QOL_DEFAULT_SPEED 500u
#define QOL_SPEED_MIN 50u
#define QOL_SPEED_MAX 3000u

struct qol_settings {
    uint32_t revision;
    uint16_t pressed_max, released_min, mouse_speed;
};

bool qol_valid(const struct qol_settings *settings);
bool qol_read(uint8_t profile, struct qol_settings *settings);
struct qol_settings qol_latest(void);
bool qol_append(uint8_t profile, const struct qol_settings *settings, gp_storage_program_fn program);
void board_qol_set_speed(uint16_t speed);
void board_qol_motion(uint8_t report[5], uint32_t now);
#endif

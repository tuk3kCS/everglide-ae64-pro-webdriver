/* Device-wide controls in the native keymap tail. SPDX-License-Identifier: MIT */
#include "qol_settings.h"

_Static_assert(QOL_OFFSET == GP_USB_STORAGE_OFFSET + GP_USB_STORAGE_BYTES, "USB trailer boundary");
_Static_assert(QOL_OFFSET + QOL_BYTES == 0x1d20u, "Main RGB trailer boundary");
_Static_assert(QOL_OFFSET + QOL_BYTES <= STOCK_KEYMAP_ERASE_BYTES, "Keymap allocation boundary");

#ifdef AE64_HOST_TEST
extern uint8_t *board_test_ram(uintptr_t address);
#define MAPPED(address) board_test_ram(address)
#else
#define MAPPED(address) ((const uint8_t *)(address))
#endif

static uintptr_t address_of(uint8_t profile) {
    return stock_keymap_address(profile) + QOL_OFFSET;
}

static uint16_t read16(const uint8_t *p) {
    return (uint16_t)(p[0] | (unsigned)p[1] << 8);
}

static uint32_t read32(const uint8_t *p) {
    return read16(p) | (uint32_t)read16(p + 2) << 16;
}

static void put16(uint8_t *p, uint16_t v) {
    p[0] = (uint8_t)v;
    p[1] = (uint8_t)(v >> 8);
}

bool qol_valid(const struct qol_settings *s) {
    bool limits = s->pressed_max && s->pressed_max < s->released_min && s->released_min < UINT16_MAX;
#ifdef AE64_RECOVERY_V2
    limits |= s->pressed_max == UINT16_MAX && s->released_min == UINT16_MAX;
#endif
    return limits && s->mouse_speed >= QOL_SPEED_MIN && s->mouse_speed <= QOL_SPEED_MAX;
}

bool qol_read(uint8_t profile, struct qol_settings *s) {
    if (profile >= STOCK_PROFILE_COUNT) return false;
    const uint8_t *p = MAPPED(address_of(profile));
    /* The format identifier and profile binding are covered by the CRC. */
    if (p[10] != 0xc1u || p[11] != profile || read32(p + 12) != gp_crc32(p, 12)) return false;
    *s = (struct qol_settings){read32(p), read16(p + 4), read16(p + 6), read16(p + 8)};
    return s->revision && qol_valid(s);
}

const struct qol_settings qol_defaults = {0, QOL_DEFAULT_PRESSED, QOL_DEFAULT_RELEASED, QOL_DEFAULT_SPEED};

struct qol_settings qol_latest(void) {
    struct qol_settings latest = qol_defaults;
    for (uint8_t profile = 0; profile < STOCK_PROFILE_COUNT; ++profile) {
        struct qol_settings candidate;
        if (qol_read(profile, &candidate) && (!latest.revision ||
            (candidate.revision != latest.revision && candidate.revision - latest.revision < UINT32_C(0x80000000))))
            latest = candidate;
    }
    return latest;
}

bool qol_append(uint8_t profile, const struct qol_settings *s, gp_storage_program_fn program) {
    if (profile >= STOCK_PROFILE_COUNT || !s->revision || !qol_valid(s)) return false;
    _Alignas(4) uint8_t p[QOL_BYTES];
    put16(p, (uint16_t)s->revision);
    put16(p + 2, (uint16_t)(s->revision >> 16));
    put16(p + 4, s->pressed_max);
    put16(p + 6, s->released_min);
    put16(p + 8, s->mouse_speed);
    p[10] = 0xc1u;
    p[11] = profile;
    const uint32_t crc = gp_crc32(p, 12);
    put16(p + 12, (uint16_t)crc);
    put16(p + 14, (uint16_t)(crc >> 16));
    const uintptr_t address = address_of(profile);
    program(address, sizeof(p), p);
    const uint8_t *mapped = MAPPED(address);
    for (unsigned i = 0; i < sizeof(p); ++i)
        if (mapped[i] != p[i]) return false;
    return true;
}

static uint16_t mouse_speed;
static struct {
    uint32_t last;
    uint16_t remainder[2];
    int8_t direction[2];
} mouse;

void board_qol_set_speed(uint16_t speed) {
    mouse_speed = speed;
}

/* Consume native relative direction at the enqueue site. Keep the original
 * button and wheel bytes and bound a quiet interval or stalled scheduler. */
void board_qol_motion(uint8_t report[5], uint32_t now) {
    const uint32_t elapsed = now - mouse.last;
    mouse.last = now;
    for (unsigned i = 0; i < 2; ++i) {
        const int8_t delta = (int8_t)report[2 + i];
        const int8_t direction = (delta > 0) - (delta < 0);
        if (!direction || direction != mouse.direction[i] || elapsed > 32u) {
            mouse.direction[i] = direction;
            mouse.remainder[i] = 0;
            report[2 + i] = (uint8_t)direction;
            continue;
        }
        const uint32_t units = (uint32_t)mouse_speed * elapsed + mouse.remainder[i];
        mouse.remainder[i] = (uint16_t)(units % 1000u);
        report[2 + i] = (uint8_t)(direction * (int)(units / 1000u));
    }
}

/* Exhaustive check of the native 24-bit LED signal mapping.
 * SPDX-License-Identifier: MIT
 */
#include "led_encode_lut.h"

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

enum { PIXEL_BYTES = 24, PIXEL_WORDS = 6 };

#define LED_ENCODE_ENTRY(n) LED_ENCODE_WORD(n),
static const uint32_t encode4[] = { LED_ENCODE_LUT(LED_ENCODE_ENTRY) };
#undef LED_ENCODE_ENTRY

_Static_assert(sizeof(encode4) == 64, "The native signal table occupies 64 bytes");
_Static_assert(sizeof(uint32_t) * PIXEL_WORDS == PIXEL_BYTES, "Six contiguous output words");
_Static_assert(__BYTE_ORDER__ == __ORDER_LITTLE_ENDIAN__, "Native LED words are little-endian");

static void encode_reference(uint32_t packed, uint8_t output[PIXEL_BYTES])
{
    /* Follow the original sender's bit-by-bit order without the table. */
    for (unsigned byte = 0; byte < PIXEL_BYTES; ++byte) {
        uint32_t bit = UINT32_C(1) << (PIXEL_BYTES - 1u - byte);
        output[byte] = packed & bit ? 0xf8 : 0xc0;
    }
}

static void encode_words(uint32_t packed, uint32_t output[PIXEL_WORDS])
{
    output[0] = encode4[(packed >> 20) & 15u];
    output[1] = encode4[(packed >> 16) & 15u];
    output[2] = encode4[(packed >> 12) & 15u];
    output[3] = encode4[(packed >> 8) & 15u];
    output[4] = encode4[(packed >> 4) & 15u];
    output[5] = encode4[packed & 15u];
}

static bool check_color(uint32_t packed)
{
    const uint32_t left_guard = UINT32_C(0x7e4d9a23);
    const uint32_t right_guard = UINT32_C(0xb6523df1);
    struct guarded_pixel {
        volatile uint32_t before;
        uint32_t words[PIXEL_WORDS];
        volatile uint32_t after;
    };
    _Static_assert(offsetof(struct guarded_pixel, words) == sizeof(uint32_t),
                   "Left guard touches the first output byte");
    _Static_assert(offsetof(struct guarded_pixel, after) == sizeof(uint32_t) + PIXEL_BYTES,
                   "Right guard touches the last output byte");
    struct guarded_pixel pixel = { .before = left_guard, .after = right_guard };
    uint8_t reference[PIXEL_BYTES];
    memset(pixel.words, 0x5a, sizeof(pixel.words));
    encode_reference(packed, reference);
    encode_words(packed, pixel.words);
    if (memcmp(reference, pixel.words, sizeof(reference)) != 0 ||
        pixel.before != left_guard || pixel.after != right_guard) {
        fprintf(stderr, "Native LED data or guard mismatch for packed color 0x%06lx\n",
                (unsigned long)packed);
        return false;
    }
    return true;
}

static bool check_focused_colors(void)
{
    const uint32_t patterns[] = {
        0x000000, 0xffffff, 0xff0000, 0x00ff00, 0x0000ff,
        0xaaaaaa, 0x555555, 0x010101, 0x020202, 0x030303,
    };
    for (unsigned i = 0; i < sizeof(patterns) / sizeof(patterns[0]); ++i)
        if (!check_color(patterns[i])) return false;
    for (unsigned bit = 0; bit < PIXEL_BYTES; ++bit)
        if (!check_color(UINT32_C(1) << bit)) return false;
    for (unsigned shift = 0; shift < PIXEL_BYTES; shift += 8)
        for (uint32_t intensity = 0; intensity <= 255; ++intensity)
            if (!check_color(intensity << shift)) return false;
    return true;
}

int main(void)
{
    if (!check_focused_colors()) return 1;
    for (uint32_t packed = 0; packed < UINT32_C(0x1000000); ++packed)
        if (!check_color(packed)) return 1;
    puts("PASS: all 16,777,216 packed 24-bit LED colors, 24 output bytes and adjacent guards.");
    return 0;
}

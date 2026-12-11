/* Fn lighting RGB565 codec. SPDX-License-Identifier: MIT */
#ifndef AE64_RGB565_H
#define AE64_RGB565_H
#include <stdint.h>

static inline uint16_t rgb888_to_rgb565(uint8_t r, uint8_t g, uint8_t b)
{
    uint32_t red = ((uint32_t)r * 31u + 127u) / 255u;
    uint32_t green = ((uint32_t)g * 63u + 127u) / 255u;
    uint32_t blue = ((uint32_t)b * 31u + 127u) / 255u;
    return (uint16_t)((red << 11) | (green << 5) | blue);
}

static inline uint32_t rgb565_to_native(uint16_t color)
{
    uint32_t r = (color >> 11) & 31u, g = (color >> 5) & 63u, b = color & 31u;
    r = (r << 3) | (r >> 2);
    g = (g << 2) | (g >> 4);
    b = (b << 3) | (b >> 2);
    return UINT32_C(0xff000000) | (r << 16) | (g << 8) | b;
}

struct rgb565_native_pair {
    uint32_t first;
    uint32_t second;
};

/* Expand the low and high RGB565 halves in parallel. The red and blue
 * values each have a byte lane; the two greens stay in separate halves. */
static inline struct rgb565_native_pair rgb565_pair_to_native(uint32_t colors)
{
    const uint32_t rb = ((colors & 0xf800f800u) >> 11) | ((colors & 0x001f001fu) << 8);
    const uint32_t g = colors & 0x07e007e0u;
    const uint32_t red_blue = (rb << 3) | ((rb >> 2) & 0x07070707u);
    const uint32_t greens = (g >> 3) | ((g >> 9) & 0x00030003u);
    return (struct rgb565_native_pair){
        .first = 0xff000000u | ((red_blue & 0xffu) << 16) |
                 ((greens & 0xffu) << 8) | ((red_blue >> 8) & 0xffu),
        .second = 0xff000000u | (red_blue & 0xff0000u) |
                  ((greens >> 8) & 0xff00u) | (red_blue >> 24),
    };
}
#endif

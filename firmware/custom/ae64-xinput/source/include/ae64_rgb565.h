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
#endif

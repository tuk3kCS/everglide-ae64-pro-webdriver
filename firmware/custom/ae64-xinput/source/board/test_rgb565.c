/* Exhaustive RGB565 codec properties. SPDX-License-Identifier: MIT */
#include "ae64_rgb565.h"
#include <stdio.h>

int main(void)
{
    if (rgb888_to_rgb565(255, 0, 0) != 0xf800 ||
        rgb888_to_rgb565(0, 255, 0) != 0x07e0 ||
        rgb888_to_rgb565(0, 0, 255) != 0x001f ||
        rgb888_to_rgb565(5, 3, 5) != 0x0821 ||
        rgb565_to_native(0xffff) != UINT32_C(0xffffffff)) return 1;
    for (uint32_t value = 0; value <= UINT16_MAX; value++) {
        uint32_t expanded = rgb565_to_native((uint16_t)value);
        if (rgb888_to_rgb565((uint8_t)(expanded >> 16), (uint8_t)(expanded >> 8),
                            (uint8_t)expanded) != value) return 2;
        /* An odd multiplier permutes all 65,536 values in the other lane. */
        const uint16_t other = (uint16_t)(value*40503u+0xbb67u);
        const struct rgb565_native_pair pair = rgb565_pair_to_native(value|((uint32_t)other<<16));
        if (pair.first != expanded || pair.second != rgb565_to_native(other)) return 3;
    }
    puts("PASS: RGB565 primary colors, rounding, all 65536 canonical round trips and all paired native expansions.");
    return 0;
}

/* AE64 Pro v0.19.2, port of v0.17.6-beta to XS117 013. Factory Main L19 horizontal and L20 diamond waves.
 * Adapted from firmware/custom/nozyslay/ripple.c. Only the original, mutually
 * exclusive effects' scratch is retained. The encoder and input tasks are not
 * involved. See docs/firmware-research/releases/V0176_RGB.md. */
#include <stddef.h>
#include <stdint.h>

enum { WIDTH = 15, HEIGHT = 6, STRIDE = 21, CAPACITY = 12 };
struct wave { uint8_t center, age; };
struct native_effect {
    uint32_t rate, reserved[3], background;
    uint8_t pad[20], previous[126];
    uint16_t count;
    struct wave waves[CAPACITY];
};
struct hsv { uint32_t hue; uint8_t saturation, value; };
_Static_assert(offsetof(struct native_effect, previous) == 0x28, "native latch history");
_Static_assert(offsetof(struct native_effect, count) == 0xa6, "native reset field");
_Static_assert(offsetof(struct native_effect, waves) == 0xa8, "native centers");
_Static_assert(sizeof(struct native_effect) == 0xc0, "stay inside native scratch");
extern void stock_rgb_to_hsv(uint32_t color, struct hsv *hsv);
extern uint32_t stock_rgb_from_hsv(const struct hsv *hsv);

static inline int reach(int x) { return x < 7 ? WIDTH - x : x; }

/* The original callbacks at 0x8002bdec and 0x8002c0ce share initializer
 * 0x8002b936. It snapshots the key latches and zeroes count on mode entry. */
void endgame_rgb_ripple(const uint8_t *config, struct native_effect *fx) {
    const volatile uint8_t *records = (const volatile uint8_t *)0x836d0;
    volatile uint32_t *pixels = (volatile uint32_t *)0x8db9c;
    const int horizontal = config[6] == 18;
    const int step = 25 + config[8] / 20;
    const int trail = step == 25 ? 4 : 3;
    fx->rate = 100;
    int count = 0;
    for (int i = 0; i < fx->count && i < CAPACITY; ++i) {
        struct wave w = fx->waves[i];
        /* Reject malformed scratch before indexing the 15-column row. */
        if ((w.center & 15) >= WIDTH || (w.center >> 4) >= HEIGHT) continue;
        if (w.age < (trail + 2) * reach(w.center & 15) + 2) {
            ++w.age;
            fx->waves[count++] = w;
        }
    }
    for (int y = 0; y < HEIGHT; ++y) {
        for (int x = 0; x < WIDTH; ++x) {
            int key = STRIDE * y + x;
            int old = fx->previous[key], now = records[key * 72 + 9];
            /* Consume edges even at capacity. Never retrigger held keys
             * or evict an existing wave to make room for another. */
            fx->previous[key] = now;
            if ((old == 0 || old == 11) && now != 0 && now != 11 && count < CAPACITY)
                fx->waves[count++] = (struct wave){ (y << 4) | x, 0 };
        }
    }
    fx->count = count;
    struct hsv hsv = {0, 255, 0};
    const int palette = config[10] & 7;
    if (palette) {
        uint32_t color;
        __builtin_memcpy(&color, config + 12 + 4 * palette, sizeof color);
        color &= 0xffffff;
        if (!color) count = 0;
        stock_rgb_to_hsv(color, &hsv);
    }
    if (!count) {
        uint32_t background = fx->background;
        for (int i = 0; i < WIDTH * HEIGHT; i += 5) {
            pixels[i] = background;
            pixels[i+1] = background;
            pixels[i+2] = background;
            pixels[i+3] = background;
            pixels[i+4] = background;
        }
        return;
    }
    /* Reuse one row of scores. Upper bits hold intensity + 1, low five
     * hold the hue step. Zero means background, not a black wave pixel. */
    for (int y = 0; y < HEIGHT; ++y) {
        uint16_t scores[WIDTH] = {0};
        for (int i = 0; i < count; ++i) {
            struct wave w = fx->waves[i];
            int dy = __builtin_abs(y - (w.center >> 4));
            if (horizontal && dy) continue;
            int cx = w.center & 15, radius = reach(cx);
            int age = w.age;
            int head = age ? (age - 1) / 2 : 0;
            int decay = head >= radius;
            if (decay) head = radius;
            int span = head + (decay && !horizontal ? 4 : 0) - dy;
            if (span < 0) continue;
            int extent = cx < WIDTH / 2 ? WIDTH - 1 - cx : cx;
            if (span > extent) span = extent;
            int intercept = decay ? 255 - (age - 2 * radius - 1) * step : age * step;
            int slope = decay ? trail * step : -2 * step;
            for (int dx = 0; dx <= span; ++dx) {
                int d = dy + dx;
                if (d > radius) d = radius;
                int value = intercept + slope * d;
                if (value > 255) value = 255;
                if (value < 0) value = 0;
                unsigned rank = value + 1;
                uint16_t score = (rank << 5) | (head + 1 - d);
                if (cx >= dx && rank >= (unsigned)(scores[cx - dx] >> 5))
                    scores[cx - dx] = score;
                if (cx + dx < WIDTH && rank >= (unsigned)(scores[cx + dx] >> 5))
                    scores[cx + dx] = score;
            }
        }
        for (int x = 0; x < WIDTH; ++x) {
            unsigned score = scores[x];
            if (!palette) hsv.hue = (score & 31) * 16;
            hsv.value = (score >> 5) - 1;
            *pixels++ = score ? stock_rgb_from_hsv(&hsv) : fx->background;
        }
    }
}

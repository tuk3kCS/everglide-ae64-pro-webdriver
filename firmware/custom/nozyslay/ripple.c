/* AE64 Pro factory v0.1.0.0, Main L20 frame handler only.
 * RV32IMC, loaded at the original entry 0x8002af52. No resident allocation. */
#include <stdint.h>
#include <stddef.h>

enum { WIDTH = 15, HEIGHT = 6, STRIDE = 21, N = 12 };
struct wave { uint8_t origin, age; };
struct effect {
    uint32_t rate, reserved[3], background;
    uint8_t pad[20], previous[126];
    uint16_t count;  /* Native mode initializer writes zero here. */
    struct wave waves[N];
};
struct hsv { uint32_t hue; uint8_t saturation, value; };
_Static_assert(offsetof(struct effect, previous) == 0x28, "native latch history");
_Static_assert(offsetof(struct effect, count) == 0xa6, "native reset field");
_Static_assert(offsetof(struct effect, waves) == 0xa8, "native centers");
_Static_assert(sizeof(struct effect) == 0xc0, "stay inside native scratch");

extern void to_hsv(uint32_t color, struct hsv *hsv);
extern uint32_t to_color(const struct hsv *hsv);

static inline int reach(int x) { return x < 7 ? WIDTH - x : x; }

void ripple(const uint8_t *config, struct effect *fx) {
    const volatile uint8_t *records = (const volatile uint8_t *)0x82bb8;
    uint32_t *pixels = (uint32_t *)0x8d084;
    // Factory speed 0..100 gives six steps. A ring starts the next one
    // after crossing 63 on attack and 127 on decay (including same-tick work).
    int step = 25 + config[8] / 20;
    int trail = step == 25 ? 4 : 3;
    fx->rate = 100;
    // Compact in place. No active center can be evicted by another press.
    int count = 0;
    for (int i = 0; i < fx->count && i < N; ++i) {
        struct wave w = fx->waves[i];
        if (++w.age <= (trail + 2) * reach(w.origin & 15) + 2)
            fx->waves[count++] = w;
    }
    for (int y = 0; y < HEIGHT; ++y) {
        for (int x = 0; x < WIDTH; ++x) {
            int key = STRIDE * y + x;
            int old = fx->previous[key], now = records[key * 72 + 9];
            fx->previous[key] = now;
            if ((old == 0 || old == 11) && now != 0 && now != 11 && count < N)
                fx->waves[count++] = (struct wave){ (y << 4) | x, 0 };
        }
    }

    fx->count = count;
    struct hsv hsv;
    hsv.saturation = 255;
    int palette = config[10] & 7;
    if (palette) {
        uint32_t color = ((const uint32_t *)config)[3 + palette] & 0xffffff;
        if (!color) count = 0;
        to_hsv(color, &hsv);
    }
    for (int y = 0; y < HEIGHT; ++y) {
        for (int x = 0; x < WIDTH; ++x) {
            int best = -1, hue = 0;
            for (int i = 0; i < count; ++i) {
                struct wave wave = fx->waves[i];
                int t = wave.age;
                int cx = wave.origin & 15, cy = wave.origin >> 4;
                int radius = reach(cx);
                int d = __builtin_abs(x - cx) + __builtin_abs(y - cy);
                // Stock expands in diamonds. The outermost ring covers five radii.
                int head = t ? (t - 1) / 2 : 0;
                int brightness;
                if (head < radius) {
                    if (d > head) continue;
                    brightness = (t - 2 * d) * step;
                    if (brightness > 255) brightness = 255;
                } else {
                    if (d > radius + 4) continue;
                    head = radius;
                    if (d > radius) d = radius;
                    brightness = 255 - (t - 2 * radius - 1 - trail * d) * step;
                    if (brightness > 255) brightness = 255;
                    if (brightness < 0) brightness = 0;
                }
                // Preserve the brightest contribution. On ties prefer newer hue.
                if (brightness >= best) {
                    best = brightness;
                    hue = (head + 1 - d) * 16;
                }
            }
            if (!palette) hsv.hue = hue;
            hsv.value = best;
            *pixels++ = best < 0 ? fx->background : to_color(&hsv);
        }
    }
}

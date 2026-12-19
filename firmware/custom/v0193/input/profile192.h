/* XS117 diagnostic sampling. All counters live in the extension BSS. */
#ifndef AE64_PROFILE192
#define AE64_PROFILE192
#include <stdint.h>
extern uint8_t sample192;
static inline uint32_t timer192(void) {
    return *(volatile uint32_t *)(uintptr_t)0xe6000000u;
}
static inline uint32_t profile_clock(void) {
    return sample192 ? timer192() : UINT32_MAX;
}
void profile_end(unsigned index,uint32_t start);
#endif

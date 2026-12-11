/* Performance telemetry on the pinned factory AE64 Pro firmware. SPDX-License-Identifier: MIT */
#include <stdbool.h>
#include <stdint.h>

#include "stock_runtime_abi.h"

enum {
    PERF_HEAP_END = 0x8b924,
    PERF_HEAP_CAPACITY = PERF_HEAP_END - STOCK_HEAP_CONTROL - 0x58,
    AGP1_RUNTIME = 0x2f,
    AGP1_SCAN_RATE = 0x36,
    AGP1_WATCHDOG = 0x37,
};

void stock_scan(void);
void stock_schedule(void);
void stock_dispatch(void);
void stock_device_info(void);
uint32_t stock_tick(void);
void stock_vendor_reply(const uint8_t *reply);
int stock_write(uint8_t bus, uint8_t endpoint, const uint8_t *data, uint32_t length);
void stock_keyboard_complete(uint8_t bus, uint8_t endpoint, uint32_t length);

struct diagnostics_state {
    uint32_t scans, minimum_sp;
    uint32_t submits[2], rejects[2], completes[2], watchdogs[2];
    uint16_t max_scan_ms, max_schedule_ms;
    uint8_t queue_peak[2];
};

/* The native BSS initializer zeroes this area before the shortened heap starts. */
static struct diagnostics_state diagnostics;
static const volatile uint8_t identity[] __attribute__((section(".rodata.performance_identity"))) = {
    'A', 'E', 'P', 'B', 1, 0, 1, 0, 0,
};

#ifdef PERF_HOST_TEST
void *test_ram(uintptr_t address);
#define RAM(address) test_ram(address)
static inline uint32_t irq_lock(void) { return 0; }
static inline void irq_unlock(uint32_t saved) { (void)saved; }
#else
#define RAM(address) ((void *)(uintptr_t)(address))
static inline uint32_t irq_lock(void) {
    uint32_t saved;
    __asm__ volatile("csrrci %0, mstatus, 8" : "=r"(saved) :: "memory");
    return saved;
}
static inline void irq_unlock(uint32_t saved) {
    if (saved & 8u) __asm__ volatile("csrsi mstatus, 8" ::: "memory");
}
#endif

static uint32_t read_word(uintptr_t address) {
    return *(const volatile uint32_t *)RAM(address);
}
static void put16(uint8_t *p, uint16_t value) {
    p[0] = (uint8_t)value;
    p[1] = (uint8_t)(value >> 8);
}
static void put32(uint8_t *p, uint32_t value) {
    put16(p, (uint16_t)value);
    put16(p + 2, (uint16_t)(value >> 16));
}
static uint16_t max_duration(uint16_t peak, uint32_t start) {
    const uint32_t elapsed = stock_tick() - start;
    if (elapsed > UINT16_MAX) return UINT16_MAX;
    return elapsed > peak ? (uint16_t)elapsed : peak;
}
static inline void sample_stack(void) {
#ifndef PERF_HOST_TEST
    uint32_t sp;
    __asm__ volatile("mv %0, sp" : "=r"(sp));
    if (!diagnostics.minimum_sp || sp < diagnostics.minimum_sp) diagnostics.minimum_sp = sp;
#endif
}

void performance_scan(void) {
    diagnostics.scans++;
    const uint32_t start = stock_tick();
    stock_scan();
    diagnostics.max_scan_ms = max_duration(diagnostics.max_scan_ms, start);
    sample_stack();
}

static uint8_t queue_depth(uintptr_t ring) {
    const uint32_t control = read_word(ring);
    const uint8_t write = (uint8_t)control, read = (uint8_t)(control >> 8);
    const uint8_t capacity = (uint8_t)(control >> 16);
    if (!capacity || read >= capacity || write >= capacity) return UINT8_MAX;
    return write >= read ? write - read : capacity + write - read;
}
static uint8_t observe_queue(unsigned index, uintptr_t ring) {
    const uint8_t depth = queue_depth(ring);
    if (depth != UINT8_MAX && diagnostics.queue_peak[index] < depth)
        diagnostics.queue_peak[index] = depth;
    return depth;
}
void performance_schedule(void) {
    const uint32_t start = stock_tick();
    stock_schedule();
    diagnostics.max_schedule_ms = max_duration(diagnostics.max_schedule_ms, start);
    sample_stack();
    observe_queue(0, KEYBOARD_BOOT_RING);
    observe_queue(1, KEYBOARD_NKRO_RING);
}

static bool keyboard_packet(uint8_t bus, uint8_t endpoint, uint32_t length) {
    return bus == 0 && ((endpoint == 0x81 && length == 8) ||
                        (endpoint == 0x82 && length == 17));
}
int performance_write(uint8_t bus, uint8_t endpoint, const uint8_t *data, uint32_t length) {
    const int result = stock_write(bus, endpoint, data, length);
    if (keyboard_packet(bus, endpoint, length)) {
        if (result == 0) diagnostics.submits[endpoint - 0x81]++;
        else diagnostics.rejects[endpoint - 0x81]++;
    }
    return result;
}
void performance_complete(uint8_t bus, uint8_t endpoint, uint32_t length) {
    if (keyboard_packet(bus, endpoint, length)) diagnostics.completes[endpoint - 0x81]++;
    stock_keyboard_complete(bus, endpoint, length);
}
uint32_t performance_boot_timeout(uint32_t elapsed) {
    diagnostics.watchdogs[0]++;
    return elapsed;
}
uint32_t performance_ep2_timeout(uint32_t elapsed) {
    diagnostics.watchdogs[1]++;
    return elapsed;
}

static void runtime_snapshot(uint8_t *p) {
    p[1] = 0xb5u | (diagnostics.minimum_sp ? 8u : 0u);
    p[2] = observe_queue(0, KEYBOARD_BOOT_RING);
    p[3] = p[2] == UINT8_MAX ? UINT8_MAX : diagnostics.queue_peak[0];
    p[4] = observe_queue(1, KEYBOARD_NKRO_RING);
    p[5] = p[4] == UINT8_MAX ? UINT8_MAX : diagnostics.queue_peak[1];
    put16(p + 6, diagnostics.max_scan_ms);
    put16(p + 20, diagnostics.max_schedule_ms);
    put32(p + 22, diagnostics.minimum_sp);
    put32(p + 26, diagnostics.submits[0]);
    put32(p + 30, diagnostics.submits[1]);
    put32(p + 34, diagnostics.rejects[0]);
    put32(p + 38, diagnostics.rejects[1]);
    put32(p + 46, diagnostics.completes[0]);
    put32(p + 50, diagnostics.completes[1]);

    if (read_word(STOCK_HEAP_MANAGER) != STOCK_HEAP_CONTROL ||
        read_word(STOCK_HEAP_CONTROL + 0x24) != PERF_HEAP_CAPACITY) return;
    const uint32_t used = read_word(STOCK_HEAP_CONTROL + 0x28);
    const uint32_t peak = read_word(STOCK_HEAP_CONTROL + 0x2c);
    if (used > peak || peak > PERF_HEAP_CAPACITY) return;
    p[1] |= 0x40u;
    put16(p + 42, (uint16_t)peak);
    put16(p + 44, (uint16_t)(PERF_HEAP_CAPACITY - peak));
}

__attribute__((noinline))
static void send_diagnostics(const volatile uint8_t *request) {
    uint8_t reply[64] = {0};
    for (unsigned i = 0; i < 8; i++) reply[i] = request[i];
    if (request[2] != 1 || request[8] || request[9]) {
        reply[8] = 2; /* AGP1 format error. */
    } else {
        uint8_t *p = reply + 10;
        p[0] = p[1] = 1;
        uint32_t saved = irq_lock();
        if (request[1] == AGP1_RUNTIME) {
            reply[9] = 54;
            runtime_snapshot(p);
        } else {
            reply[9] = 12;
            if (request[1] == AGP1_SCAN_RATE) {
                put32(p + 4, diagnostics.scans);
                put32(p + 8, stock_tick());
            } else {
                put32(p + 4, diagnostics.watchdogs[0]);
                put32(p + 8, diagnostics.watchdogs[1]);
            }
        }
        irq_unlock(saved);
    }
    stock_vendor_reply(reply);
}

void performance_dispatch(void) {
    const volatile uint8_t *q = RAM(STOCK_VENDOR_REQUEST);
    if (q[0] == 0x10 && (q[1] == AGP1_RUNTIME || q[1] == AGP1_SCAN_RATE || q[1] == AGP1_WATCHDOG) &&
        q[4] == 'A' && q[5] == 'G' && q[6] == 'P' && q[7] == '1') {
        send_diagnostics(q);
        return;
    }
    stock_dispatch();
}

void performance_device_info(void) {
    stock_device_info();
    volatile uint8_t *reply = RAM(STOCK_VENDOR_REPLY);
    for (unsigned i = 0; i < sizeof identity; i++) reply[48 + i] = identity[i];
}

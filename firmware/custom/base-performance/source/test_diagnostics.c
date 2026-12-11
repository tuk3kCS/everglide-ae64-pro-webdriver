/* Offline stock-wrapper and telemetry tests. SPDX-License-Identifier: MIT */
#define PERF_HOST_TEST
#include "diagnostics.c"

#undef NDEBUG
#include <assert.h>
#include <stdio.h>
#include <string.h>

_Alignas(4) static uint8_t ram[0x8e000], packet[64];
static uint32_t tick, scan_delay, schedule_delay;
static unsigned scans, schedules, dispatches, replies, completions;
static const uint8_t *sent;
static uint8_t sent_bus, sent_endpoint;
static uint32_t sent_length;
static int write_result;

void *test_ram(uintptr_t address) { assert(address < sizeof ram); return ram + address; }
uint32_t stock_tick(void) { return tick; }
void stock_scan(void) { scans++; tick += scan_delay; }
void stock_schedule(void) { schedules++; tick += schedule_delay; }
void stock_dispatch(void) { dispatches++; }
void stock_device_info(void) { memset(ram + STOCK_VENDOR_REPLY, 0x64, 64); }
void stock_vendor_reply(const uint8_t *reply) { memcpy(packet, reply, sizeof packet); replies++; }
int stock_write(uint8_t bus, uint8_t endpoint, const uint8_t *data, uint32_t length) {
    sent_bus = bus; sent_endpoint = endpoint; sent = data; sent_length = length;
    return write_result;
}
void stock_keyboard_complete(uint8_t bus, uint8_t endpoint, uint32_t length) {
    sent_bus = bus; sent_endpoint = endpoint; sent_length = length;
    completions++;
}
static uint32_t word(unsigned offset) {
    const uint8_t *p = packet + 10 + offset;
    return (uint32_t)p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}
static void request(uint8_t command, uint8_t length, const char *signature) {
    uint8_t *q = ram + STOCK_VENDOR_REQUEST;
    memset(q, 0, 64); q[0] = 0x10; q[1] = command; q[2] = 1; q[3] = 0x78; q[9] = length;
    memcpy(q + 4, signature, 4);
    performance_dispatch();
}
int main(void) {
    request(0x20, 0, "AGP1");
    request(AGP1_SCAN_RATE, 0, "FNR1");
    request(0x2e, 0, "AGP1");
    assert(dispatches == 3 && !replies);

    request(AGP1_SCAN_RATE, 0, "AGP1");
    assert(replies == 1 && packet[3] == 0x78 && packet[9] == 12 && packet[10] == 1 && packet[11] == 1);
    assert(word(4) == 0 && word(8) == 0);

    tick = UINT32_MAX - 1;
    scan_delay = 3;
    performance_scan();
    performance_scan();
    request(AGP1_SCAN_RATE, 0, "AGP1");
    assert(scans == 2 && word(4) == 2 && word(8) == 4);
    diagnostics.scans = UINT32_MAX;
    performance_scan();
    request(AGP1_SCAN_RATE, 0, "AGP1");
    assert(word(4) == 0 && word(8) == 7);

    put32(ram + KEYBOARD_BOOT_RING, 0x08100003);
    put32(ram + KEYBOARD_NKRO_RING, 0x11080601);
    schedule_delay = 1;
    performance_schedule();
    put32(ram + KEYBOARD_BOOT_RING, 0x08100303);
    assert(schedules == 1);
    assert(performance_write(0, 0x81, ram, 8) == 0);
    assert(sent == ram && sent_bus == 0 && sent_endpoint == 0x81 && sent_length == 8);
    write_result = -2;
    assert(performance_write(0, 0x82, ram, 17) == -2);
    assert(performance_write(0, 0x82, ram, 3) == -2);
    performance_complete(0, 0x82, 17);
    performance_complete(0, 0x82, 3);
    performance_complete(0, 0x83, 64);
    assert(completions == 3 && sent_endpoint == 0x83 && sent_length == 64);
    assert(performance_boot_timeout(101) == 101);
    assert(performance_ep2_timeout(500) == 500);
    assert(performance_ep2_timeout(501) == 501);

    request(AGP1_RUNTIME, 0, "AGP1");
    assert(packet[9] == 54 && packet[11] == 0xb5);
    assert(packet[12] == 0 && packet[13] == 3 && packet[14] == 3 && packet[15] == 3);
    assert((word(6) & 0xffff) == 3 && (word(20) & 0xffff) == 1);
    assert(word(26) == 1 && word(30) == 0 && word(34) == 0 && word(38) == 1);
    assert(word(46) == 0 && word(50) == 1);

    put32(ram + STOCK_HEAP_MANAGER, STOCK_HEAP_CONTROL);
    put32(ram + STOCK_HEAP_CONTROL + 0x24, PERF_HEAP_CAPACITY);
    put32(ram + STOCK_HEAP_CONTROL + 0x28, 16);
    put32(ram + STOCK_HEAP_CONTROL + 0x2c, 64);
    request(AGP1_RUNTIME, 0, "AGP1");
    assert(packet[11] == 0xf5 && word(42) == (64u | (uint32_t)(PERF_HEAP_CAPACITY - 64) << 16));
    put32(ram + STOCK_HEAP_CONTROL + 0x28, 80);
    request(AGP1_RUNTIME, 0, "AGP1");
    assert(packet[11] == 0xb5 && word(42) == 0);

    request(AGP1_WATCHDOG, 0, "AGP1");
    assert(packet[9] == 12 && word(4) == 1 && word(8) == 2);
    request(AGP1_WATCHDOG, 1, "AGP1");
    assert(packet[8] == 2 && packet[9] == 0);

    performance_device_info();
    for (unsigned i = 0; i < 64; i++) {
        const uint8_t expected = (i >= 48 && i < 57) ? identity[i - 48] : 0x64;
        assert(ram[STOCK_VENDOR_REPLY + i] == expected);
    }
    puts("PASS: native fallback, scan wrap and timing, queue samples, counters, shared endpoint filtering, heap bounds, and separate identity.");
}

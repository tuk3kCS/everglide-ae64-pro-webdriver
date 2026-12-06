/* Volatile APF1 diagnostics. SPDX-License-Identifier: MIT */
#ifndef AE64_PERFORMANCE_H
#define AE64_PERFORMANCE_H
#include <stdbool.h>
#include <stdint.h>

enum perf_stage { PERF_SCAN, PERF_KEYS, PERF_CONTROLLER, PERF_RGB, PERF_SCHEDULER, PERF_STAGES };
enum perf_phase { PERF_IDLE, PERF_COLLECTING, PERF_READY };
struct perf_counts {
    uint32_t accepted, completed, invalid, busy, overflow, expired, watchdogs;
    uint8_t queued;
};
struct perf_timer { uint32_t id, tick; };
struct perf_state {
    uint32_t id, token, start, end, duration, last_scan, max_scan_gap;
    uint32_t events[PERF_STAGES], elapsed[PERF_STAGES];
    uint32_t last_page[2];
    struct perf_counts usb;
    uint8_t phase, flags, profile, mode, report_interval, pages_served;
};
bool perf_request(struct perf_state *,const uint8_t[64],uint8_t[64],uint32_t,
                  const struct perf_counts *,bool,uint8_t,uint8_t,uint8_t,uint8_t);
void perf_advance(struct perf_state *,uint32_t,const struct perf_counts *);
void perf_sample(struct perf_state *,enum perf_stage,struct perf_timer,uint32_t);
#endif

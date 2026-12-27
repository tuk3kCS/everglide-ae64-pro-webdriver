/* SPDX-License-Identifier: MIT */
#include "power_on_sensor.h"
#include "power_on_keymap.h"
#include "stock_runtime_abi.h"

#include <stdbool.h>

#define SELECTOR_TABLE UINT32_C(0x8003d5a0)
#define SLOT_COUNT 126u
#define CALIBRATION_PAGE UINT32_C(0x800a1000)
#define CALIBRATION_STAMP_0 UINT32_C(0x20250508)
#define CALIBRATION_STAMP_1 UINT32_C(0x20260625)
#define STOCK_PERFORMANCE_BOTTOM 6u

#define ADC_BASE UINT32_C(0xf3080000)
#define ADC_STRIDE 0x4000u
#define ADC_SEQUENCE_CONFIG 0x800u
#define ADC_DMA_ADDRESS 0x804u
#define ADC_DMA_CURSOR 0x808u
#define ADC_DMA_CONFIG 0x80cu
#define ADC_DMA_HIGH_CONFIG 0x850u
#define ADC_INTERRUPT_STATUS 0x1110u
#define ADC_RING_WORDS 32u
#define ADC_RING_BASE UINT32_C(0x876d0)
#define ADC_SEQUENCE_CONFIG_MASK UINT32_C(0x00000f01)
#define ADC_SEQUENCE_CONFIG_EXPECTED UINT32_C(0x00000301)
#define ADC_DMA_CURSOR_MASK UINT32_C(0x00ffffff)
#define ADC_DMA_CONFIG_MASK UINT32_C(0x00003fff)
#define ADC_DMA_LENGTH_HIGH_MASK UINT32_C(0x00000fff)
#define ADC_FAULT_MASK UINT32_C(0x0e600000)
#define ADC_CYCLE UINT32_C(0x80000000)
#define ADC_BANK_CYCLES (ADC_CYCLE | (ADC_CYCLE >> 1))
#define ADC_TAG_MASK UINT32_C(0x81ff0000)

#define MCHTMR_LOW UINT32_C(0xe6000000)
/* Factory scheduler programs 24,000 machine-timer counts per tick. These
 * capture targets define a qualification interval, not measured travel or
 * a claim about physical settling time. The poll bound also covers a stopped
 * timer. Low-word subtraction is valid across rollover for this interval. */
#define CAPTURE_INTERVAL_TICKS UINT32_C(48000)
#define CAPTURE_TIMEOUT_TICKS UINT32_C(240000)
#define CAPTURE_POLL_LIMIT UINT32_C(32768)
#define CAPTURE_MIN_CYCLES 8u

#if defined(AE64_POWER_ON_SENSOR_TEST)
uint32_t power_on_sensor_test_read(uint32_t address, unsigned bytes);
static uint8_t read8(uint32_t address) { return power_on_sensor_test_read(address, 1); }
static uint16_t read16(uint32_t address) { return power_on_sensor_test_read(address, 2); }
static uint32_t read32(uint32_t address) { return power_on_sensor_test_read(address, 4); }
static void acquisition_fence(void) {}
#else
static uint8_t read8(uint32_t address) { return *(volatile const uint8_t *)(uintptr_t)address; }
static uint16_t read16(uint32_t address) { return *(volatile const uint16_t *)(uintptr_t)address; }
static uint32_t read32(uint32_t address) { return *(volatile const uint32_t *)(uintptr_t)address; }
static void acquisition_fence(void) { __asm__ volatile("fence iorw, iorw" ::: "memory"); }
#endif

struct sensor_pick {
    uint8_t bank;
    uint8_t position;
};

struct acquisition_cursor {
    uint32_t position;
    uint32_t cycle;
};

struct acquisition_interval {
    uint32_t last_cycles;
    uint32_t first_sample_at;
    uint8_t samples;
    bool baseline;
};

static bool pick_sensor(uint8_t slot, struct sensor_pick *pick)
{
    /* Fail closed for sparse matrix cells and any selector outside the exact
     * bank/mux/channel fields used by the scanner. */
    if (slot >= SLOT_COUNT) return false;
    const uint16_t selector = read16(SELECTOR_TABLE + 2u * slot);
    if (selector & 0xe8fcu) return false;
    pick->bank = (uint8_t)(selector >> 12);
    pick->position = (uint8_t)(((selector >> 8) & 7u) * 4u + (selector & 3u));
    return true;
}

static uint32_t adc_register(unsigned bank, uint32_t offset)
{
    return ADC_BASE + bank * ADC_STRIDE + offset;
}

static uint32_t ring_address(unsigned bank, unsigned position)
{
    return ADC_RING_BASE + 4u * (bank * ADC_RING_WORDS + position);
}

static bool adc_config_matches(unsigned bank)
{
    return (read32(adc_register(bank, ADC_SEQUENCE_CONFIG)) & ADC_SEQUENCE_CONFIG_MASK) ==
               ADC_SEQUENCE_CONFIG_EXPECTED &&
           read32(adc_register(bank, ADC_DMA_ADDRESS)) == ring_address(bank, 0) &&
           (read32(adc_register(bank, ADC_DMA_CONFIG)) & ADC_DMA_CONFIG_MASK) == ADC_RING_WORDS - 1u &&
           !(read32(adc_register(bank, ADC_DMA_HIGH_CONFIG)) & ADC_DMA_LENGTH_HIGH_MASK);
}

static bool adc_fault(void)
{
    return (read32(adc_register(0, ADC_INTERRUPT_STATUS)) |
            read32(adc_register(1, ADC_INTERRUPT_STATUS))) & ADC_FAULT_MASK;
}

static bool matching_tag(uint32_t word, unsigned bank, unsigned position, uint32_t cycle)
{
    /* Sequence-mode DMA format for HPM5300 ADC IP v3. The channel byte
     * constants follow the initialized factory order, not physical key IDs. */
    static const uint8_t channel[2][4] = { {12, 8, 0, 13}, {9, 10, 11, 1} };
    const unsigned sequence = position % 4u;
    return (word & ADC_TAG_MASK) == (cycle | sequence << 16 | (uint32_t)channel[bank][sequence] << 20);
}

static unsigned acquisition_sample(const struct sensor_pick picks[POWER_ON_SENSOR_KEY_COUNT],
                                   unsigned count, uint32_t *cycles, uint16_t values[POWER_ON_SENSOR_KEY_COUNT])
{
    struct acquisition_cursor before[2];
    for (unsigned bank = 0; bank < 2; ++bank) {
        before[bank].cycle = read32(adc_register(bank, ADC_SEQUENCE_CONFIG)) & ADC_CYCLE;
        before[bank].position = read32(adc_register(bank, ADC_DMA_CURSOR)) & ADC_DMA_CURSOR_MASK;
        if (before[bank].position >= ADC_RING_WORDS) return 0;
    }

    /* Cursor updates follow DMA writes. The ring tail belongs to the previous
     * cycle. A selected word before the cursor has been updated in the current
     * cycle. Others must still carry the previous cycle. This also covers a
     * selector at index zero after the cursor has already advanced. */
    acquisition_fence();
    for (unsigned bank = 0; bank < 2; ++bank) {
        const uint32_t tail = read32(ring_address(bank, ADC_RING_WORDS - 1u));
        if (!matching_tag(tail, bank, ADC_RING_WORDS - 1u, before[bank].cycle ^ ADC_CYCLE)) return 0;
    }
    unsigned valid = 0;
    unsigned sample_cycles = 0;
    for (unsigned key = 0; key < count; ++key) {
        const unsigned bank = picks[key].bank;
        const unsigned position = picks[key].position;
        const uint32_t cycle = position < before[bank].position ? before[bank].cycle : before[bank].cycle ^ ADC_CYCLE;
        const uint32_t word = read32(ring_address(bank, position));
        if (!matching_tag(word, bank, position, cycle)) continue;
        values[key] = (uint16_t)word;
        if (values[key] && values[key] != UINT16_MAX) valid |= 1u << key;
        if (cycle) sample_cycles |= 1u << key;
    }
    acquisition_fence();
    for (unsigned bank = 0; bank < 2; ++bank) {
        const uint32_t position = read32(adc_register(bank, ADC_DMA_CURSOR)) & ADC_DMA_CURSOR_MASK;
        const uint32_t cycle = read32(adc_register(bank, ADC_SEQUENCE_CONFIG)) & ADC_CYCLE;
        if (position != before[bank].position || cycle != before[bank].cycle) return 0;
    }
    *cycles = before[0].cycle | (before[1].cycle >> 1) | sample_cycles;
    return valid;
}

static bool collect_sample(struct acquisition_interval *interval, struct power_on_sensor_range *keys,
                           const uint16_t *values, unsigned count, uint32_t cycles, unsigned key_mask, uint32_t now)
{
    const uint32_t cycle_mask = ADC_BANK_CYCLES | key_mask;
    cycles &= cycle_mask;
    if (!interval->baseline) {
        interval->baseline = true;
        interval->last_cycles = cycles;
        return false;
    }
    if ((interval->last_cycles ^ cycles) != cycle_mask) return false;
    interval->last_cycles = cycles;
    if (!interval->samples) interval->first_sample_at = now;
    for (unsigned key = 0; key < count; ++key) {
        if (!interval->samples || values[key] < keys[key].minimum) keys[key].minimum = values[key];
        if (values[key] > keys[key].maximum) keys[key].maximum = values[key];
    }
    if (interval->samples < UINT8_MAX) ++interval->samples;
    return interval->samples >= CAPTURE_MIN_CYCLES && now - interval->first_sample_at >= CAPTURE_INTERVAL_TICKS;
}

void power_on_sensor_probe(uint8_t configured_slot, struct power_on_sensor_capture *capture)
{
    *capture = (struct power_on_sensor_capture){ .keys = {
        { .minimum = UINT16_MAX, .slot = POWER_ON_ESCAPE_SLOT },
        { .minimum = UINT16_MAX, .slot = POWER_ON_SPACE_SLOT },
        { .minimum = UINT16_MAX, .slot = configured_slot },
    } };
    struct sensor_pick picks[POWER_ON_SENSOR_KEY_COUNT];
    for (unsigned key = 0; key < POWER_ON_SENSOR_CONFIGURED; ++key) {
        if (!pick_sensor(capture->keys[key].slot, &picks[key])) return;
    }
    unsigned count = POWER_ON_SENSOR_CONFIGURED;
    if (pick_sensor(configured_slot, &picks[POWER_ON_SENSOR_CONFIGURED])) ++count;
    else capture->keys[POWER_ON_SENSOR_CONFIGURED].slot = UINT8_MAX;

    /* Factory loaded the common calibration page at this point. It contains
     * learned bottoms and status, but no independent released reference. */
    if (read32(CALIBRATION_PAGE) == CALIBRATION_STAMP_0 &&
        (read32(CALIBRATION_PAGE + 4u) == CALIBRATION_STAMP_1 ||
         (read32(CALIBRATION_PAGE + 4u) == UINT32_C(0x20260929) &&
          read32(CALIBRATION_PAGE + 8u) != UINT32_C(0x584b4331)))) {
        for (unsigned key = 0; key < count; ++key) {
            struct power_on_sensor_range *range = &capture->keys[key];
            const uint32_t record = PERFORMANCE_BASE + STOCK_PERFORMANCE_COLUMN_STRIDE * range->slot;
            range->status = read8(record + STOCK_PERFORMANCE_CALIBRATION);
            const uint16_t bottom = read16(record + STOCK_PERFORMANCE_BOTTOM);
            if (range->status == 1 && bottom != UINT16_MAX) range->bottom = bottom;
        }
    }

    if (!adc_config_matches(0) || !adc_config_matches(1)) return;
    capture->flags = POWER_ON_SENSOR_CONFIG_VALID;
    const uint32_t started = read32(MCHTMR_LOW);
    struct acquisition_interval fixed = {0};
    struct acquisition_interval assigned = {0};
    for (uint32_t poll = 0; poll < CAPTURE_POLL_LIMIT; ++poll) {
        const uint32_t now = read32(MCHTMR_LOW);
        if (adc_fault()) {
            capture->flags |= POWER_ON_SENSOR_ADC_FAULT;
            return;
        }
        if (now - started >= CAPTURE_TIMEOUT_TICKS) break;

        uint16_t values[POWER_ON_SENSOR_KEY_COUNT];
        uint32_t cycles = 0;
        const unsigned valid = acquisition_sample(picks, count, &cycles, values);
        const unsigned configured_mask = 1u << POWER_ON_SENSOR_CONFIGURED;
        const unsigned fixed_mask = configured_mask - 1u;
        /* Both fixed keys are on ADC0. Accept the chord's two samples only
         * when they share its ring cycle. The assigned key is independent. */
        const uint32_t fixed_cycles = cycles & fixed_mask;
        if ((valid & fixed_mask) == fixed_mask && (fixed_cycles == 0 || fixed_cycles == fixed_mask) &&
            !(capture->flags & POWER_ON_SENSOR_FIXED_COMPLETE) &&
            collect_sample(&fixed, capture->keys, values, POWER_ON_SENSOR_CONFIGURED, cycles, fixed_mask, now))
            capture->flags |= POWER_ON_SENSOR_FIXED_COMPLETE;
        if ((valid & configured_mask) && !(capture->flags & POWER_ON_SENSOR_ASSIGNED_COMPLETE) &&
            collect_sample(&assigned, &capture->keys[POWER_ON_SENSOR_CONFIGURED],
                           &values[POWER_ON_SENSOR_CONFIGURED], 1, cycles, configured_mask, now))
            capture->flags |= POWER_ON_SENSOR_ASSIGNED_COMPLETE;
        capture->fresh_cycles = fixed.samples > assigned.samples ? fixed.samples : assigned.samples;
        if (capture->fresh_cycles) capture->flags |= POWER_ON_SENSOR_BANKS_ADVANCED;

        if ((capture->flags & POWER_ON_SENSOR_FIXED_COMPLETE) &&
            ((capture->flags & POWER_ON_SENSOR_ASSIGNED_COMPLETE) || count == POWER_ON_SENSOR_CONFIGURED)) break;
    }
    if (adc_fault()) capture->flags |= POWER_ON_SENSOR_ADC_FAULT;
    else if (capture->flags & (POWER_ON_SENSOR_FIXED_COMPLETE | POWER_ON_SENSOR_ASSIGNED_COMPLETE))
        capture->flags |= POWER_ON_SENSOR_COMPLETE;
    else capture->flags |= POWER_ON_SENSOR_TIMEOUT;
}

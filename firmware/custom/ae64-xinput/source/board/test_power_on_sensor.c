/* SPDX-License-Identifier: MIT */
#include "power_on_keymap.h"
#include "power_on_sensor.h"

#undef NDEBUG
#include <assert.h>
#include <stdbool.h>
#include <stdio.h>

#define MATRIX_SLOTS 126u
#define QUALIFIED_FIXED (POWER_ON_SENSOR_CONFIG_VALID | POWER_ON_SENSOR_BANKS_ADVANCED | \
                         POWER_ON_SENSOR_COMPLETE | POWER_ON_SENSOR_FIXED_COMPLETE)

static uint16_t selectors[MATRIX_SLOTS];
static uint32_t polls, timer_base, timer_step;
static unsigned cursor_reads[2];
static uint8_t faults_after_poll;
static uint8_t invalid_word;
static bool wrong_channel, wrong_calibration, wrong_config, static_bank[2], torn_cursor, narrow_cursor, current_first_word;

static void reset(void)
{
    polls = timer_base = faults_after_poll = 0;
    timer_step = 500;
    invalid_word = UINT8_MAX;
    wrong_channel = wrong_calibration = wrong_config = static_bank[0] = static_bank[1] = false;
    torn_cursor = narrow_cursor = current_first_word = false;
}

static unsigned phase(unsigned bank)
{
    return static_bank[bank] ? 0 : polls / 3u;
}

static unsigned adc_value(unsigned word, unsigned cycle)
{
    return 30000u + word * 40u + cycle % 11u;
}

uint32_t power_on_sensor_test_read(uint32_t address, unsigned bytes)
{
    if (address == 0xe6000000u) {
        assert(bytes == 4);
        cursor_reads[0] = cursor_reads[1] = 0;
        return timer_base + polls++ * timer_step;
    }
    if (address >= 0xf3080000u && address < 0xf3086000u) {
        assert(bytes == 4);
        const unsigned bank = (address - 0xf3080000u) / 0x4000u;
        const unsigned offset = address & 0x3fffu;
        switch (offset) {
        case 0x800: return 0x309u | (phase(bank) & 1u) << 31;
        case 0x804: return wrong_config ? 0 : 0x86bb8u + bank * 0x80u;
        case 0x808:
            if (narrow_cursor && bank == 0) return 1;
            return torn_cursor ? cursor_reads[bank]++ : 0;
        case 0x80c: return 31;
        case 0x850: return 0;
        case 0x1110: return faults_after_poll && polls >= faults_after_poll ? 0x200000u : 0;
        default: assert(false);
        }
    }
    if (address >= 0x86bb8u && address < 0x86cb8u) {
        assert(bytes == 4);
        static const unsigned channel[8] = { 12, 8, 0, 13, 9, 10, 11, 1 };
        const unsigned word = (address - 0x86bb8u) / 4u;
        const unsigned bank = word / 32u;
        const unsigned sequence = word % 4u;
        const unsigned cycle = !word && current_first_word ? phase(bank) : phase(bank) - 1u;
        const unsigned tag = (cycle & 1u) << 31 | sequence << 16 | channel[bank * 4u + sequence] << 20;
        if (invalid_word == word) return wrong_channel ? tag ^ (1u << 20) : tag;
        return tag | adc_value(word, cycle);
    }
    if (address == 0x800a1000u || address == 0x800a1004u) {
        assert(bytes == 4);
        return wrong_calibration ? 0 : address == 0x800a1000u ? 0x20250508u : 0x20260929u;
    }
    if (address >= 0x865ccu && address < 0x86ab8u) {
        const unsigned offset = address - 0x865ccu;
        if (offset % 10u == 8) {
            assert(bytes == 1);
            return 1;
        }
        assert(bytes == 2 && offset % 10u == 6);
        return 28000 + offset / 10u;
    }
    assert(address >= 0x8003b638u && address < 0x8003b638u + sizeof(selectors) && bytes == 2);
    return selectors[(address - 0x8003b638u) / 2u];
}

static unsigned selector_word(uint16_t selector)
{
    return (selector >> 12) * 32u + ((selector >> 8) & 7u) * 4u + (selector & 3u);
}

static void check_range(const struct power_on_sensor_range *range, uint8_t slot)
{
    const unsigned base = adc_value(selector_word(selectors[slot]), 0);
    assert(range->slot == slot);
    assert(range->minimum == base && range->maximum == base + 10u);
    assert(range->status == 1 && range->bottom == 28000u + slot);
}

static void test_selectors(void)
{
    unsigned supported = 0;
    for (unsigned slot = 0; slot < MATRIX_SLOTS; ++slot) {
        struct power_on_sensor_capture capture;
        reset();
        power_on_sensor_probe((uint8_t)slot, &capture);
        check_range(&capture.keys[0], POWER_ON_ESCAPE_SLOT);
        check_range(&capture.keys[1], POWER_ON_SPACE_SLOT);
        assert(capture.fresh_cycles >= 8);
        if (selectors[slot] == UINT16_MAX) {
            assert(capture.flags == QUALIFIED_FIXED);
            assert(capture.keys[2].slot == UINT8_MAX && capture.keys[2].minimum == UINT16_MAX);
        } else {
            ++supported;
            assert(capture.flags == (QUALIFIED_FIXED | POWER_ON_SENSOR_ASSIGNED_COMPLETE));
            check_range(&capture.keys[2], (uint8_t)slot);
        }
    }
    assert(supported == 64);
}

static void test_boundaries(void)
{
    struct power_on_sensor_capture capture;
    reset();
    wrong_calibration = true;
    power_on_sensor_probe(UINT8_MAX, &capture);
    assert(capture.flags == QUALIFIED_FIXED);
    assert(capture.keys[0].minimum && !capture.keys[0].status && !capture.keys[0].bottom);

    reset();
    wrong_config = true;
    power_on_sensor_probe(UINT8_MAX, &capture);
    assert(!capture.flags && !capture.fresh_cycles && !polls);

    reset();
    static_bank[1] = true;
    power_on_sensor_probe(UINT8_MAX, &capture);
    assert(capture.flags == (POWER_ON_SENSOR_CONFIG_VALID | POWER_ON_SENSOR_TIMEOUT));
    assert(!capture.fresh_cycles && polls < 500);

    reset();
    static_bank[0] = true;
    timer_step = 0;
    power_on_sensor_probe(UINT8_MAX, &capture);
    assert(capture.flags == (POWER_ON_SENSOR_CONFIG_VALID | POWER_ON_SENSOR_TIMEOUT));
    assert(polls == 32769);

    reset();
    torn_cursor = true;
    power_on_sensor_probe(UINT8_MAX, &capture);
    assert(capture.flags == (POWER_ON_SENSOR_CONFIG_VALID | POWER_ON_SENSOR_TIMEOUT));
    assert(!capture.fresh_cycles);

    reset();
    timer_base = UINT32_MAX - 12000u;
    power_on_sensor_probe(UINT8_MAX, &capture);
    assert(capture.flags == QUALIFIED_FIXED);

    reset();
    faults_after_poll = 25;
    power_on_sensor_probe(UINT8_MAX, &capture);
    assert(capture.flags == (POWER_ON_SENSOR_CONFIG_VALID | POWER_ON_SENSOR_BANKS_ADVANCED |
                             POWER_ON_SENSOR_ADC_FAULT));
    assert(capture.fresh_cycles && polls == faults_after_poll);

    reset();
    narrow_cursor = true;
    power_on_sensor_probe(119, &capture); /* Physical right arrow is ADC0 word zero. */
    assert(selectors[119] == 0 && capture.flags == QUALIFIED_FIXED);
    assert(capture.keys[2].slot == 119 && capture.keys[2].minimum == UINT16_MAX);

    reset();
    narrow_cursor = current_first_word = true;
    power_on_sensor_probe(119, &capture);
    assert(capture.flags == (QUALIFIED_FIXED | POWER_ON_SENSOR_ASSIGNED_COMPLETE));
    check_range(&capture.keys[2], 119);

    reset();
    invalid_word = selector_word(selectors[119]);
    wrong_channel = true;
    power_on_sensor_probe(119, &capture);
    assert(capture.flags == QUALIFIED_FIXED && capture.keys[2].minimum == UINT16_MAX);

    reset();
    invalid_word = selector_word(selectors[POWER_ON_SPACE_SLOT]);
    power_on_sensor_probe(119, &capture);
    assert(capture.flags == (POWER_ON_SENSOR_CONFIG_VALID | POWER_ON_SENSOR_BANKS_ADVANCED |
                             POWER_ON_SENSOR_COMPLETE | POWER_ON_SENSOR_ASSIGNED_COMPLETE));
    assert(capture.keys[0].minimum == UINT16_MAX && capture.keys[1].minimum == UINT16_MAX);
    check_range(&capture.keys[2], 119);
}

int main(int argc, char **argv)
{
    assert(argc == 2);
    FILE *stock = fopen(argv[1], "rb");
    assert(stock && !fseek(stock, 0x1b638, SEEK_SET));
    for (unsigned slot = 0; slot < MATRIX_SLOTS; ++slot) {
        const int low = fgetc(stock);
        const int high = fgetc(stock);
        assert(low != EOF && high != EOF);
        selectors[slot] = (uint16_t)(low | high << 8);
    }
    fclose(stock);
    test_selectors();
    test_boundaries();
    puts("PASS: startup ADC capture for all 64 physical selectors and 62 sparse slots, wrap, independent fixed/assigned validity, stale DMA, conflicting cursors, rail/tag rejection, invalid calibration, ADC errors, and bounded timeout with stopped timer.");
    return 0;
}

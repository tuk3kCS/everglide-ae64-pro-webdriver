/* Local tests for the device settings flash codec and mouse scaler. */
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "qol_settings.h"

static uint8_t flash[STOCK_PROFILE_COUNT * STOCK_PROFILE_STRIDE];

uint8_t *board_test_ram(uintptr_t address) {
    assert(address >= STOCK_KEYMAP_BASE && address < STOCK_KEYMAP_BASE + sizeof(flash));
    return flash + (address - STOCK_KEYMAP_BASE);
}

static bool corrupt;
static void program(uintptr_t address, uint32_t size, const uint8_t *data) {
    assert(size == QOL_BYTES && (address - STOCK_KEYMAP_BASE) % STOCK_PROFILE_STRIDE == QOL_OFFSET);
    assert((uintptr_t)data % 4u == 0);
    uint8_t *mapped = board_test_ram(address);
    for (unsigned i = 0; i < size; ++i) {
        assert((mapped[i] & data[i]) == data[i]);
        mapped[i] = data[i];
    }
    if (corrupt) mapped[size - 1] ^= 1u;
}

int main(void) {
    memset(flash, 255, sizeof(flash));
    struct qol_settings current = qol_latest();
    assert(current.revision == 0 && current.pressed_max == 27000 && current.released_min == 50000);
    assert(current.mouse_speed == 500);
    const struct qol_settings old = {UINT32_MAX, 30000, 49999, 500};
    const struct qol_settings fresh = {1, 27500, 51000, 625};
    assert(qol_append(0, &old, program));
    assert(qol_append(2, &fresh, program));
    current = qol_latest();
    assert(current.revision == 1 && current.pressed_max == fresh.pressed_max && current.mouse_speed == fresh.mouse_speed);
    assert(!qol_read(1, &current));
    assert(!qol_read(STOCK_PROFILE_COUNT, &current));
    struct qol_settings bad = fresh;
    bad.pressed_max = bad.released_min;
    assert(!qol_append(1, &bad, program));
    bad = fresh;
    bad.revision = 2;
    corrupt = true;
    assert(!qol_append(3, &bad, program));
    assert(qol_latest().revision == 1);
    assert(board_test_ram(stock_keymap_address(2) + QOL_OFFSET)[-1] == 255);
    assert(board_test_ram(stock_keymap_address(2) + QOL_OFFSET)[QOL_BYTES] == 255);

    board_qol_set_speed(625);
    unsigned total = 0;
    for (uint32_t i = 0; i <= 1000; ++i) {
        uint8_t report[] = {4, 3, 1, 255, 253};
        board_qol_motion(report, UINT32_MAX - 100 + i);
        assert((int8_t)report[2] == -(int8_t)report[3]);
        assert(report[0] == 4 && report[1] == 3 && report[4] == 253);
        total += report[2];
    }
    assert(total == 626); /* One immediate count plus a full second at 625 counts/s. */
    uint8_t idle[] = {4, 2, 0, 0, 1};
    board_qol_motion(idle, 1500);
    assert(idle[1] == 2 && idle[2] == 0 && idle[3] == 0 && idle[4] == 1);
    puts("PASS: QoL flash layout, rollover, corruption, and report scaling at tick wrap.");
    return 0;
}

/* SPDX-License-Identifier: MIT
 * One physical bit per key. The board_state field layout is also the
 * diagnostic ABI, so these operations never maintain a second ownership map.
 * Called only while the interrupt lock is held. Native pair reconciliation
 * and external ledger writes are separate: they may invoke callbacks.
 */
/* 24 MHz machine timer. A separate per-key limit bounds stale
 * ownership if the clock stops but the scanner still returns. */
enum { PHYSICAL_KEYS = 64, EARLY_TICKS = 48000, EARLY_SCAN_CAP = 128 };
static inline bool tentative_elapsed(uint32_t now, uint32_t start) {
    return (uint32_t)(now-start) >= EARLY_TICKS;
}
_Static_assert(sizeof state.held_keys * 8 == PHYSICAL_KEYS, "physical ownership mask");
_Static_assert(sizeof state.held_action / sizeof state.held_action[0] == PHYSICAL_KEYS, "action slots");
_Static_assert(sizeof state.grace194 == PHYSICAL_KEYS, "ADC confirmation slots");
_Static_assert(EARLY_SCAN_CAP > 0 && EARLY_SCAN_CAP <= UINT8_MAX, "scan lifetime");
static inline uint64_t confirmed_owners_locked(void) {
    return state.held_keys | state.socd_pressed | state.native_socd | state.triple_output;
}
static inline uint64_t all_owners_locked(void) {
    return state.provisional194 | state.held_keys | state.socd_pressed | state.native_socd | state.triple_output;
}
static inline void reset_owners_locked(void) {
    state.provisional194 = 0;
    state.held_keys = 0;
    state.socd_pressed = 0;
    state.socd_output = 0;
    state.native_socd = 0;
    state.triple_output = 0;
}
/* A layer change discards all speculative edges. Suppression changes
 * discard only newly blocked edges. Pair arbitration follows in both cases. */
static inline void retire_owners_locked(uint64_t removed, bool layer_change) {
    if (layer_change) state.provisional194 = 0;
    else state.provisional194 &= ~removed;
    state.held_keys &= ~removed;
    state.native_socd &= ~removed;
    state.triple_output &= ~removed;
}

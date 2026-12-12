/* Synthetic cold-boot inputs shared by the host board suites. */
#include "power_on_safe_mode.h"
#include "power_on_keymap.h"
#include "power_on_sensor.h"

const struct power_on_reference *power_on_references;
unsigned power_on_reference_count;
struct power_on_sensor_capture power_on_test_samples;
uint8_t power_on_test_slot;

uint8_t board_power_on_keymap_profile(void) { return 2; }
uint8_t board_power_on_keymap_bank(void) { return 1; }
uint8_t board_power_on_keymap_slot(void) { return power_on_test_slot; }
void power_on_sensor_probe(uint8_t configured_slot, struct power_on_sensor_capture *capture)
{
    *capture = power_on_test_samples;
    if (configured_slot == POWER_ON_KEYMAP_NO_SLOT) {
        capture->flags &= (uint8_t)~POWER_ON_SENSOR_ASSIGNED_COMPLETE;
        capture->keys[POWER_ON_SENSOR_CONFIGURED] = (struct power_on_sensor_range){
            .minimum=UINT16_MAX, .slot=POWER_ON_KEYMAP_NO_SLOT,
        };
    }
}

/* SPDX-License-Identifier: MIT */
#ifndef AE64_RECOVERY_H
#define AE64_RECOVERY_H
#include "qol_settings.h"
#include "power_on_sensor.h"

/* Single authority in slot zero prevents resurrection of older proofs when a
 * newer slot is erased. Only the already active native profile may be saved. */
#define RECOVERY_OFFSET 0x1bc0u
#define RECOVERY_MAGIC UINT32_C(0x32524341)
enum { RECOVERY_EMPTY, RECOVERY_SET, RECOVERY_REST, RECOVERY_PROVEN };
enum { USB_UNSET, USB_FACTORY, USB_MANAGED };
/* The updater sends this only after v0.16.2 has restarted. */
#define RECOVERY_INSTALL_RESET 5u
struct recovery_record {
    uint32_t magic;
    uint8_t uid[12];
    uint16_t bottom[2], rest[2], held[2];
    uint16_t pressed, released;
    uint8_t preference, progress;
    uint16_t reserved;
    uint32_t revision, crc;
};
void stock_recovery_uid(uint8_t *out);
bool recovery_read(struct recovery_record *record,const struct qol_settings *current);
bool recovery_append(const struct recovery_record *record,gp_storage_program_fn program);
bool recovery_start(const struct power_on_sensor_capture *capture,const struct qol_settings *settings,
                    bool dual,uint8_t *reason);
uint8_t recovery_at_boot(void);
uint8_t recovery_confirmable(void);
bool recovery_edit(struct recovery_record *record,const struct qol_settings *next,
                   uint8_t preference,uint8_t operation,const struct power_on_sensor_capture *capture);
void recovery_consume(void);
const struct power_on_sensor_capture *board_recovery_capture(void);
#endif

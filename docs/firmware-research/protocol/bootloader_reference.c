/*
 * Host-side reference model of observed AE64 Pro bootloader V1.0.4.0 behavior.
 * See BOOTLOADER_READBACK.md for the disassembly addresses and evidence.
 * The caller supplies independent RAM buffers. Hardware, USB transport,
 * boot ROM services, and processor handoff are outside this model.
 */
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

enum {
    AE64_BANK_BYTES = 256 * 1024,
    AE64_SECTOR_BYTES = 4096,
    AE64_PROGRAM_BYTES = 256,
    AE64_UPDATE_CHUNK_BYTES = 56,
    AE64_CONTAINER_FIELDS_BYTES = 20,
    AE64_DEVICE_SERIAL_BYTES = 12
};

#define AE64_CONTAINER_MAGIC UINT32_C(0xbeaf5aa5)
#define AE64_UPDATE_MARKER UINT32_C(0xa9b8c7d6)

enum ae64_boot_result {
    AE64_STAY_IN_RECOVERY,
    AE64_REQUESTED_UPDATE,
    AE64_START_ACTIVE,
    AE64_START_RESTORED
};

struct ae64_reference_update {
    uint8_t *active;
    size_t received;
    size_t buffered;
    uint8_t block[AE64_PROGRAM_BYTES];
    bool finalized;
};

static uint32_t read_le32(const uint8_t *p)
{
    return (uint32_t)p[0] | (uint32_t)p[1] << 8 |
           (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}

/* Reflected CRC-32 routine observed at 0x800075F0. */
static uint32_t payload_crc32(const uint8_t *bytes, size_t length)
{
    uint32_t crc = UINT32_MAX;

    for (size_t i = 0; i < length; ++i) {
        crc ^= bytes[i];
        for (unsigned bit = 0; bit < 8; ++bit) {
            uint32_t mask = 0u - (crc & 1u);
            crc = (crc >> 1) ^ (mask & UINT32_C(0xedb88320));
        }
    }
    return ~crc;
}

static bool read_board_id(const uint8_t *config, size_t size, uint32_t *board_id)
{
    if (!config || size < 8 || read_le32(config) != AE64_CONTAINER_MAGIC)
        return false;

    *board_id = read_le32(config + 4);
    return true;
}

static bool valid_image(const uint8_t *bank, size_t size, uint32_t board_id)
{
    if (!bank || size < AE64_CONTAINER_FIELDS_BYTES ||
        read_le32(bank) != AE64_CONTAINER_MAGIC || read_le32(bank + 4) != board_id)
        return false;

    uint32_t payload_offset = read_le32(bank + 8);
    uint32_t payload_length = read_le32(bank + 12);
    uint32_t expected_crc = read_le32(bank + 16);

    /* Bound the reference model to its input buffer. */
    if (payload_offset > size || payload_length > size - payload_offset)
        return false;

    return payload_crc32(bank + payload_offset, payload_length) == expected_crc;
}

/*
 * Startup decision at 0x80004E8A. The physical restore helper at
 * 0x80004DF4 erases the active bank and copies 256-byte blocks.
 * Copying the entire RAM buffer models the resulting bank contents.
 */
enum ae64_boot_result ae64_reference_choose_boot(
    const uint8_t *boot_config, size_t config_size,
    uint8_t *active, size_t active_size,
    const uint8_t *backup, size_t backup_size)
{
    uint32_t board_id;
    if (!active || active_size != AE64_BANK_BYTES ||
        !read_board_id(boot_config, config_size, &board_id))
        return AE64_STAY_IN_RECOVERY;

    if (read_le32(active) == AE64_UPDATE_MARKER) {
        memset(active, 0xff, AE64_SECTOR_BYTES);
        return AE64_REQUESTED_UPDATE;
    }
    if (valid_image(active, active_size, board_id))
        return AE64_START_ACTIVE;

    if (backup_size != AE64_BANK_BYTES || !valid_image(backup, backup_size, board_id))
        return AE64_STAY_IN_RECOVERY;

    memmove(active, backup, AE64_BANK_BYTES);
    return valid_image(active, active_size, board_id) ?
        AE64_START_RESTORED : AE64_STAY_IN_RECOVERY;
}

bool ae64_reference_begin_update(struct ae64_reference_update *update,
                                 uint8_t *active, size_t active_size)
{
    if (!update || !active || active_size != AE64_BANK_BYTES)
        return false;

    *update = (struct ae64_reference_update){ .active = active };
    return true;
}

static void copy_buffered_block(struct ae64_reference_update *update)
{
    size_t offset = update->received - update->buffered;

    if (offset % AE64_SECTOR_BYTES == 0)
        memset(update->active + offset, 0xff, AE64_SECTOR_BYTES);

    memcpy(update->active + offset, update->block, AE64_PROGRAM_BYTES);
    memset(update->block, 0, sizeof(update->block));
    update->buffered = 0;
}

/*
 * Normal sequential transfer behavior of 08 02 at 0x8000509C.
 * The reference uses the active bank size as its copy boundary.
 */
bool ae64_reference_receive_chunk(struct ae64_reference_update *update,
                                  size_t offset, const uint8_t *bytes, size_t count)
{
    if (!update || !update->active || update->finalized || !bytes ||
        count == 0 || count > AE64_UPDATE_CHUNK_BYTES ||
        offset != update->received || offset > AE64_BANK_BYTES ||
        count > AE64_BANK_BYTES - offset)
        return false;

    while (count != 0) {
        size_t available = sizeof(update->block) - update->buffered;
        size_t copied = count < available ? count : available;

        memcpy(update->block + update->buffered, bytes, copied);
        update->buffered += copied;
        update->received += copied;
        bytes += copied;
        count -= copied;

        if (update->buffered == sizeof(update->block))
            copy_buffered_block(update);
    }
    return true;
}

/*
 * 08 03 at 0x80005090 flushes the last block, including its zero-filled
 * suffix, before using the same image checks. After 08 04, startup runs
 * again, which is represented by ae64_reference_choose_boot().
 */
bool ae64_reference_validate_download(struct ae64_reference_update *update,
                                      const uint8_t *boot_config, size_t config_size)
{
    if (!update || !update->active)
        return false;

    if (update->buffered != 0)
        copy_buffered_block(update);
    update->finalized = true;

    uint32_t board_id;
    return read_board_id(boot_config, config_size, &board_id) &&
           valid_image(update->active, AE64_BANK_BYTES, board_id);
}

/*
 * Application DeviceInfo uses three supplied die-trace words in little-endian
 * order. The sampled recovery bootloader supplies twelve zero bytes.
 */
void ae64_reference_encode_device_serial(const uint32_t words[3],
                                          uint8_t serial[AE64_DEVICE_SERIAL_BYTES])
{
    for (size_t word = 0; word < 3; ++word) {
        for (size_t byte = 0; byte < 4; ++byte)
            serial[word * 4 + byte] = (uint8_t)(words[word] >> (byte * 8));
    }
}

/* Portable A/B storage for synthetic testing. SPDX-License-Identifier: MIT */
#ifndef AE64_TRANSACTIONAL_STORAGE_H
#define AE64_TRANSACTIONAL_STORAGE_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

enum ae64_tx_result {
    AE64_TX_OK,
    AE64_TX_EMPTY,
    AE64_TX_INVALID,
    AE64_TX_TOO_LARGE,
    AE64_TX_IO,
    AE64_TX_VERIFY,
    AE64_TX_AMBIGUOUS,
    AE64_TX_UNCERTAIN
};

/* Domains 0 and 1 must be independently erasable and must never alias.
 * Program operates on one aligned unit and changes only one-bits to zero.
 * Reads are byte-addressed, coherent with the synchronous erase/program
 * callbacks, and may report an I/O failure. Serialize access to the store.
 * A failure may leave the requested erase or program operation partially
 * complete. Erase or programming in one domain must leave the other domain
 * byte-for-byte intact, including during power loss. The caller owns the
 * physical address mapping.
 * The firmware build provides no device backend for this interface. */
struct ae64_tx_store {
    void *context;
    size_t domain_bytes;
    size_t program_bytes;
    bool (*read)(void *context, unsigned domain, size_t offset, uint8_t *data, size_t length);
    bool (*erase)(void *context, unsigned domain);
    bool (*program)(void *context, unsigned domain, size_t offset, const uint8_t *unit);
};

/* The payload is the caller's complete indivisible record. Supply immutable
 * input outside the two flash domains while saving. An exact committed match
 * returns OK without changing either domain or advancing the generation.
 * UNCERTAIN means the commit marker was attempted, but its final state could
 * not be read back. Recover before acknowledging a generation to the caller. */
enum ae64_tx_result ae64_tx_save(const struct ae64_tx_store *store,
                                 const uint8_t *payload, size_t length);

/* Only AE64_TX_OK yields usable bytes and updates length and generation.
 * An I/O failure during the final copy can leave partial bytes in the buffer.
 * Empty means neither domain contains a committed CRC-valid record. */
enum ae64_tx_result ae64_tx_load(const struct ae64_tx_store *store,
                                 uint8_t *payload, size_t capacity,
                                 size_t *length, uint32_t *generation);

#endif

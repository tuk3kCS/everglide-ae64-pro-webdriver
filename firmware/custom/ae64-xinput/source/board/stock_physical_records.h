/* AE64 Pro factory physical-record layout. SPDX-License-Identifier: MIT */
#ifndef AE64_STOCK_PHYSICAL_RECORDS_H
#define AE64_STOCK_PHYSICAL_RECORDS_H

#include "stock_runtime_abi.h"
#include "ae64_gamepad.h"

#define STOCK_RECORD_COLUMNS 21u
#define STOCK_RECORD_SLOTS (6u*STOCK_RECORD_COLUMNS)
#define STOCK_RECORD_SLOT(row,col) ((row)*STOCK_RECORD_COLUMNS+(col))

/* Host verifier derives this row-major correspondence independently from
 * pinned factory layout payload 0x1a734. Empty matrix positions own no key. */
#define STOCK_PHYSICAL_RECORDS(X) \
    X( 0, 1,  0) X( 1, 1,  1) X( 2, 1,  2) X( 3, 1,  3) \
    X( 4, 1,  4) X( 5, 1,  5) X( 6, 1,  6) X( 7, 1,  7) \
    X( 8, 1,  8) X( 9, 1,  9) X(10, 1, 10) X(11, 1, 11) \
    X(12, 1, 12) X(13, 1, 13) X(14, 2,  0) X(15, 2,  1) \
    X(16, 2,  2) X(17, 2,  3) X(18, 2,  4) X(19, 2,  5) \
    X(20, 2,  6) X(21, 2,  7) X(22, 2,  8) X(23, 2,  9) \
    X(24, 2, 10) X(25, 2, 11) X(26, 2, 12) X(27, 2, 13) \
    X(28, 3,  0) X(29, 3,  1) X(30, 3,  2) X(31, 3,  3) \
    X(32, 3,  4) X(33, 3,  5) X(34, 3,  6) X(35, 3,  7) \
    X(36, 3,  8) X(37, 3,  9) X(38, 3, 10) X(39, 3, 11) \
    X(40, 3, 13) X(41, 4,  0) X(42, 4,  2) X(43, 4,  3) \
    X(44, 4,  4) X(45, 4,  5) X(46, 4,  6) X(47, 4,  7) \
    X(48, 4,  8) X(49, 4,  9) X(50, 4, 10) X(51, 4, 11) \
    X(52, 4, 12) X(53, 4, 13) X(54, 4, 14) X(55, 5,  0) \
    X(56, 5,  1) X(57, 5,  2) X(58, 5,  6) X(59, 5,  9) \
    X(60, 5, 10) X(61, 5, 12) X(62, 5, 13) X(63, 5, 14)

#define KEY_AT_SLOT(key,row,col) [STOCK_RECORD_SLOT(row,col)]=(key)+1u,
static const uint8_t physical_record_keys[STOCK_RECORD_SLOTS]={
    STOCK_PHYSICAL_RECORDS(KEY_AT_SLOT)
};
#undef KEY_AT_SLOT

#define RECORD_OFFSET(key,row,col) [key]=(STOCK_RECORD_SLOT(row,col)*STOCK_RECORD_COLUMN_STRIDE),
static const uint16_t physical_record_offsets[GP_KEY_COUNT]={
    STOCK_PHYSICAL_RECORDS(RECORD_OFFSET)
};
#undef RECORD_OFFSET

#define PERFORMANCE_OFFSET(key,row,col) [key]=(STOCK_RECORD_SLOT(row,col)*STOCK_PERFORMANCE_COLUMN_STRIDE),
static const uint16_t physical_performance_offsets[GP_KEY_COUNT]={
    STOCK_PHYSICAL_RECORDS(PERFORMANCE_OFFSET)
};
#undef PERFORMANCE_OFFSET
#undef STOCK_PHYSICAL_RECORDS

_Static_assert(GP_NONE==UINT8_MAX,"A zero slot decodes to the invalid key");
_Static_assert(STOCK_RECORD_ROW_STRIDE==STOCK_RECORD_COLUMNS*STOCK_RECORD_COLUMN_STRIDE,
               "Native records form a contiguous slot grid");
_Static_assert(STOCK_PERFORMANCE_ROW_STRIDE==STOCK_RECORD_COLUMNS*STOCK_PERFORMANCE_COLUMN_STRIDE,
               "Native performance records form a contiguous slot grid");
_Static_assert(STOCK_RECORD_COLUMN_STRIDE==8u*9u,"Record index uses the modular inverse of 9");

static inline uint8_t matrix_record_key(unsigned row,unsigned col) {
    return (uint8_t)(physical_record_keys[STOCK_RECORD_SLOT(row,col)]-1u);
}

static inline uint8_t record_key(uintptr_t address) {
    const uintptr_t delta=address-RECORD_BASE;
    if(delta>=STOCK_RECORD_SLOTS*STOCK_RECORD_COLUMN_STRIDE||(delta&7u))return GP_NONE;
    /* 9 * 0x38e38e39 == 1 modulo 2^32. A result below the slot
     * limit proves divisibility by 9 because slot*9 cannot wrap. */
    const uint32_t slot=(uint32_t)(delta>>3)*UINT32_C(0x38e38e39);
    return slot<STOCK_RECORD_SLOTS?(uint8_t)(physical_record_keys[slot]-1u):GP_NONE;
}

static inline uintptr_t key_record(unsigned key) {
    return RECORD_BASE+physical_record_offsets[key];
}

static inline uintptr_t key_performance(unsigned key) {
    return PERFORMANCE_BASE+physical_performance_offsets[key];
}

#endif

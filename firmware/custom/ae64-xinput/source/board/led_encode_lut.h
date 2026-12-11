/* MSB-first native LED signal symbols, shared with the RV32 assembler.
 * SPDX-License-Identifier: MIT
 */
#ifndef AE64_LED_ENCODE_LUT_H
#define AE64_LED_ENCODE_LUT_H

/* C0 encodes zero. Setting output bits 3 through 5 turns C0 into F8.
 * The lowest byte of the word is transmitted first on this LE target.
 * Keep the arithmetic compatible with both C and assembly expressions.
 */
#define LED_ENCODE_WORD(n) (0xc0c0c0c0 | \
    ((((n) >> 3) & 1) * 0x00000038) | \
    ((((n) >> 2) & 1) * 0x00003800) | \
    ((((n) >> 1) & 1) * 0x00380000) | \
    (((n) & 1) * 0x38000000))

#define LED_ENCODE_LUT(X) \
    X(0) X(1) X(2) X(3) X(4) X(5) X(6) X(7) \
    X(8) X(9) X(10) X(11) X(12) X(13) X(14) X(15)

#endif

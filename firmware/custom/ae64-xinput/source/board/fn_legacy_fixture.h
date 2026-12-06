/* Synthetic legacy flash record for host tests. SPDX-License-Identifier: MIT */
#ifndef FN_LEGACY_FIXTURE_H
#define FN_LEGACY_FIXTURE_H
#include <stdint.h>
#include <string.h>

static void seal_legacy(uint8_t *record) {
    uint32_t crc=UINT32_MAX;
    for(unsigned i=0;i<1152;i++)if(i<12||i>=16) {
        crc^=record[i];
        for(unsigned bit=0;bit<8;bit++)crc=(crc>>1)^((0u-(crc&1u))&UINT32_C(0xedb88320));
    }
    for(unsigned i=0;i<4;i++)record[12+i]=(uint8_t)(~crc>>(8*i));
}
static void make_legacy(uint8_t *record,uint8_t profile) {
    const uint8_t header[16]={'F','N','R','1',1,profile,0x70,0x04,0x12,0x34,0x56,0x78};
    memcpy(record,header,16);
    for(unsigned i=0;i<1134;i++)record[16+i]=(uint8_t)(i*17u+profile);
    record[1150]=5;record[1151]=0;seal_legacy(record);
}
#endif

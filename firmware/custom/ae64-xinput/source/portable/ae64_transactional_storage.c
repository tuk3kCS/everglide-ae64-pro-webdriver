/* Portable A/B storage. This module is not in the device link. SPDX-License-Identifier: MIT */
#include "ae64_transactional_storage.h"
#include <string.h>

enum {
    TX_HEADER_BYTES = 24,
    TX_HEADER_CRC_OFFSET = 20,
    TX_FORMAT = 1,
    TX_MAX_PROGRAM_BYTES = 256
};
static const uint8_t magic[4] = {'A','T','X','1'};

struct record {
    bool valid;
    uint32_t generation;
    size_t length;
};

static uint32_t get32(const uint8_t *p) {
    return (uint32_t)p[0] | (uint32_t)p[1]<<8 | (uint32_t)p[2]<<16 | (uint32_t)p[3]<<24;
}
static void put32(uint8_t *p, uint32_t value) {
    for (unsigned i=0; i<4; ++i) p[i]=(uint8_t)(value>>(8*i));
}
static uint32_t crc_update(uint32_t crc, const uint8_t *data, size_t length) {
    for (size_t i=0; i<length; ++i) {
        crc^=data[i];
        for (unsigned bit=0; bit<8; ++bit)
            crc=(crc>>1) ^ ((0u-(crc&1u)) & UINT32_C(0xedb88320));
    }
    return crc;
}

static size_t header_span(size_t unit) {
    return (TX_HEADER_BYTES+unit-1)/unit*unit;
}
static bool good_geometry(const struct ae64_tx_store *store) {
    if (!store || !store->read) return false;
    const size_t unit=store->program_bytes;
    return unit!=0 && unit<=TX_MAX_PROGRAM_BYTES && !(unit&(unit-1)) &&
           store->domain_bytes>=header_span(unit)+2*unit && store->domain_bytes%unit==0;
}
static size_t body_capacity(const struct ae64_tx_store *store) {
    return store->domain_bytes-header_span(store->program_bytes)-store->program_bytes;
}
static bool all_bytes_are(const uint8_t *buffer, size_t size, uint8_t value) {
    for (size_t i=0; i<size; ++i) if (buffer[i]!=value) return false;
    return true;
}

/* Each domain has a padded header at offset zero, a payload after the
 * header, and a separate marker at the start of its final program unit.
 * The 24-byte little-endian header contains magic, format, generation,
 * length, payload CRC, and a CRC covering the preceding header bytes.
 * A record is committed when the marker is entirely zero and both CRCs match. */
static enum ae64_tx_result read_record(const struct ae64_tx_store *store, unsigned domain,
                                       struct record *record) {
    const size_t unit=store->program_bytes;
    uint8_t block[TX_MAX_PROGRAM_BYTES], header[TX_HEADER_BYTES];
    record->valid=false;
    if (!store->read(store->context,domain,store->domain_bytes-unit,block,unit)) return AE64_TX_IO;
    if (!all_bytes_are(block,unit,0)) return AE64_TX_OK;
    if (!store->read(store->context,domain,0,header,sizeof(header))) return AE64_TX_IO;
    if (memcmp(header,magic,sizeof(magic)) || get32(header+4)!=TX_FORMAT ||
        ~crc_update(UINT32_MAX,header,TX_HEADER_CRC_OFFSET)!=get32(header+TX_HEADER_CRC_OFFSET))
        return AE64_TX_OK;
    const uint32_t stored_length=get32(header+12);
    if (!stored_length || stored_length>body_capacity(store)) return AE64_TX_OK;
    const size_t length=(size_t)stored_length;

    uint32_t crc=UINT32_MAX;
    const size_t start=header_span(unit);
    for (size_t i=0; i<length;) {
        const size_t chunk=length-i>sizeof(block)?sizeof(block):length-i;
        if (!store->read(store->context,domain,start+i,block,chunk)) return AE64_TX_IO;
        crc=crc_update(crc,block,chunk);
        i+=chunk;
    }
    if (~crc==get32(header+16))
        *record=(struct record){true,get32(header+8),length};
    return AE64_TX_OK;
}

static enum ae64_tx_result newest(const struct ae64_tx_store *store, unsigned *domain,
                                 struct record *record) {
    struct record a,b;
    enum ae64_tx_result result=read_record(store,0,&a);
    if (result!=AE64_TX_OK) return result;
    result=read_record(store,1,&b);
    if (result!=AE64_TX_OK) return result;
    if (!a.valid && !b.valid) return AE64_TX_EMPTY;
    if (!a.valid || !b.valid) {
        *domain=a.valid?0u:1u;
    } else {
        uint32_t distance=b.generation-a.generation;
        if (!distance || distance==UINT32_C(0x80000000)) return AE64_TX_AMBIGUOUS;
        *domain=distance<UINT32_C(0x80000000)?1u:0u;
    }
    *record=*domain?b:a;
    return AE64_TX_OK;
}

enum ae64_tx_result ae64_tx_load(const struct ae64_tx_store *store,
                                 uint8_t *payload, size_t capacity,
                                 size_t *length, uint32_t *generation) {
    if (!good_geometry(store) || !payload || !length || !generation) return AE64_TX_INVALID;
    unsigned active;
    struct record record;
    enum ae64_tx_result result=newest(store,&active,&record);
    if (result!=AE64_TX_OK) return result;
    if (record.length>capacity) return AE64_TX_TOO_LARGE;
    if (!store->read(store->context,active,header_span(store->program_bytes),payload,record.length))
        return AE64_TX_IO;
    *length=record.length;
    *generation=record.generation;
    return AE64_TX_OK;
}

static enum ae64_tx_result program_verified(const struct ae64_tx_store *store, unsigned domain,
                                             size_t offset, const uint8_t *data, size_t length) {
    const size_t unit=store->program_bytes;
    uint8_t block[TX_MAX_PROGRAM_BYTES], observed[TX_MAX_PROGRAM_BYTES];
    for (size_t i=0; i<length;) {
        const size_t chunk=length-i>unit?unit:length-i;
        memset(block,0xff,unit);
        memcpy(block,data+i,chunk);
        if (!store->program(store->context,domain,offset+i,block) ||
            !store->read(store->context,domain,offset+i,observed,unit)) return AE64_TX_IO;
        if (memcmp(block,observed,unit)) return AE64_TX_VERIFY;
        i+=chunk;
    }
    return AE64_TX_OK;
}

enum ae64_tx_result ae64_tx_save(const struct ae64_tx_store *store,
                                 const uint8_t *payload, size_t length) {
    if (!good_geometry(store) || !store->erase || !store->program || !payload || !length)
        return AE64_TX_INVALID;
    if (length>UINT32_MAX || length>body_capacity(store)) return AE64_TX_TOO_LARGE;
    unsigned active;
    struct record previous;
    enum ae64_tx_result result=newest(store,&active,&previous);
    if (result!=AE64_TX_OK && result!=AE64_TX_EMPTY) return result;
    const unsigned target=result==AE64_TX_EMPTY?0u:active^1u;
    const uint32_t generation=result==AE64_TX_EMPTY?0u:previous.generation+1u;
    const size_t unit=store->program_bytes;
    const size_t marker=store->domain_bytes-unit;
    uint8_t block[TX_MAX_PROGRAM_BYTES], header[TX_HEADER_BYTES];

    if (result==AE64_TX_OK && previous.length==length) {
        /* Match bytes after validating the committed record. A CRC match
         * by itself cannot establish that an ambiguous retry is identical. */
        const size_t start=header_span(unit);
        size_t i=0;
        for (;i<length;) {
            const size_t chunk=length-i>sizeof(block)?sizeof(block):length-i;
            if (!store->read(store->context,active,start+i,block,chunk)) return AE64_TX_IO;
            if (memcmp(block,payload+i,chunk)) break;
            i+=chunk;
        }
        if (i==length) return AE64_TX_OK;
    }
    if (!store->erase(store->context,target)) return AE64_TX_IO;
    /* Verify the marker was erased before staging any replacement. This
     * prevents a stale marker from publishing a record in an incompletely
     * erased domain. Check the remainder as well before programming. */
    for (size_t offset=0; offset<store->domain_bytes; offset+=unit) {
        if (!store->read(store->context,target,offset,block,unit)) return AE64_TX_IO;
        if (!all_bytes_are(block,unit,0xff)) return AE64_TX_VERIFY;
    }
    memcpy(header,magic,sizeof(magic));
    put32(header+4,TX_FORMAT);
    put32(header+8,generation);
    put32(header+12,(uint32_t)length);
    put32(header+16,~crc_update(UINT32_MAX,payload,length));
    put32(header+TX_HEADER_CRC_OFFSET,~crc_update(UINT32_MAX,header,TX_HEADER_CRC_OFFSET));
    result=program_verified(store,target,0,header,sizeof(header));
    if (result!=AE64_TX_OK) return result;
    result=program_verified(store,target,header_span(unit),payload,length);
    if (result!=AE64_TX_OK) return result;

    memset(block,0,unit);
    if (!store->program(store->context,target,marker,block)) return AE64_TX_UNCERTAIN;
    struct record committed;
    result=read_record(store,target,&committed);
    if (result!=AE64_TX_OK) return AE64_TX_UNCERTAIN;
    return committed.valid && committed.generation==generation && committed.length==length
        ? AE64_TX_OK : AE64_TX_VERIFY;
}

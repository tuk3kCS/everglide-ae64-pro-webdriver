/* Synthetic A/B power-loss tests. SPDX-License-Identifier: MIT */
#include "ae64_transactional_storage.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define DOMAIN_BYTES 1024u
#define PAYLOAD_BYTES 276u
#define HEADER_BYTES 24u

struct flash {
    uint8_t data[2][DOMAIN_BYTES];
    size_t unit, mutation_count, read_count, program_count, erase_count;
    size_t stop_before, fail_read, skip_byte_on_program;
    bool leave_erase_byte, lose_marker_ack;
};

static unsigned checks, mutation_cases, read_cases, corruption_cases;
#define CHECK(p) do { ++checks; if (!(p)) { \
    fprintf(stderr,"A/B check failed at line %d: %s\n",__LINE__,#p); exit(EXIT_FAILURE); \
} } while (0)

static bool read_flash(void *context, unsigned domain, size_t offset, uint8_t *out, size_t length) {
    struct flash *f=context;
    CHECK(domain<2 && offset<=DOMAIN_BYTES && length<=DOMAIN_BYTES-offset);
    ++f->read_count;
    if (f->read_count==f->fail_read) return false;
    memcpy(out,f->data[domain]+offset,length);
    return true;
}
static bool take_write(struct flash *f) {
    if (f->mutation_count==f->stop_before) return false;
    ++f->mutation_count;
    return true;
}
static bool erase_flash(void *context, unsigned domain) {
    struct flash *f=context;
    CHECK(domain<2);
    ++f->erase_count;
    for (size_t offset=0; offset<DOMAIN_BYTES; ++offset) {
        if (!take_write(f)) return false;
        if (!f->leave_erase_byte || offset!=0) f->data[domain][offset]=0xff;
    }
    return true;
}
static bool program_flash(void *context, unsigned domain, size_t offset, const uint8_t *data) {
    struct flash *f=context;
    CHECK(domain<2 && offset%f->unit==0 && offset<=DOMAIN_BYTES-f->unit);
    ++f->program_count;
    for (size_t i=0; i<f->unit; ++i) {
        if (!take_write(f)) return false;
        uint8_t *cell=&f->data[domain][offset+i];
        CHECK((*cell & data[i])==data[i]); /* NOR can only clear bits. */
        if (f->program_count!=f->skip_byte_on_program || i!=0) *cell=data[i];
    }
    return offset!=DOMAIN_BYTES-f->unit || !f->lose_marker_ack;
}
static struct ae64_tx_store make_store(struct flash *f) {
    return (struct ae64_tx_store){f,DOMAIN_BYTES,f->unit,read_flash,erase_flash,program_flash};
}
static void clear_faults(struct flash *f) {
    f->mutation_count=0;
    f->read_count=0;
    f->program_count=0;
    f->erase_count=0;
    f->stop_before=SIZE_MAX;
    f->fail_read=0;
    f->skip_byte_on_program=0;
    f->leave_erase_byte=false;
    f->lose_marker_ack=false;
}
static void init(struct flash *f, size_t unit) {
    memset(f->data,0xff,sizeof(f->data));
    f->unit=unit;
    clear_faults(f);
}
static void fill(uint8_t *data, size_t size, uint8_t seed) {
    for (size_t i=0; i<size; ++i) data[i]=(uint8_t)(((i*37u) ^ (i>>3)) + seed);
}
static void expect_load(const struct ae64_tx_store *s, const uint8_t *payload,
                        size_t size, uint32_t generation) {
    uint8_t out[DOMAIN_BYTES];
    size_t actual_size=0;
    uint32_t actual_generation=0;
    CHECK(ae64_tx_load(s,out,sizeof(out),&actual_size,&actual_generation)==AE64_TX_OK);
    CHECK(actual_size==size && actual_generation==generation && memcmp(out,payload,size)==0);
}
static void expect_empty(const struct ae64_tx_store *s) {
    uint8_t dummy[1];
    size_t length=17;
    uint32_t generation=19;
    CHECK(ae64_tx_load(s,dummy,sizeof(dummy),&length,&generation)==AE64_TX_EMPTY);
    CHECK(length==17 && generation==19);
}

static void every_interruption(size_t unit, unsigned old_commits) {
    struct flash baseline,working;
    uint8_t old[PAYLOAD_BYTES], next[PAYLOAD_BYTES];
    const size_t old_len=sizeof(old)-31;
    const size_t next_len=sizeof(next);
    init(&baseline,unit);
    struct ae64_tx_store store=make_store(&baseline);
    for (unsigned i=0; i<old_commits; ++i) {
        fill(old,sizeof(old),(uint8_t)(37+i));
        CHECK(ae64_tx_save(&store,old,old_len)==AE64_TX_OK);
    }
    fill(next,sizeof(next),83);
    const unsigned target=old_commits&1u;
    working=baseline;
    clear_faults(&working);
    store=make_store(&working);
    CHECK(ae64_tx_save(&store,next,next_len)==AE64_TX_OK);
    const size_t mutations=working.mutation_count, reads=working.read_count;
    const size_t programs=working.program_count;
    CHECK(working.erase_count==1 && mutations==DOMAIN_BYTES+programs*unit && programs>2);
    expect_load(&store,next,next_len,old_commits);

    for (size_t cut=0; cut<mutations; ++cut) {
        working=baseline;
        clear_faults(&working);
        working.stop_before=cut;
        const enum ae64_tx_result expected=cut>=mutations-unit?AE64_TX_UNCERTAIN:AE64_TX_IO;
        CHECK(ae64_tx_save(&store,next,next_len)==expected);
        CHECK(working.mutation_count==cut);
        CHECK(memcmp(working.data[target^1u],baseline.data[target^1u],DOMAIN_BYTES)==0);
        clear_faults(&working);
        if (old_commits) expect_load(&store,old,old_len,old_commits-1u);
        else expect_empty(&store);
        /* No repair erase or program occurs during recovery. */
        CHECK(working.erase_count==0 && working.program_count==0);
        ++mutation_cases;
    }

    for (size_t fault=1; fault<=reads; ++fault) {
        working=baseline;
        clear_faults(&working);
        working.fail_read=fault;
        const enum ae64_tx_result result=ae64_tx_save(&store,next,next_len);
        const bool committed=working.mutation_count==mutations;
        CHECK(result==(committed?AE64_TX_UNCERTAIN:AE64_TX_IO));
        CHECK(memcmp(working.data[target^1u],baseline.data[target^1u],DOMAIN_BYTES)==0);
        clear_faults(&working);
        if (committed) expect_load(&store,next,next_len,old_commits);
        else if (old_commits) expect_load(&store,old,old_len,old_commits-1u);
        else expect_empty(&store);
        ++read_cases;
    }
    if (old_commits>=2) {
        working=baseline;
        clear_faults(&working);
        working.leave_erase_byte=true;
        CHECK(ae64_tx_save(&store,next,next_len)==AE64_TX_VERIFY);
        CHECK(working.erase_count==1 && working.program_count==0);
        expect_load(&store,old,old_len,old_commits-1u);
    }
    /* A driver may return success despite silent stale bytes. */
    for (size_t fault=1; fault<=programs; ++fault) {
        working=baseline;
        clear_faults(&working);
        working.skip_byte_on_program=fault;
        CHECK(ae64_tx_save(&store,next,next_len)==AE64_TX_VERIFY);
        if (old_commits) expect_load(&store,old,old_len,old_commits-1u);
        else expect_empty(&store);
    }
}

/* Independent reflected CRC used only to construct a valid test header. */
static void set_generation(uint8_t *header, uint32_t generation) {
    for (unsigned i=0; i<4; ++i) header[8+i]=(uint8_t)(generation>>(8*i));
    uint32_t crc=UINT32_MAX;
    for (unsigned byte=0; byte<20; ++byte)
        for (unsigned bit=0; bit<8; ++bit) {
            bool feedback=((crc^(header[byte]>>bit))&1u)!=0;
            crc>>=1;
            if (feedback) crc^=UINT32_C(0xedb88320);
        }
    crc=~crc;
    for (unsigned i=0; i<4; ++i) header[20+i]=(uint8_t)(crc>>(8*i));
}
static void record_validation(void) {
    struct flash f;
    init(&f,32);
    struct ae64_tx_store store=make_store(&f);
    uint8_t old[PAYLOAD_BYTES], next[PAYLOAD_BYTES], saved[DOMAIN_BYTES], out[DOMAIN_BYTES];
    size_t length;
    uint32_t generation;
    fill(old,sizeof(old),54);
    fill(next,sizeof(next),21);
    CHECK(ae64_tx_save(&store,old,sizeof(old))==AE64_TX_OK);
    set_generation(f.data[0],UINT32_MAX);
    expect_load(&store,old,sizeof(old),UINT32_MAX);
    CHECK(ae64_tx_save(&store,next,sizeof(next))==AE64_TX_OK);
    expect_load(&store,next,sizeof(next),0);
    memcpy(saved,f.data[1],DOMAIN_BYTES);

    for (size_t offset=0; offset<DOMAIN_BYTES; ++offset) {
        const size_t payload_start=32;
        const size_t marker=DOMAIN_BYTES-f.unit;
        if (offset>=HEADER_BYTES && (offset<payload_start || offset>=payload_start+sizeof(next)) && offset<marker)
            continue;
        for (unsigned bit=0; bit<8; ++bit) {
            f.data[1][offset]^=(uint8_t)(1u<<bit);
            expect_load(&store,old,sizeof(old),UINT32_MAX);
            f.data[1][offset]^=(uint8_t)(1u<<bit);
            ++corruption_cases;
        }
    }

    set_generation(f.data[1],UINT32_MAX);
    clear_faults(&f);
    CHECK(ae64_tx_load(&store,out,sizeof(out),&length,&generation)==AE64_TX_AMBIGUOUS);
    CHECK(ae64_tx_save(&store,old,sizeof(old))==AE64_TX_AMBIGUOUS);
    set_generation(f.data[1],UINT32_C(0x7fffffff)); /* Exactly half-range apart. */
    CHECK(ae64_tx_load(&store,out,sizeof(out),&length,&generation)==AE64_TX_AMBIGUOUS);
    CHECK(f.erase_count==0 && f.program_count==0);

    memcpy(f.data[1],saved,DOMAIN_BYTES);
    CHECK(ae64_tx_save(&store,old,sizeof(old))==AE64_TX_OK);
    expect_load(&store,old,sizeof(old),1);
    clear_faults(&f);
    CHECK(ae64_tx_load(&store,out,1,&length,&generation)==AE64_TX_TOO_LARGE);
    CHECK(ae64_tx_save(&store,old,0)==AE64_TX_INVALID);
    CHECK(ae64_tx_save(&store,out,DOMAIN_BYTES)==AE64_TX_TOO_LARGE);
    store.program_bytes=3;
    CHECK(ae64_tx_save(&store,old,sizeof(old))==AE64_TX_INVALID);
    store.program_bytes=512;
    CHECK(ae64_tx_load(&store,out,sizeof(out),&length,&generation)==AE64_TX_INVALID);
    store=make_store(&f);
    store.domain_bytes=63;
    CHECK(ae64_tx_save(&store,old,sizeof(old))==AE64_TX_INVALID);
    CHECK(f.erase_count==0 && f.program_count==0);

    init(&f,256);
    store=make_store(&f);
    fill(out,sizeof(out),34);
    CHECK(ae64_tx_save(&store,out,512)==AE64_TX_OK);
    CHECK(ae64_tx_save(&store,out,513)==AE64_TX_TOO_LARGE);
    expect_load(&store,out,512,0);
    CHECK(ae64_tx_save(&store,out,1)==AE64_TX_OK);
    expect_load(&store,out,1,1);
}
static void idempotent_retry(void) {
    struct flash f;
    init(&f,32);
    struct ae64_tx_store store=make_store(&f);
    uint8_t old[PAYLOAD_BYTES],next[PAYLOAD_BYTES];
    fill(old,sizeof(old),11);
    memcpy(next,old,sizeof(next));
    next[sizeof(next)-1]^=1;
    CHECK(ae64_tx_save(&store,old,sizeof(old))==AE64_TX_OK);
    clear_faults(&f);
    CHECK(ae64_tx_save(&store,old,sizeof(old))==AE64_TX_OK);
    expect_load(&store,old,sizeof(old),0);
    CHECK(f.erase_count==0&&f.program_count==0);
    f.lose_marker_ack=true;
    CHECK(ae64_tx_save(&store,next,sizeof(next))==AE64_TX_UNCERTAIN);
    CHECK(f.erase_count==1&&f.program_count>0);
    clear_faults(&f);
    /* A reboot can recover the fully committed generation and retry without
     * erasing even when the original save could not confirm success. */
    expect_load(&store,next,sizeof(next),1);
    CHECK(ae64_tx_save(&store,next,sizeof(next))==AE64_TX_OK);
    CHECK(f.erase_count==0&&f.program_count==0);
    expect_load(&store,next,sizeof(next),1);

    clear_faults(&f);
    CHECK(ae64_tx_save(&store,next,sizeof(next))==AE64_TX_OK);
    const size_t comparison_reads=f.read_count;
    clear_faults(&f);
    f.fail_read=comparison_reads;
    CHECK(ae64_tx_save(&store,next,sizeof(next))==AE64_TX_IO);
    CHECK(f.erase_count==0&&f.program_count==0);
}

int main(void) {
    every_interruption(8,0);
    every_interruption(8,2);
    every_interruption(32,3);
    every_interruption(256,2);
    record_validation();
    idempotent_retry();
    printf("PASS: %u portable A/B checks, %u byte-offset power cuts, %u injected read failures, "
           "%u single-bit corruptions, including lost-commit-ack recovery and idempotent retries; no physical backend.\n",
           checks,mutation_cases,read_cases,corruption_cases);
    return 0;
}

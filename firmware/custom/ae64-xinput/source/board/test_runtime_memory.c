/* Compare the target RAM primitives with independent, bounded references. */
#include <assert.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

void *ae64_runtime_memcpy(void *,const void *,size_t);
void *ae64_runtime_memset(void *,int,size_t);
void *ae64_runtime_memmove(void *,const void *,size_t);

enum { BUFFER_BYTES=416 };
static size_t cases;

static uint8_t pattern(size_t index) {
    return (uint8_t)(index*73u+index/3u+29u);
}

static void copy_bounds(void) {
    for(size_t source_offset=0;source_offset<4;source_offset++) {
        for(size_t dest_offset=0;dest_offset<4;dest_offset++) {
            for(size_t bytes=0;bytes<=272;bytes++) {
                /* Allocations end exactly where each operation must stop.
                 * ASan sees reads or writes into their trailing redzones. */
                const size_t source_size=source_offset+bytes+4,dest_size=dest_offset+bytes+4;
                uint8_t *source=malloc(source_size),*dest=malloc(dest_size);
                assert(source&&dest);
                for(size_t i=0;i<source_size;i++)source[i]=pattern(i);
                for(size_t i=0;i<dest_size;i++)dest[i]=0x5a;
                assert(ae64_runtime_memcpy(dest+dest_offset+4,source+source_offset+4,bytes)==dest+dest_offset+4);
                for(size_t i=0;i<dest_size;i++) {
                    const uint8_t expected=i<dest_offset+4?0x5a:pattern(i-dest_offset+source_offset);
                    assert(dest[i]==expected);
                }
                for(size_t i=0;i<source_size;i++)assert(source[i]==pattern(i));
                free(dest);free(source);
                cases++;
            }
        }
    }
}

static void fill_bounds(void) {
    const int values[]={0,1,0xc7,255,256,-1,-256,0x12345678};
    for(size_t offset=0;offset<4;offset++) {
        for(size_t size=0;size<=272;size++) {
            const size_t total=offset+size+4;
            uint8_t *dest=malloc(total);
            assert(dest);
            for(size_t i=0;i<sizeof values/sizeof values[0];i++) {
                for(size_t j=0;j<total;j++)dest[j]=pattern(j);
                assert(ae64_runtime_memset(dest+offset+4,values[i],size)==dest+offset+4);
                for(size_t j=0;j<total;j++)assert(dest[j]==(j<offset+4?pattern(j):(uint8_t)values[i]));
                cases++;
            }
            free(dest);
        }
    }
}

static void compare_move(size_t source,size_t dest,size_t size) {
    _Alignas(4) uint8_t original[BUFFER_BYTES];
    _Alignas(4) uint8_t moved[BUFFER_BYTES];
    assert(source+size<=BUFFER_BYTES&&dest+size<=BUFFER_BYTES);
    for(size_t i=0;i<BUFFER_BYTES;i++)original[i]=moved[i]=pattern(i);
    assert(ae64_runtime_memmove(moved+dest,moved+source,size)==moved+dest);
    /* The independent reference reads from the untouched original. */
    for(size_t i=0;i<BUFFER_BYTES;i++) {
        size_t expected=i>=dest&&i-dest<size?source+(i-dest):i;
        assert(moved[i]==original[expected]);
    }
    cases++;
}

static void overlap(void) {
    for(size_t source=0;source<16;source++) {
        for(size_t dest=0;dest<32;dest++) {
            for(size_t bytes=0;bytes<=67;bytes++)compare_move(source,dest,bytes);
        }
    }
    for(size_t i=0;i<20;i++) {
        compare_move(i,24+i,264);
        compare_move(24+i,i,268);
        compare_move(i,32+i,384-i); /* Ends exactly at the destination boundary. */
        compare_move(32+i,i,384-i); /* Ends exactly at the source boundary. */
        compare_move(i,320+i,64);
        compare_move(320+i,i,64);
    }
    compare_move(BUFFER_BYTES,BUFFER_BYTES,0);
}

static void independent_objects(void) {
    _Alignas(4) uint8_t from[64],to[64];
    for(size_t i=0;i<sizeof from;i++)from[i]=pattern(i);
    assert(ae64_runtime_memmove(to,from,sizeof from)==to);
    assert(!memcmp(from,to,sizeof from));
    cases++;
}

int main(void) {
    copy_bounds();
    fill_bounds();
    overlap();
    independent_objects();
    printf("PASS: %zu RAM copy, fill and overlap cases across alignments, guard bytes and exact allocation ends.\n",cases);
    return 0;
}

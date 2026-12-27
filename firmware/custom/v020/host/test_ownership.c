/* SPDX-License-Identifier: MIT
 * Differential host oracle. Drive the same ownership helpers as the scanner.
 * Each independent scalar row records provisional, ordinary, pair, delegated
 * and triple membership. No simulated row may affect another physical key. */
#include <assert.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
static struct {
    uint64_t provisional194, held_keys, socd_pressed, socd_output, native_socd, triple_output;
    uint16_t held_action[64];
    uint8_t grace194[64];
} state;
#include "../board/runtime/ownership.h"

static uint64_t seed=UINT64_C(0x33a2f67cd08540b5);
static uint64_t next(void) {
    seed ^= seed << 13;
    seed ^= seed >> 7;
    seed ^= seed << 17;
    return seed;
}
int main(void) {
    uint64_t *const cols[]={&state.provisional194,&state.held_keys,&state.socd_pressed,
                             &state.socd_output,&state.native_socd,&state.triple_output};
    for (unsigned t=0; t<32768; ++t) {
        uint64_t before[6];
        for(unsigned j=0;j<6;j++) before[j]=*cols[j]=next();
        uint64_t mask=t<64 ? UINT64_C(1)<<t : t==64 ? 0 : t==65 ? UINT64_MAX : next();
        bool layer=t%2;
        retire_owners_locked(mask,layer);
        for(unsigned k=0;k<64;k++) {
            const uint64_t bit=UINT64_C(1)<<k;
            bool held=false, pending=false;
            for(unsigned j=0;j<6;j++) {
                bool owned=(before[j]&bit)!=0;
                /* Pair history and winner are handed to the pair resolver. */
                if (j!=2 && j!=3 && (mask&bit)) owned=false;
                if (!j && layer) owned=false;
                assert(owned==((*cols[j]&bit)!=0));
                if(!j) pending=owned;
                else if(j!=3) held |= owned;
            }
            assert(held==!!(confirmed_owners_locked()&bit));
            assert((held||pending)==!!(all_owners_locked()&bit));
        }
        reset_owners_locked();
        for(unsigned j=0;j<6;j++)assert(!*cols[j]);
    }
    puts("PASS 32768 randomized ownership transitions, 2097152 per-key checks");
}

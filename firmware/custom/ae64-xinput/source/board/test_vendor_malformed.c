/* Deterministic malformed-envelope fuzzing against the real host codecs. */
#include "ae64_gamepad_protocol.h"
#include "ae64_fn_rgb.h"
#include "../board/default_profile.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define GUARD UINT32_C(0xabcd0012)
#define CASES 100000u
#define CHECK(x) do { if(!(x)){fprintf(stderr,"Vendor fuzz failure at line %d\n",__LINE__);exit(1);} } while(0)

static uint32_t random_word(uint32_t *state) {
    *state ^= *state << 13;
    *state ^= *state >> 17;
    *state ^= *state << 5;
    return *state;
}

static bool metadata(void *user,uint8_t profile,uint8_t layer,struct rgb_metadata *out) {
    (void)user;
    if(profile>=FN_RGB_PROFILES||layer>FN_RGB_LAYERS)return false;
    *out=(struct rgb_metadata){.length=layer?FN_RGB_BYTES:MAIN_RGB_BYTES};
    return true;
}

static void read_range(const struct rgb_metadata *meta,unsigned offset,uint8_t *dest,unsigned bytes) {
    CHECK(offset<=meta->length&&bytes<=meta->length-offset);
    memset(dest,0,bytes);
}

static bool gp_install(void *user,const struct gp_physical_config *config,uint8_t transport,const uint8_t *wire) {
    (void)user;(void)config;(void)transport;(void)wire;
    CHECK(false);
    return false;
}

static bool rgb_install(void *user,uint8_t slot,uint8_t layer,const uint8_t *colors,bool enabled,uint32_t revision) {
    (void)user;(void)slot;(void)layer;(void)colors;(void)enabled;(void)revision;
    CHECK(false);
    return false;
}

int main(void) {
    struct { uint32_t head; struct config_workspace value; uint32_t tail; } workspace={.head=GUARD,.tail=GUARD};
    struct { uint32_t head; uint8_t data[64]; uint32_t tail; } reply={.head=GUARD,.tail=GUARD};
    struct gp_vendor_context gp;
    struct fn_rgb_context rgb;
    uint16_t maximum[GP_KEY_COUNT];
    for(unsigned i=0;i<GP_KEY_COUNT;i++)maximum[i]=10000;
    CHECK(gp_vendor_init(&gp,default_profile,0,GP_CAP_XINPUT,maximum,gp_install,NULL));
    fn_rgb_init(&rgb,metadata,read_range,rgb_install,NULL,true);
    uint32_t rng=UINT32_C(0x292b93d9),now=UINT32_MAX-100;
    unsigned recognized=0;
    for(unsigned attempt=0;attempt<CASES;attempt++) {
        uint8_t packet[64],original[64];
        for(unsigned i=0;i<sizeof(packet);i++)packet[i]=(uint8_t)random_word(&rng);
        const bool lighting=(attempt&1u)!=0;
        packet[0]=0x10;
        packet[1]=(lighting?0x30:0x20)+(uint8_t)(attempt/2u%6u);
        packet[2]=(attempt%11u)?1u:0u;
        packet[8]=(attempt%13u)?0u:1u;
        if(attempt%17u)memcpy(packet+4,lighting?"FNR1":"AGP1",4);
        if(attempt%5u)packet[9]%=55;
        memcpy(original,packet,sizeof(packet));
        const bool handled=lighting?fn_rgb_handle(&rgb,&workspace.value,packet,reply.data,now):
                                     gp_vendor_handle(&gp,&workspace.value,packet,reply.data,now);
        if(handled) {
            recognized++;
            CHECK(reply.data[8]<=GP_VENDOR_STORAGE&&reply.data[9]<=54);
            if(packet[2]!=1u||packet[8]||packet[9]>54)CHECK(reply.data[8]==GP_VENDOR_FORMAT);
        }
        CHECK(workspace.head==GUARD&&workspace.tail==GUARD&&reply.head==GUARD&&reply.tail==GUARD);
        CHECK(memcmp(original,packet,sizeof(packet))==0&&gp.revision==0);
        now+=1u+attempt%23u;
    }
    CHECK(recognized>=90000u);
    printf("PASS: %u malformed vendor mutations (%u recognized), guarded workspace, immutable request and no persistent callbacks.\n",
           CASES,recognized);
    return 0;
}

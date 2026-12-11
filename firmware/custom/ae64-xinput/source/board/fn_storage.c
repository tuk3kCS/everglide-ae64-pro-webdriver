/* Stock v0.1.0.0 per-profile keymap-tail extension. SPDX-License-Identifier: MIT */
#include "fn_storage.h"
#include "gp_storage.h"
#include "ae64_rgb565.h"
#define FN_LEGACY_STORAGE_BYTES (FN_LEGACY_BYTES*FN_RGB_LAYERS+2u)
_Static_assert(FN_RGB_PROFILES==STOCK_PROFILE_COUNT,"Native/RGB profile count");
_Static_assert(FN_RGB_BYTES==180 && FN_STORAGE_COLORS==540 && FN_STORAGE_COLORS+4==FN_STORAGE_BYTES,"Trailer payload size and layer offsets");
_Static_assert((FN_STORAGE_OFFSET|FN_STORAGE_BYTES|FN_STORAGE_HEADER)%4u==0 && _Alignof(struct fn_storage)>=4,"Word-aligned Fn flash programming");
_Static_assert(FN_STORAGE_OFFSET+FN_STORAGE_HEADER+FN_LEGACY_STORAGE_BYTES<=GP_STORAGE_OFFSET,"Fn records overlap gamepad storage");
_Static_assert(GP_STORAGE_OFFSET+GP_STORAGE_BYTES<=GP_USB_STORAGE_OFFSET,"Gamepad record overlaps USB settings");
_Static_assert(FN_STORAGE_OFFSET>=STOCK_KEYMAP_BYTES,"Native keymap payload boundary");
_Static_assert(MAIN_RGB_OFFSET>=GP_USB_STORAGE_OFFSET+GP_USB_STORAGE_BYTES,"Main RGB overlaps USB settings");
_Static_assert(MAIN_RGB_OFFSET+16u+MAIN_RGB_BYTES<=STOCK_KEYMAP_ERASE_BYTES,"Main RGB exceeds profile allocation");
_Static_assert(!(MAIN_RGB_OFFSET%4u)&&!(MAIN_RGB_BYTES%4u),"Main RGB word alignment");
static uint32_t u32(const uint8_t *p) {
    return (uint32_t)p[0]|(uint32_t)p[1]<<8|(uint32_t)p[2]<<16|(uint32_t)p[3]<<24;
}
static void p32(uint8_t *p,uint32_t v) { for(unsigned i=0;i<4;i++)p[i]=(uint8_t)(v>>(8*i)); }
static void copy(uint8_t *d,const uint8_t *s,unsigned n) { while(n--)*d++=*s++; }
static bool same(const uint8_t *a,const uint8_t *b,unsigned n) {
    uint8_t difference=0;while(n--)difference|=*a++^*b++;return difference==0;
}
uintptr_t fn_storage_address(uint8_t profile) {
    return profile<FN_RGB_PROFILES?stock_keymap_address(profile)+FN_STORAGE_OFFSET:0;
}
void fn_storage_clear(struct fn_storage *s,uint8_t profile) {
    *s=(struct fn_storage){0};s->profile=profile;s->loaded=profile<FN_RGB_PROFILES;
}
static uint32_t checksum(const uint8_t *header,const uint8_t *data,unsigned bytes) {
    uint32_t crc=UINT32_MAX;
    for(unsigned i=0;i<12+bytes;i++) {
        crc^=i<12?header[i]:data[i-12];
        for(unsigned bit=0;bit<8;bit++)crc=(crc>>1)^((0u-(crc&1u))&UINT32_C(0xedb88320));
    }
    return ~crc;
}
static unsigned valid_format(const uint8_t *p,uint8_t profile) {
    if(!p||profile>=FN_RGB_PROFILES||p[5]!=profile)return 0;
    unsigned bytes,mask;
    if(p[4]==2&&same(p,(const uint8_t *)"FNR2",4)) {
        bytes=FN_STORAGE_BYTES;mask=FN_STORAGE_COLORS;
    } else if(p[4]==1&&same(p,(const uint8_t *)"FNR1",4)) {
        bytes=FN_LEGACY_STORAGE_BYTES;mask=FN_LEGACY_BYTES*FN_RGB_LAYERS;
    } else return 0;
    if(p[6]!=(uint8_t)bytes||p[7]!=(bytes>>8)||(p[16+mask]&0xf8u))return 0;
    for(unsigned i=mask+1;i<bytes;i++)if(p[16+i])return 0;
    return u32(p+12)==checksum(p,p+16,bytes)?p[4]:0;
}
static uint16_t legacy_pixel(const uint8_t *source,unsigned index) {
    const uint8_t *rgb=source+3u*((index/FN_RGB_COLS)*FN_LEGACY_COLS+index%FN_RGB_COLS);
    return rgb888_to_rgb565(rgb[0],rgb[1],rgb[2]);
}
void rgb_storage_read_range(const struct rgb_metadata *m,unsigned offset,uint8_t *out,unsigned count) {
    if(!m->source) {
        for(unsigned i=0;i<count;i++)out[i]=0;
    } else if(m->legacy&&m->encoding) {
        unsigned end=offset+count;
        while(offset<end) {
            uint16_t value=legacy_pixel(m->source,offset/2u);
            if(!(offset&1u)) { *out++=(uint8_t)value;offset++; }
            if(offset<end) { *out++=(uint8_t)(value>>8);offset++; }
        }
    } else {
        copy(out,m->source+offset,count);
        if(m->legacy)for(unsigned i=0;i<count;i++)
            if((offset+i)%4u==3u)out[i]=out[i]==255?255:0;
    }
}
bool fn_storage_metadata(const uint8_t *image,uint8_t profile,uint8_t layer,struct rgb_metadata *metadata) {
    if(profile>=FN_RGB_PROFILES||layer<1||layer>FN_RGB_LAYERS)return false;
    *metadata=(struct rgb_metadata){.length=FN_RGB_BYTES,.encoding=1};
    unsigned version=valid_format(image,profile);
    if(version) {
        unsigned stride=version==1?FN_LEGACY_BYTES:FN_RGB_BYTES;
        metadata->source=image+16+(layer-1u)*stride;
        metadata->enabled=(image[16+stride*FN_RGB_LAYERS]&(1u<<(layer-1u)))!=0;
        metadata->revision=u32(image+8);metadata->legacy=version==1;
    }
    return true;
}
bool fn_storage_decode(struct fn_storage *s,uint8_t profile,const uint8_t *image) {
    fn_storage_clear(s,profile);
    unsigned version=valid_format(image,profile);
    if(!version)return false;
    if(version==2)copy(s->data,image+16,FN_STORAGE_BYTES);
    else {
        for(unsigned layer=0;layer<FN_RGB_LAYERS;layer++) {
            struct rgb_metadata metadata={.source=image+16+layer*FN_LEGACY_BYTES,.encoding=1,.legacy=true};
            rgb_storage_read_range(&metadata,0,s->data+layer*FN_RGB_BYTES,FN_RGB_BYTES);
        }
        s->data[FN_STORAGE_COLORS]=image[16+FN_RGB_LAYERS*FN_LEGACY_BYTES];
    }
    s->revision=u32(image+8);return true;
}
bool fn_storage_read_image(const uint8_t *image,uint8_t profile,uint8_t layer,
                          uint8_t *colors,bool *enabled,uint32_t *revision) {
    struct rgb_metadata metadata;
    if(!colors||!enabled||!revision||!fn_storage_metadata(image,profile,layer,&metadata))return false;
    rgb_storage_read_range(&metadata,0,colors,FN_RGB_BYTES);
    *enabled=metadata.enabled;*revision=metadata.revision;return true;
}
bool fn_storage_append(const struct fn_storage *s,fn_storage_program_fn program,const uint8_t *mapped) {
    uintptr_t address=fn_storage_address(s->profile);
    if(!s->loaded||!address||!program||!mapped||(s->data[FN_STORAGE_COLORS]&0xf8u))return false;
    for(unsigned i=FN_STORAGE_COLORS+1;i<FN_STORAGE_BYTES;i++)if(s->data[i])return false;
    _Alignas(4) uint8_t header[FN_STORAGE_HEADER]={ 'F','N','R','2',2,0,0,0,0,0,0,0,0,0,0,0 };
    header[5]=s->profile;header[6]=(uint8_t)FN_STORAGE_BYTES;header[7]=(uint8_t)(FN_STORAGE_BYTES>>8);
    p32(header+8,s->revision);p32(header+12,checksum(header,s->data,FN_STORAGE_BYTES));
    /* These exact lengths are word aligned: the stock API rounds to words. */
    program(address+16,FN_STORAGE_BYTES,s->data);
    if(!same(mapped+16,s->data,FN_STORAGE_BYTES))return false;
    program(address,FN_STORAGE_HEADER,header);
    return same(mapped,header,FN_STORAGE_HEADER)&&valid_format(mapped,s->profile)==2;
}

uintptr_t main_rgb_address(uint8_t profile) {
    return profile<FN_RGB_PROFILES?fn_storage_address(profile)+MAIN_RGB_OFFSET-FN_STORAGE_OFFSET:0;
}
static bool main_rgb_flags_valid(const uint8_t *colors) {
    for(unsigned i=3;i<MAIN_RGB_BYTES;i+=4)if(colors[i]&&colors[i]!=255)return false;
    return true;
}
bool main_rgb_metadata(const uint8_t *image,uint8_t profile,struct rgb_metadata *m) {
    if(!image||!main_rgb_address(profile)||!same(image,(const uint8_t *)"MRG1",4))return false;
    if(image[4]!=1||image[5]!=profile||image[6]!=(uint8_t)MAIN_RGB_BYTES||image[7]!=(uint8_t)(MAIN_RGB_BYTES>>8)||
       u32(image+12)!=checksum(image,image+16,MAIN_RGB_BYTES)||!main_rgb_flags_valid(image+16))return false;
    *m=(struct rgb_metadata){.source=image+16,.revision=u32(image+8),.length=MAIN_RGB_BYTES,.enabled=true};
    return true;
}
bool main_rgb_read(const uint8_t *image,uint8_t profile,uint8_t *colors,uint32_t *revision) {
    struct rgb_metadata metadata;
    if(!colors||!revision||!main_rgb_metadata(image,profile,&metadata))return false;
    rgb_storage_read_range(&metadata,0,colors,MAIN_RGB_BYTES);*revision=metadata.revision;return true;
}
bool main_rgb_append(uint8_t profile,const uint8_t *colors,uint32_t revision,
                     fn_storage_program_fn program,const uint8_t *mapped) {
    uintptr_t address=main_rgb_address(profile);
    if(!address||!colors||!program||!mapped||((uintptr_t)colors&3u)||!main_rgb_flags_valid(colors))return false;
    _Alignas(4) uint8_t header[16]={'M','R','G','1',1,profile,(uint8_t)MAIN_RGB_BYTES,(uint8_t)(MAIN_RGB_BYTES>>8)};
    p32(header+8,revision);p32(header+12,checksum(header,colors,MAIN_RGB_BYTES));
    program(address+16,MAIN_RGB_BYTES,colors);
    if(!same(mapped+16,colors,MAIN_RGB_BYTES))return false;
    program(address,16,header);
    return same(mapped,header,16);
}

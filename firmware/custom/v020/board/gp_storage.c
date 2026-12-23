/* Native 8KB keymap-tail codec; no USB or erase operations. SPDX-License-Identifier: MIT */
#include "gp_storage.h"
#include "fn_storage.h"

_Static_assert(GP_STORAGE_BYTES==240,"Gamepad trailer size");
_Static_assert(GP_STORAGE_OFFSET>=STOCK_KEYMAP_BYTES,"Native keymap overlap");
_Static_assert(GP_STORAGE_OFFSET+GP_STORAGE_BYTES<=STOCK_KEYMAP_ERASE_BYTES,"Native allocation boundary");
_Static_assert(!(GP_STORAGE_HEADER%4u)&&!(GP_WIRE_BYTES%4u),"Native program word alignment");
_Static_assert(GP_USB_STORAGE_OFFSET>=GP_STORAGE_OFFSET+GP_STORAGE_BYTES,"USB preference overlap");
_Static_assert(GP_USB_STORAGE_OFFSET+GP_USB_STORAGE_BYTES<=STOCK_KEYMAP_ERASE_BYTES,"USB preference allocation boundary");

static uint16_t u16(const uint8_t *p) { return (uint16_t)(p[0]|(uint16_t)p[1]<<8); }
static uint32_t u32(const uint8_t *p) { return (uint32_t)p[0]|(uint32_t)p[1]<<8|(uint32_t)p[2]<<16|(uint32_t)p[3]<<24; }
static void p32(uint8_t *p,uint32_t value) { for(unsigned i=0;i<4;i++)p[i]=(uint8_t)(value>>(i*8)); }
static void copy(uint8_t *dst,const uint8_t *src,unsigned length) { while(length--)*dst++=*src++; }
static bool same(const uint8_t *a,const uint8_t *b,unsigned length) { uint8_t different=0;while(length--)different|=*a++^*b++;return different==0; }

uintptr_t gp_storage_address(uint8_t profile) {
    return profile<GP_STORAGE_PROFILES?stock_keymap_address(profile)+GP_STORAGE_OFFSET:0;
}
static uint32_t checksum(const uint8_t *header,const uint8_t *wire) {
    uint32_t crc=UINT32_MAX;
    for(unsigned i=0;i<16u+GP_WIRE_BYTES;i++) {
        crc^=i<16u?header[i]:wire[i-16u];
        for(unsigned bit=0;bit<8;bit++)crc=(crc>>1)^((0u-(crc&1u))&UINT32_C(0xedb88320));
    }
    return ~crc;
}
/* One immutable ceiling for both restore and validation. Sensor
 * calibration is still applied separately at runtime. */
_Static_assert(GP_KEY_COUNT==64 && GP_PHYSICAL_MAX_STROKE_UM==10000,"AGC2 bounds");
#define MAX_PAIR GP_PHYSICAL_MAX_STROKE_UM, GP_PHYSICAL_MAX_STROKE_UM
#define MAX_ROW MAX_PAIR, MAX_PAIR, MAX_PAIR, MAX_PAIR
const uint16_t gp_storage_ceiling[GP_KEY_COUNT]={
    MAX_ROW, MAX_ROW, MAX_ROW, MAX_ROW, MAX_ROW, MAX_ROW, MAX_ROW, MAX_ROW
};
#undef MAX_ROW
#undef MAX_PAIR
static bool wire_valid(const uint8_t *wire,uint32_t revision) {
    struct gp_physical_config mapping;uint8_t transport;
    return wire&&gp_wire_decode(wire,revision,gp_storage_ceiling,&mapping,&transport);
}
static bool record_integrity(const uint8_t *image,uint8_t profile) {
    if(!image||profile>=GP_STORAGE_PROFILES||!same(image,(const uint8_t *)"GPR2",4))return false;
    if(image[4]!=2||image[5]!=profile||(image[6]&~1u)||image[7]||u16(image+8)!=GP_WIRE_BYTES||u16(image+10))return false;
    for(unsigned i=20;i<GP_STORAGE_HEADER;i++)if(image[i])return false;
    return u32(image+16)==checksum(image,image+GP_STORAGE_HEADER);
}
/* Decode directly into the caller's private, unpublished mapping.
 * Reject corruption before changing any output. */
bool gp_storage_restore(const uint8_t *image,uint8_t profile,uint8_t wire[GP_WIRE_BYTES],
                        struct gp_physical_config *mapping,uint8_t *transport) {
    if(!wire || !record_integrity(image,profile) ||
       !gp_wire_decode(image+GP_STORAGE_HEADER,u32(image+12),gp_storage_ceiling,mapping,transport))return false;
    copy(wire,image+GP_STORAGE_HEADER,GP_WIRE_BYTES);
    return true;
}
static bool valid(const uint8_t *image,uint8_t profile) {
    return record_integrity(image,profile)&&wire_valid(image+GP_STORAGE_HEADER,u32(image+12));
}
bool gp_storage_read(const uint8_t *image,uint8_t profile,uint8_t wire[GP_WIRE_BYTES],bool *usb_enabled,uint32_t *revision) {
    if(!wire||!usb_enabled||!revision||!valid(image,profile))return false;
    copy(wire,image+GP_STORAGE_HEADER,GP_WIRE_BYTES);
    *usb_enabled=(image[6]&1u)!=0;*revision=u32(image+12);return true;
}
bool gp_storage_matches(const uint8_t *image,uint8_t profile,const uint8_t wire[GP_WIRE_BYTES]) {
    return record_integrity(image,profile)&&same(image+GP_STORAGE_HEADER,wire,GP_WIRE_BYTES);
}
/* Isolate the aligned program buffers from the semantic decoder's stack. */
static __attribute__((noinline)) bool program_record(uintptr_t address,uint8_t profile,
                                                      const uint8_t wire[GP_WIRE_BYTES],
                                                      bool usb_enabled,uint32_t revision,
                                                      gp_storage_program_fn program,
                                                      const uint8_t *mapped) {
    _Alignas(4) uint8_t header[GP_STORAGE_HEADER]={ 'G','P','R','2',2,0,0,0,GP_WIRE_BYTES&255u,GP_WIRE_BYTES>>8,0,0 };
    _Alignas(4) uint8_t payload[GP_WIRE_BYTES];
    copy(payload,wire,GP_WIRE_BYTES);header[5]=profile;header[6]=usb_enabled?1u:0u;
    p32(header+12,revision);p32(header+16,checksum(header,payload));
    program(address+GP_STORAGE_HEADER,GP_WIRE_BYTES,payload);
    if(!same(mapped+GP_STORAGE_HEADER,payload,GP_WIRE_BYTES))return false;
    program(address,GP_STORAGE_HEADER,header);
    /* Verify both parts again. The header program may have disturbed the
     * mapped payload. Exact equality to the validated record also proves
     * its header fields and CRC without decoding the mapping again. */
    return same(mapped,header,GP_STORAGE_HEADER)&&same(mapped+GP_STORAGE_HEADER,payload,GP_WIRE_BYTES);
}
bool gp_prepare_wire(struct gp_checked_wire *out,const uint8_t *wire,uint32_t revision) {
    if(!out||!wire)return false;
    copy(out->data,wire,GP_WIRE_BYTES);
    out->revision=revision;
    return wire_valid(out->data,revision);
}
bool gp_append_checked(uint8_t profile,const struct gp_checked_wire *checked,bool usb_enabled,
                       gp_storage_program_fn program,const uint8_t *mapped) {
    uintptr_t address=gp_storage_address(profile);
    if(!address||!program||!mapped||!checked)return false;
    return program_record(address,profile,checked->data,usb_enabled,checked->revision,program,mapped);
}
uintptr_t gp_usb_storage_address(uint8_t profile) {
    return profile<GP_STORAGE_PROFILES?stock_keymap_address(profile)+GP_USB_STORAGE_OFFSET:0;
}
bool gp_usb_storage_read(const uint8_t *image,uint8_t profile,bool *enabled,uint32_t *revision) {
    if(!image||!enabled||!revision||profile>=GP_STORAGE_PROFILES||
       !same(image,(const uint8_t *)"GPU1",4)||image[4]!=1||image[5]!=profile||
       image[6]>1||image[7]||u32(image+12)!=gp_crc32(image,12))return false;
    *enabled=image[6]!=0;*revision=u32(image+8);return true;
}
bool gp_usb_storage_append(uint8_t profile,bool enabled,uint32_t revision,
                           gp_storage_program_fn program,const uint8_t *mapped) {
    uintptr_t address=gp_usb_storage_address(profile);
    if(!address||!program||!mapped)return false;
    _Alignas(4) uint8_t record[GP_USB_STORAGE_BYTES]={'G','P','U','1',1,0,0,0};
    record[5]=profile;record[6]=enabled?1u:0u;p32(record+8,revision);p32(record+12,gp_crc32(record,12));
    program(address,GP_USB_STORAGE_BYTES,record);
    return same(mapped,record,GP_USB_STORAGE_BYTES);
}

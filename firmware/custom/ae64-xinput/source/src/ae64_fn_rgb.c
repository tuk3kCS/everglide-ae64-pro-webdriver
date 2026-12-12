/* Separate FNR1 capability and transactional protocol. SPDX-License-Identifier: MIT */
#include "ae64_fn_rgb.h"
#include "ae64_gamepad_protocol.h"
static uint16_t u16(const uint8_t *p) { return (uint16_t)(p[0]|(uint16_t)p[1]<<8); }
static uint32_t u32(const uint8_t *p) { return (uint32_t)p[0]|(uint32_t)p[1]<<8|(uint32_t)p[2]<<16|(uint32_t)p[3]<<24; }
static void put32(uint8_t *p,uint32_t v) { for(unsigned i=0;i<4;i++)p[i]=(uint8_t)(v>>(8*i)); }
static void copy(uint8_t *d,const uint8_t *s,size_t n) { while(n--)*d++=*s++; }
static bool same(const uint8_t *a,const uint8_t *b,unsigned n) { uint8_t x=0;while(n--)x|=*a++^*b++;return x==0; }
static bool selector(const struct fn_rgb_context *c,uint8_t p,uint8_t l) {
    return p<FN_RGB_PROFILES&&l<=FN_RGB_LAYERS&&(l||c->main_per_profile);
}
static unsigned bytes(uint8_t layer) { return layer?FN_RGB_BYTES:MAIN_RGB_BYTES; }
void fn_rgb_init(struct fn_rgb_context *c,rgb_get_metadata_fn metadata,rgb_read_range_fn read_range,fn_rgb_install_fn install,void *user,bool persistent) {
    *c=(struct fn_rgb_context){0};c->metadata=metadata;c->read_range=read_range;c->install=install;c->user=user;c->persistent=persistent;
}
static bool get_metadata(const struct fn_rgb_context *c,uint8_t profile,uint8_t layer,struct rgb_metadata *m) {
    return c->metadata(c->user,profile,layer,m)&&m->length==bytes(layer)&&m->encoding==(layer?1:0);
}
static uint32_t payload_crc(const struct fn_rgb_context *c,const struct rgb_metadata *m) {
    uint32_t crc=UINT32_MAX;
    uint8_t block[24];
    for(unsigned offset=0;offset<m->length;offset+=sizeof(block)) {
        unsigned count=m->length-offset;if(count>sizeof(block))count=sizeof(block);
        c->read_range(m,offset,block,count);
        for(unsigned i=0;i<count;i++) {
            crc^=block[i];
            for(unsigned bit=0;bit<8;bit++)crc=(crc>>1)^((0u-(crc&1u))&UINT32_C(0xedb88320));
        }
    }
    return ~crc;
}
_Static_assert(MAIN_RGB_BYTES==CONFIG_MAX_BYTES && FN_RGB_BYTES<=CONFIG_MAX_BYTES,"RGB transaction capacity");
static uint8_t process(struct fn_rgb_context *c,struct config_workspace *w,uint8_t cmd,const uint8_t *p,unsigned n,uint8_t *out,uint8_t *length,uint32_t now) {
    if(!c->metadata||!c->read_range)return GP_VENDOR_BACKEND;
    struct rgb_metadata m;
    if(cmd==0x30||cmd==0x35) {
        if((cmd==0x30&&n!=2)||(cmd==0x35&&n!=9)||!selector(c,p[0],p[1]))return GP_VENDOR_FORMAT;
        if(cmd==0x30) {
            if(!get_metadata(c,p[0],p[1],&m))return GP_VENDOR_STORAGE;
            put32(out,0x0030000a);out[4]=4;out[5]=3;out[6]=FN_RGB_ROWS;out[7]=FN_RGB_COLS;
            out[8]=(uint8_t)(2u|(c->persistent?1u:0u)|(p[1]?8u:4u));out[9]=m.enabled;out[10]=p[0];out[11]=p[1];
            put32(out+12,m.revision);put32(out+16,payload_crc(c,&m));*length=20;
        } else {
            unsigned offset=u16(p+6),count=p[8];
            if(!count||count>48||offset+count>bytes(p[1]))return GP_VENDOR_FORMAT;
            if(!get_metadata(c,p[0],p[1],&m))return GP_VENDOR_STORAGE;
            if(u32(p+2)!=m.revision)return GP_VENDOR_CONFLICT;
            put32(out,m.revision);out[4]=(uint8_t)offset;out[5]=(uint8_t)(offset>>8);
            c->read_range(&m,offset,out+6,count);*length=(uint8_t)(6+count);
        }
        return GP_VENDOR_OK;
    }
#ifdef AE64_EP2_DIAGNOSTIC
    (void)w; (void)now;
#else
    if(cmd==0x34) {
        if(n!=8)return GP_VENDOR_FORMAT;
        if(w->owner!=CONFIG_NONE&&(w->owner!=CONFIG_RGB||!same(p,c->token,8)))return GP_VENDOR_CONFLICT;
        w->owner=CONFIG_NONE;return GP_VENDOR_OK;
    }
    if(!c->install)return GP_VENDOR_BACKEND;
    if(cmd==0x31) {
        if(n!=20||!selector(c,p[0],p[1])||p[2]>1||(!p[1]&&!p[2])||p[3]!=(p[1]?1:0))return GP_VENDOR_FORMAT;
        uint8_t nonzero=0;for(unsigned i=12;i<20;i++)nonzero|=p[i];if(!nonzero)return GP_VENDOR_FORMAT;
        if(w->owner!=CONFIG_NONE)return GP_VENDOR_CONFLICT;
        if(!get_metadata(c,p[0],p[1],&m))return GP_VENDOR_STORAGE;
        if(u32(p+4)!=m.revision)return GP_VENDOR_CONFLICT;
        c->profile=p[0];c->layer=p[1];c->enabled=p[2]!=0;c->revision=m.revision;c->checksum=u32(p+8);
        copy(c->token,p+12,8);for(unsigned i=0;i<sizeof(w->received);i++)w->received[i]=0;
        w->owner=CONFIG_RGB;w->last_activity=now;return GP_VENDOR_OK;
    }
    if(cmd==0x32) {
        if(n<11||n>54)return GP_VENDOR_FORMAT;
        unsigned offset=u16(p+8),count=n-10;
        if(w->owner!=CONFIG_RGB||!same(p,c->token,8))return GP_VENDOR_CONFLICT;
        if(offset+count>bytes(c->layer))return GP_VENDOR_FORMAT;
        for(unsigned i=0;i<count;i++) {
            unsigned x=offset+i;
            /* Conflicting retransmits fail; exact duplicate chunks are safe. */
            if((w->received[x/8]&(1u<<(x%8)))&&w->data[x]!=p[10+i])return GP_VENDOR_CONFLICT;
        }
        copy(w->data+offset,p+10,count);
        for(unsigned i=offset;i<offset+count;i++)w->received[i/8]|=(uint8_t)(1u<<(i%8));
        w->last_activity=now;return GP_VENDOR_OK;
    }
    if(cmd==0x33) {
        if(n!=8)return GP_VENDOR_FORMAT;
        if(w->owner!=CONFIG_RGB||!same(p,c->token,8))return GP_VENDOR_CONFLICT;
        const unsigned length_bytes=bytes(c->layer);
        for(unsigned i=0;i<length_bytes;i++)if(!(w->received[i/8]&(1u<<(i%8))))return GP_VENDOR_INCOMPLETE;
        if(gp_crc32(w->data,length_bytes)!=c->checksum)return GP_VENDOR_CRC;
        if(!get_metadata(c,c->profile,c->layer,&m))return GP_VENDOR_STORAGE;
        if(m.revision!=c->revision)return GP_VENDOR_CONFLICT;
        if(!c->install(c->user,c->profile,c->layer,w->data,c->enabled,c->revision))return GP_VENDOR_STORAGE;
        w->owner=CONFIG_NONE;
        if(!get_metadata(c,c->profile,c->layer,&m))return GP_VENDOR_STORAGE;
        put32(out,m.revision);*length=4;return GP_VENDOR_OK;
    }
#endif
    return GP_VENDOR_UNSUPPORTED;
}
bool fn_rgb_handle(struct fn_rgb_context *c,struct config_workspace *w,const uint8_t request[64],uint8_t reply[64],uint32_t now) {
    if(request[0]!=0x10||request[1]<0x30||request[1]>0x35)return false;
    config_expire(w,now);
    for(unsigned i=0;i<64;i++)reply[i]=0;
    copy(reply,request,4);reply[2]=1;copy(reply+4,(const uint8_t *)"FNR1",4);
    if(request[2]!=1||!same(request+4,(const uint8_t *)"FNR1",4)||request[8]||request[9]>54)reply[8]=GP_VENDOR_FORMAT;
    else reply[8]=process(c,w,request[1],request+10,request[9],reply+10,reply+9,now);
    return true;
}

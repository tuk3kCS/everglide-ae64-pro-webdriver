/* Synthetic board/USB integration tests. No hardware access. SPDX-License-Identifier: MIT */
#include "board_port.h"
#include "default_profile.h"
#include "example_profile.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static unsigned checks;
#define CHECK(x) do { checks++;if(!(x)){fprintf(stderr,"FAIL %s:%d: %s\n",__FILE__,__LINE__,#x);exit(1);} }while(0)
static uint8_t ram[0x100000],last_packet[20],last_reply[64];
static uint32_t usb_registers[0x400/4];
static uint32_t now;
static unsigned scan_count,schedule_count,dispatch_count,ep0_count,writes,reads,events;
static const struct stock_endpoint *ep_in,*ep_out;
static void (*event_callback)(uint8_t,uint8_t);
static bool fail_write;
static const uint8_t *owned;
static _Alignas(4) uint8_t profile_flash[4][0x2000],shared_rgb_flash[0x1000];
static uint8_t inventory_page[4096];
static uintptr_t inventory_address;
static unsigned inventory_reads;
static unsigned fn_renders,fn_saves;
static bool fail_flash;
static void (*scan_model)(void);
static void (*schedule_model)(void);
static void (*process_model)(void);
static void (*press_model)(uint32_t,uint32_t);
static void (*release_model)(uint32_t,uint32_t);
static void (*advanced_model)(uintptr_t,uintptr_t,uint32_t);
static void (*evaluation_model)(void);
void board_test_evaluation_hook(void) { if(evaluation_model)evaluation_model(); }
void *test_stock_ram(uintptr_t a) {
    if(a>=0xf300c000u && a<0xf300c400u)return (uint8_t *)usb_registers+(a-0xf300c000u);
    if(inventory_address && a>=0x80000000u&&a<0x80100000u) {
        CHECK(a%sizeof(inventory_page)==0);inventory_address=a;inventory_reads++;
        return inventory_page;
    }
    if(a>=0x800a2000u&&a<0x800a3000u)return shared_rgb_flash+(a-0x800a2000u);
    if(a>=0x800b2000u&&a<0x800c0000u) {
        unsigned profile=(unsigned)(a-0x800b2000u)/0x4000u,offset=(unsigned)(a-0x800b2000u)%0x4000u;
        CHECK(profile<4&&offset<0x2000u);return profile_flash[profile]+offset;
    }
    CHECK(a<sizeof(ram));return ram+a;
}
void stock_fn_render(void) {
    fn_renders++;for(unsigned i=0;i<360;i++)ram[0x8d084+i]=0x5a;
}
void stock_fn_load_original(void) {}
void stock_rgb_save_original(void) {
    const uint32_t magic[2]={0x20250508u,0x20260929u};
    memcpy(shared_rgb_flash,magic,sizeof(magic));
    memcpy(shared_rgb_flash+0x200,ram+0x8cf1c,360);
    memcpy(shared_rgb_flash+0x400,ram+0x8cb1c,38*4);
}
void stock_fn_save_original(void) {
    CHECK(ram[0x82ba8]<4);memset(profile_flash[ram[0x82ba8]],0xff,0x2000);fn_saves++;
    /* Native records occupy the exact prefix; the trailer must not change it. */
    memset(profile_flash[ram[0x82ba8]],0x69,0x16ac);
}
void stock_flash_program(uintptr_t address,uint32_t length,const uint8_t *data) {
    CHECK(!(address&3)&&!(length&3)&&!((uintptr_t)data&3));
    if(fail_flash)return;
    uint8_t *destination=test_stock_ram(address);for(unsigned i=0;i<length;i++)destination[i]&=data[i];
}
void stock_scan(void) { scan_count++;if(scan_model)scan_model(); }
void stock_schedule(void) { schedule_count++;if(schedule_model)schedule_model(); }
void stock_key_process(void) { if(process_model)process_model(); }
void stock_keyboard_press_original(uint32_t usage,uint32_t owner) { if(press_model)press_model(usage,owner); }
void stock_keyboard_release_original(uint32_t usage,uint32_t owner) { if(release_model)release_model(usage,owner); }
void stock_advanced_key_original(uintptr_t address,uintptr_t settings,uint32_t owner) { if(advanced_model)advanced_model(address,settings,owner); }
void stock_dispatch_original(void) { dispatch_count++; }
void stock_device_info(void) {
    uint8_t *reply=ram+0x8111c;
    memset(reply,0x68,45);
    reply[0]=1;reply[1]=2;reply[4]=0;reply[5]=0x30;reply[6]=0;reply[7]=10;
    reply[8]=0;reply[9]=1;reply[10]=0;reply[11]=0;reply[16]=0;
}
bool stock_ep0_original(uint8_t bus,const struct ae64_usb_setup *s,uint8_t **d,uint32_t *n) {
    (void)bus;(void)s;(void)d;(void)n;ep0_count++;return false;
}
void stock_add_interface(uint8_t b,struct stock_interface *i) { CHECK(b==0);i->number=3; }
void stock_add_endpoint(uint8_t b,const struct stock_endpoint *e) {
    CHECK(b==0);if(e->address==0x85)ep_in=e;else { CHECK(e->address==5);ep_out=e; }
}
int stock_usb_initialize(uint8_t b,uintptr_t base,void (*cb)(uint8_t,uint8_t)) {
    CHECK(b==0 && base==0xf300c000);event_callback=cb;return 0;
}
void stock_usb_event(uint8_t b,uint8_t e) { CHECK(b==0);if(e==1)ram[0x80584]=1;else if(e==7||e==6)ram[0x80584]=3;events++; }
int stock_write(uint8_t bus,uint8_t ep,const uint8_t *bytes,uint32_t n) {
    CHECK(bus==0 && ep==0x85 && n==20);if(fail_write)return -2;
    CHECK(owned==NULL);owned=bytes;memcpy(last_packet,bytes,20);writes++;return 0;
}
int stock_read(uint8_t bus,uint8_t ep,uint8_t *bytes,uint32_t n) {
    CHECK(bus==0 && ep==5 && bytes && n==32);reads++;return 0;
}
int stock_vendor_reply(const uint8_t *bytes) { memcpy(last_reply,bytes,64);return 1; }
uint32_t stock_tick(void) { return now; }
static void complete(void) { CHECK(ep_in!=NULL);owned=NULL;ep_in->callback(0,0x85,20); }
static void p16(unsigned address,unsigned v) { ram[address]=(uint8_t)v;ram[address+1]=(uint8_t)(v>>8); }
/* Independent literal physical positions from factory layout payload 0x1A734.
 * Do not derive this fixture from the board's packed row-count assumption. */
static const uint8_t fixture_positions[64][2]={
    {1,0},{1,1},{1,2},{1,3},{1,4},{1,5},{1,6},{1,7},{1,8},{1,9},{1,10},{1,11},{1,12},{1,13},
    {2,0},{2,1},{2,2},{2,3},{2,4},{2,5},{2,6},{2,7},{2,8},{2,9},{2,10},{2,11},{2,12},{2,13},
    {3,0},{3,1},{3,2},{3,3},{3,4},{3,5},{3,6},{3,7},{3,8},{3,9},{3,10},{3,11},{3,13},
    {4,0},{4,2},{4,3},{4,4},{4,5},{4,6},{4,7},{4,8},{4,9},{4,10},{4,11},{4,12},{4,13},{4,14},
    {5,0},{5,1},{5,2},{5,6},{5,9},{5,10},{5,12},{5,13},{5,14}
};
static unsigned rec(unsigned key) {
    CHECK(key<64);return 0x82bb8+fixture_positions[key][0]*0x5e8+fixture_positions[key][1]*0x48;
}
static unsigned perf(unsigned key) {
    CHECK(key<64);return 0x865cc+fixture_positions[key][0]*0xd2+fixture_positions[key][1]*10;
}
static void key(unsigned k,unsigned travel,bool down) {
    p16(rec(k)+0x1a,travel);ram[rec(k)+8]=down?1:0;ram[rec(k)+9]=down?1:0;
}
static void fixture(void) {
    CHECK(rec(40)==0x82bb8+3*0x5e8+13*0x48); /* Enter follows a hole. */
    CHECK(rec(42)==0x82bb8+4*0x5e8+2*0x48);  /* Z follows wide Shift. */
    CHECK(rec(58)==0x82bb8+5*0x5e8+6*0x48);  /* Space is sensor col6. */
    CHECK(rec(60)==0x82bb8+5*0x5e8+10*0x48); /* Physical Fn. */
    CHECK(rec(63)==0x82bb8+5*0x5e8+14*0x48); /* Right arrow. */
    CHECK(perf(60)==0x865cc+5*0xd2+10*10);
    scan_model=NULL;
    schedule_model=NULL;
    process_model=NULL;press_model=NULL;release_model=NULL;advanced_model=NULL;evaluation_model=NULL;
    memset(ram,0,sizeof(ram));owned=NULL;now=0;
    memset(usb_registers,0,sizeof(usb_registers));usb_registers[0x140/4]=1;usb_registers[0x148/4]=0x157;
    const uint8_t configuration[91]={
      9,2,91,0,3,1,0,0xa0,100,9,4,0,0,1,3,1,1,0,
      9,0x21,0x10,1,0,1,0x22,62,0,7,5,0x81,3,8,0,1,
      9,4,1,0,1,3,0,0,0,9,0x21,0x10,1,0,1,0x22,157,0,7,5,0x82,3,64,0,1,
      9,4,2,0,2,3,0,0,0,9,0x21,0x10,1,0,1,0x22,34,0,7,5,0x83,3,64,0,1,7,5,4,3,64,0,1
    };
    memcpy(ram+0x80318,configuration,91);
    ram[0x80584]=3;
    for(unsigned k=0;k<64;k++){p16(rec(k),1);p16(perf(k)+2,4000);ram[perf(k)+8]=1;}
    CHECK(board_usb_initialize(0,0xf300c000,stock_usb_event)==0);
    CHECK(ep_in && ep_out && event_callback);
    CHECK(board_test_install(example_profile));
}
static void descriptors(void) {
    const uint8_t *c=board_configuration(1);CHECK(c[1]==2 && c[2]==131 && c[3]==0 && c[4]==4);
    unsigned interfaces=0,endpoints=0,p=0;bool seen[256]={false};
    while(p<131) {
        CHECK(c[p]>=2 && p+c[p]<=131);
        if(c[p+1]==4)interfaces++;
        if(c[p+1]==5){CHECK(!seen[c[p+2]]);seen[c[p+2]]=true;endpoints++;}
        p+=c[p];
    }
    CHECK(p==131 && interfaces==4 && endpoints==6);
    CHECK(c[91+5]==0xff && c[91+6]==0x5d && c[91+7]==1 && seen[0x85] && seen[5]);
    CHECK(board_other_speed(2)[1]==7);
    ram[0x80318+33]=4;CHECK(board_configuration(1)[33]==4);
    struct ae64_usb_setup s={0x80,6,0x03ee,0,255};uint8_t *d=NULL;uint32_t n=0;
    CHECK(board_ep0_hook(0,&s,&d,&n) && n==18 && d[2]=='M' && d[16]==0x20);
    s.length=4;CHECK(board_ep0_hook(0,&s,&d,&n) && n==4);
    s=(struct ae64_usb_setup){0xc0,0x20,0,4,255};
    CHECK(board_ep0_hook(0,&s,&d,&n) && n==40 && d[16]==3 && memcmp(d+18,"XUSB10",6)==0);
    s.value=0xffff;s.index=5;CHECK(!board_ep0_hook(0,&s,&d,&n));
    unsigned old=ep0_count;s=(struct ae64_usb_setup){0x80,6,0x0100,0,18};
    CHECK(!board_ep0_hook(0,&s,&d,&n) && ep0_count==old+1);
}
static void analog(void) {
    event_callback(0,7);CHECK(reads>0);
    board_scan_hook();board_scan_hook();
    key(15,3500,true);key(17,2000,true);key(29,3500,true);
    board_scan_hook();const struct gp_report *r=board_test_report();
    CHECK(r->lt==255 && r->rt==127 && r->lx==-32768 && r->ly==0);
    CHECK(ram[rec(15)+9]==1 && ram[rec(17)+9]==1 && ram[rec(29)+9]==1);
    CHECK((ram[0x8d2d0]&1)==0);
    now=1;board_schedule_hook();CHECK(last_packet[1]==20 && last_packet[4]==255 && last_packet[5]==127);
    uint8_t saved[20];memcpy(saved,owned,20);unsigned count=writes;
    key(15,500,false);board_scan_hook();now=2;board_schedule_hook();
    CHECK(writes==count && memcmp(owned,saved,20)==0);complete();board_schedule_hook();CHECK(writes==count+1);complete();
    uint8_t wire[208];memcpy(wire,example_profile,208);
    // Q trigger full output at 3mm, zero at 1mm.
    wire[18]=0xe8;wire[19]=3;wire[20]=0xb8;wire[21]=0xb;
    CHECK(board_test_install(wire));for(unsigned k=0;k<64;k++)key(k,0,false);
    board_scan_hook();board_scan_hook();
    key(15,1000,true);board_scan_hook();CHECK(board_test_report()->lt==0);
    key(15,2000,true);board_scan_hook();CHECK(board_test_report()->lt==127);
    key(15,3000,true);board_scan_hook();CHECK(board_test_report()->lt==255);
    // Invalid calibration and watchdog both release output and require rearming.
    ram[perf(15)+8]=0;board_scan_hook();CHECK(board_test_report()->lt==0);
    ram[perf(15)+8]=1;board_scan_hook();CHECK(board_test_report()->lt==0);
    key(15,0,false);board_scan_hook();board_scan_hook();key(15,3000,true);board_scan_hook();CHECK(board_test_report()->lt==255);
    now+=51;board_schedule_hook();CHECK(board_test_report()->lt==0);complete();
    CHECK(scan_count>0 && schedule_count>0);
}
static void digital(void) {
    uint8_t wire[208];memcpy(wire,example_profile,208);
    for(unsigned slot=0;slot<GP_WIRE_ANALOG_COUNT;slot++)wire[16+slot*8]=255;
    wire[GP_WIRE_DIGITAL_OFFSET]=0; // Esc -> controller A.
    CHECK(board_test_install(wire));for(unsigned k=0;k<64;k++)key(k,0,false);
    board_scan_hook();board_scan_hook();
    key(0,100,true);board_scan_hook();CHECK(board_test_report()->buttons==1 && ram[rec(0)+9]==1);
    // Travel alone does not act as a separate digital actuation threshold.
    key(0,3500,false);board_scan_hook();CHECK(board_test_report()->buttons==0);
    wire[5]=2;CHECK(board_test_install(wire));key(0,0,false);board_scan_hook();board_scan_hook();
    key(0,100,true);board_scan_hook();CHECK(board_test_report()->buttons==1 && ram[rec(0)+9]==1);
    wire[5]=0;CHECK(board_test_install(wire));board_scan_hook();CHECK(board_test_report()->buttons==0);
    now++;fail_write=true;board_schedule_hook();fail_write=false;board_schedule_hook();complete();
    event_callback(0,5);unsigned count=writes;now++;board_schedule_hook();CHECK(writes==count);
    event_callback(0,6);board_schedule_hook();CHECK(writes==count+1);complete();
    event_callback(0,1);now++;board_schedule_hook();CHECK(writes==count+1);
}
static void protocol(void) {
    uint8_t *req=ram+0x80b00+0x65c;memset(req,0,64);req[0]=0x10;req[1]=0x20;req[2]=1;req[3]=42;memcpy(req+4,"AGP1",4);
    board_dispatch_hook();CHECK(last_reply[0]==0x10 && last_reply[1]==0x20 && last_reply[3]==42 && last_reply[8]==0);
    CHECK(last_reply[10]==0x0a && last_reply[14]==(GP_CAP_XINPUT|GP_CAP_USB_SWITCH|GP_CAP_USB_PERSISTENT|GP_CAP_PERSISTENT|GP_CAP_CURVE_POINTS|GP_CAP_DIAGNOSTICS|GP_CAP_REPORT_TUNING));
    unsigned old=dispatch_count;req[0]=1;board_dispatch_hook();CHECK(dispatch_count==old+1);
    uint8_t original[64],*reply=ram+0x8111c;
    memset(reply,0,64);stock_device_info();memcpy(original,reply,64);
    board_device_info();
    const uint8_t marker[]={'A','E','6','4',1,0,12,0,5};
    CHECK(memcmp(reply,original,48)==0);
    CHECK(memcmp(reply+48,marker,sizeof(marker))==0);
    CHECK(memcmp(reply+57,original+57,7)==0);
}
static uint32_t inventory_word(unsigned offset) {
    const uint8_t *p=last_reply+offset;
    return (uint32_t)p[0]|(uint32_t)p[1]<<8|(uint32_t)p[2]<<16|(uint32_t)p[3]<<24;
}
static void inventory(void) {
    uint8_t *q=ram+0x8115c;
    inventory_address=0x80020000u;
    memset(q,0,64);q[0]=0x10;q[1]=0x2a;q[2]=1;q[3]=56;memcpy(q+4,"FLS1",4);
    board_dispatch_hook();
    CHECK(memcmp(last_reply,q,8)==0&&last_reply[8]==0&&last_reply[9]==16&&inventory_reads==0);
    CHECK(inventory_word(10)==0x80020000u&&inventory_word(14)==4096&&inventory_word(18)==64);
    CHECK(inventory_word(22)==0x80043400u);
    memset(inventory_page,0xff,sizeof(inventory_page));
    q[9]=1;q[10]=0;board_dispatch_hook();
    CHECK(last_reply[8]==0&&last_reply[9]==13&&last_reply[10]==0&&inventory_address==0x80020000u);
    CHECK(inventory_word(11)==0xf154670au&&inventory_word(15)==0&&inventory_word(19)==0);
    q[10]=0x23;inventory_page[0x3ff]=0;inventory_page[0x400]=0;board_dispatch_hook();
    CHECK(last_reply[8]==0&&last_reply[10]==0x23&&inventory_address==0x80043000u);
    CHECK(inventory_word(11)==gp_crc32(inventory_page,sizeof(inventory_page)));
    CHECK(inventory_word(15)==2&&inventory_word(19)==1);
    q[10]=63;board_dispatch_hook();
    CHECK(last_reply[8]==0&&inventory_address==0x8005f000u&&inventory_word(19)==2);
    q[10]=64;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&last_reply[9]==0&&inventory_reads==3);
    q[9]=2;q[10]=0;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&inventory_reads==3);
    q[9]=1;q[2]=6;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&inventory_reads==3);
    q[2]=2;q[9]=0;board_dispatch_hook();
    CHECK(last_reply[8]==0&&last_reply[9]==16&&inventory_word(18)==224&&inventory_reads==3);
    const unsigned indices[]={64,127,128,132,143,144,159,160,223};
    for(unsigned i=0;i<sizeof(indices)/sizeof(indices[0]);i++) {
        q[9]=1;q[10]=(uint8_t)indices[i];board_dispatch_hook();
        CHECK(last_reply[8]==0&&last_reply[9]==13&&last_reply[10]==indices[i]);
        CHECK(inventory_address==0x80020000u+4096u*indices[i]);
        CHECK(inventory_word(15)==2&&inventory_word(19)==0);
    }
    q[10]=224;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&inventory_reads==12);
    q[10]=255;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&inventory_reads==12);

    q[10]=223;q[9]=2;q[11]=0;
    board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&inventory_reads==12);
    q[2]=3;q[9]=0;
    board_dispatch_hook();CHECK(last_reply[8]==0&&last_reply[9]==16&&inventory_word(18)==224);
    for(unsigned i=0;i<sizeof(inventory_page);i++)inventory_page[i]=(uint8_t)(i^(i>>8));
    q[9]=1;
    board_dispatch_hook();CHECK(last_reply[8]==0&&inventory_word(11)==gp_crc32(inventory_page,sizeof(inventory_page)));
    q[9]=2;
    for(unsigned block=0;block<79;block++) {
        unsigned length=block==78?40:52;
        q[11]=(uint8_t)block;
        board_dispatch_hook();
        CHECK(last_reply[8]==0&&last_reply[9]==2+length&&last_reply[10]==223&&last_reply[11]==block);
        CHECK(inventory_address==0x800ff000u&&memcmp(last_reply+12,inventory_page+block*52,length)==0);
    }
    CHECK(inventory_reads==92);
    q[11]=79;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&last_reply[9]==0&&inventory_reads==92);
    q[11]=255;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&inventory_reads==92);
    q[11]=0;q[10]=224;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&inventory_reads==92);
    q[10]=255;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&inventory_reads==92);
    q[10]=0;board_dispatch_hook();CHECK(last_reply[8]==0&&inventory_address==0x80020000u);

    q[2]=4;q[9]=0;
    board_dispatch_hook();
    CHECK(last_reply[8]==0&&last_reply[9]==16&&inventory_word(10)==0x80000000u);
    CHECK(inventory_word(14)==4096&&inventory_word(18)==32&&inventory_word(22)==0&&inventory_reads==93);
    memset(inventory_page,0xff,sizeof(inventory_page));
    q[9]=1;
    for(unsigned index=0;index<32;index++) {
        q[10]=(uint8_t)index;board_dispatch_hook();
        CHECK(last_reply[8]==0&&last_reply[9]==14&&last_reply[10]==index);
        CHECK(inventory_address==0x80000000u+index*4096u&&last_reply[23]==0);
        CHECK(inventory_word(11)==0xf154670au&&inventory_word(15)==0&&inventory_word(19)==0);
    }
    q[10]=32;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&last_reply[9]==0&&inventory_reads==125);
    q[10]=0;q[9]=2;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&last_reply[9]==0&&inventory_reads==125);
    q[9]=1;
    const uint8_t option[]={2,0,0xf9,0xfc};
    memcpy(inventory_page+0x400,option,sizeof(option));
    board_dispatch_hook();CHECK(last_reply[23]==1&&inventory_word(15)==4);
    q[10]=1;
    inventory_page[0]=0xbf;inventory_page[2]=144;inventory_page[3]=0;inventory_page[11]=1;
    board_dispatch_hook();CHECK(last_reply[23]==2);
    inventory_page[11]=3;
    board_dispatch_hook();CHECK(last_reply[23]==0);
    const uint8_t header[]={0xa5,0x5a,0xaf,0xbe,0x0a,0x00,0x30,0x00,0x00,0x10,0x00,0x00};
    memcpy(inventory_page,header,sizeof(header));
    q[10]=31;board_dispatch_hook();CHECK(last_reply[23]==4);

    q[2]=5;q[9]=0;
    board_dispatch_hook();
    CHECK(last_reply[8]==0&&last_reply[9]==16&&inventory_word(10)==0x80000000u&&inventory_word(18)==32);
    for(unsigned i=0;i<sizeof(inventory_page);i++)inventory_page[i]=(uint8_t)(i^(i>>8));
    q[9]=1;
    board_dispatch_hook();CHECK(last_reply[8]==0&&last_reply[9]==14&&inventory_word(11)==gp_crc32(inventory_page,sizeof(inventory_page)));
    q[9]=2;q[10]=0;q[11]=0;
    board_dispatch_hook();
    CHECK(last_reply[8]==0&&last_reply[9]==54&&inventory_address==0x80000000u);
    CHECK(last_reply[10]==0&&last_reply[11]==0&&memcmp(last_reply+12,inventory_page,52)==0);
    q[10]=31;q[11]=78;
    board_dispatch_hook();
    CHECK(last_reply[8]==0&&last_reply[9]==42&&inventory_address==0x8001f000u);
    CHECK(last_reply[10]==31&&last_reply[11]==78&&memcmp(last_reply+12,inventory_page+4056,40)==0);
    unsigned reads_before=inventory_reads;
    q[10]=32;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&inventory_reads==reads_before);
    q[10]=255;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&inventory_reads==reads_before);
    q[10]=31;q[11]=79;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&inventory_reads==reads_before);
    q[11]=0;q[9]=3;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT&&inventory_reads==reads_before);
    inventory_address=0;
}
int main(void) {
    fixture();descriptors();analog();digital();protocol();inventory();
    printf("PASS: synthetic board integration, %u checks; no hardware exercised.\n",checks);return 0;
}

/* Synthetic board/USB integration tests. No hardware access. SPDX-License-Identifier: MIT */
#include "board_port.h"
#include "stock_runtime_abi.h"
#ifdef AE64_POWER_ON_SAFE_MODE
#include "gp_storage.h"
#include "power_on_safe_mode.h"
#include "power_on_keymap.h"
#include "power_on_sensor.h"
#endif
#ifdef AE64_NATIVE_USB
#include "native_usb_transport.h"
#endif
#include "default_profile.h"
#include "example_profile.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static unsigned checks;
#define CHECK(x) do { checks++;if(!(x)){fprintf(stderr,"FAIL %s:%d: %s\n",__FILE__,__LINE__,#x);exit(1);} }while(0)
static _Alignas(32) uint8_t ram[0x100000];
static uint8_t last_packet[20],last_reply[64];
static uint32_t usb_registers[0x400/4];
static uint32_t now;
static unsigned scan_count,schedule_count,dispatch_count,ep0_count,writes,reads,events;
static const struct stock_endpoint *ep_in,*ep_out;
static void (*event_callback)(uint8_t,uint8_t);
static bool fail_write;
static int keyboard_write_status;
static const uint8_t *owned;
static _Alignas(4) uint8_t profile_flash[4][0x2000],shared_rgb_flash[0x1000];
static unsigned fn_renders,fn_saves;
static bool fail_flash;
static bool flash_cut_simulation;
static unsigned flash_program_budget;
static unsigned fail_trailer_at,flash_program_attempts;
static void (*scan_model)(void);
static void (*schedule_model)(void);
static void (*compose_model)(void);
static unsigned keyboard_completion_calls;
static uint8_t keyboard_completion_bus,keyboard_completion_endpoint;
static uint32_t keyboard_completion_length;
static void (*process_model)(void);
static void (*press_model)(uint32_t,uint32_t);
static void (*release_model)(uint32_t,uint32_t);
static void (*advanced_model)(uintptr_t,uintptr_t,uint32_t);
static void (*evaluation_model)(void);
void board_test_evaluation_hook(void) { if(evaluation_model)evaluation_model(); }
void *test_stock_ram(uintptr_t a) {
    if(a>=0xf300c000u && a<0xf300c400u)return (uint8_t *)usb_registers+(a-0xf300c000u);
    if(a>=0x800a2000u&&a<0x800a3000u)return shared_rgb_flash+(a-0x800a2000u);
    if(a>=0x800b2000u&&a<0x800c0000u) {
        unsigned profile=(unsigned)(a-0x800b2000u)/0x4000u,offset=(unsigned)(a-0x800b2000u)%0x4000u;
        CHECK(profile<4&&offset<0x2000u);return profile_flash[profile]+offset;
    }
    CHECK(a<sizeof(ram));return ram+a;
}
#ifdef AE64_NATIVE_USB
void board_native_usb_model_reset(void);
enum { KB_CONTROLLER=0x8d800, KB_QUEUE_HEAD_LIST=0x8e000, KB_LIST_REGISTER=0x158,
       KB_PORT_REGISTER=0x184, KB_ENDPOINT_REGISTER=0x1c4, KB_ENDPOINT_TABLE=0x876dc };
static const uint32_t managed_ring[]={0x8d224u,0x8d21cu,0x8d214u,0x8d20cu,0x8d204u};
static const uint32_t managed_backing[]={0x80920u,0x80898u,0x8088cu,0x80880u,0x80858u};
static const uint8_t managed_capacity[]={16,8,4,4,8},managed_width[]={8,17,3,3,5};
static struct {
    unsigned length;
    uint8_t bytes[17];
    bool owned;
} managed_dma[2];
static unsigned managed_primes[2],managed_flushes[2];
static void (*managed_receive)(unsigned,const uint8_t *,unsigned);
#ifdef AE64_DUAL_USB
static bool safe_test_protocol_ep0;
#endif

static uint32_t managed_ram_word(uint32_t a) { uint32_t v;memcpy(&v,ram+a,4);return v; }
static void managed_ram_store(uint32_t a,uint32_t v) { memcpy(ram+a,&v,4); }
static uint32_t managed_bit(unsigned ep) { return 1u<<(17u+ep); }
static uint32_t managed_td(unsigned ep) { return 0x8eb00u+0x200u*ep; }
static uint32_t managed_qh(unsigned ep) { return 0x8e0c0u+0x80u*ep; }
static uint32_t managed_buffer(unsigned ep) { return 0x8b800u+32u*ep; }

uint32_t board_native_usb_model_read(uint32_t offset) {
    CHECK(!(offset&3) && offset<sizeof(usb_registers));
    return usb_registers[offset/4u];
}
void board_native_usb_model_staged(unsigned ep) { CHECK(!managed_dma[ep].owned); }
void board_native_usb_model_write(uint32_t offset,uint32_t value) {
    if(offset==USB_COMPLETE) {
        CHECK(!(value&~(managed_bit(0)|managed_bit(1))));
        usb_registers[offset/4u]&=~value;
        return;
    }
    CHECK(value==managed_bit(0)||value==managed_bit(1));
    const unsigned ep=value==managed_bit(1);
    if(offset==USB_FLUSH) {
        CHECK(!(usb_registers[USB_PRIME/4u]&value));
        managed_flushes[ep]++;
        usb_registers[offset/4u]|=value;
        return;
    }
    CHECK(offset==USB_PRIME&&!managed_dma[ep].owned);
    CHECK(!((usb_registers[USB_PRIME/4u]|usb_registers[USB_FLUSH/4u]|
             usb_registers[USB_ENDPOINT_STATUS/4u]|usb_registers[USB_COMPLETE/4u])&value));
    const uint32_t td=managed_td(ep),qh=managed_qh(ep),buffer=managed_buffer(ep);
    unsigned length=managed_ram_word(td+28u);
    CHECK((ep==0&&length==8u)||(ep==1&&(length==17u||length==3u||length==5u)));
    CHECK(managed_ram_word(qh+8u)==td&&managed_ram_word(td+8u)==buffer);
    CHECK(managed_ram_word(td+4u)==(((uint32_t)length<<16)|0x8080u));
    managed_dma[ep].length=length;managed_dma[ep].owned=true;
    memcpy(managed_dma[ep].bytes,ram+buffer,length);
    managed_ram_store(qh+4u,td);
    usb_registers[USB_ENDPOINT_STATUS/4u]|=value;
    managed_primes[ep]++;
}
static void complete_managed(unsigned ep,uint32_t token) {
    const uint32_t bit=managed_bit(ep);
    CHECK(managed_dma[ep].owned);
    CHECK(!memcmp(managed_dma[ep].bytes,ram+managed_buffer(ep),managed_dma[ep].length));
    managed_dma[ep].owned=false;
    managed_ram_store(managed_td(ep)+4u,token);
    managed_ram_store(managed_qh(ep)+4u,0);
    usb_registers[USB_ENDPOINT_STATUS/4u]&=~bit;
    usb_registers[USB_COMPLETE/4u]|=bit;
    CHECK(!(board_native_usb_completion_capture(KB_CONTROLLER)&bit));
    CHECK(!(usb_registers[USB_COMPLETE/4u]&bit));
    if(token==0x8000u&&managed_receive)managed_receive(ep,managed_dma[ep].bytes,managed_dma[ep].length);
}

static void setup_managed_controller(uintptr_t base) {
    for(unsigned i=0;i<5u;i++) {
        managed_ram_store(managed_ring[i],(uint32_t)managed_capacity[i]<<16|(uint32_t)managed_width[i]<<24);
        managed_ram_store(managed_ring[i]+4u,managed_backing[i]);
    }
    managed_ram_store(KB_CONTROLLER,(uint32_t)base);
    managed_ram_store(KB_CONTROLLER+4u,KB_QUEUE_HEAD_LIST);
    usb_registers[KB_LIST_REGISTER/4u]=KB_QUEUE_HEAD_LIST;
    usb_registers[KB_PORT_REGISTER/4u]=1;
    managed_ram_store(STOCK_FLAGS,managed_ram_word(STOCK_FLAGS)|STOCK_FLAG_KEYBOARD_READY);
    managed_ram_store(0x8d2c4u,1u);
    for(unsigned ep=0;ep<2u;ep++) {
        ram[KB_ENDPOINT_TABLE+32u+ep*20u]=1;
        ram[KEYBOARD_ENDPOINT_READY+ep]=1;
        usb_registers[(KB_ENDPOINT_REGISTER+4u*ep)/4u]=1u<<23;
    }
}
#endif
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
    flash_program_attempts++;
    if(fail_flash||flash_program_attempts==fail_trailer_at)return;
    if(flash_cut_simulation) {
        if(length>flash_program_budget)length=flash_program_budget;
        flash_program_budget-=length;
    }
    uint8_t *destination=test_stock_ram(address);
    for(unsigned i=0;i<length;i++)destination[i]&=data[i];
}
#ifdef AE64_ADC_OBSERVATION
volatile uint32_t adc_helper_invocations,adc_filter_publications,adc_scanner_traversals;
#endif
#ifdef AE64_PROFILE_CYCLE
#ifndef AE64_TEST_NATIVE_PROFILE
void stock_profile_one(const uint8_t *press) { (void)press; }
void stock_profile_two(const uint8_t *press) { (void)press; }
void stock_profile_three(const uint8_t *press) { (void)press; }
void stock_profile_four(const uint8_t *press) { (void)press; }
void stock_profile_deferred(void) {}
#endif
#endif
#ifdef AE64_INPUT_CONCURRENCY
void stock_link_reports(void) {}
#endif
#ifndef AE64_CUSTOM_MINOR
#define AE64_CUSTOM_MINOR 16
#endif
#ifndef AE64_CUSTOM_PATCH
#define AE64_CUSTOM_PATCH 0
#endif
#ifndef AE64_V016_VARIANT
#define AE64_V016_VARIANT 0
#endif
void stock_scan(void) { scan_count++;if(scan_model)scan_model(); }
void stock_schedule(void) { schedule_count++;if(schedule_model)schedule_model(); }
void stock_keyboard_compose(void) { if(compose_model)compose_model(); }
void stock_keyboard_complete(uint8_t bus,uint8_t endpoint,uint32_t length) {
    keyboard_completion_calls++;
    keyboard_completion_bus=bus;keyboard_completion_endpoint=endpoint;keyboard_completion_length=length;
}
void stock_key_process(void) { if(process_model)process_model(); }
static void test_key_action(uint32_t action,uint32_t owner,void (*emit)(uint32_t,uint32_t)) {
    const unsigned kind=action&0xf000u;
    if(action<4u||(kind!=0&&kind!=0x1000u))return;
    if(kind==0x1000u)for(unsigned i=0;i<4;i++)
        if(action&(1u<<(8u+i)))emit(0xe0u+i,owner);
    unsigned usage=action&0xffu;
    if((usage>=4u&&usage<=0x73u)||(usage>=0x87u&&usage<=0x98u)||(usage>=0xe0u&&usage<=0xe7u))emit(usage,owner);
}
void stock_key_press_action(uint32_t action,uint32_t owner) { test_key_action(action,owner,board_keyboard_press_hook); }
void stock_key_release_action(uint32_t action,uint32_t owner) { test_key_action(action,owner,board_keyboard_release_hook); }
static void (*socd_model)(uintptr_t,uintptr_t,uint32_t);
void stock_socd_action(uintptr_t record,uintptr_t parameters,uint32_t owner) {
    if(socd_model)socd_model(record,parameters,owner);
}
uintptr_t stock_advanced_config_copy_original(uintptr_t destination,uintptr_t source,uint32_t length) {
    memmove(test_stock_ram(destination),test_stock_ram(source),length);
    return destination;
}
void stock_keyboard_reset_original(void) {
    memset(ram+0x805e8,0,0x220);memset(ram+0x8d1f8,0,8);
}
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
#ifdef AE64_DUAL_USB
    if(safe_test_protocol_ep0 && bus==0 && s && s->request_type==0x21u && s->request==0x0bu) {
        managed_ram_store(STOCK_KEYBOARD_PROTOCOL,s->value?0u:0x100u);
        ep0_count++;
        return true;
    }
#endif
    (void)bus;(void)s;(void)d;(void)n;ep0_count++;return false;
}
void stock_add_interface(uint8_t b,struct stock_interface *i) { CHECK(b==0);i->number=3; }
void stock_add_endpoint(uint8_t b,const struct stock_endpoint *e) {
    CHECK(b==0);if(e->address==0x85)ep_in=e;else { CHECK(e->address==5);ep_out=e; }
}
int stock_usb_initialize(uint8_t b,uintptr_t base,void (*cb)(uint8_t,uint8_t)) {
    CHECK(b==0 && base==0xf300c000);event_callback=cb;
#ifdef AE64_NATIVE_USB
    setup_managed_controller(base);
#endif
    return 0;
}
void stock_usb_event(uint8_t b,uint8_t e) { CHECK(b==0);if(e==1)ram[0x80584]=1;else if(e==7||e==6)ram[0x80584]=3;events++; }
int stock_write(uint8_t bus,uint8_t ep,const uint8_t *bytes,uint32_t n) {
    if(ep==0x81u||ep==0x82u) {
        CHECK(bus==0&&bytes&&n>0u);
        return keyboard_write_status;
    }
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
    schedule_model=NULL;compose_model=NULL;keyboard_completion_calls=0;
    process_model=NULL;press_model=NULL;release_model=NULL;advanced_model=NULL;evaluation_model=NULL;
    memset(ram,0,sizeof(ram));owned=NULL;now=0;
#ifdef AE64_NATIVE_USB
    board_native_usb_model_reset();
    memset(managed_dma,0,sizeof(managed_dma));
    memset(managed_primes,0,sizeof(managed_primes));
    memset(managed_flushes,0,sizeof(managed_flushes));
    managed_receive=NULL;
#endif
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
    const uint8_t marker[]={'A','E','6','4',1,0,AE64_CUSTOM_MINOR,AE64_CUSTOM_PATCH,AE64_V016_VARIANT};
    CHECK(memcmp(reply,original,48)==0);
    CHECK(memcmp(reply+48,marker,sizeof(marker))==0);
    CHECK(memcmp(reply+57,original+57,7)==0);
}
#ifdef AE64_NATIVE_USB
static uint8_t managed_authoritative_usage;
static void compose_managed_nkro(void) {
    uint8_t *report=ram+KEYBOARD_REPORT_FLAGS+9u;
    memset(report,0,17);
    report[0]=1;
    const unsigned bit=managed_authoritative_usage-4u;
    report[1u+bit/8u]|=(uint8_t)(1u<<(bit%8u));
    ram[KEYBOARD_REPORT_FLAGS]|=2;
}
static void managed_service(void) {
    if(ram[KEYBOARD_REPORT_FLAGS]&2u) {
        (void)board_native_usb_push(managed_ring[1],ram+KEYBOARD_REPORT_FLAGS+9u);
        ram[KEYBOARD_REPORT_FLAGS]&=(uint8_t)~2u;
    }
    board_native_usb_consume();
}
static void integrated_managed_transport(void) {
    fixture();
    schedule_model=managed_service;
    compose_model=compose_managed_nkro;
    managed_authoritative_usage=4;
    event_callback(0,7);
    const uint8_t stale[17]={1,2};
    CHECK(!board_native_usb_push(managed_ring[1],stale));
    board_schedule_hook();
    CHECK(managed_primes[1]==1&&managed_dma[1].owned&&managed_dma[1].bytes[1]==1u);
    complete_managed(1,0x8000u);
    CHECK(!board_native_usb_keyboard_sync_pending());

    /* Simulate software-owned and DMA-owned old state at true reconfiguration. */
    CHECK(board_native_usb_push(managed_ring[1],stale));
    board_schedule_hook();
    CHECK(managed_primes[1]==2&&managed_dma[1].owned);
    CHECK(board_native_usb_push(managed_ring[1],stale));
    managed_authoritative_usage=6;
    event_callback(0,1);
    event_callback(0,7);
    CHECK(ram[managed_ring[1]]==ram[managed_ring[1]+1u]);
    CHECK(managed_dma[1].owned);
    board_schedule_hook();
    CHECK(managed_primes[1]==2&&managed_flushes[1]==1);
    complete_managed(1,0x8040u);
    usb_registers[USB_FLUSH/4u]=0;
    board_schedule_hook();board_schedule_hook();board_schedule_hook();
    CHECK(managed_primes[1]==3&&managed_dma[1].owned);
    CHECK(managed_dma[1].bytes[1]==4u);
    complete_managed(1,0x8000u);
    CHECK(!board_native_usb_keyboard_sync_pending());
    uint8_t *req=ram+STOCK_VENDOR_REQUEST;
    memset(req,0,64);
    memcpy(req,(uint8_t[]){0x10,0x39,1,9,'A','G','P','1'},8);
    board_dispatch_hook();
    CHECK(!last_reply[8]&&last_reply[9]==NATIVE_USB_SNAPSHOT_BYTES&&last_reply[10]==2);
    /* The failed retirement belonged to the invalidated session. */
    CHECK(last_reply[48]==0&&last_reply[50]==1&&last_reply[46]==2);
}
#ifdef AE64_DUAL_USB
void board_endgame_publish_now(void);

static void integrated_pending_transport(void) {
    /* A reset BSS byte cannot expose managed endpoints or accept a persona
     * request before the detector commits the startup decision. */
    board_power_on_safe_usb_selected=0;
    fixture();
    CHECK(board_power_on_safe_usb_selected==0 && !board_power_on_managed_usb());
    CHECK(board_configuration(1)[4]==3);
    ram[KEYBOARD_BOOT_RING]=1;
    event_callback(0,7);
    CHECK(ram[KEYBOARD_BOOT_RING]==1&&!board_native_usb_keyboard_sync_pending());
    uint8_t *request=ram+STOCK_VENDOR_REQUEST;
    memset(request,0,64);
    memcpy(request,(uint8_t[]){0x10,0x27,1,9,'A','G','P','1',0,10,0x0a,0,0x30,0,1},15);
    board_dispatch_hook();
    CHECK(last_reply[8]==GP_VENDOR_CONFLICT);
    /* Subsequent fixtures start a distinct simulated boot. */
    board_power_on_safe_usb_selected=2;
}

static void compose_native_keyboard_formats(void) {
    ram[KEYBOARD_REPORT_FLAGS]|=3u;
}

static void native_safe_keyboard_schedule(void) {
    const uint8_t flags=ram[KEYBOARD_REPORT_FLAGS]&3u;
    const uint8_t report[17]={0};
    if(flags&1u)CHECK(board_keyboard_write(0,0x81u,report,8u)==0);
    if(flags&2u)CHECK(board_keyboard_write(0,0x82u,report,17u)==0);
    ram[KEYBOARD_REPORT_FLAGS]&=(uint8_t)~3u;
}

static void integrated_safe_transport(void) {
    /* Firmware hooks see a fixed boot mode throughout reset, suspend,
     * resume, configuration, protocol switching and report production. */
    CHECK(!board_native_usb_keyboard_sync_pending());
    for(unsigned i=0;i<5u;i++)ram[managed_ring[i]]=1u;
    ram[KEYBOARD_REPORT_FLAGS]=0x1fu;
    const uint8_t lifecycle[]={7u,5u,6u,4u,1u,7u,12u,7u};
    for(unsigned i=0;i<sizeof(lifecycle);i++) {
        event_callback(0,lifecycle[i]);
        CHECK(board_power_on_safe_usb() && board_configuration(1)[4]==3);
        CHECK(!board_native_usb_keyboard_sync_pending());
        for(unsigned kind=0;kind<5u;kind++)
            CHECK(ram[managed_ring[kind]]==1u&&ram[managed_ring[kind]+1u]==0);
        CHECK(ram[KEYBOARD_REPORT_FLAGS]==0x1fu);
    }
    board_keyboard_reset_hook();
    CHECK(!board_native_usb_keyboard_sync_pending());
    for(unsigned kind=0;kind<5u;kind++)
        CHECK(ram[managed_ring[kind]]==1u&&ram[managed_ring[kind]+1u]==0);

    struct ae64_usb_setup setup={0x21,0x0b,0,0,0};
    uint8_t *data=NULL;
    uint32_t length=0;
    safe_test_protocol_ep0=true;
    CHECK(board_ep0_hook(0,&setup,&data,&length));
    CHECK(managed_ram_word(STOCK_KEYBOARD_PROTOCOL)==0x100u);
    CHECK(!board_native_usb_keyboard_sync_pending());
    for(unsigned kind=0;kind<5u;kind++)
        CHECK(ram[managed_ring[kind]]==1u&&ram[managed_ring[kind]+1u]==0);
    for(unsigned kind=0;kind<5u;kind++)ram[managed_ring[kind]]=0;

    /* The native idle test should use its own ready/ring/busy bits. A
     * blocked boot endpoint delays reconciliation until its native fence. */
    schedule_model=native_safe_keyboard_schedule;
    compose_model=compose_native_keyboard_formats;
    ram[KEYBOARD_REPORT_FLAGS]=0;
    ram[STOCK_KEYBOARD_LEDGER_DIRTY]=0;
    usb_registers[USB_ENDPOINT_STATUS/4u]=managed_bit(0);
    now=50u;
    board_schedule_hook();
    usb_registers[USB_ENDPOINT_STATUS/4u]=0;
    board_schedule_hook();
    board_keyboard_complete(0,0x81u,8u);
    setup.value=1;
    CHECK(board_ep0_hook(0,&setup,&data,&length));
    CHECK(managed_ram_word(STOCK_KEYBOARD_PROTOCOL)==0);
    safe_test_protocol_ep0=false;
    now=100u;
    board_schedule_hook();
    board_keyboard_complete(0,0x82u,17u);
    ram[STOCK_KEYBOARD_LEDGER_DIRTY]=1;
    board_endgame_publish_now();
    CHECK(ram[STOCK_KEYBOARD_LEDGER_DIRTY]==0 && !board_native_usb_keyboard_sync_pending());
    CHECK(!managed_primes[0]&&!managed_primes[1]&&!managed_flushes[0]&&!managed_flushes[1]);

    uint8_t *request=ram+STOCK_VENDOR_REQUEST;
    memset(request,0,64);
    memcpy(request,(uint8_t[]){0x10,0x39,1,9,'A','G','P','1'},8);
    board_dispatch_hook();
    CHECK(last_reply[8]==GP_VENDOR_UNSUPPORTED&&!last_reply[9]);
    request[1]=0x2f;
    board_dispatch_hook();
    CHECK(!last_reply[8]&&last_reply[9]==54u&&(last_reply[11]&0xb0u)==0xb0u);
    CHECK(last_reply[36]==2u&&last_reply[40]==2u); /* Two native writes per format. */
    CHECK(last_reply[56]==1u&&last_reply[60]==1u); /* Both native completions. */
    CHECK(last_reply[26]==1u); /* Exactly one attempted refresh was deferred. */
    CHECK(board_keyboard_boot_timeout(170u)==170u && board_keyboard_ep2_timeout(190u)==190u);
    request[1]=0x37;
    board_dispatch_hook();
    CHECK(!last_reply[8]&&last_reply[9]==12u&&last_reply[11]==1u);
    CHECK(last_reply[14]==1u&&last_reply[18]==1u);
    schedule_model=NULL;
    compose_model=NULL;
}
#endif
#endif
#ifdef AE64_POWER_ON_SAFE_MODE
extern const struct power_on_reference *power_on_references;
extern unsigned power_on_reference_count;
extern struct power_on_sensor_capture power_on_test_samples;
extern uint8_t power_on_test_slot;

#ifdef AE64_QOL_CONTROLS
#include "qol_settings.h"
uint8_t *board_test_ram(uintptr_t address) { return test_stock_ram(address); }
void stock_recovery_uid(uint8_t *out) { for(unsigned i=0;i<12;i++)out[i]=(uint8_t)(1+i); }
static uint8_t last_native_mouse[5];
void stock_native_usb_push(uintptr_t control,const uint8_t *report) {
    CHECK(control==0x8d204u);
    memcpy(last_native_mouse,report,5);
}
void board_qol_native_mouse(uintptr_t control,const uint8_t *report);
#ifdef AE64_RECOVERY_V2
#include "recovery.h"
static unsigned restart_calls;
void stock_recovery_restart(void) { restart_calls++; }
static unsigned controls_request(unsigned bytes, uint32_t revision, unsigned pressed,
                                 unsigned released, unsigned speed, unsigned preference, unsigned op) {
    uint8_t *q=ram+STOCK_VENDOR_REQUEST;
    memset(q,0,64);
    memcpy(q,(uint8_t[]){0x10,0x3f,1,11,'A','G','P','1'},8);
    q[9]=(uint8_t)bytes;
    memcpy(q+10,&revision,sizeof(revision));
    p16(STOCK_VENDOR_REQUEST+14,pressed);
    p16(STOCK_VENDOR_REQUEST+16,released);
    p16(STOCK_VENDOR_REQUEST+18,speed);
    q[20]=(uint8_t)preference;
    q[21]=(uint8_t)op;
    board_dispatch_hook();
    CHECK(!memcmp(q,last_reply,8));
    return last_reply[8];
}
static void controls_read(void) {
    CHECK(!controls_request(0,0,0,0,0,0,0));
    CHECK(last_reply[9]==24 && last_reply[10]==2);
}
static void controls_capture(bool pressed) {
    for(unsigned i=0;i<2;i++) {
        power_on_test_samples.keys[i].minimum=pressed?25000:52000;
        power_on_test_samples.keys[i].maximum=pressed?25500:52200;
    }
    unsigned writes_before=flash_program_attempts;
    board_power_on_detect();
    CHECK(board_usb_initialize(0,0xf300c000,stock_usb_event)==0);
    controls_read();
    CHECK(flash_program_attempts==writes_before);
}
static void test_restart(unsigned preference, unsigned speed) {
    const unsigned before=restart_calls, writes_before=flash_program_attempts;
    const uint32_t rev=qol_latest().revision;
    CHECK(controls_request(12,rev-1,27000,50000,speed,preference,4)==GP_VENDOR_CONFLICT);
    CHECK(controls_request(12,rev,27000,50000,speed+1,preference,4)==GP_VENDOR_CONFIG);
    event_callback(0,5);
    CHECK(controls_request(12,rev,27000,50000,speed,preference,4)==GP_VENDOR_CONFLICT);
    event_callback(0,6);
    const unsigned guards[]={STOCK_VENDOR_RING_WRITE,0x8d2d4,0x8d26c,0x8d270,0x8d274,0x8d278};
    for(unsigned i=0;i<sizeof(guards)/sizeof(*guards);i++) {
        uint8_t *ptr=ram+guards[i];
        uint8_t old=*ptr;
        *ptr=1;
        CHECK(controls_request(12,rev,27000,50000,speed,preference,4)==GP_VENDOR_CONFLICT);
        *ptr=old;
    }
    uint8_t *q=ram+STOCK_VENDOR_REQUEST;
    for(unsigned op=1;;--op) {
        memset(q,0,64);
        memcpy(q,(uint8_t[]){0x10,0x3d,1,13,'A','G','P','1',op,5,0,1,2,3,4},15);
        board_dispatch_hook();
        CHECK(!last_reply[8]);
        if(!op)break;
        CHECK(controls_request(12,rev,27000,50000,speed,preference,4)==GP_VENDOR_CONFLICT);
    }
    memset(q,0,64);
    memcpy(q,(uint8_t[]){0x10,0x20,1,14,'A','G','P','1'},8);
    board_dispatch_hook();CHECK(!last_reply[8]);
    uint8_t begin[28]={0x10,0x21,1,15,'A','G','P','1',0,18};
    memcpy(begin+10,last_reply+18,4);
    begin[18]=208;
    memset(begin+20,42,8);
    memcpy(q,begin,sizeof(begin));
    board_dispatch_hook();CHECK(!last_reply[8]);
    CHECK(controls_request(12,rev,27000,50000,speed,preference,4)==GP_VENDOR_CONFLICT);
    memset(q,0,64);
    memcpy(q,(uint8_t[]){0x10,0x24,1,16,'A','G','P','1',0,8},10);
    memset(q+10,42,8);
    board_dispatch_hook();CHECK(!last_reply[8]);
    CHECK(restart_calls==before);
    ram[STOCK_ACTIVE_PROFILE]=1;board_fn_load_hook();
    CHECK(!controls_request(12,rev,27000,50000,speed,preference,4));
    CHECK(restart_calls==before+1 && flash_program_attempts==writes_before);
    ram[STOCK_ACTIVE_PROFILE]=0;board_fn_load_hook();
}
static void test_recovery_commands(void) {
    p16(perf(0)+6,25519);p16(perf(58)+6,26449);
    controls_read();
    CHECK(last_reply[31]==3 && last_reply[32]==0);
#ifndef AE64_DUAL_USB
    /* Simulate v0.17.5.1 -> factory -> preparation with stale C1 limits on
     * each possible profile. Reading them must never program a sector. */
    const unsigned untouched=flash_program_attempts;
    for(unsigned slot=0;slot<STOCK_PROFILE_COUNT;slot++) {
        uint8_t *p=profile_flash[slot]+QOL_OFFSET;
        const uint8_t legacy[12]={7,0,0,0,0x60,0x6d,0x80,0xbb,0xee,2,0xc1,(uint8_t)slot};
        memcpy(p,legacy,12);
        const uint32_t crc=gp_crc32(p,12);
        memcpy(p+12,&crc,4);
        controls_capture(false);
        CHECK(!memcmp(last_reply+12,(uint8_t[]){255,255,255,255,238,2,7,0,0,0},10));
        CHECK(last_reply[28]==0 && last_reply[29]==BOOT_INDETERMINATE && !last_reply[30]);
        CHECK(flash_program_attempts==untouched);
        memset(p,255,16);
    }
    controls_read();
#endif
    /* A blank board must receive a real, readable sentinel record. */
#ifdef AE64_DUAL_USB
    CHECK(controls_request(12,0,65535,65535,500,0,5)==GP_VENDOR_CONFIG);
#else
    CHECK(!controls_request(12,0,65535,65535,500,0,5));
    struct qol_settings fresh;
    CHECK(qol_read(0,&fresh)&&fresh.revision==1&&fresh.pressed_max==65535&&fresh.released_min==65535);
    memset(profile_flash[0]+QOL_OFFSET,255,QOL_BYTES);
    memset(profile_flash[0]+RECOVERY_OFFSET,255,sizeof(struct recovery_record));
    controls_capture(false);
#endif
    const unsigned initial=fn_saves;
    CHECK(controls_request(10,0,27000,50000,500,2,0)!=0);
    CHECK(controls_request(12,0,27000,50000,500,2,1)!=0);
    CHECK(controls_request(12,0,27000,50000,500,2,2)!=0);
    CHECK(controls_request(12,0,27000,50000,500,2,254)!=0);
    CHECK(controls_request(12,0,27000,50000,500,3,0)!=0);
    CHECK(controls_request(12,0,49999,50000,500,2,0)!=0);
    CHECK(controls_request(12,0,50000,50000,500,2,0)!=0);
    CHECK(controls_request(12,0,0,50000,500,2,0)!=0);
    CHECK(controls_request(12,0,27000,65535,500,2,0)!=0);
    CHECK(controls_request(12,0,27000,50000,49,2,0)!=0);
    CHECK(controls_request(12,0,27000,50000,3001,2,0)!=0);
    CHECK(fn_saves==initial);
    CHECK(controls_request(12,0,27000,50000,750,2,0)==0);
    controls_read();
    CHECK(last_reply[26]==2 && last_reply[27]==1 && last_reply[28]==1 && last_reply[30]==0);
    CHECK(qol_latest().mouse_speed==750 && qol_latest().revision==1);
    CHECK(controls_request(12,1,27000,50000,750,2,0)==0);
    CHECK(controls_request(12,0,27000,50000,750,1,0)==GP_VENDOR_CONFLICT);
    CHECK(controls_request(12,1,27000,50000,750,2,4)==GP_VENDOR_CONFLICT);
    CHECK(!restart_calls && fn_saves==initial+1);
    uint8_t anchor[sizeof(struct recovery_record)];
    memcpy(anchor,profile_flash[0]+RECOVERY_OFFSET,sizeof(anchor));
    board_fn_save_hook();
    CHECK(!memcmp(anchor,profile_flash[0]+RECOVERY_OFFSET,sizeof(anchor)));
    CHECK(qol_latest().revision==1);
    ram[STOCK_ACTIVE_PROFILE]=2;board_fn_load_hook();controls_read();
    CHECK(last_reply[26]==2 && last_reply[28]==1 && last_reply[32]==2);
    CHECK(controls_request(12,1,27000,50000,750,1,0)!=0);
    ram[STOCK_ACTIVE_PROFILE]=0;board_fn_load_hook();
    controls_capture(false);
    CHECK(last_reply[27]==1 && last_reply[33]==2);
#ifdef AE64_DUAL_USB
    CHECK(!board_power_on_managed_usb() && last_reply[30]==0);
    CHECK(controls_request(12,1,27000,50000,750,2,1)!=0);
    /* Import the wire-format proof produced by the v0.16.2 fixture. */
    struct recovery_record known;
    memcpy(&known,anchor,sizeof(known));
    known.progress=RECOVERY_PROVEN;
    known.rest[0]=known.rest[1]=52000;
    known.held[0]=known.held[1]=25500;
    known.bottom[0]=25519;
    known.bottom[1]=26449;
    known.crc=gp_crc32((const uint8_t *)&known,sizeof(known)-4);
    memcpy(profile_flash[0]+RECOVERY_OFFSET,&known,sizeof(known));
    controls_capture(false);
    CHECK(last_reply[28]==3 && last_reply[27]==2 && board_power_on_managed_usb());
    CHECK(!controls_request(12,1,27000,50000,750,1,0));
    CHECK(last_reply[26]==1 && last_reply[27]==2 && last_reply[33]==2);
    const uint8_t events[]={7,5,6,1,7};
    for(unsigned i=0;i<sizeof(events);i++){
        event_callback(0,events[i]);
        controls_read();
        CHECK(last_reply[27]==2 && last_reply[28]==3 && board_power_on_managed_usb());
    }
    controls_capture(false);
    CHECK(last_reply[27]==1 && last_reply[28]==3 && !board_power_on_safe_usb());
    CHECK(board_configuration(1)[4]==4);
    test_restart(1,750);
    controls_capture(true);
    CHECK(last_reply[27]==1 && last_reply[29]==2 && board_power_on_safe_usb());
    CHECK(board_configuration(1)[4]==3);
    p16(perf(0)+6,25518);
    controls_read();
    CHECK(last_reply[28]==1 && last_reply[30]==0 && !board_power_on_managed_usb());
    p16(perf(0)+6,25519);
    controls_capture(false);
#else
    CHECK(last_reply[30]==1);
    CHECK(!controls_request(12,1,27000,50000,750,2,1));
    controls_read();
    CHECK(last_reply[28]==2 && last_reply[30]==0);
    CHECK(controls_request(12,qol_latest().revision,27000,50000,750,2,2)!=0);
    controls_capture(true);
    CHECK(last_reply[27]==1 && last_reply[29]==2 && last_reply[30]==2);
    CHECK(!controls_request(12,qol_latest().revision,27000,50000,750,2,2));
    controls_read();
    CHECK(last_reply[28]==3 && last_reply[30]==0);
    CHECK(!controls_request(12,qol_latest().revision,27000,50000,700,1,0));
    controls_read();
    CHECK(last_reply[26]==1 && last_reply[27]==1 && last_reply[28]==3 && last_reply[33]==2);
    controls_capture(false);
    CHECK(last_reply[27]==1 && last_reply[33]==1 && !board_power_on_safe_usb());
    test_restart(1,700);
    const uint32_t rev=qol_latest().revision;
    const unsigned before_reset=fn_saves;
    CHECK(controls_request(12,rev-1,27000,50000,700,1,5)==GP_VENDOR_CONFLICT);
    CHECK(controls_request(12,rev,27000,50000,701,1,5)==GP_VENDOR_CONFIG);
    CHECK(controls_request(12,rev,27000,50000,700,2,5)==GP_VENDOR_CONFIG);
    CHECK(controls_request(12,rev,65535,65535,700,1,0)==GP_VENDOR_CONFIG);
    ram[STOCK_ACTIVE_PROFILE]=2;board_fn_load_hook();
    CHECK(controls_request(12,rev,27000,50000,700,1,5)==GP_VENDOR_CONFLICT);
    ram[STOCK_ACTIVE_PROFILE]=0;board_fn_load_hook();
    CHECK(fn_saves==before_reset);
    CHECK(!controls_request(12,rev,27000,50000,700,1,5));
    CHECK(fn_saves==before_reset+1);
    struct recovery_record erased;
    CHECK(qol_read(0,&fresh)&&fresh.revision==rev+1&&fresh.mouse_speed==700);
    CHECK(fresh.pressed_max==65535&&fresh.released_min==65535);
    CHECK(recovery_read(&erased,&fresh)&&erased.progress==RECOVERY_EMPTY&&erased.preference==1);
    for(unsigned i=0;i<2;i++)CHECK(!erased.held[i]&&!erased.rest[i]&&!erased.bottom[i]);
    controls_capture(false);controls_capture(true);
    CHECK(!last_reply[28]&&!last_reply[30]&&last_reply[26]==1&&fn_saves==before_reset+1);
    CHECK(!controls_request(12,qol_latest().revision,27500,50000,700,1,0));
    controls_read();
    CHECK(last_reply[28]==1 && last_reply[30]==0);
#endif
}
#endif
static void power_on_safe_mode(void) {
    fixture();
    memset(profile_flash,0xff,sizeof(profile_flash));
    const unsigned before=flash_program_attempts;
    const uint8_t mouse[5]={4,3,1,255,253};
    board_qol_set_speed(500);
    now=300;
    board_qol_native_mouse(0x8d204u,mouse);
    CHECK(!memcmp(last_native_mouse,mouse,5));
    now+=10;
    board_qol_native_mouse(0x8d204u,mouse);
    CHECK(!memcmp(last_native_mouse,(uint8_t[]){4,3,5,251,253},5));
    CHECK(!memcmp(mouse,(uint8_t[]){4,3,1,255,253},5));
    power_on_test_samples=(struct power_on_sensor_capture){
        .flags=0x27, .fresh_cycles=12,
        .keys={{24500,25000,25519,1,POWER_ON_ESCAPE_SLOT},
               {24500,25000,26449,1,POWER_ON_SPACE_SLOT}}
    };
    board_power_on_detect();
    CHECK(board_usb_initialize(0,0xf300c000,stock_usb_event)==0);
#ifdef AE64_DUAL_USB
    CHECK(!board_power_on_managed_usb());
    integrated_safe_transport();
#endif
    p16(rec(0)+0x18u,52117);
    p16(rec(58)+0x18u,51723);
    uint8_t *q=ram+STOCK_VENDOR_REQUEST;
    memset(q,0,64);
    memcpy(q,(uint8_t[]){0x10,0x3f,1,9,'A','G','P','1'},8);
    board_dispatch_hook();
    CHECK(!last_reply[8]&&!memcmp(q,last_reply,8));
    CHECK(!memcmp(last_reply+22,(uint8_t[]){0x95,0xcb,0x0b,0xca},4));
#ifdef AE64_RECOVERY_V2
    CHECK(last_reply[9]==24 && last_reply[10]==2);
    CHECK(!memcmp(last_reply+12,(uint8_t[]){255,255,255,255,244,1},6));
    CHECK(last_reply[26]==0 && last_reply[27]==1 && last_reply[28]==0 && last_reply[30]==0);
#else
    CHECK(last_reply[9]==16 && last_reply[10]==1);
#endif
    q[9]=1;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT);
    q[9]=0;q[2]=255;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT);
    q[2]=1;q[8]=1;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT);
    CHECK(flash_program_attempts==before);
#ifdef AE64_RECOVERY_V2
    test_recovery_commands();
#endif
    memset(profile_flash,0xff,sizeof(profile_flash));
#ifdef AE64_DUAL_USB
    /* Following tests begin a separate synthetically managed boot. */
    board_power_on_safe_usb_selected=2;
#endif
}
#else
static void power_on_safe_mode(void)
{
    enum { SLOT_Q = 43 };
    const struct power_on_reference bands[] = {
        {1008, 1000, 1020, 2000, 2010, POWER_ON_ESCAPE_SLOT, 1},
        {3308, 3300, 3320, 2110, 2120, POWER_ON_SPACE_SLOT, 1},
        {1208, 1200, 1220, 2300, 2310, SLOT_Q, 1},
    };
    const uint8_t fresh = POWER_ON_SENSOR_CONFIG_VALID | POWER_ON_SENSOR_BANKS_ADVANCED |
        POWER_ON_SENSOR_COMPLETE | POWER_ON_SENSOR_FIXED_COMPLETE | POWER_ON_SENSOR_ASSIGNED_COMPLETE;
    power_on_references = bands;
    power_on_reference_count = sizeof(bands)/sizeof(bands[0]);
    power_on_test_slot = SLOT_Q;
    power_on_test_samples = (struct power_on_sensor_capture){
        .flags=fresh, .fresh_cycles=8,
        .keys={{2002,2004,1008,1,POWER_ON_ESCAPE_SLOT},
               {2112,2118,3308,1,POWER_ON_SPACE_SLOT}, {1202,1218,1208,1,SLOT_Q}}
    };
    struct power_on_sensor_capture *capture=&power_on_test_samples;
    CHECK(power_on_classify(capture,SLOT_Q,bands,0)==BOOT_INDETERMINATE);
    CHECK(power_on_classify(capture,SLOT_Q,bands,3)==BOOT_ASSIGNED_KEY);
    capture->fresh_cycles=7;
    CHECK(power_on_classify(capture,SLOT_Q,bands,3)==BOOT_INDETERMINATE);
    capture->fresh_cycles=8;
    capture->keys[2].status=0;
    CHECK(power_on_classify(capture,SLOT_Q,bands,3)==BOOT_INDETERMINATE);
    capture->keys[2].status=1;
    capture->keys[2].bottom++;
    CHECK(power_on_classify(capture,SLOT_Q,bands,3)==BOOT_INDETERMINATE);
    capture->keys[2].bottom--;
    capture->keys[2].maximum=1800;
    CHECK(power_on_classify(capture,SLOT_Q,bands,3)==BOOT_INDETERMINATE);
    capture->keys[2].minimum=2302;
    capture->keys[2].maximum=2308;
    CHECK(power_on_classify(capture,SLOT_Q,bands,3)==BOOT_NORMAL);
    capture->keys[0].minimum=1002;capture->keys[0].maximum=1008;
#ifdef AE64_DUAL_USB
    CHECK(power_on_classify(capture,POWER_ON_KEYMAP_NO_SLOT,bands,3)==BOOT_INDETERMINATE);
    capture->keys[0].minimum=1500;capture->keys[0].maximum=1508;
    CHECK(power_on_classify(capture,POWER_ON_KEYMAP_NO_SLOT,bands,3)==BOOT_INDETERMINATE);
    capture->keys[0].minimum=1002;capture->keys[0].maximum=1008;
#else
    CHECK(power_on_classify(capture,POWER_ON_KEYMAP_NO_SLOT,bands,3)==BOOT_NORMAL);
#endif
    capture->keys[1].minimum=3302;capture->keys[1].maximum=3308;
    CHECK(power_on_classify(capture,POWER_ON_KEYMAP_NO_SLOT,bands,3)==BOOT_ESCAPE_SPACE);
    capture->flags=(uint8_t)(fresh & ~POWER_ON_SENSOR_ASSIGNED_COMPLETE);
    CHECK(power_on_classify(capture,SLOT_Q,bands,3)==BOOT_ESCAPE_SPACE);
    capture->flags=(uint8_t)(fresh & ~POWER_ON_SENSOR_FIXED_COMPLETE);
    CHECK(power_on_classify(capture,SLOT_Q,bands,3)==BOOT_INDETERMINATE);
    capture->flags=fresh | POWER_ON_SENSOR_TIMEOUT;
    CHECK(power_on_classify(capture,SLOT_Q,bands,3)==BOOT_INDETERMINATE);
    capture->flags=fresh | POWER_ON_SENSOR_ADC_FAULT;
    CHECK(power_on_classify(capture,SLOT_Q,bands,3)==BOOT_INDETERMINATE);
    capture->flags=fresh;

    fixture();
    const uint8_t preference_slot=3u;
    const uintptr_t preference_address=gp_usb_storage_address(preference_slot);
    uint8_t *const preference=test_stock_ram(preference_address);
    memset(preference,0xff,GP_USB_STORAGE_BYTES);
    CHECK(gp_usb_storage_append(preference_slot,true,7u,stock_flash_program,preference));
    unsigned previous_flash=flash_program_attempts;
    board_power_on_detect();
    CHECK(board_power_on_safe_usb());
    CHECK(board_power_on_amber(now+0) && !board_power_on_amber(now+180));
    CHECK(board_power_on_amber(now+320) && !board_power_on_amber(now+500));
    CHECK(board_power_on_amber(now+640) && !board_power_on_amber(now+820));
    CHECK(board_usb_initialize(0,0xf300c000,stock_usb_event)==0);
    CHECK(board_power_on_safe_usb());
    CHECK(board_configuration(1)[2]==91 && board_configuration(1)[4]==3);
    CHECK(memcmp(board_configuration(1)+9,ram+STOCK_CONFIGURATION_DESCRIPTOR+9,82)==0);
#ifdef AE64_DUAL_USB
    integrated_safe_transport();
#endif
    event_callback(0,7);event_callback(0,5);event_callback(0,6);event_callback(0,1);
    CHECK(board_power_on_safe_usb() && board_configuration(1)[4]==3);
    uint8_t *request=ram+STOCK_VENDOR_REQUEST;
    memset(request,0,64);
    memcpy(request,(uint8_t[]){0x10,POWER_ON_STATUS_COMMAND,1,9,'A','G','P','1'},8);
    board_dispatch_hook();
    uint8_t reported_key=16,reported_slot=SLOT_Q,reported_flags=fresh;
#ifdef AE64_POWER_ON_FIXED_PAIR_ONLY
    reported_key=0;reported_slot=POWER_ON_KEYMAP_NO_SLOT;
    reported_flags &= (uint8_t)~POWER_ON_SENSOR_ASSIGNED_COMPLETE;
#endif
    const uint8_t status[]={1,1,BOOT_ESCAPE_SPACE,2,1,reported_key,reported_flags,0};
    CHECK(!last_reply[8] && last_reply[9]==sizeof(status) && !memcmp(last_reply+10,status,sizeof(status)));
    request[1]=POWER_ON_CAPTURE_COMMAND;board_dispatch_hook();
    CHECK(!last_reply[8] && last_reply[9]==POWER_ON_CAPTURE_BYTES &&
          last_reply[10]==1 && last_reply[11]==reported_flags && last_reply[12]==8 &&
          last_reply[21]==POWER_ON_ESCAPE_SLOT && last_reply[29]==POWER_ON_SPACE_SLOT && last_reply[37]==reported_slot);
    request[9]=1;board_dispatch_hook();
    CHECK(last_reply[8]==GP_VENDOR_FORMAT);
    request[1]=0x26;request[9]=0;board_dispatch_hook();
    CHECK(!last_reply[8] && !last_reply[15] && !last_reply[16] && last_reply[18]==7u);
    request[1]=0x27;request[9]=10;
    request[10]=0x0a;request[12]=0x30;request[14]=1;request[16]=7u;board_dispatch_hook();
    CHECK(last_reply[8]==GP_VENDOR_CONFLICT);
    request[14]=0;board_dispatch_hook();
    CHECK(last_reply[8]==GP_VENDOR_CONFLICT && flash_program_attempts==previous_flash);
    request[0]=0x33;
    unsigned previous_dispatch=dispatch_count;
    board_dispatch_hook();
    CHECK(dispatch_count==previous_dispatch+1);

    capture->keys[0].minimum=2002;capture->keys[0].maximum=2004;
    capture->keys[1].minimum=2112;capture->keys[1].maximum=2118;
    board_power_on_detect();
    CHECK(!board_power_on_safe_usb() && !board_power_on_amber(now));
    CHECK(board_usb_initialize(0,0xf300c000,stock_usb_event)==0);
    CHECK(board_configuration(1)[4]==4 && flash_program_attempts==previous_flash);
    bool enabled=false;
    uint32_t revision=0;
    CHECK(gp_usb_storage_read(preference,preference_slot,&enabled,&revision)&&enabled&&revision==7u);
    power_on_reference_count=0;
    board_power_on_detect();
#ifdef AE64_DUAL_USB
    CHECK(board_power_on_safe_usb() && board_power_on_safe_usb_selected==1u);
    /* Other board suites call base_board_tests() before exercising normal USB and RGB. */
    power_on_reference_count = sizeof(bands)/sizeof(bands[0]);
    board_power_on_detect();
    CHECK(!board_power_on_safe_usb() && board_power_on_managed_usb());
#else
    CHECK(!board_power_on_safe_usb());
#endif
    power_on_references = NULL;
    power_on_reference_count = 0;
}
#endif
#endif

int main(void) {
#ifdef AE64_DUAL_USB
    integrated_pending_transport();
#endif
    fixture();descriptors();analog();digital();protocol();
#ifdef AE64_NATIVE_USB
    integrated_managed_transport();
#endif
#ifdef AE64_POWER_ON_SAFE_MODE
    power_on_safe_mode();
#endif
    printf("PASS: synthetic board integration, %u checks; no hardware exercised.\n",checks);return 0;
}

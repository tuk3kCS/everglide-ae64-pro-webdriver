/* USB persona tests use synthetic RAM/registers only. */
#define main base_board_tests
#define stock_read fixture_stock_read
#include "test_board.c"
#undef main
#undef stock_read
#include "gp_storage.h"
#include "fn_storage.h"
static bool fail_read;
static unsigned read_attempts;
static uint8_t *staged_out;
int stock_read(uint8_t bus,uint8_t endpoint,uint8_t *bytes,uint32_t length) {
    read_attempts++;
    if(fail_read)return -2;
    staged_out=bytes;
    return fixture_stock_read(bus,endpoint,bytes,length);
}
static void request(uint8_t command,bool enabled,uint32_t revision) {
    uint8_t *q=ram+0x8115c;memset(q,0,64);q[0]=0x10;q[1]=command;q[2]=1;q[3]=73;
    memcpy(q+4,"AGP1",4);
    if(command==0x27) {
        q[9]=10;q[10]=10;q[12]=0x30;q[14]=enabled;
        for(unsigned i=0;i<4;i++)q[16+i]=(uint8_t)(revision>>(i*8));
    }
    board_dispatch_hook();
}
static void tick(unsigned elapsed) { now+=elapsed;board_schedule_hook(); }
static uint32_t revision(void) { return (uint32_t)last_reply[18]|(uint32_t)last_reply[19]<<8|(uint32_t)last_reply[20]<<16|(uint32_t)last_reply[21]<<24; }
static unsigned transport_counter(unsigned offset) {
    const uint8_t *p=last_reply+10+offset;
    return (uint32_t)p[0]|(uint32_t)p[1]<<8|(uint32_t)p[2]<<16|(uint32_t)p[3]<<24;
}
static void transport_diagnostics(void) {
    request(0x2a,false,0);
    CHECK(last_reply[8]==0&&last_reply[9]==32&&last_reply[10]==1);
}
static void missing_in_completion(void) {
    const uint32_t native_in=1u<<17,xusb_in=1u<<21;
    const unsigned prime=0x1b0/4,flush=0x1b4/4,status=0x1b8/4,latch=0x1bc/4;
    fixture();event_callback(0,7);
    now=UINT32_MAX-40;board_scan_hook();board_scan_hook();
    key(15,3500,true);board_scan_hook();tick(1);
    CHECK(owned&&last_packet[4]==255);
    uint8_t active[20];memcpy(active,owned,sizeof(active));
    unsigned sent=writes,scheduled=schedule_count;
    usb_registers[prime]=xusb_in;
    event_callback(0,4);event_callback(0,7);
    tick(99);CHECK(writes==sent&&usb_registers[flush]==0&&!memcmp(owned,active,sizeof(active)));
    tick(1);CHECK(writes==sent&&usb_registers[flush]==0&&board_test_report()->lt==0);
    transport_diagnostics();CHECK(transport_counter(4)==1&&transport_counter(8)==0&&transport_counter(24)==100);
    usb_registers[prime]=0;usb_registers[status]=native_in|xusb_in;
    tick(1);CHECK(usb_registers[flush]==xusb_in&&schedule_count>scheduled);
    ep_in->callback(0,0x85,20); /* A callback during flush does not release DMA. */
    tick(19);CHECK(writes==sent&&!memcmp(owned,active,sizeof(active)));
    transport_diagnostics();CHECK(last_reply[11]==3&&transport_counter(12)==1);
    tick(1000);CHECK(writes==sent&&!memcmp(owned,active,sizeof(active)));
    transport_diagnostics();CHECK(transport_counter(8)==1&&transport_counter(12)==1);
    /* End the simulated late flush. The firmware must acknowledge only
     * EP5 in the W1C write, then observe its cleared bit on a later pass. */
    usb_registers[flush]=0;usb_registers[status]=native_in;usb_registers[latch]=native_in|xusb_in;
    tick(1);CHECK(writes==sent&&usb_registers[latch]==xusb_in);
    usb_registers[latch]=native_in;owned=NULL;
    fail_write=true;tick(1);CHECK(writes==sent);
    fail_write=false;tick(0);CHECK(writes==sent);tick(1);
    CHECK(writes==sent+1&&owned&&last_packet[1]==20);
    for(unsigned i=2;i<20;i++)CHECK(last_packet[i]==0);
    tick(7);complete();
    transport_diagnostics();CHECK(transport_counter(16)==7);
}
static void missing_completion_with_queued_buttons(void) {
    fixture();event_callback(0,7);
    uint8_t wire[GP_WIRE_BYTES];memcpy(wire,default_profile,sizeof(wire));
    wire[5]=GP_MIXED;wire[GP_WIRE_DIGITAL_OFFSET]=0;
    CHECK(board_test_install(wire));board_scan_hook();board_scan_hook();
    key(0,100,true);board_scan_hook();tick(1);CHECK(owned&&last_packet[3]==0x10);
    now=40;key(0,0,false);board_scan_hook();
    now=80;board_scan_hook();
    request(0x29,false,0);CHECK(last_reply[12]==2); /* Press is still owned, release is queued. */
    tick(21);CHECK(usb_registers[0x1b4/4]==(1u<<21));
    request(0x29,false,0);CHECK(last_reply[12]==0);
    /* Even with no active bit or completion latch, wait for explicit flush. */
    usb_registers[0x1b4/4]=0;owned=NULL;tick(1);
    CHECK(owned&&last_packet[3]==0);complete();
}
static void prime_timeout_with_late_completion(void) {
    const uint32_t xusb_in=1u<<21;
    fixture();event_callback(0,7);
    tick(1);CHECK(owned);
    unsigned sent=writes;
    usb_registers[0x1b0/4]=xusb_in;
    tick(100);tick(20);transport_diagnostics();
    CHECK(last_reply[11]==4&&transport_counter(8)==0&&transport_counter(12)==1);
    /* A genuine completion before any late flush still retires the report. */
    tick(1);CHECK(writes==sent&&usb_registers[0x1b4/4]==0);
    complete();usb_registers[0x1b0/4]=0;
    tick(1);CHECK(writes==sent+1&&owned);complete();
}
static void prime_timeout_without_completion(void) {
    const uint32_t xusb_in=1u<<21,native_in=1u<<17;
    const unsigned prime=0x1b0/4,flush=0x1b4/4,active=0x1b8/4,latch=0x1bc/4;
    fixture();event_callback(0,7);board_scan_hook();board_scan_hook();
    key(15,3500,true);board_scan_hook();tick(1);CHECK(owned&&last_packet[4]==255);
    const unsigned sent=writes;
    uint8_t marked[20];memcpy(marked,owned,sizeof(marked));
    usb_registers[prime]=xusb_in;
    tick(100);tick(20);tick(1000);
    transport_diagnostics();
    CHECK(last_reply[11]==4&&transport_counter(12)==1&&transport_counter(8)==0);
    CHECK(writes==sent&&usb_registers[flush]==0&&!memcmp(owned,marked,sizeof(marked)));
    usb_registers[prime]=0;usb_registers[active]=native_in|xusb_in;
    tick(1);
    CHECK(usb_registers[flush]==xusb_in&&writes==sent);
    transport_diagnostics();CHECK(last_reply[11]==2&&transport_counter(8)==1);
    tick(19);
    transport_diagnostics();CHECK(last_reply[11]==2&&transport_counter(12)==1);
    tick(1);
    transport_diagnostics();CHECK(last_reply[11]==3&&transport_counter(12)==2);
    tick(50);CHECK(writes==sent&&!memcmp(owned,marked,sizeof(marked)));
    usb_registers[flush]=0;tick(1);CHECK(writes==sent); /* Status still owns old IN. */
    usb_registers[active]=native_in;usb_registers[latch]=native_in|xusb_in;
    tick(1);CHECK(writes==sent&&usb_registers[latch]==xusb_in);
    CHECK(!memcmp(owned,marked,sizeof(marked)));
    /* The model retires DMA and emulates W1C. No old completion is delivered. */
    owned=NULL;usb_registers[latch]=native_in;
    board_scan_hook();tick(1);
    CHECK(writes==sent+1&&owned);
    for(unsigned i=2;i<20;i++)CHECK(last_packet[i]==0);
    transport_diagnostics();CHECK(last_reply[11]==0&&transport_counter(8)==1);
    complete();
    board_scan_hook();CHECK(board_test_report()->lt==0);
    key(15,0,false);board_scan_hook();key(15,3500,true);board_scan_hook();
    tick(1);CHECK(writes==sent+2&&last_packet[4]==255);complete();
}
static void reset_with_owned_transfers(void) {
    const uint32_t xusb_in=1u<<21,xusb_out=1u<<5;
    fixture();event_callback(0,7);tick(1);CHECK(owned);
    unsigned sent=writes,armed=reads;
    usb_registers[0x1b8/4]=xusb_in|xusb_out;
    event_callback(0,5);event_callback(0,12);tick(250);
    transport_diagnostics();CHECK(writes==sent&&reads==armed&&transport_counter(4)==0);
    event_callback(0,1);event_callback(0,7);
    /* SET_CONFIGURATION in the reset IRQ may precede an old completion. */
    ep_in->callback(0,0x85,20);ep_out->callback(0,5,3);
    tick(1);CHECK(writes==sent&&reads==armed&&owned);
    transport_diagnostics();CHECK((last_reply[12]&7)==7);
    owned=NULL;usb_registers[0x1b8/4]=0;
    tick(1);CHECK(writes==sent+1&&reads==armed+1);
    complete();
}
static void retry_out_submission(void) {
    fixture();now=UINT32_MAX-3;
    unsigned attempted=read_attempts,accepted=reads;
    fail_read=true;event_callback(0,7);CHECK(read_attempts==attempted+1&&reads==accepted);
    tick(7);CHECK(read_attempts==attempted+1);
    fail_read=false;tick(1);CHECK(read_attempts==attempted+2&&reads==accepted+1);
    transport_diagnostics();CHECK((last_reply[12]&10)==2&&transport_counter(20)==1);
    ep_out->callback(0,4,3);CHECK(reads==accepted+1);
    fail_read=true;ep_out->callback(0,5,3);CHECK(read_attempts==attempted+3&&reads==accepted+1);
    event_callback(0,5);tick(8);CHECK(read_attempts==attempted+3);
    fail_read=false;event_callback(0,6);CHECK(read_attempts==attempted+4&&reads==accepted+2);
}
static void transport_session_evidence(void) {
    fixture();event_callback(0,7);
    request(0x2d,false,0);CHECK(last_reply[9]==9&&last_reply[11]==0);
    tick(1);CHECK(owned);
    request(0x2d,false,0);CHECK(last_reply[11]==0); /* Queued IN alone proves no host traffic. */
    complete();
    request(0x2d,false,0);CHECK(last_reply[11]==1);
    CHECK(staged_out);staged_out[0]=1;staged_out[1]=9;
    ep_out->callback(0,5,3);
    request(0x2d,false,0);CHECK(last_reply[11]==1); /* Invalid OUT is not driver evidence. */
    staged_out[0]=1;staged_out[1]=3;staged_out[2]=0;
    ep_out->callback(0,5,3);
    request(0x2d,false,0);CHECK(last_reply[11]==3);
    event_callback(0,1);event_callback(0,7);
    request(0x2d,false,0);CHECK(last_reply[11]==0); /* New bus session. */
}

static void staging_request(bool fn,uint8_t command) {
    uint8_t *q=ram+0x8115c;memset(q,0,64);q[0]=0x10;q[1]=command;q[2]=1;q[3]=75;
    memcpy(q+4,fn?"FNR1":"AGP1",4);
    if(command==0x21) {
        q[9]=18;q[10]=1;q[18]=208;q[20]=1;
    } else if(command==0x31) {
        q[9]=20;q[11]=1;q[12]=1;q[13]=1;q[22]=2;
    } else {
        q[9]=8;q[10]=fn?2:1;
    }
    board_dispatch_hook();
}
static void finish(bool enabled) {
    tick(30);CHECK((usb_registers[0x140/4]&1)!=0);
    tick(1);CHECK((usb_registers[0x140/4]&1)==0 && usb_registers[0x148/4]==0);
    CHECK(ram[0x80584]==1);
    /* Descriptor buffers remain old until synthetic DMA flush completes. */
    CHECK(board_configuration(1)[2]==(enabled?91:131));
    usb_registers[0x1b4/4]=0;
    tick(249);CHECK((usb_registers[0x140/4]&1)==0);
    tick(1);CHECK((usb_registers[0x140/4]&1)!=0 && usb_registers[0x148/4]==0x157);
    /* Native reset cancels DMA before callbacks release old buffers. */
    owned=NULL;event_callback(0,1);event_callback(0,7);
    CHECK(ram[0x80584]==3);
    request(0x26,false,0);CHECK(last_reply[8]==0 && last_reply[15]==enabled && last_reply[16]==enabled && last_reply[17]==0);
}
static void reboot(unsigned profile,bool enabled,uint32_t expected_revision) {
    owned=NULL;ram[0x82ba8]=(uint8_t)profile;
    memset(usb_registers,0,sizeof(usb_registers));usb_registers[0x140/4]=1;usb_registers[0x148/4]=0x157;
    CHECK(board_usb_initialize(0,0xf300c000,stock_usb_event)==0);
    event_callback(0,1);event_callback(0,7);
    request(0x26,false,0);
    CHECK(last_reply[8]==0&&last_reply[15]==enabled&&last_reply[16]==enabled&&last_reply[17]==0&&revision()==expected_revision);
    CHECK(board_configuration(1)[4]==(enabled?4:3)&&board_device_descriptor(0)[12]==(enabled?13:14));
    struct ae64_usb_setup setup={0xc0,0x20,0,4,255};uint8_t *data=NULL;uint32_t length=0;
    CHECK(board_ep0_hook(0,&setup,&data,&length)&&length==(enabled?40u:16u));
}
static void persistence(void) {
    memset(profile_flash,0xff,sizeof(profile_flash));reboot(0,true,0);
    CHECK(gp_storage_append(0,example_profile,true,17,stock_flash_program,profile_flash[0]+GP_STORAGE_OFFSET));
    /* Preserve nonzero Fn colors, all mapping bytes and the native prefix. */
    struct fn_storage colors;fn_storage_clear(&colors,0);
    memset(colors.data,0x56,FN_STORAGE_COLORS);colors.data[FN_STORAGE_COLORS]=7;colors.revision=19;
    memset(profile_flash[0]+FN_STORAGE_OFFSET,0xff,FN_STORAGE_HEADER+FN_STORAGE_BYTES);
    CHECK(fn_storage_append(&colors,stock_flash_program,profile_flash[0]+FN_STORAGE_OFFSET));
    board_fn_load_hook();
    unsigned saves=fn_saves;
    request(0x27,true,0);CHECK(last_reply[8]==0&&fn_saves==saves);
    request(0x27,false,0);CHECK(last_reply[8]==0&&fn_saves==saves+1);finish(false);
    CHECK(!memcmp(profile_flash[0]+FN_STORAGE_OFFSET+FN_STORAGE_HEADER,colors.data,FN_STORAGE_BYTES));
    CHECK(!memcmp(profile_flash[0]+GP_STORAGE_OFFSET+GP_STORAGE_HEADER,example_profile,GP_WIRE_BYTES));
    for(unsigned i=0;i<0x16ac;i++)CHECK(profile_flash[0][i]==0x69);
    reboot(0,false,1);
    /* An empty/different onboard profile must keep the global choice. */
    reboot(3,false,1);board_fn_save_hook();reboot(1,false,1);
    request(0x27,true,1);CHECK(last_reply[8]==0);finish(true);
    reboot(0,true,2);board_fn_save_hook();reboot(3,true,2);
    request(0x27,false,2);CHECK(last_reply[8]==0);finish(false);
    reboot(1,false,3);board_fn_save_hook();reboot(0,false,3);
    /* Invalid profile and flash failure cannot acknowledge a saved change. */
    ram[0x82ba8]=4;request(0x27,true,3);CHECK(last_reply[8]==GP_VENDOR_CONFLICT);
    ram[0x82ba8]=0;fail_flash=true;
    request(0x27,true,3);CHECK(last_reply[8]==GP_VENDOR_STORAGE);fail_flash=false;
    request(0x26,false,0);CHECK(last_reply[15]==0&&last_reply[17]==0&&revision()==3);
    reboot(2,false,3);
    /* Sequence wrap and corrupted records are ignored correctly at boot. */
    memset(profile_flash[2],0xff,0x2000);
    CHECK(gp_usb_storage_append(2,true,UINT32_MAX,stock_flash_program,profile_flash[2]+GP_USB_STORAGE_OFFSET));
    memset(profile_flash[3],0xff,0x2000);
    CHECK(gp_usb_storage_append(3,false,0,stock_flash_program,profile_flash[3]+GP_USB_STORAGE_OFFSET));
    memset(profile_flash[0],0xff,0x2000);memset(profile_flash[1],0xff,0x2000);
    reboot(1,false,0);
    profile_flash[3][GP_USB_STORAGE_OFFSET+12]^=1;reboot(1,true,UINT32_MAX);
}
static unsigned startup_state(void) {
    request(0x2c,false,0);
    CHECK(last_reply[8]==0&&last_reply[9]==2&&last_reply[10]==1);
    return last_reply[11];
}

static void retry_saved_preference_without_write(void) {
    memset(profile_flash,0xff,sizeof(profile_flash));reboot(0,true,0);
    const unsigned saves=fn_saves,programs=flash_program_attempts;
    request(0x27,false,0);CHECK(last_reply[8]==0);
    ram[0x8d2b0]=1;tick(1501); /* Persisted, but ACK never reached the host. */
    request(0x26,false,0);
    CHECK(last_reply[15]==1&&last_reply[17]==0&&revision()==1);
    CHECK(fn_saves==saves+1&&flash_program_attempts>programs);
    const unsigned stored=flash_program_attempts;
    ram[0x8d2b1]=1;
    fail_flash=true;request(0x27,false,1);fail_flash=false;
    CHECK(last_reply[8]==0&&revision()==2);
    finish(false);
    CHECK(fn_saves==saves+1&&flash_program_attempts==stored);
    request(0x2d,false,0);CHECK(last_reply[9]==9&&transport_counter(5)==1);
    board_fn_save_hook(); /* Another save still preserves generation 1. */
    bool enabled;uint32_t generation;
    CHECK(gp_usb_storage_read(profile_flash[0]+GP_USB_STORAGE_OFFSET,0,&enabled,&generation));
    CHECK(!enabled&&generation==1);
    reboot(0,false,1);
    request(0x27,true,1);CHECK(last_reply[8]==0);finish(true);
}

static void startup_falls_back_once(void) {
    static uint8_t saved[sizeof(profile_flash)];
    memset(profile_flash,0xff,sizeof(profile_flash));
    CHECK(gp_usb_storage_append(0,true,23,stock_flash_program,profile_flash[0]+GP_USB_STORAGE_OFFSET));
    fixture();
    memcpy(saved,profile_flash,sizeof(saved));
    const unsigned saves=fn_saves,programs=flash_program_attempts,sent=writes,armed=reads;
    tick(60000); /* VBUS alone must not trigger a disconnect. */
    CHECK(startup_state()==1&&board_configuration(1)[4]==4);
    CHECK(usb_registers[0x1b4/4]==0&&reads==armed&&writes==sent);
    now=UINT32_MAX-3000;
    event_callback(0,1);
    tick(4999);
    CHECK(startup_state()==2&&usb_registers[0x1b4/4]==0);
    event_callback(0,1); /* Retry deadline also survives repeated bus resets. */
    tick(1);
    CHECK(startup_state()==3&&(usb_registers[0x140/4]&1)&&board_configuration(1)[4]==4);
    usb_registers[0x144/4]=0;
    tick(19);CHECK(usb_registers[0x140/4]&1);
    tick(1);CHECK(!(usb_registers[0x140/4]&1)&&usb_registers[0x1b4/4]==UINT32_MAX);
    CHECK(board_configuration(1)[4]==4&&board_device_descriptor(0)[12]==13);
    usb_registers[0x1b4/4]=0;
    usb_registers[0x1b8/4]=1u<<16; /* Old native EP0 DMA is still active. */
    tick(250);CHECK(!(usb_registers[0x140/4]&1)&&board_configuration(1)[4]==4);
    usb_registers[0x1b8/4]=0;tick(1);
    CHECK((usb_registers[0x140/4]&1)&&usb_registers[0x148/4]==0x157);
    CHECK(board_configuration(1)[4]==3&&board_device_descriptor(0)[12]==14);
    event_callback(0,1);event_callback(0,7);
    CHECK(startup_state()==5);
    request(0x26,false,0);CHECK(last_reply[15]==0&&last_reply[16]==0&&last_reply[17]==0&&revision()==23);
    request(0x28,false,0);CHECK(last_reply[13]==0&&last_reply[15]==1);
    event_callback(0,1);tick(30000);
    CHECK(startup_state()==5&&board_configuration(1)[4]==3&&usb_registers[0x1b4/4]==0);
    CHECK(reads==armed&&writes==sent&&fn_saves==saves&&flash_program_attempts==programs);
    CHECK(!memcmp(saved,profile_flash,sizeof(saved)));
    reboot(0,true,23); /* The next cold boot restores the persistent Xbox choice. */
}

static void startup_preserves_working_or_suspended_hosts(void) {
    fixture();event_callback(0,1);tick(4999);event_callback(0,7);
    request(0x26,false,0);CHECK(last_reply[15]==1);
    tick(1);if(owned)complete();
    event_callback(0,1);tick(10000);
    CHECK(startup_state()==4&&usb_registers[0x1b4/4]==0&&board_configuration(1)[4]==4);

    fixture();event_callback(0,1);tick(2000);event_callback(0,5);tick(15000);
    CHECK(startup_state()==2&&usb_registers[0x1b4/4]==0);
    event_callback(0,6);tick(4999);
    CHECK(startup_state()==2);
    tick(1);CHECK(startup_state()==3);
    event_callback(0,7); /* Configuration wins before the actual detach. */
    tick(1);if(owned)complete();
    CHECK(startup_state()==4&&usb_registers[0x1b4/4]==0&&board_configuration(1)[4]==4);
}

static void startup_failures_stay_bounded(void) {
    const unsigned saves=fn_saves,programs=flash_program_attempts;
    fixture();event_callback(0,1);tick(5000);tick(1);
    CHECK(!(usb_registers[0x140/4]&1));
    tick(1000);CHECK(startup_state()==6&&(usb_registers[0x140/4]&1)&&board_configuration(1)[4]==4);
    usb_registers[0x1b4/4]=0;event_callback(0,1);tick(40000);
    CHECK(startup_state()==6&&usb_registers[0x1b4/4]==0);

    fixture();event_callback(0,1);tick(5000);tick(1);
    usb_registers[0x1b4/4]=0;tick(250);tick(10000);
    CHECK(startup_state()==6&&(usb_registers[0x140/4]&1)&&board_configuration(1)[4]==3);
    event_callback(0,1);tick(40000);
    CHECK(startup_state()==6&&usb_registers[0x1b4/4]==0);
    CHECK(fn_saves==saves&&flash_program_attempts==programs);

    CHECK(gp_usb_storage_append(1,false,24,stock_flash_program,profile_flash[1]+GP_USB_STORAGE_OFFSET));
    fixture();event_callback(0,1);tick(30000);
    CHECK(startup_state()==0&&usb_registers[0x1b4/4]==0&&board_configuration(1)[4]==3);
}
int main(void) {
    fixture();descriptors();
    request(0x26,false,0);CHECK(last_reply[8]==0 && last_reply[9]==12 && last_reply[14]==1 && last_reply[15]==1 && revision()==0);
    request(0x27,true,0);CHECK(last_reply[8]==0 && last_reply[17]==0 && revision()==0);
    request(0x27,false,1);CHECK(last_reply[8]==GP_VENDOR_CONFLICT);
    /* USB removal must not interrupt an owned mapping/Fn upload or its CRC
     * validation/commit. Rejected switches leave each owner able to abort. */
    staging_request(false,0x21);CHECK(last_reply[8]==GP_VENDOR_OK);
    staging_request(true,0x31);CHECK(last_reply[8]==GP_VENDOR_CONFLICT);
    staging_request(true,0x34);CHECK(last_reply[8]==GP_VENDOR_CONFLICT);
    /* A failed foreign abort leaves the original owner intact. */
    staging_request(false,0x21);CHECK(last_reply[8]==GP_VENDOR_OK);
    request(0x27,false,0);CHECK(last_reply[8]==GP_VENDOR_CONFLICT);
    staging_request(false,0x24);CHECK(last_reply[8]==GP_VENDOR_OK);
    staging_request(true,0x31);CHECK(last_reply[8]==GP_VENDOR_OK);
    staging_request(false,0x21);CHECK(last_reply[8]==GP_VENDOR_CONFLICT);
    staging_request(false,0x24);CHECK(last_reply[8]==GP_VENDOR_CONFLICT);
    request(0x27,false,0);CHECK(last_reply[8]==GP_VENDOR_CONFLICT);
    staging_request(true,0x34);CHECK(last_reply[8]==GP_VENDOR_OK);
    /* An abandoned upload cannot block the switch forever. */
    staging_request(false,0x21);CHECK(last_reply[8]==GP_VENDOR_OK);
    now+=5001;request(0x27,true,0);CHECK(last_reply[8]==GP_VENDOR_OK && last_reply[17]==0 && revision()==0);
    staging_request(true,0x31);CHECK(last_reply[8]==GP_VENDOR_OK);
    now+=5001;request(0x27,true,0);CHECK(last_reply[8]==GP_VENDOR_OK && last_reply[17]==0 && revision()==0);
    staging_request(true,0x31);CHECK(last_reply[8]==GP_VENDOR_OK);
    now+=5001;staging_request(false,0x21);CHECK(last_reply[8]==GP_VENDOR_OK);
    staging_request(true,0x34);CHECK(last_reply[8]==GP_VENDOR_CONFLICT);
    now+=5001;staging_request(true,0x31);CHECK(last_reply[8]==GP_VENDOR_OK);
    staging_request(true,0x34);CHECK(last_reply[8]==GP_VENDOR_OK);
    uint8_t *q=ram+0x8115c;
    request(0x27,false,0);CHECK(last_reply[8]==0 && last_reply[15]==1 && last_reply[16]==0 && last_reply[17]==1 && revision()==1);
    request(0x27,false,1);CHECK(last_reply[8]==GP_VENDOR_CONFLICT);
    /* No configuration transaction can start after a USB switch is queued. */
    staging_request(false,0x21);CHECK(last_reply[8]==GP_VENDOR_CONFLICT);
    staging_request(true,0x31);CHECK(last_reply[8]==GP_VENDOR_CONFLICT);
    /* Pending ACK ring and EP3 DMA independently block disconnect. */
    ram[0x8d2b0]=1;tick(40);CHECK((usb_registers[0x140/4]&1)!=0);
    /* A pending ACK/detach does not temporarily turn mapped keys into typing. */
    key(15,3500,true);board_scan_hook();CHECK(ram[rec(15)+9]==1 && board_test_report()->lt==0);
    ram[0x8d2b1]=1;usb_registers[0x1b0/4]=1u<<19;tick(1);CHECK((usb_registers[0x140/4]&1)!=0);
    usb_registers[0x1b0/4]=0;usb_registers[0x1b8/4]=1u<<19;tick(1);CHECK((usb_registers[0x140/4]&1)!=0);
    usb_registers[0x1b8/4]=0;finish(false);
    CHECK(board_configuration(1)[4]==3 && board_other_speed(0)[2]==91 && board_device_descriptor(0)[12]==14);
    /* Only the stock descriptor prefix is visible. The appended tail is cleared. */
    CHECK(memcmp(board_configuration(1)+4,ram+0x80318+4,87)==0);
    for(unsigned i=91;i<131;i++)CHECK(board_configuration(1)[i]==0);
    struct ae64_usb_setup s={0xc0,0x20,0,4,255};uint8_t *data=0;uint32_t length=0;
    CHECK(board_ep0_hook(0,&s,&data,&length)&&length==16&&data[8]==0);
    key(15,3500,true);board_scan_hook();CHECK(ram[rec(15)+9]==1 && board_test_report()->lt==0);
    unsigned before=writes;tick(1);CHECK(writes==before);
    request(0x27,true,1);CHECK(last_reply[8]==0 && revision()==2);finish(true);
    CHECK(board_configuration(1)[4]==4 && board_device_descriptor(0)[12]==13);
    CHECK(board_ep0_hook(0,&s,&data,&length)&&length==40&&memcmp(data+18,"XUSB10",6)==0);
    for(unsigned k=0;k<64;k++)key(k,0,false);board_scan_hook();board_scan_hook();key(15,3500,true);board_scan_hook();CHECK(board_test_report()->lt==255);
    /* Missing SOF cannot hang the scheduler; fall back after 20ms. */
    owned=NULL;request(0x27,false,2);tick(30);usb_registers[0x144/4]=0;tick(19);CHECK(usb_registers[0x140/4]&1);tick(1);CHECK(!(usb_registers[0x140/4]&1));usb_registers[0x1b4/4]=0;tick(250);owned=NULL;event_callback(0,1);event_callback(0,7);
    /* Malformed requests never start a transition. */
    request(0x27,true,3);q[15]=1;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT);
    /* Let the already accepted transition complete, then exercise ACK timeout. */
    finish(true);request(0x27,false,4);ram[0x8d2b0]++;tick(1501);request(0x26,false,0);CHECK(last_reply[15]==1&&last_reply[16]==1&&last_reply[17]==0);
    request(0x28,false,0);CHECK(last_reply[9]==45&&last_reply[13]==1&&last_reply[15]==0&&last_reply[17]==3);
    /* A failed endpoint flush must retain descriptor bytes and restore native
     * write eligibility. There is no unbounded wait and no partial persona. */
    ram[0x8d2b1]=ram[0x8d2b0];
    if(owned)complete();
    request(0x27,false,5);CHECK(last_reply[8]==0);tick(30);tick(1);
    uint8_t descriptor[18];memcpy(descriptor,board_device_descriptor(0),18);
    tick(250);CHECK(!(usb_registers[0x140/4]&1));
    CHECK(memcmp(descriptor,board_device_descriptor(0),18)==0&&ram[0x80584]==1);
    unsigned recovered=writes;
    tick(750);CHECK((usb_registers[0x140/4]&1)&&ram[0x80584]==3);
    CHECK(writes==recovered+1);complete();
    request(0x26,false,0);CHECK(last_reply[15]==1&&last_reply[16]==1&&last_reply[17]==0);
    request(0x28,false,0);CHECK(last_reply[13]==1&&last_reply[15]==0&&last_reply[17]==4);
    tick(1);CHECK(writes==recovered+2);complete();
    request(0x28,false,0);CHECK(last_reply[31]!=0);
    request(0x27,false,6);CHECK(last_reply[8]==0);
    tick(30);tick(1);usb_registers[0x1b4/4]=0;tick(250);
    request(0x28,false,0);CHECK(last_reply[16]==4&&last_reply[17]==1);
    tick(10000);request(0x28,false,0);CHECK(last_reply[16]==0&&last_reply[17]==5);
    event_callback(0,1);event_callback(0,7);
    request(0x28,false,0);CHECK(last_reply[17]==2);
    staging_request(true,0x31);CHECK(last_reply[8]==GP_VENDOR_OK);
    ram[0x82ba8]=1;board_fn_load_hook();
    staging_request(true,0x31);CHECK(last_reply[8]==GP_VENDOR_OK);
    staging_request(true,0x34);CHECK(last_reply[8]==GP_VENDOR_OK);
    persistence();
    missing_in_completion();
    missing_completion_with_queued_buttons();
    prime_timeout_with_late_completion();
    prime_timeout_without_completion();
    reset_with_owned_transfers();
    retry_out_submission();
    transport_session_evidence();
    retry_saved_preference_without_write();
    startup_falls_back_once();
    startup_preserves_working_or_suspended_hosts();
    startup_failures_stay_bounded();
    printf("PASS: %u synthetic USB startup fallback, persona, recovery, DMA ownership, and OUT retry checks; no hardware accessed.\n",checks);
    return 0;
}

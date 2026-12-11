/* Profile Cycle lifecycle with native HAL stubs. SPDX-License-Identifier: MIT */
#define AE64_TEST_NATIVE_PROFILE
#define main board_fixture_tests
#include "test_board.c"
#undef main

void board_profile_cycle(uintptr_t);
void board_profile_deferred(void);
void board_profile_note_release(uintptr_t);

#define ACTIVE_SLOT 0x82ba8u
#define DEFERRED_FLAGS 0x8d2d4u
#define SCAN_FLAGS 0x8d2d0u
#define CYCLE_ACTION 0xf204u

static unsigned selections,loads,slot_to_load,hid_presses,suppressed_dispatch,advanced_calls;
static bool native_pending;
static unsigned layer;
static uint16_t actions[4][4][64];

static void select_slot(unsigned next,const uint8_t *press) {
    CHECK(press[9]==1 && next<4);
    selections++;
    native_pending=true;
    slot_to_load=next;
    ram[ACTIVE_SLOT]=(uint8_t)next;
    ram[DEFERRED_FLAGS]|=0x88;
}

void stock_profile_one(const uint8_t *press) { select_slot(0,press); }
void stock_profile_two(const uint8_t *press) { select_slot(1,press); }
void stock_profile_three(const uint8_t *press) { select_slot(2,press); }
void stock_profile_four(const uint8_t *press) { select_slot(3,press); }
void stock_profile_deferred(void) {
    if(native_pending) {
        CHECK(ram[ACTIVE_SLOT]==slot_to_load);
        native_pending=false;
        ram[DEFERRED_FLAGS]&=(uint8_t)~0x88u;
        board_fn_load_hook();
        loads++;
    }
}

static void record_press(uint32_t usage,uint32_t owner) {
    CHECK(usage>=4 && owner>=1);
    hid_presses++;
}

static void advanced_event(uintptr_t address,uintptr_t settings,uint32_t owner) {
    (void)address;(void)settings;(void)owner;
    advanced_calls++;
}

static void native_key_pass(void) {
    for(unsigned source=0;source<64;source++) {
        const uintptr_t address=rec(source);
        const unsigned flags=ram[address];
        /* Model the factory delayed gate separately from the event pass. */
        if(ram[address+0x38]||ram[address+0x34])suppressed_dispatch++;
        if(!(flags&0x82u)||ram[address+9]!=1)continue;
        ram[address]&=(uint8_t)~0x80u;
        unsigned resolved_layer=layer,slot=ram[ACTIVE_SLOT];
        CHECK(slot<4);
        uint16_t action=actions[slot][resolved_layer][source];
        while(action==1 && resolved_layer)action=actions[slot][--resolved_layer][source];
        board_key_context(address);
        action=(uint16_t)board_key_action(address,action);
        if(action==CYCLE_ACTION)board_profile_cycle(address);
        else if(action>=4)board_key_press_action(action,source+1);
    }
}

static void all_cycle(unsigned source) {
    for(unsigned slot=0;slot<4;slot++)for(unsigned l=0;l<4;l++)
        actions[slot][l][source]=CYCLE_ACTION;
}

static void setup(void) {
    memset(profile_flash,0xff,sizeof(profile_flash));
    fixture();
    uint8_t wire[GP_WIRE_BYTES];memcpy(wire,example_profile,sizeof(wire));
    wire[5]=GP_OFF;
    CHECK(board_test_install(wire));
    selections=loads=slot_to_load=hid_presses=suppressed_dispatch=advanced_calls=layer=0;
    native_pending=false;
    memset(actions,0,sizeof(actions));
    all_cycle(16);
    process_model=native_key_pass;
    press_model=record_press;
    advanced_model=advanced_event;
}

static void edge(unsigned source,unsigned event,bool down) {
    const uintptr_t address=rec(source);
    key(source,down?3000:0,down);
    ram[address+9]=(uint8_t)event;
    ram[address]|=0x80;
    if(event==11)board_profile_note_release(address);
}

static void run_task(void) {
    board_key_process_hook();
    board_profile_deferred();
}

static void complete_press(unsigned source,unsigned expected) {
    edge(source,1,true);
    run_task();
    if(ram[ACTIVE_SLOT]!=expected)
        fprintf(stderr,"Slot %u, expected %u after %u switches at tick %lu\n",ram[ACTIVE_SLOT],expected,selections,(unsigned long)now);
    CHECK(ram[ACTIVE_SLOT]==expected);
    edge(source,11,false);
    run_task();
}

static void cycling_and_hold(void) {
    setup();
    for(unsigned i=0;i<12;i++)complete_press(16,(i+1)&3u);
    CHECK(selections==12 && loads==12 && hid_presses==0);
    edge(16,1,true);
    run_task();
    CHECK(ram[ACTIVE_SLOT]==1 && selections==13);
    for(unsigned i=0;i<128;i++) {
        /* Held Fn state or a stale event must not replay the cycle. */
        edge(16,i%3==0?1:2,true);
        run_task();
        CHECK(ram[ACTIVE_SLOT]==1 && selections==13);
    }
    edge(16,0,false);
    run_task();
    edge(16,1,true);
    run_task();
    CHECK(selections==13);
    edge(16,11,false);
    run_task();
    complete_press(16,2);
    CHECK(selections==14);
}

static void layers_multiple_and_profile_reset(void) {
    for(unsigned l=0;l<4;l++) {
        setup();layer=l;
        memset(actions,0,sizeof(actions));
        actions[0][l][16]=CYCLE_ACTION;
        edge(16,1,true);
        run_task();
        CHECK(selections==1 && ram[ACTIVE_SLOT]==1);
        actions[1][l][16]=4;
        const uintptr_t address=rec(16);
        ram[address+0x38]=1;ram[address+0x34]=1;
        board_keyboard_reset_hook();
        board_fn_load_hook();
        edge(16,1,true);
        board_advanced_key_hook(address,0x84f28,10);
        run_task();
        CHECK(hid_presses==0 && suppressed_dispatch==0 && advanced_calls==0);
        edge(16,11,false);
        run_task();
        edge(16,1,true);
        run_task();
        CHECK(hid_presses==1);
    }
    setup();layer=3;
    actions[0][3][16]=actions[0][2][16]=actions[0][1][16]=1;
    all_cycle(40); /* Sparse Enter position. */
    edge(16,1,true);edge(40,1,true);
    run_task();
    CHECK(selections==1 && ram[ACTIVE_SLOT]==1);
    run_task();
    CHECK(selections==2 && loads==2 && ram[ACTIVE_SLOT]==2);
    edge(16,11,false);edge(40,2,true);
    run_task();
    edge(40,1,true);
    run_task();
    CHECK(selections==2);
    complete_press(16,3);
    edge(40,11,false);
    run_task();
    complete_press(40,0);
    CHECK(selections==4);
}

static unsigned lease(unsigned op,unsigned slot,uint32_t token,unsigned sequence) {
    uint8_t q[64]={0x10,0x3d,1,(uint8_t)sequence,'A','G','P','1',(uint8_t)op,5,(uint8_t)slot,
        (uint8_t)token,(uint8_t)(token>>8),(uint8_t)(token>>16),(uint8_t)(token>>24)};
    memcpy(ram+0x8115c,q,sizeof(q));
    board_dispatch_hook();
    CHECK(!memcmp(last_reply,q,8) && !last_reply[9]);
    return last_reply[8];
}

static void native_request(unsigned family,unsigned command,unsigned sub) {
    uint8_t q[64]={(uint8_t)family,(uint8_t)command,(uint8_t)sub};
    memcpy(ram+0x8115c,q,sizeof(q));
    board_dispatch_hook();
}

static void conflicts(void) {
    const uint32_t token=0xa53c1234;
    setup();
    CHECK(lease(2,0,token,1)==GP_VENDOR_FORMAT);
    CHECK(lease(1,4,token,2)==GP_VENDOR_FORMAT);
    CHECK(lease(1,0,0,3)==GP_VENDOR_FORMAT);
    CHECK(lease(1,1,token,4)==GP_VENDOR_CONFLICT);
    CHECK(lease(1,0,token,5)==GP_VENDOR_OK);
    CHECK(lease(1,0,token+1,6)==GP_VENDOR_CONFLICT);
    CHECK(lease(0,0,token+1,7)==GP_VENDOR_CONFLICT);
    native_request(3,4,0);
    complete_press(16,0);
    CHECK(selections==0);
    now=4999;
    CHECK(lease(1,0,token,8)==GP_VENDOR_OK);
    now=5001;
    complete_press(16,0);
    CHECK(selections==0);
    CHECK(lease(0,0,token,9)==GP_VENDOR_OK);
    complete_press(16,1);

    /* An earlier vendor writer takes precedence over an edge already
     * enqueued by the preceding input pass of this same task iteration. */
    edge(16,1,true);
    board_key_process_hook();
    native_request(3,2,0);
    board_profile_deferred();
    CHECK(selections==1 && ram[ACTIVE_SLOT]==1);
    edge(16,11,false);
    run_task();
    CHECK(lease(1,1,token,10)==GP_VENDOR_CONFLICT);
    now+=5001;
    native_request(2,3,1); /* Read-only profile polling never extends it. */
    complete_press(16,2);

    /* A stock delayed save can outlive a lease release. */
    ram[0x8d274]=1;
    complete_press(16,2);
    ram[0x8d274]=0;
    ram[SCAN_FLAGS]=4; /* Native calibration veto. */
    complete_press(16,2);
    ram[SCAN_FLAGS]=0;
    ram[DEFERRED_FLAGS]=0x80; /* Already queued native profile operation. */
    CHECK(lease(1,2,token,11)==GP_VENDOR_CONFLICT);
    complete_press(16,2);
    ram[DEFERRED_FLAGS]=0;
    complete_press(16,3);
    CHECK(selections==3);
}

static void release_scope_and_clock_wrap(void) {
    setup();
    board_profile_cycle(rec(16)+1u);
    board_profile_cycle(UINTPTR_MAX);
    board_profile_cycle(0x82bb8);
    edge(16,2,true);
    board_profile_cycle(rec(16));
    board_profile_deferred();
    CHECK(!selections);
    now=UINT32_MAX-20u;
    CHECK(lease(1,0,0x1234,14)==GP_VENDOR_OK);
    now=60;
    complete_press(16,0);
    now=5000;
    complete_press(16,1);
    event_callback(0,5); /* Native suspend. */
    complete_press(16,1);
    event_callback(0,6);
    complete_press(16,2);
    setup(); /* Fresh boot zeroes the volatile ownership and lease. */
    complete_press(16,1);
}

int main(void) {
    cycling_and_hold();
    layers_multiple_and_profile_reset();
    conflicts();
    release_scope_and_clock_wrap();
    printf("PASS: %u Profile Cycle checks; slot rotation, logical release, finite leases, native conflicts and reset lifetime. Synthetic keyboard only.\n",checks);
    return 0;
}

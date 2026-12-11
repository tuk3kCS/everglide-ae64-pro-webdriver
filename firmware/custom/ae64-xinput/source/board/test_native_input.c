/* Native-output phase/context regression, synthetic RAM only. SPDX-License-Identifier: MIT */
#define AE64_ROLLOVER_ENTRY rollover_tests
#include "test_rollover.c"
#ifdef AE64_LEGACY_INPUT
void board_key_context(uintptr_t address){(void)address;}
void board_keyboard_press_hook(uint32_t usage,uint32_t owner){stock_keyboard_press_original(usage,owner);}
void board_keyboard_release_hook(uint32_t usage,uint32_t owner){stock_keyboard_release_original(usage,owner);}
void board_advanced_key_hook(uintptr_t r,uintptr_t p,uint32_t owner){stock_advanced_key_original(r,p,owner);}
uint32_t board_key_action(uintptr_t r,uint32_t action){(void)r;return action;}
void board_key_process_hook(void){stock_key_process();}
#endif
static bool ledger[256][256];
static unsigned appends;
static void append(uint32_t usage,uint32_t owner){CHECK(usage<256&&owner<256);ledger[usage][owner]=true;appends++;}
static void remove_key(uint32_t usage,uint32_t owner){CHECK(usage<256&&owner<256);ledger[usage][owner]=false;}
static bool any_usage(unsigned usage){for(unsigned i=0;i<256;i++)if(ledger[usage][i])return true;return false;}
static unsigned source_key,source_usage,source_token;
static void native_emit(void) {
    board_key_context(rec(source_key));
    /* Native later/timed phases can produce a press and enqueue immediately,
     * after the board's post-scan event rewrite. The common append must gate it. */
    board_keyboard_press_hook(source_usage,source_token);
}
static void advanced_emit(uintptr_t r,uintptr_t p,uint32_t token){(void)r;(void)p;board_keyboard_press_hook(source_usage,token);}
static void input_setup(void) {
    setup_wasd();scan_model=NULL;memset(ledger,0,sizeof(ledger));appends=0;
    press_model=append;release_model=remove_key;process_model=native_emit;advanced_model=advanced_emit;
    /* T (physical19), independent LT, as reported by the user. */
    wasd_wire[16]=19;wasd_wire[18]=200;wasd_wire[19]=0;
    wasd_wire[20]=0x80;wasd_wire[21]=0x0c;wasd_wire[22]=0xee;wasd_wire[23]=0x0c;
    CHECK(board_test_install(wasd_wire));
}
static void spam(void) {
    input_setup();const unsigned keys[5]={16,29,30,31,19},usages[5]={26,4,22,7,23};
    for(unsigned i=0;i<1200;i++)for(unsigned j=0;j<5;j++) {
        source_key=keys[j];source_usage=usages[j];source_token=8+j;
        key(source_key,3200,true);now++;board_scan_hook();unsigned before=appends;
        board_key_process_hook();CHECK(appends==before&&!any_usage(source_usage));
        board_advanced_key_hook(rec(source_key),perf(source_key),source_token);
        CHECK(appends==before&&!any_usage(source_usage));
        key(source_key,0,false);now++;board_scan_hook();board_key_process_hook();
        CHECK(appends==before&&!any_usage(source_usage));
    }
}
static void aliases_and_context(void) {
    input_setup();source_key=3;source_usage=4;source_token=8;
    /* Native tokens collide: row1,col3 and row3,col1 both yield8. Both physical
     * sources also intentionally emit A. A mapped source must not erase alias. */
    board_key_process_hook();CHECK(any_usage(4));
    source_key=29;unsigned before=appends;board_key_process_hook();CHECK(appends==before&&any_usage(4));
    board_key_context(rec(29));board_keyboard_release_hook(4,8);CHECK(any_usage(4));
    board_key_context(rec(3));board_keyboard_release_hook(4,8);CHECK(!any_usage(4));
    source_key=0;source_usage=225;source_token=2;board_key_process_hook();CHECK(any_usage(225));
    board_key_context(rec(0));board_keyboard_release_hook(225,2);CHECK(!any_usage(225));
    /* No physical source is retained after the native action processor returns. */
    source_key=29;source_usage=4;board_key_process_hook();before=appends;
    board_keyboard_press_hook(4,240);CHECK(appends==before+1&&ledger[4][240]);
    board_key_context(0);board_keyboard_release_hook(4,240);CHECK(!ledger[4][240]);
    /* Invalid/misaligned/phantom records cannot select an unrelated physical key. */
    board_key_context(rec(29)+1);board_keyboard_press_hook(4,240);CHECK(ledger[4][240]);
    board_key_context(0x82bb8);board_keyboard_release_hook(4,240);CHECK(!ledger[4][240]);
    wasd_wire[5]=GP_MIXED;CHECK(board_test_install(wasd_wire));source_key=29;source_token=8;
    board_key_process_hook();CHECK(any_usage(4));
    wasd_wire[5]=GP_CONTROLLER_ONLY;CHECK(board_test_install(wasd_wire));
    board_key_context(rec(29));board_keyboard_release_hook(4,8);CHECK(!any_usage(4));
    wasd_wire[5]=GP_OFF;CHECK(board_test_install(wasd_wire));board_key_process_hook();CHECK(any_usage(4));
}
static void every_record_byte(void) {
    input_setup();
    wasd_wire[5]=GP_OFF;
    CHECK(board_test_install(wasd_wire));
    unsigned owners[6*21]={0};
    const uintptr_t base=0x82bb8;
    for(unsigned key_id=0;key_id<64;key_id++)owners[(rec(key_id)-base)/0x48u]=key_id+1u;
    for(unsigned slot=0;slot<6u*21u;slot++)for(unsigned byte=0;byte<0x48u;byte++) {
        const uintptr_t address=base+slot*0x48u+byte;
        const unsigned owner=(!byte&&owners[slot])?owners[slot]:240u;
        board_key_context(address);
        board_keyboard_press_hook(4,240);
        CHECK(ledger[4][owner]);
        board_keyboard_release_hook(4,240);
        CHECK(!ledger[4][owner]);
    }
    const uintptr_t out_of_range[]={0,base-1,base+6u*21u*0x48u,UINTPTR_MAX};
    for(unsigned i=0;i<sizeof(out_of_range)/sizeof(out_of_range[0]);i++) {
        board_key_context(out_of_range[i]);
        board_keyboard_press_hook(4,240);
        CHECK(ledger[4][240]);
        board_keyboard_release_hook(4,240);
        CHECK(!ledger[4][240]);
    }
    CHECK(appends==6u*21u*0x48u+4u);
}
static unsigned fn_key,fn_action,fn_event;
static uint32_t resolved;
static void native_fn_event(void) {
    unsigned r=rec(fn_key);ram[r+9]=(uint8_t)fn_event;
    board_key_context(r);resolved=board_key_action(r,fn_action);
    /* Native F1xx action handling uses press1 and idle0, not normal key-up11. */
    if(resolved>=0xf100&&resolved<=0xf103) {
        unsigned layer=resolved&3;
        if(ram[r+9]==1){ram[0x82b9d]=(uint8_t)layer;ram[0x82b9e + layer]=1;ram[0x8d2d0]|=0x20;}
        if(ram[r+9]==0){for(unsigned i=layer;i<=3;i++)ram[0x82b9e + i]=0;ram[0x82b9d]=0;ram[0x8d2d0]&=(uint8_t)~0x20u;}
    }
}
static void fn_edge(unsigned key_id,unsigned action,unsigned event,bool down) {
    fn_key=key_id;fn_action=action;fn_event=event;key(key_id,down?3200:0,down);
    board_key_process_hook();
}
static void sparse_matrix(void) {
    input_setup();
    /* A trigger assigned to physical Fn must read row5,col10, not phantom5. */
    wasd_wire[16]=60;CHECK(board_test_install(wasd_wire));
    board_scan_hook();board_scan_hook();key(60,3200,true);board_scan_hook();
    CHECK(board_test_report()->lt>0);
    CHECK(ram[0x82bb8+5*0x5e8+10*0x48+9]==1);
    CHECK(ram[0x82bb8+5*0x5e8+5*0x48+9]==0);
    key(60,0,false);board_scan_hook();CHECK(board_test_report()->lt==0);
    /* Every lower-row hole must leave context-free source owners unchanged. */
    const uint8_t holes[][2]={{3,12},{4,1},{5,3},{5,4},{5,5},{5,7},{5,8},{5,11}};
    for(unsigned i=0;i<sizeof(holes)/sizeof(holes[0]);i++) {
        unsigned address=0x82bb8+holes[i][0]*0x5e8+holes[i][1]*0x48;
        board_key_context(address);board_keyboard_press_hook(4,240);CHECK(ledger[4][240]);
        board_keyboard_release_hook(4,240);CHECK(!ledger[4][240]);
    }
    input_setup();process_model=native_fn_event;
    const unsigned lower_keys[]={40,42,54,57,58,59,60,61,62,63};
    for(unsigned i=0;i<sizeof(lower_keys)/sizeof(lower_keys[0]);i++)for(unsigned layer=1;layer<=3;layer++) {
        fn_edge(lower_keys[i],0xf100+layer,1,true);CHECK(ram[0x82b9d]==layer);
        fn_edge(lower_keys[i],4,11,false);CHECK(resolved==0xf100+layer&&!ram[0x82b9d]&&!(ram[0x8d2d0]&0x20));
    }
}
static void fn_momentary(void) {
    input_setup();process_model=native_fn_event;
    for(unsigned layer=1;layer<=3;layer++)for(unsigned key_id=0;key_id<64;key_id++) {
        if(key_id==16||key_id==19||key_id==29||key_id==30||key_id==31)continue;
        p16(0x8d260,800);p16(0x8d262,0);
        fn_edge(key_id,0xf100+layer,1,true);
        CHECK(ram[0x82b9d]==layer&&(ram[0x8d2d0]&0x20)&&!ram[0x8d260]&&!ram[0x8d261]);
        fn_edge(key_id,4,2,true);CHECK(resolved==0xf100+layer&&ram[0x82b9d]==layer);
        fn_edge(key_id,4,11,false);CHECK(resolved==0xf100+layer&&ram[0x82b9d]==0&&!(ram[0x8d2d0]&0x20));
    }
    fn_edge(17,0xf102,1,true);fn_edge(18,0xf103,1,true);CHECK(ram[0x82b9d]==3);
    fn_edge(17,4,11,false);CHECK(ram[0x82b9d]==3&&(ram[0x8d2d0]&0x20));
    fn_edge(18,4,11,false);CHECK(!ram[0x82b9d]&&!(ram[0x8d2d0]&0x20));
    fn_edge(17,0xf102,1,true);fn_edge(18,0xf102,1,true);
    fn_edge(17,4,11,false);CHECK(ram[0x82b9d]==2);
    fn_edge(18,4,11,false);CHECK(!ram[0x82b9d]);
    fn_edge(17,0xf102,1,true);fn_edge(63,0xf103,1,true);
    CHECK(ram[0x82b9d]==3);
    fn_edge(18,0xf100,1,true);CHECK(resolved==0xf100&&!ram[0x82b9d]&&!(ram[0x8d2d0]&0x20));
    fn_edge(17,4,11,false);CHECK(resolved==4&&!ram[0x82b9d]);
    fn_edge(63,4,11,false);CHECK(resolved==4&&!ram[0x82b9d]);
    fn_edge(29,0xf102,1,true);CHECK(resolved==0&&!(ram[0x8d2d0]&0x20));
    fn_edge(17,0xf102,1,true);key(17,0,false);process_model=NULL;board_key_process_hook();
    CHECK(!ram[0x82b9d]&&!(ram[0x8d2d0]&0x20));
    process_model=native_fn_event;fn_edge(17,0xf102,1,true);
    ram[0x82ba8]=1;board_fn_load_hook();
    fn_edge(17,4,11,false);CHECK(resolved==0xf102&&!ram[0x82b9d]&&!(ram[0x8d2d0]&0x20));
}
static void fn_repairs_native_bytes(void) {
    input_setup();process_model=native_fn_event;
    fn_edge(17,0xf101,1,true);
    fn_edge(63,0xf103,1,true);
    process_model=NULL;
    /* Simulate inconsistent native state after a keymap transition. */
    memset(ram+0x82b9e,0xa5,4);
    ram[0x82b9d]=0xff;
    ram[0x8d2d0]&=(uint8_t)~0x20u;
    ram[0x8d2d3]=0x80;
    p16(0x82ba2,0x5d6c);
    board_key_process_hook();
    CHECK(ram[0x82b9d]==1 && (ram[0x8d2d0]&0x20));
    CHECK(!memcmp(ram+0x82b9e,(const uint8_t[]){0,1,0,1},4));
    CHECK(ram[0x82ba2]==0x6c && ram[0x82ba3]==0x5d && ram[0x8d2d3]==0x80);
    CHECK(!ram[0x8d260]&&!ram[0x8d261]);

    /* A native logical release can occur with nonzero physical travel. */
    key(17,2000,false);
    board_key_process_hook();
    CHECK(ram[0x82b9d]==3 && (ram[0x8d2d0]&0x20));
    CHECK(!memcmp(ram+0x82b9e,(const uint8_t[]){0,0,0,1},4));
    key(63,2000,false);
    board_key_process_hook();
    CHECK(ram[0x82b9d]==0 && !(ram[0x8d2d0]&0x20) && ram[0x8d2d3]==0x80);
    CHECK(!memcmp(ram+0x82b9e,(const uint8_t[]){0,0,0,0},4));
}
int main(void) {
#ifdef AE64_FN_ONLY
    (void)&spam;(void)&aliases_and_context;sparse_matrix();fn_momentary();
#else
    spam();aliases_and_context();sparse_matrix();fn_momentary();
#endif
    fn_repairs_native_bytes();
    every_record_byte();
    input_setup();
    key(29,3000,true);board_scan_hook();
    uint8_t mixed[GP_WIRE_BYTES];memcpy(mixed,wasd_wire,sizeof(mixed));mixed[5]=GP_MIXED;
    CHECK(board_test_install(mixed));
    unsigned before=appends;
    board_key_context(rec(29));board_keyboard_press_hook(4,8);CHECK(appends==before);
    key(29,0,false);process_model=NULL;board_key_process_hook();
    key(29,3000,true);board_key_context(rec(29));board_keyboard_press_hook(4,8);
    CHECK(appends==before+1);
    printf("PASS: exact physical append/release gates, 6000 spam cycles, colliding-owner aliases, held-key rearm, scoped timed/direct contexts, all 9,072 record bytes, Fn0-3 origins and immediate RGB deadline; %u checks.\n",checks);return 0;
}

/* Fn continuity, pinned stock report shape and native dispatch model. SPDX-License-Identifier: MIT */
#define AE64_ROLLOVER_ENTRY rollover_tests
#include "test_rollover.c"
#include "gp_storage.h"
#include "stock_runtime_abi.h"

enum {
    W_KEY=16, A_KEY=29, S_KEY=30, SHIFT_KEY=41, ONE_KEY=1, AUX_KEY=17, ALIAS_KEY=32,
    FN1_KEY=60, FN2_KEY=61, FN3_KEY=62, W_USAGE=0x1a, S_USAGE=0x16, A_USAGE=4, F1_USAGE=0x3a,
    F2_USAGE=0x3b, SHIFT_USAGE=0xe1, B_USAGE=5, C_USAGE=6,
    BOOT_REPORT=KEYBOARD_REPORT_FLAGS+1, NKRO_REPORT=KEYBOARD_REPORT_FLAGS+9,
    KEY_EVENT_DOWN=1, KEY_EVENT_HELD=2, KEY_EVENT_UP=11, NATIVE_MACRO_OWNER=240
};

static uint16_t layers[4][64];
static bool use_stock_cleanup, boot_report, suspend_wire, expect_w;
static bool main_advanced[64];
static unsigned active_key, report_count, premature_w_frames, native_w_appends;
static unsigned advanced_presses, advanced_releases, macro_starts, macro_stops;
static uint8_t host_report[17];

static uint32_t ledger_count(void) {
    uint32_t count;
    memcpy(&count,ram+STOCK_KEYBOARD_LEDGER_COUNT,sizeof(count));
    return count;
}

static void set_ledger_count(uint32_t count) {
    memcpy(ram+STOCK_KEYBOARD_LEDGER_COUNT,&count,sizeof(count));
    ram[STOCK_KEYBOARD_LEDGER_DIRTY]=1;
}

static void append_usage(uint32_t usage,uint32_t owner) {
    uint8_t *ledger=ram+STOCK_KEYBOARD_LEDGER;
    const uint32_t count=ledger_count();
    if(usage==W_USAGE&&owner==W_KEY+1)native_w_appends++;
    for(uint32_t i=0;i<count;i++)if(ledger[2*i]==usage&&ledger[2*i+1]==owner)return;
    CHECK(count<128);
    ledger[2*count]=(uint8_t)usage;
    ledger[2*count+1]=(uint8_t)owner;
    set_ledger_count(count+1);
}

static void remove_usage(uint32_t usage,uint32_t owner) {
    uint8_t *ledger=ram+STOCK_KEYBOARD_LEDGER;
    const uint32_t count=ledger_count();
    for(uint32_t i=0;i<count;i++)if(ledger[2*i]==usage&&ledger[2*i+1]==owner) {
        memmove(ledger+2*i,ledger+2*(i+1),2*(count-i-1));
        set_ledger_count(count-1);
        return;
    }
}

static bool report_has_usage(const uint8_t *report,uint8_t usage) {
    if(usage>=0xe0&&usage<=0xe7)return (report[boot_report?0:16]&(1u<<(usage-0xe0)))!=0;
    if(boot_report) {
        for(unsigned i=2;i<8;i++)if(report[i]==usage)return true;
        return false;
    }
    if(usage<4||usage>0x70)return false;
    const unsigned bit=usage-4;
    return (report[1+bit/8]&(1u<<(bit%8)))!=0;
}

static bool host_has(uint8_t usage) { return report_has_usage(host_report,usage); }

/* Model composer 0x80025994 and scheduler 0x800263F4 separately. Fn's stock
 * reset can queue the zeroed working bytes without visiting the composer. */
static void compose_keyboards(void) {
    uint8_t *boot=ram+BOOT_REPORT, *nkro=ram+NKRO_REPORT;
    memset(boot,0,8);
    memset(nkro,0,17);
    nkro[0]=1;
    unsigned next_boot=2;
    for(uint32_t i=0;i<ledger_count();i++) {
        const unsigned usage=ram[STOCK_KEYBOARD_LEDGER+2*i];
        if(usage>=0xe0&&usage<=0xe7) {
            boot[0]|=(uint8_t)(1u<<(usage-0xe0));
            nkro[16]=boot[0];
        } else if(usage>=4&&usage<=0x70) {
            if(boot_report&&!report_has_usage(boot,(uint8_t)usage)) {
                CHECK(next_boot<8);
                boot[next_boot++]=(uint8_t)usage;
            }
            const unsigned bit=usage-4;
            nkro[1+bit/8]|=(uint8_t)(1u<<(bit%8));
        }
    }
}

static void native_report_compose(void) {
    compose_keyboards();
    ram[KEYBOARD_REPORT_FLAGS]|=boot_report?1:2;
}

#ifdef AE64_NATIVE_USB
static void managed_layer_receive(unsigned kind,const uint8_t *bytes,unsigned length) {
    CHECK(kind==(boot_report?0u:1u));
    CHECK(length==(boot_report?8u:17u));
    memcpy(host_report,bytes,length);
    report_count++;
    if(expect_w&&!report_has_usage(bytes,W_USAGE))premature_w_frames++;
}
static void layer_managed_service(void) {
    if(suspend_wire)return;
    board_native_usb_consume();
    for(unsigned ep=0;ep<2u;ep++)if(managed_dma[ep].owned)complete_managed(ep,0x8000u);
}
#endif

static void native_report_schedule(void) {
    const uint8_t format=boot_report?1:2;
#ifndef AE64_INPUT_CONCURRENCY
    if(ram[STOCK_KEYBOARD_LEDGER_DIRTY]) {
        native_report_compose();
        ram[STOCK_KEYBOARD_LEDGER_DIRTY]=0;
    }
#endif
    if(suspend_wire||!(ram[KEYBOARD_REPORT_FLAGS]&format))return;
    ram[KEYBOARD_REPORT_FLAGS]&=(uint8_t)~format;
    const uint8_t *next=ram+(boot_report?BOOT_REPORT:NKRO_REPORT);
    const unsigned length=boot_report?8:17;
    if(!boot_report) {
        CHECK(next[0]==1);
        if(ram[KEYBOARD_NKRO_CACHE_VALID]&&!memcmp(host_report,next,length))return;
    }
#ifdef AE64_NATIVE_USB
    if(!board_native_usb_push(boot_report?KEYBOARD_BOOT_RING:KEYBOARD_NKRO_RING,next))return;
#endif
    if(!boot_report)ram[KEYBOARD_NKRO_CACHE_VALID]=1;
#ifndef AE64_NATIVE_USB
    memcpy(host_report,next,length);
    report_count++;
    if(expect_w&&!report_has_usage(next,W_USAGE))premature_w_frames++;
#endif
}

static void stock_fn_cleanup_model(void) {
    /* 0x80025938 clears both ledgers and count. 0x80025584 resets the
     * working keyboard reports/cache and sets all five report flags. */
    stock_keyboard_reset_original();
    memset(ram+BOOT_REPORT,0,8);
    memset(ram+NKRO_REPORT+1,0,16);
    ram[NKRO_REPORT]=1;
    ram[KEYBOARD_NKRO_CACHE_VALID]=0;
    ram[KEYBOARD_REPORT_FLAGS]|=0x1f;
    for(unsigned row=0;row<6;row++)for(unsigned col=0;col<21;col++) {
        const unsigned r=RECORD_BASE+row*STOCK_RECORD_ROW_STRIDE+col*STOCK_RECORD_COLUMN_STRIDE;
        memset(ram+r+0x34,0,4);
        ram[r]&=(uint8_t)~2u;
    }
}

static void native_adv_model(uintptr_t address,uintptr_t settings,uint32_t owner) {
    (void)settings;
    const unsigned event=ram[address+9];
    /* A native advanced action may emit several usages for one key. Its
     * direct calls bypass the ordinary press-time lock by design. */
    if(event==KEY_EVENT_DOWN) {
        advanced_presses++;
        stock_key_press_action(B_USAGE,owner);
        stock_key_press_action(C_USAGE,owner);
    } else if(event==KEY_EVENT_UP) {
        advanced_releases++;
        stock_key_release_action(B_USAGE,owner);
        stock_key_release_action(C_USAGE,owner);
    }
}

static void native_macro_model(uintptr_t r,uint32_t event) {
    /* Model the observable state/owner of a pending native macro. Native
     * Fn release still cancels it and clears its nonordinary ledger entry. */
    board_key_context(0);
    if(event==KEY_EVENT_DOWN) {
        macro_starts++;
        ram[r+0x34]=1;ram[r]|=2;
        board_keyboard_press_hook(F2_USAGE,NATIVE_MACRO_OWNER);
    } else if(event==KEY_EVENT_UP) {
        macro_stops++;
        ram[r+0x34]=0;ram[r]&=(uint8_t)~2u;
        board_keyboard_release_hook(F2_USAGE,NATIVE_MACRO_OWNER);
    }
}

static void native_key_process_model(void) {
    const uintptr_t r=rec(active_key);
    const unsigned token=8; /* Intentionally collide all native owner tokens. */
    const unsigned layer=ram[STOCK_FN_ACTIVE_LAYER];
    board_key_context(r);
    if(layer==0&&main_advanced[active_key]&&(use_stock_cleanup||!board_key_has_lock())) {
        board_advanced_key_hook(r,perf(active_key),token);
        return;
    }
    uint16_t action=(uint16_t)board_key_action(r,layers[layer][active_key]);
    for(unsigned lower=layer;action==1&&lower;)action=layers[--lower][active_key];
    if(action<=1)return;
    const unsigned event=ram[r+9];
    if(action>=0xf101&&action<=0xf103) {
        const unsigned fn=action&3u;
        if(event==KEY_EVENT_DOWN) {
            ram[STOCK_FN_HELD_BASE+fn]=1;
            ram[STOCK_FN_ACTIVE_LAYER]=(uint8_t)fn;
            ram[STOCK_FLAGS]|=STOCK_FLAG_FN_ACTIVE;
        } else if(event==0) {
            ram[STOCK_FN_HELD_BASE+fn]=0;
            ram[STOCK_FN_ACTIVE_LAYER]=0;
            for(unsigned remaining=3;remaining>0;remaining--)if(ram[STOCK_FN_HELD_BASE+remaining]) {
                ram[STOCK_FN_ACTIVE_LAYER]=(uint8_t)remaining;
                break;
            }
            if(use_stock_cleanup)stock_fn_cleanup_model();else board_fn_release_cleanup();
            ram[STOCK_FLAGS]&=(uint8_t)~STOCK_FLAG_FN_ACTIVE;
        }
        return;
    }
    if((action&0xf000)==0x4000) {
        native_macro_model(r,event);
        return;
    }
    if(event==KEY_EVENT_DOWN) {
        if(use_stock_cleanup)stock_key_press_action(action,token);else board_key_press_action(action,token);
        ram[r]&=(uint8_t)~2u;
    } else if(event==KEY_EVENT_UP) {
        if(!use_stock_cleanup&&board_key_release_action(r,token))return;
        /* The unpatched release branch searches the current layer and all
         * lower layers. Transparent entries never dispatch an action. */
        for(int lower=(int)layer;lower>=0;lower--) {
            const uint16_t candidate=layers[lower][active_key];
            if(candidate>1)stock_key_release_action(candidate,token);
        }
    }
}

static void set_mode(uint8_t mode) {
    wasd_wire[5]=mode;
    CHECK(board_test_install(wasd_wire));
    board_scan_hook();
}

static void setup_layer_fixture(bool boot,uint8_t mode,bool xbox) {
    memset(profile_flash,0xff,sizeof(profile_flash));
    if(!xbox)CHECK(gp_usb_storage_append(0,false,1,stock_flash_program,profile_flash[0]+GP_USB_STORAGE_OFFSET));
    setup_wasd();
    set_mode(mode);
    CHECK(board_configuration(1)[4]==(xbox?4:3));
    event_callback(0,7);
    board_scan_hook();
    board_scan_hook();
    scan_model=NULL;
    memset(layers,0,sizeof(layers));
    memset(main_advanced,0,sizeof(main_advanced));
    for(unsigned layer=1;layer<=3;layer++)for(unsigned k=0;k<64;k++)layers[layer][k]=1;
    layers[0][W_KEY]=W_USAGE;
    layers[0][A_KEY]=A_USAGE;
    layers[0][SHIFT_KEY]=SHIFT_USAGE;
    layers[0][ONE_KEY]=0x1e;
    layers[1][ONE_KEY]=F1_USAGE;
    layers[0][FN1_KEY]=0xf101;
    layers[0][FN2_KEY]=0xf102;
    layers[0][FN3_KEY]=0xf103;
    layers[1][FN2_KEY]=0xf102;
    layers[1][FN3_KEY]=0xf103;
    layers[2][FN1_KEY]=0xf101;
    layers[2][FN3_KEY]=0xf103;
    memset(host_report,0,sizeof(host_report));
    ram[NKRO_REPORT]=1;
    ram[0x8d2d5]=(uint8_t)boot;
    ram[0x8d2d1]=2;
    boot_report=boot;
    use_stock_cleanup=suspend_wire=expect_w=false;
    report_count=premature_w_frames=native_w_appends=0;
    advanced_presses=advanced_releases=macro_starts=macro_stops=0;
    process_model=native_key_process_model;
    press_model=append_usage;
    release_model=remove_usage;
    schedule_model=native_report_schedule;
    compose_model=native_report_compose;
    advanced_model=native_adv_model;
#ifdef AE64_NATIVE_USB
    managed_receive=managed_layer_receive;
    board_schedule_hook();
    layer_managed_service();
    report_count=0;
#endif
}

static void queue_report(void) {
    now++;
    board_schedule_hook();
#ifdef AE64_NATIVE_USB
    layer_managed_service();
#endif
    if(owned)complete();
}

static void edge_at_depth(unsigned k,uint8_t event,bool down,unsigned depth) {
    key(k,depth,down);
    ram[rec(k)+9]=event;
    active_key=k;
    board_scan_hook();
    board_key_process_hook();
    queue_report();
}

static void key_edge(unsigned k,bool down) {
    edge_at_depth(k,down?KEY_EVENT_DOWN:KEY_EVENT_UP,down,down?3200:0);
}

static void press_w(void) {
    key_edge(W_KEY,true);
    CHECK(host_has(W_USAGE));
    expect_w=true;
}

static void release_w(void) {
    expect_w=false;
    key_edge(W_KEY,false);
    CHECK(!host_has(W_USAGE));
}

static void apex_sequence(bool boot,bool legacy,bool chord,bool fn_first) {
    setup_layer_fixture(boot,GP_OFF,true);
    use_stock_cleanup=legacy;
    press_w();
    if(chord) {
        key_edge(A_KEY,true);
        key_edge(SHIFT_KEY,true);
        CHECK(host_has(A_USAGE)&&host_has(SHIFT_USAGE));
    }
    key_edge(FN1_KEY,true);
    CHECK(ram[STOCK_FN_ACTIVE_LAYER]==1);
    key_edge(ONE_KEY,true);
    CHECK(host_has(W_USAGE)&&host_has(F1_USAGE));
    if(fn_first) {
        key_edge(FN1_KEY,false);
        CHECK(host_has(F1_USAGE));
        key_edge(ONE_KEY,false);
    } else {
        key_edge(ONE_KEY,false);
        CHECK(!host_has(F1_USAGE));
        key_edge(FN1_KEY,false);
    }
    CHECK(ram[STOCK_FN_ACTIVE_LAYER]==0);
    if(legacy) {
        CHECK(!host_has(W_USAGE)&&premature_w_frames>0);
    } else {
        CHECK(host_has(W_USAGE)&&!host_has(F1_USAGE));
        CHECK(host_has(A_USAGE)==chord&&host_has(SHIFT_USAGE)==chord);
        CHECK(premature_w_frames==0&&native_w_appends==1);
        release_w();
        if(chord) {
            CHECK(host_has(A_USAGE)&&host_has(SHIFT_USAGE));
            key_edge(A_KEY,false);
            key_edge(SHIFT_KEY,false);
            CHECK(!host_has(A_USAGE)&&!host_has(SHIFT_USAGE));
        }
    }
}

static void layers_and_rapid_trigger(bool boot) {
    setup_layer_fixture(boot,GP_OFF,true);
    /* The newly selected map never replaces W until its native event 11. */
    layers[1][W_KEY]=B_USAGE;
    layers[2][W_KEY]=C_USAGE;
    layers[3][W_KEY]=0;
    press_w();
    key_edge(FN1_KEY,true);
    key_edge(FN2_KEY,true);
    key_edge(FN3_KEY,true);
    CHECK(ram[STOCK_FN_ACTIVE_LAYER]==3&&host_has(W_USAGE));
    key_edge(FN3_KEY,false);
    CHECK(ram[STOCK_FN_ACTIVE_LAYER]==2&&host_has(W_USAGE));
    key_edge(FN2_KEY,false);
    CHECK(ram[STOCK_FN_ACTIVE_LAYER]==1&&host_has(W_USAGE));
    const unsigned before=report_count;
    edge_at_depth(W_KEY,KEY_EVENT_HELD,true,2300);
    CHECK(host_has(W_USAGE)&&!host_has(B_USAGE)&&report_count==before);
    expect_w=false;
    edge_at_depth(W_KEY,KEY_EVENT_UP,false,2300);
    CHECK(!host_has(W_USAGE)&&!host_has(B_USAGE));
    edge_at_depth(W_KEY,KEY_EVENT_DOWN,true,2350);
    CHECK(!host_has(W_USAGE)&&host_has(B_USAGE));
    key_edge(FN1_KEY,false);
    CHECK(host_has(B_USAGE));
    key_edge(W_KEY,false);
    CHECK(!host_has(W_USAGE)&&!host_has(B_USAGE)&&premature_w_frames==0);
    press_w();
    release_w();
}

static void owners_and_repeated_transitions(bool boot) {
    setup_layer_fixture(boot,GP_MIXED,true);
    layers[0][ALIAS_KEY]=W_USAGE;
    layers[0][AUX_KEY]=0x1204; /* Shift+A: independent owner for left Shift. */
    press_w();
    key_edge(ALIAS_KEY,true);
    key_edge(AUX_KEY,true);
    key_edge(SHIFT_KEY,true);
    CHECK(host_has(W_USAGE)&&host_has(A_USAGE)&&host_has(SHIFT_USAGE));
    for(unsigned i=0;i<20;i++) {
        key_edge(FN1_KEY,true);
        key_edge(ONE_KEY,true);
        key_edge(FN1_KEY,false);
        key_edge(ONE_KEY,false);
        CHECK(host_has(W_USAGE)&&host_has(A_USAGE)&&host_has(SHIFT_USAGE));
    }
    key_edge(W_KEY,false);
    CHECK(host_has(W_USAGE));
    key_edge(AUX_KEY,false);
    CHECK(!host_has(A_USAGE)&&host_has(SHIFT_USAGE));
    key_edge(SHIFT_KEY,false);
    CHECK(!host_has(SHIFT_USAGE));
    CHECK(premature_w_frames==0&&native_w_appends==1);
    expect_w=false;
    key_edge(ALIAS_KEY,false);
    CHECK(!host_has(W_USAGE));
}

static void main_advanced_and_macros(bool boot) {
    setup_layer_fixture(boot,GP_OFF,true);
    main_advanced[ONE_KEY]=true;
    layers[1][AUX_KEY]=0x4001;
    press_w();
    key_edge(FN1_KEY,true);
    key_edge(ONE_KEY,true);
    key_edge(AUX_KEY,true);
    CHECK(macro_starts==1&&host_has(F1_USAGE)&&host_has(F2_USAGE));
    CHECK(ram[rec(AUX_KEY)+0x34]==1&&(ram[rec(AUX_KEY)]&2));
    key_edge(AUX_KEY,false);
    CHECK(macro_stops==1&&!host_has(F2_USAGE)&&host_has(F1_USAGE));
    key_edge(AUX_KEY,true);
    CHECK(macro_starts==2&&host_has(F2_USAGE));
    ram[rec(W_KEY)+0x34]=0x79;
    ram[rec(W_KEY)]|=2;
    key_edge(FN1_KEY,false);
    CHECK(host_has(W_USAGE)&&host_has(F1_USAGE)&&!host_has(F2_USAGE));
    CHECK(ram[rec(W_KEY)+0x34]==0x79&&(ram[rec(W_KEY)]&2));
    CHECK(ram[rec(AUX_KEY)+0x34]==0&&!(ram[rec(AUX_KEY)]&2));
    key_edge(ONE_KEY,false);
    CHECK(!host_has(F1_USAGE)&&advanced_presses==0&&advanced_releases==0);
    key_edge(ONE_KEY,true);
    CHECK(host_has(B_USAGE)&&host_has(C_USAGE)&&advanced_presses==1);
    key_edge(ONE_KEY,false);
    CHECK(!host_has(B_USAGE)&&!host_has(C_USAGE)&&advanced_releases==1);
    CHECK(premature_w_frames==0);
    release_w();
}

static void modes_and_lifecycle(bool boot) {
    setup_layer_fixture(boot,GP_CONTROLLER_ONLY,true);
    key_edge(W_KEY,true);
    CHECK(!host_has(W_USAGE)&&board_test_report()->ly>0);
    key_edge(FN1_KEY,true);
    key_edge(ONE_KEY,true);
    CHECK(host_has(F1_USAGE)&&!host_has(W_USAGE));
    key_edge(ONE_KEY,false);
    key_edge(FN1_KEY,false);
    CHECK(!host_has(W_USAGE));
    set_mode(GP_MIXED);
    key_edge(W_KEY,true);
    CHECK(!host_has(W_USAGE)); /* Policy rearm still requires native release. */
    key_edge(W_KEY,false);
    press_w();
    suspend_wire=true;
    event_callback(0,5);
    key_edge(FN1_KEY,true);
    key_edge(ONE_KEY,true);
    key_edge(FN1_KEY,false);
    key_edge(ONE_KEY,false);
    CHECK(host_has(W_USAGE));
    suspend_wire=false;
    event_callback(0,6);
    queue_report();
    CHECK(host_has(W_USAGE)&&premature_w_frames==0);
    expect_w=false;
    set_mode(GP_CONTROLLER_ONLY);
    queue_report();
    CHECK(!host_has(W_USAGE));
    set_mode(GP_OFF);
    key_edge(W_KEY,false);
    press_w();
    expect_w=false;
    /* The native full clear is called by genuine reset/update paths. */
    event_callback(0,1);
    board_keyboard_reset_hook();
    ram[STOCK_KEYBOARD_LEDGER_DIRTY]=1;
    event_callback(0,7);
    queue_report();
    CHECK(!host_has(W_USAGE));
    board_key_context(rec(W_KEY));
    CHECK(!board_key_has_lock());
    key_edge(W_KEY,false);
    press_w();
    expect_w=false;
    board_keyboard_reset_hook();
    ram[STOCK_ACTIVE_PROFILE]=1;
    board_fn_load_hook();
    ram[STOCK_KEYBOARD_LEDGER_DIRTY]=1;
    queue_report();
    CHECK(!host_has(W_USAGE));
    board_key_context(rec(W_KEY));
    CHECK(!board_key_has_lock());
    key_edge(W_KEY,false);
    layers[0][W_KEY]=B_USAGE;
    key_edge(W_KEY,true);
    CHECK(host_has(B_USAGE)&&!host_has(W_USAGE));
    key_edge(W_KEY,false);
    CHECK(!host_has(B_USAGE));

    /* Factory-style keyboard USB persona keeps normal output even if the
     * saved mapping mode would suppress it in the Xbox-enabled persona. */
    setup_layer_fixture(boot,GP_CONTROLLER_ONLY,false);
    press_w();
    key_edge(FN1_KEY,true);
    key_edge(ONE_KEY,true);
    key_edge(ONE_KEY,false);
    key_edge(FN1_KEY,false);
    CHECK(host_has(W_USAGE)&&premature_w_frames==0);
    release_w();
}

static uintptr_t socd_settings(unsigned key_id) {
    const unsigned row=fixture_positions[key_id][0],col=fixture_positions[key_id][1];
    return STOCK_ADVANCED_BASE+row*STOCK_ADVANCED_ROW_STRIDE+col*STOCK_ADVANCED_COLUMN_STRIDE;
}

static void write_socd_member(unsigned self,unsigned peer,uint16_t action,uint16_t other) {
    const uintptr_t at=socd_settings(self);
    ram[at+STOCK_ADVANCED_TYPE]=STOCK_ADVANCED_SOCD;
    ram[at+STOCK_SOCD_STRATEGY]=0;
    ram[at+STOCK_SOCD_PARTNER_ROW]=fixture_positions[peer][0];
    ram[at+STOCK_SOCD_PARTNER_COLUMN]=fixture_positions[peer][1];
    p16(at+STOCK_SOCD_ACTION,action);
    p16(at+STOCK_SOCD_PARTNER_ACTION,other);
}

static unsigned native_socd_delegations;
static void count_native_socd(uintptr_t address,uintptr_t settings,uint32_t owner) {
    CHECK(address==rec(active_key)&&settings==socd_settings(active_key)&&owner!=0);
    native_socd_delegations++;
}

static void dispatch_socd(void) {
    board_key_context(rec(active_key));
    const unsigned row=fixture_positions[active_key][0],col=fixture_positions[active_key][1];
    board_socd_hook(rec(active_key),socd_settings(active_key),(row+1u)*(col+1u));
}

static void setup_socd(bool boot,uint8_t mode,unsigned a,unsigned d,uint16_t first,uint16_t second) {
    setup_layer_fixture(boot,mode,true);
    write_socd_member(a,d,first,second);
    write_socd_member(d,a,second,first);
    process_model=dispatch_socd;
    socd_model=count_native_socd;
    native_socd_delegations=0;
}

static void only_direction(uint8_t expected) {
    CHECK(host_has(A_USAGE)==(expected==A_USAGE));
    CHECK(host_has(7)==(expected==7));
}

static void socd_last_override(bool boot) {
    const unsigned d=31;
    setup_socd(boot,GP_OFF,A_KEY,d,A_USAGE,7);
    key_edge(A_KEY,true);only_direction(A_USAGE);
    key_edge(d,true);only_direction(7);
    const unsigned before=report_count;
    /* The older record no longer carries a useful event. Its native latch
     * still marks A down. D's release alone must produce the fallback. */
    ram[rec(A_KEY)+9]=0;
    edge_at_depth(d,KEY_EVENT_UP,false,2500);only_direction(A_USAGE);
    CHECK(report_count==before+1);
    key_edge(A_KEY,false);only_direction(0);

    key_edge(d,true);only_direction(7);
    key_edge(A_KEY,true);only_direction(A_USAGE);
    key_edge(A_KEY,false);only_direction(7);
    key_edge(A_KEY,true);only_direction(A_USAGE);
    key_edge(d,false);only_direction(A_USAGE); /* Releasing the loser. */
    key_edge(A_KEY,false);only_direction(0);
    key_edge(A_KEY,true);key_edge(d,true);
    key_edge(A_KEY,false);only_direction(7);
    key_edge(d,false);only_direction(0);
    CHECK(native_socd_delegations==0);

    setup_socd(boot,GP_OFF,A_KEY,d,A_USAGE,A_USAGE);
    key_edge(A_KEY,true);only_direction(A_USAGE);
    key_edge(d,true);only_direction(A_USAGE);
    CHECK(ledger_count()==1&&ram[STOCK_KEYBOARD_LEDGER+1]==d+1u);
    key_edge(d,false);only_direction(A_USAGE);
    CHECK(ledger_count()==1&&ram[STOCK_KEYBOARD_LEDGER+1]==A_KEY+1u);
    key_edge(A_KEY,false);only_direction(0);

    setup_socd(boot,GP_CONTROLLER_ONLY,A_KEY,ONE_KEY,A_USAGE,7);
    key_edge(A_KEY,true);only_direction(0);
    key_edge(ONE_KEY,true);only_direction(7);
    key_edge(ONE_KEY,false);only_direction(0);
    key_edge(A_KEY,false);only_direction(0);

    for(uint8_t strategy=1;strategy<=3;strategy++) {
        setup_socd(boot,GP_OFF,A_KEY,d,A_USAGE,7);
        ram[socd_settings(A_KEY)+STOCK_SOCD_STRATEGY]=strategy;
        key_edge(A_KEY,true);
        CHECK(native_socd_delegations==1);
    }

    setup_socd(boot,GP_OFF,A_KEY,d,A_USAGE,7);
    key_edge(A_KEY,true);key_edge(d,true);only_direction(7);
    board_keyboard_reset_hook();
    ram[STOCK_KEYBOARD_LEDGER_DIRTY]=1;
    queue_report();only_direction(0);
    key_edge(d,false);only_direction(0); /* Full reset ended both lifetimes. */
    key_edge(A_KEY,false);only_direction(0);

    setup_socd(boot,GP_OFF,A_KEY,d,A_USAGE,7);
    ram[socd_settings(d)+STOCK_SOCD_PARTNER_COLUMN]=20;
    key_edge(A_KEY,true);only_direction(0);
    CHECK(native_socd_delegations==0);
}

/* Native Main dispatch prefers the advanced record. The same physical key
 * reaches the generic layer lookup while a momentary Fn layer is active. */
static void dispatch_socd_or_layer(void) {
    board_key_context(rec(active_key));
    if(ram[STOCK_FN_ACTIVE_LAYER]==0&&
       ram[socd_settings(active_key)+STOCK_ADVANCED_TYPE]==STOCK_ADVANCED_SOCD&&
       !board_key_has_lock()) {
        dispatch_socd();
    } else {
        native_key_process_model();
    }
}

static void setup_socd_fn(bool boot,uint8_t mode,bool xbox) {
    setup_layer_fixture(boot,mode,xbox);
    write_socd_member(W_KEY,S_KEY,W_USAGE,S_USAGE);
    write_socd_member(S_KEY,W_KEY,S_USAGE,W_USAGE);
    /* Use different Fn actions so a generic dispatch cannot accidentally
     * release the correct SOCD usage by looking up the current mapping. */
    layers[1][W_KEY]=B_USAGE;
    layers[1][S_KEY]=C_USAGE;
    layers[2][W_KEY]=0;
    layers[3][S_KEY]=0;
    process_model=dispatch_socd_or_layer;
    socd_model=count_native_socd;
    native_socd_delegations=0;
}

static void socd_held_across_fn(bool boot) {
    setup_socd_fn(boot,GP_OFF,true);
    press_w();
    key_edge(FN1_KEY,true);
    key_edge(ONE_KEY,true);
    CHECK(host_has(W_USAGE)&&host_has(F1_USAGE)&&!host_has(B_USAGE));
    key_edge(ONE_KEY,false);
    key_edge(FN1_KEY,false);
    CHECK(host_has(W_USAGE)&&!host_has(F1_USAGE)&&!host_has(S_USAGE));
    for(unsigned layer=0;layer<3;layer++) {
        const unsigned fn=FN1_KEY+layer;
        key_edge(fn,true);
        CHECK(ram[STOCK_FN_ACTIVE_LAYER]==layer+1&&host_has(W_USAGE));
        edge_at_depth(W_KEY,KEY_EVENT_HELD,true,2500);
        key_edge(fn,false);
        CHECK(ram[STOCK_FN_ACTIVE_LAYER]==0&&host_has(W_USAGE));
    }
    CHECK(premature_w_frames==0&&native_w_appends==1&&native_socd_delegations==0);
    release_w();
    CHECK(!host_has(S_USAGE)&&ledger_count()==0);

    /* The earlier member still participates even though only the current
     * winner appears in the native working ledger during Fn cleanup. */
    setup_socd_fn(boot,GP_OFF,true);
    key_edge(W_KEY,true);
    key_edge(S_KEY,true);
    key_edge(FN1_KEY,true);
    key_edge(FN1_KEY,false);
    CHECK(!host_has(W_USAGE)&&host_has(S_USAGE)&&ledger_count()==1);
    key_edge(S_KEY,false);
    CHECK(host_has(W_USAGE)&&!host_has(S_USAGE)&&native_w_appends==2);
    key_edge(W_KEY,false);
    CHECK(ledger_count()==0);
}

static void socd_release_during_fn(bool boot) {
    setup_socd_fn(boot,GP_OFF,true);
    key_edge(W_KEY,true);
    key_edge(S_KEY,true);
    CHECK(!host_has(W_USAGE)&&host_has(S_USAGE));
    key_edge(FN1_KEY,true);
    CHECK(!host_has(W_USAGE)&&host_has(S_USAGE));
    ram[rec(W_KEY)+9]=0; /* W's useful history is its native logical latch. */
    const unsigned before=report_count;
    edge_at_depth(S_KEY,KEY_EVENT_UP,false,2500);
    CHECK(host_has(W_USAGE)&&!host_has(S_USAGE)&&!host_has(C_USAGE));
    CHECK(report_count==before+1);
    expect_w=true;
    key_edge(S_KEY,true); /* A new press on Fn1 uses its current binding. */
    CHECK(host_has(W_USAGE)&&host_has(C_USAGE)&&!host_has(S_USAGE));
    key_edge(S_KEY,false);
    CHECK(host_has(W_USAGE)&&!host_has(C_USAGE));
    CHECK(premature_w_frames==0);
    release_w(); /* A logical release terminates the old SOCD action on Fn. */
    CHECK(!host_has(B_USAGE)&&ledger_count()==0);
    key_edge(W_KEY,true);
    CHECK(!host_has(W_USAGE)&&host_has(B_USAGE));
    key_edge(FN1_KEY,false);
    CHECK(host_has(B_USAGE)&&!host_has(W_USAGE));
    key_edge(W_KEY,false);
    CHECK(ledger_count()==0);

    setup_socd_fn(boot,GP_MIXED,true);
    key_edge(W_KEY,true);
    key_edge(S_KEY,true);
    key_edge(FN2_KEY,true);
    key_edge(W_KEY,false); /* Release the nonwinning SOCD source on Fn. */
    CHECK(!host_has(W_USAGE)&&host_has(S_USAGE)&&ledger_count()==1);
    key_edge(FN2_KEY,false);
    CHECK(!host_has(W_USAGE)&&host_has(S_USAGE));
    key_edge(S_KEY,false);
    CHECK(!host_has(W_USAGE)&&!host_has(S_USAGE)&&ledger_count()==0);
}

static void socd_fn_policy_and_reset(bool boot) {
    setup_socd_fn(boot,GP_CONTROLLER_ONLY,true);
    key_edge(W_KEY,true);
    key_edge(S_KEY,true);
    key_edge(FN1_KEY,true);
    key_edge(S_KEY,false);
    key_edge(FN1_KEY,false);
    CHECK(!host_has(W_USAGE)&&!host_has(S_USAGE)&&ledger_count()==0);
    key_edge(W_KEY,false);

    setup_socd_fn(boot,GP_CONTROLLER_ONLY,false);
    press_w(); /* A keyboard-only persona does not consume mapped W. */
    key_edge(FN3_KEY,true);
    key_edge(FN3_KEY,false);
    CHECK(host_has(W_USAGE)&&!host_has(S_USAGE)&&premature_w_frames==0);
    release_w();

    setup_socd_fn(boot,GP_OFF,true);
    key_edge(W_KEY,true);
    key_edge(S_KEY,true);
    key_edge(FN1_KEY,true);
    board_keyboard_reset_hook();
    ram[STOCK_KEYBOARD_LEDGER_DIRTY]=1;
    queue_report();
    key_edge(S_KEY,false); /* A pre-reset partner must not be resurrected. */
    key_edge(FN1_KEY,false);
    CHECK(!host_has(W_USAGE)&&!host_has(S_USAGE)&&ledger_count()==0);
    key_edge(W_KEY,false);
}

static void replace_socd_payload(unsigned key_id,uint8_t strategy,uint16_t action,bool remove) {
    const uintptr_t settings=socd_settings(key_id);
    const unsigned destination=(unsigned)settings+STOCK_SOCD_PARTNER_ROW;
    const unsigned request=STOCK_VENDOR_REQUEST+5;
    memcpy(ram+request,ram+destination,16);
    ram[request+STOCK_SOCD_STRATEGY-STOCK_SOCD_PARTNER_ROW]=strategy;
    p16(request+STOCK_SOCD_ACTION-STOCK_SOCD_PARTNER_ROW,action);
    if(remove)ram[settings+STOCK_ADVANCED_TYPE]=0;
    CHECK(board_advanced_config_copy(destination,request,16)==destination);
}

static void socd_configuration_edits(bool boot) {
    setup_socd_fn(boot,GP_OFF,true);
    press_w();
    replace_socd_payload(W_KEY,0,B_USAGE,false);
    CHECK(host_has(W_USAGE)&&!host_has(B_USAGE));
    release_w();
    p16(socd_settings(S_KEY)+STOCK_SOCD_PARTNER_ACTION,B_USAGE);
    key_edge(W_KEY,true);
    CHECK(host_has(B_USAGE)&&!host_has(W_USAGE));
    key_edge(W_KEY,false);
    CHECK(!host_has(B_USAGE));

    for(unsigned release_loser_first=0;release_loser_first<2;release_loser_first++) {
        setup_socd_fn(boot,GP_OFF,true);
        key_edge(W_KEY,true);
        key_edge(S_KEY,true);
        replace_socd_payload(W_KEY,1,B_USAGE,false);
        replace_socd_payload(S_KEY,0,C_USAGE,true);
        key_edge(FN2_KEY,true);
        if(release_loser_first)key_edge(W_KEY,false);
        key_edge(S_KEY,false);
        CHECK(!host_has(S_USAGE)&&!host_has(C_USAGE));
        CHECK(host_has(W_USAGE)==!release_loser_first);
        key_edge(FN2_KEY,false);
        if(!release_loser_first)key_edge(W_KEY,false);
        CHECK(ledger_count()==0&&!host_has(B_USAGE));
    }

    setup_socd_fn(boot,GP_OFF,true);
    key_edge(W_KEY,true);
    write_socd_member(W_KEY,AUX_KEY,B_USAGE,C_USAGE);
    write_socd_member(AUX_KEY,W_KEY,C_USAGE,B_USAGE);
    key_edge(AUX_KEY,true);
    CHECK(host_has(W_USAGE)&&host_has(C_USAGE));
    key_edge(W_KEY,false);
    CHECK(!host_has(W_USAGE)&&host_has(C_USAGE));
    key_edge(W_KEY,true);
    CHECK(host_has(B_USAGE)&&!host_has(C_USAGE));
    key_edge(W_KEY,false);
    CHECK(!host_has(B_USAGE)&&host_has(C_USAGE));
    key_edge(AUX_KEY,false);
    CHECK(ledger_count()==0);
}

static void enable_selective_suppression(bool block_w,bool block_s) {
    wasd_wire[16+4*8]=block_s?S_KEY:GP_NONE;
    wasd_wire[16+5*8]=block_w?W_KEY:GP_NONE;
    set_mode(GP_CONTROLLER_ONLY);
    queue_report();
}

static void socd_policy_handoff(bool boot) {
    setup_socd_fn(boot,GP_MIXED,true);
    key_edge(W_KEY,true);
    key_edge(S_KEY,true);
    enable_selective_suppression(false,true);
    CHECK(host_has(W_USAGE)&&!host_has(S_USAGE)&&ledger_count()==1);
    set_mode(GP_MIXED);
    edge_at_depth(S_KEY,KEY_EVENT_HELD,true,2500);
    CHECK(host_has(W_USAGE)&&!host_has(S_USAGE));
    key_edge(S_KEY,false);
    key_edge(S_KEY,true);
    CHECK(!host_has(W_USAGE)&&host_has(S_USAGE));
    key_edge(S_KEY,false);
    release_w();

    setup_socd_fn(boot,GP_MIXED,true);
    key_edge(W_KEY,true);
    key_edge(S_KEY,true);
    enable_selective_suppression(true,true);
    CHECK(!host_has(W_USAGE)&&!host_has(S_USAGE));
    set_mode(GP_MIXED);
    key_edge(S_KEY,false);
    key_edge(W_KEY,false);
    CHECK(ledger_count()==0);

    setup_socd_fn(boot,GP_MIXED,true);
    key_edge(W_KEY,true);
    key_edge(S_KEY,true);
    key(W_KEY,2600,false);
    enable_selective_suppression(false,true);
    CHECK(!host_has(W_USAGE)&&!host_has(S_USAGE));
    edge_at_depth(W_KEY,KEY_EVENT_UP,false,2600);
    key_edge(S_KEY,false);
    CHECK(ledger_count()==0);
}

static void storage_availability(void) {
    fixture();
    uint8_t *request=ram+STOCK_VENDOR_REQUEST;
    memset(request,0,64);
    request[0]=0x10;request[1]=0x2e;request[2]=1;memcpy(request+4,"AGP1",4);
    board_dispatch_hook();
    CHECK(last_reply[8]==0&&last_reply[9]==2&&last_reply[10]==1&&last_reply[11]==0);
    request[8]=1;
    board_dispatch_hook();
    CHECK(last_reply[8]==GP_VENDOR_FORMAT&&last_reply[9]==0);
}

/* Factory 0x80025EBA strategy decisions and the actual shared release hook. */
static void stock_socd_semantics(uintptr_t address,uintptr_t settings,uint32_t owner) {
    const unsigned row=ram[settings+STOCK_SOCD_PARTNER_ROW];
    const unsigned col=ram[settings+STOCK_SOCD_PARTNER_COLUMN];
    CHECK(row<6&&col<21);
    const uintptr_t peer=RECORD_BASE+row*STOCK_RECORD_ROW_STRIDE+col*STOCK_RECORD_COLUMN_STRIDE;
    const uint8_t strategy=ram[settings+STOCK_SOCD_STRATEGY], event=ram[address+9], other=ram[peer+9];
    const unsigned self=ram[settings+STOCK_SOCD_ACTION]|ram[settings+STOCK_SOCD_ACTION+1]<<8;
    const unsigned partner=ram[settings+STOCK_SOCD_PARTNER_ACTION]|ram[settings+STOCK_SOCD_PARTNER_ACTION+1]<<8;
    if(event==KEY_EVENT_UP) {
        stock_key_release_action(self,owner);
    } else if(event==KEY_EVENT_DOWN&&strategy<2) {
        stock_key_press_action(self,owner);
        board_native_socd_release(partner,(row+1u)*(col+1u));
    } else if((event==KEY_EVENT_DOWN&&other==0)||
              (event==KEY_EVENT_HELD&&strategy!=1&&other==KEY_EVENT_UP)) {
        stock_key_press_action(self,owner);
    } else if(event==KEY_EVENT_HELD&&strategy==3&&other==KEY_EVENT_DOWN) {
        board_native_socd_release(self,owner);
    }
}

static void native_strategies(bool boot) {
    /* Row 3/column 1 and row 1/column 3 share legacy owner byte 8. */
    const unsigned peer=3;
    for(uint8_t strategy=1;strategy<=3;strategy++) {
        setup_socd(boot,GP_OFF,A_KEY,peer,0x1200u|A_USAGE,0x1200u|B_USAGE);
        socd_model=stock_socd_semantics;
        ram[socd_settings(A_KEY)+STOCK_SOCD_STRATEGY]=strategy;
        ram[socd_settings(peer)+STOCK_SOCD_STRATEGY]=strategy;
        key_edge(A_KEY,true);
        CHECK(host_has(A_USAGE)&&host_has(SHIFT_USAGE));
        key_edge(peer,true);
        if(strategy==1) {
            CHECK(!host_has(A_USAGE)&&host_has(B_USAGE)&&host_has(SHIFT_USAGE));
            key_edge(peer,false);
            CHECK(!host_has(A_USAGE)&&!host_has(B_USAGE)&&!host_has(SHIFT_USAGE));
            edge_at_depth(A_KEY,KEY_EVENT_HELD,true,2400);
            CHECK(!host_has(A_USAGE));
        } else {
            CHECK(host_has(A_USAGE)&&!host_has(B_USAGE));
            edge_at_depth(A_KEY,KEY_EVENT_HELD,true,2400);
            CHECK(host_has(A_USAGE)==(strategy==2));
            key_edge(peer,false);
            edge_at_depth(A_KEY,KEY_EVENT_HELD,true,2500);
            CHECK(host_has(A_USAGE)&&host_has(SHIFT_USAGE)&&!host_has(B_USAGE));
        }
        key_edge(A_KEY,false);
        CHECK(ledger_count()==0);
    }

    setup_socd(boot,GP_OFF,A_KEY,peer,A_USAGE,B_USAGE);
    ram[socd_settings(A_KEY)+STOCK_SOCD_STRATEGY]=1;
    ram[socd_settings(peer)+STOCK_SOCD_STRATEGY]=1;
    socd_model=stock_socd_semantics;
    key_edge(A_KEY,true);
    replace_socd_payload(A_KEY,1,A_USAGE,false);
    queue_report();
    CHECK(host_has(A_USAGE));
    replace_socd_payload(peer,2,C_USAGE,false);
    queue_report();
    CHECK(!host_has(A_USAGE)&&ledger_count()==0);
    edge_at_depth(A_KEY,KEY_EVENT_HELD,true,2500);
    CHECK(!host_has(A_USAGE));
    key_edge(A_KEY,false);
    key_edge(A_KEY,true);
    CHECK(host_has(A_USAGE));
    key_edge(A_KEY,false);
    CHECK(ledger_count()==0);
}

static void setup_delegated_fn(bool boot,uint8_t strategy) {
    setup_socd_fn(boot,GP_MIXED,true);
    /* The Main and Fn actions deliberately differ from the advanced action. */
    layers[0][W_KEY]=C_USAGE;
    layers[1][W_KEY]=B_USAGE;
    write_socd_member(W_KEY,S_KEY,0x1200u|W_USAGE,S_USAGE);
    write_socd_member(S_KEY,W_KEY,S_USAGE,0x1200u|W_USAGE);
    ram[socd_settings(W_KEY)+STOCK_SOCD_STRATEGY]=strategy;
    ram[socd_settings(S_KEY)+STOCK_SOCD_STRATEGY]=strategy;
    socd_model=stock_socd_semantics;
}

static void delegated_socd_release_in_fn(bool boot) {
    for(uint8_t strategy=1;strategy<=3;strategy++)for(unsigned layer=0;layer<3;layer++) {
        const unsigned fn=FN1_KEY+layer;
        setup_delegated_fn(boot,strategy);
        key_edge(SHIFT_KEY,true);
        press_w();
        CHECK(host_has(W_USAGE)&&host_has(SHIFT_USAGE)&&!host_has(C_USAGE));
        key_edge(fn,true);
        CHECK(ram[STOCK_FN_ACTIVE_LAYER]==layer+1&&host_has(W_USAGE));
        if(layer==0) {
            key_edge(ONE_KEY,true);
            CHECK(host_has(W_USAGE)&&host_has(F1_USAGE));
            key_edge(ONE_KEY,false);
        }
        const unsigned before=report_count;
        expect_w=false;
        /* Logical RT release while the physical key is still at depth. */
        edge_at_depth(W_KEY,KEY_EVENT_UP,false,2400);
        CHECK(!host_has(W_USAGE)&&!host_has(B_USAGE)&&!host_has(C_USAGE));
        CHECK(host_has(SHIFT_USAGE)&&ledger_count()==1&&report_count==before+1);
        CHECK(premature_w_frames==0);
        key_edge(fn,false);
        CHECK(!host_has(W_USAGE)&&host_has(SHIFT_USAGE));
        key_edge(SHIFT_KEY,false);
        CHECK(ledger_count()==0);
    }

    setup_delegated_fn(boot,1);
    press_w();
    key_edge(FN1_KEY,true);
    key_edge(FN1_KEY,false);
    CHECK(host_has(W_USAGE)&&host_has(SHIFT_USAGE));
    CHECK(premature_w_frames==0&&native_w_appends==1);
    release_w();
    CHECK(!host_has(SHIFT_USAGE)&&ledger_count()==0);
}

static void delegated_socd_cancellation(bool boot) {
    /* A change to either old pair member terminates a native lifetime while
     * Fn is active. Its action is not recreated from the new pair. */
    setup_delegated_fn(boot,1);
    key_edge(W_KEY,true);
    key_edge(S_KEY,true);
    CHECK(!host_has(W_USAGE)&&host_has(S_USAGE));
    key_edge(FN2_KEY,true);
    const unsigned destination=(unsigned)socd_settings(W_KEY)+STOCK_SOCD_PARTNER_ROW;
    const unsigned request=STOCK_VENDOR_REQUEST+5;
    memcpy(ram+request,ram+destination,16);
    ram[request]=fixture_positions[AUX_KEY][0];
    ram[request+1]=fixture_positions[AUX_KEY][1];
    CHECK(board_advanced_config_copy(destination,request,16)==destination);
    queue_report();
    CHECK(!host_has(W_USAGE)&&!host_has(S_USAGE)&&!host_has(SHIFT_USAGE));
    key_edge(FN2_KEY,false);
    edge_at_depth(W_KEY,KEY_EVENT_HELD,true,2500);
    edge_at_depth(S_KEY,KEY_EVENT_UP,false,2400);
    edge_at_depth(W_KEY,KEY_EVENT_UP,false,2400);
    CHECK(ledger_count()==0);

    setup_delegated_fn(boot,1);
    key_edge(W_KEY,true);
    key_edge(FN1_KEY,true);
    enable_selective_suppression(true,false);
    CHECK(!host_has(W_USAGE)&&!host_has(SHIFT_USAGE));
    set_mode(GP_MIXED);
    edge_at_depth(W_KEY,KEY_EVENT_HELD,true,2500);
    CHECK(!host_has(W_USAGE)&&!host_has(B_USAGE));
    key_edge(W_KEY,false);
    key_edge(FN1_KEY,false);
    CHECK(ledger_count()==0);

    for(unsigned profile_reset=0;profile_reset<2;profile_reset++) {
        setup_delegated_fn(boot,1);
        key_edge(W_KEY,true);
        key_edge(FN3_KEY,true);
        if(profile_reset) {
            ram[STOCK_ACTIVE_PROFILE]=1;
            board_fn_load_hook();
        } else {
            board_keyboard_reset_hook();
            ram[STOCK_KEYBOARD_LEDGER_DIRTY]=1;
        }
        queue_report();
        CHECK(!host_has(W_USAGE)&&!host_has(SHIFT_USAGE));
        key_edge(W_KEY,false);
        key_edge(FN3_KEY,false);
        CHECK(ledger_count()==0);
    }
}

int main(void) {
    for(unsigned boot=0;boot<2;boot++) {
        apex_sequence(boot!=0,true,false,false);
        apex_sequence(boot!=0,false,false,false);
        apex_sequence(boot!=0,false,true,false);
        apex_sequence(boot!=0,false,false,true);
        layers_and_rapid_trigger(boot!=0);
        owners_and_repeated_transitions(boot!=0);
        main_advanced_and_macros(boot!=0);
        modes_and_lifecycle(boot!=0);
        socd_last_override(boot!=0);
        socd_held_across_fn(boot!=0);
        socd_release_during_fn(boot!=0);
        socd_fn_policy_and_reset(boot!=0);
        socd_configuration_edits(boot!=0);
        socd_policy_handoff(boot!=0);
        native_strategies(boot!=0);
        delegated_socd_release_in_fn(boot!=0);
        delegated_socd_cancellation(boot!=0);
    }
    storage_availability();
    printf("PASS: %u Fn-continuity checks; stock failure reproduced, zero premature W release reports with the fix, boot and NKRO, Fn1-3, logical Rapid Trigger, duplicate and modifier owners, advanced and macro paths, gamepad modes, USB lifecycle, Last Override A/D handoff in both directions, W/S continuity across Fn, live SOCD edits, suppression handoff native strategy ownership and delegated releases across Fn. No hardware accessed.\n",checks);
    return 0;
}

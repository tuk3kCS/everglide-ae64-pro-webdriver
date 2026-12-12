/* Normal keyboard held-list regression; synthetic RAM only. SPDX-License-Identifier: MIT */
#define AE64_ROLLOVER_ENTRY rollover_tests
#include "test_rollover.c"
#include "stock_runtime_abi.h"
static bool keyboard_held[64];
static int repeat_key;
static unsigned keyboard_frames;
/* Model the separate native usage/owner ledger and the common append gates.
 * Policy compaction is independent of the current event or active layer. */
static unsigned ledger_count(void){uint32_t n;memcpy(&n,ram+0x8d1fc,4);return n;}
static void ledger_count_set(unsigned n){memcpy(ram+0x8d1fc,&n,4);}
static void sync_keyboard(void) {
    memset(keyboard_held,0,sizeof(keyboard_held));
    for(unsigned i=0;i<ledger_count();i++) {
        unsigned owner=ram[0x80608+i*2+1];if(owner>=1&&owner<=64)keyboard_held[owner-1]=true;
    }
    if(repeat_key>=0&&!keyboard_held[repeat_key])repeat_key=-1;
}
static void ledger_append(uint32_t usage,uint32_t owner) {
    unsigned n=ledger_count();
    for(unsigned i=0;i<n;i++)if(ram[0x80608+2*i]==usage&&ram[0x80609+2*i]==owner)return;
    CHECK(n<128);ram[0x80608+2*n]=(uint8_t)usage;ram[0x80609+2*n]=(uint8_t)owner;ledger_count_set(n+1);
    if(owner>=1&&owner<=64)repeat_key=(int)owner-1;
}
static void ledger_remove(uint32_t usage,uint32_t owner) {
    unsigned n=ledger_count();
    for(unsigned i=0;i<n;i++)if(ram[0x80608+2*i]==usage&&ram[0x80609+2*i]==owner) {
        memmove(ram+0x80608+2*i,ram+0x80608+2*(i+1),2*(n-i-1));ledger_count_set(n-1);break;
    }
}
static void keyboard_process(void) {
    if(ram[0x8d2d0]&1) {
        ram[0x8d2d0]&=(uint8_t)~1u;
        for(unsigned k=0;k<64;k++) {
            unsigned r=rec(k);uint16_t flags=(uint16_t)(ram[r]|ram[r+1]<<8);
            if(!(flags&0x82))continue;
            ram[r]&=(uint8_t)~0x80u;board_key_context(r);
            unsigned event=ram[r+9];
            if(event==1) {board_keyboard_press_hook(k+4,k+1);ram[r]|=2;keyboard_frames++;}
            else if(event==11) {board_keyboard_release_hook(k+4,k+1);ram[r]&=(uint8_t)~2u;keyboard_frames++;}
        }
        board_key_context(0);
    }
    sync_keyboard();
}
static void step(void) { now++;board_scan_hook();keyboard_process(); }
static void clear_keyboard(void) { memset(keyboard_held,0,sizeof(keyboard_held));repeat_key=-1;keyboard_frames=0; }
static void normal_event(unsigned k,unsigned event,bool down) {
    key(k,down?3200:0,down);ram[rec(k)+9]=(uint8_t)event;
    ram[rec(k)]|=0x80;ram[0x8d2d0]|=1;
}
static void setup_keyboard(void) {setup_wasd();scan_model=NULL;clear_keyboard();press_model=ledger_append;release_model=ledger_remove;}
static void existing_hold(void) {
    const unsigned wasd[4]={16,29,30,31};
    for(unsigned i=0;i<4;i++)for(unsigned already_idle=0;already_idle<2;already_idle++) {
        setup_keyboard();unsigned k=wasd[i];
        wasd_wire[5]=GP_MIXED;CHECK(board_test_install(wasd_wire));
        normal_event(k,1,true);step();CHECK(keyboard_held[k] && repeat_key==(int)k);
        wasd_wire[5]=GP_CONTROLLER_ONLY;CHECK(board_test_install(wasd_wire));
        key(k,already_idle?0:3200,already_idle==0);ram[rec(k)+9]=(uint8_t)(already_idle?0:2);
        /* Even when native flags already consumed the last event, drain it. */
        ram[rec(k)]&=(uint8_t)~0x82u;
        step();CHECK(!keyboard_held[k] && repeat_key==-1);
        unsigned before=keyboard_frames;for(unsigned n=0;n<32;n++)step();
        CHECK(!keyboard_held[k] && keyboard_frames>=before);
    }
}
static void backspace_is_not_key_up(void) {
    setup_keyboard();wasd_wire[5]=GP_MIXED;CHECK(board_test_install(wasd_wire));
    normal_event(29,1,true);keyboard_process();CHECK(keyboard_held[29] && repeat_key==29);
    normal_event(13,1,true);keyboard_process();CHECK(keyboard_held[29] && repeat_key==13);
    normal_event(13,11,false);keyboard_process();CHECK(keyboard_held[29] && repeat_key==-1);
    wasd_wire[5]=GP_CONTROLLER_ONLY;CHECK(board_test_install(wasd_wire));
    key(29,0,false);step();CHECK(!keyboard_held[29]);
}
static void normal_and_controller(void) {
    setup_keyboard();
    /* Shift, Backspace and an ordinary unbound key keep their independent holds. */
    const unsigned other[3]={13,32,41};
    for(unsigned i=0;i<3;i++){normal_event(other[i],1,true);keyboard_process();}
    for(unsigned n=0;n<64;n++) {
        normal_event(16,1,true);normal_event(29,1,true);step();
        CHECK(!keyboard_held[16] && !keyboard_held[29]);
        for(unsigned i=0;i<3;i++)CHECK(keyboard_held[other[i]]);
        normal_event(16,11,false);normal_event(29,11,false);step();
    }
    for(unsigned i=0;i<3;i++){normal_event(other[i],11,false);step();CHECK(!keyboard_held[other[i]]);}
    /* Canonical digital latch still reaches the controller before suppression. */
    wasd_wire[GP_WIRE_DIGITAL_OFFSET]=32;CHECK(board_test_install(wasd_wire));
    key(16,0,false);key(29,0,false);key(32,0,false);step();step();
    normal_event(32,1,true);step();CHECK(board_test_report()->buttons==1 && !keyboard_held[32]);
    normal_event(32,11,false);step();CHECK(board_test_report()->buttons==0);
}
static void calibration_guards(void) {
    for(unsigned fault=0;fault<3;fault++) {
        setup_keyboard();
        if(fault==0)p16(perf(16)+2,0);
        if(fault==1)p16(perf(16)+2,3000); /* saved endpoint no longer fits */
        if(fault==2)ram[perf(16)+8]=0;
        normal_event(29,1,true);step();CHECK(!keyboard_held[29]);
        CHECK(board_test_report()->lx==0 && board_test_report()->ly==0);
        p16(perf(16)+2,3310);ram[perf(16)+8]=1;step();CHECK(!keyboard_held[29]);
    }
}
static void mode_passthrough(void) {
    setup_keyboard();wasd_wire[5]=GP_MIXED;CHECK(board_test_install(wasd_wire));
    normal_event(29,1,true);step();CHECK(keyboard_held[29]);
    normal_event(29,11,false);step();CHECK(!keyboard_held[29]);
    wasd_wire[5]=GP_OFF;CHECK(board_test_install(wasd_wire));
    normal_event(29,1,true);step();CHECK(keyboard_held[29]);
    normal_event(29,11,false);step();CHECK(!keyboard_held[29]);
}

static void installed_policy_before_scan(void) {
    setup_keyboard();
    wasd_wire[5]=GP_CONTROLLER_ONLY;
    CHECK(board_test_install(wasd_wire));
    event_callback(0,5);
    event_callback(0,6);
    normal_event(29,1,true);keyboard_process();
    CHECK(!keyboard_held[29]);

    wasd_wire[5]=GP_OFF;
    CHECK(board_test_install(wasd_wire));
    /* The old controller source is logically down through the mode change. */
    normal_event(29,1,true);keyboard_process();
    CHECK(!keyboard_held[29]);
    normal_event(29,11,false);keyboard_process();
    board_key_process_hook();
    normal_event(29,1,true);keyboard_process();
    CHECK(keyboard_held[29]);
    normal_event(29,11,false);keyboard_process();
    CHECK(!keyboard_held[29]);
}
static bool host_held[64],queued_held[64];
static unsigned host_frames,drop_packets;
static uint8_t host_modifiers,queued_modifiers;
static bool host_a_usage,queued_a_usage,cleared_scratch,compose_overlap;
static void keyboard_compose(void) {
    const bool refresh=ram[STOCK_KEYBOARD_COMPOSED_PROTOCOL]==0xffu;
    const bool boot=(ram[0x8d2d5]&1)!=0;
    ram[STOCK_KEYBOARD_COMPOSED_PROTOCOL]=boot?0u:3u;
    cleared_scratch=false;
    /* The idle watchdog fixture owns the artificial link failures. Model
     * the previous composer having no ordinary user transition to publish
     * while still letting the real production composer path process dirty. */
    if(refresh)ram[KEYBOARD_REPORT_FLAGS]|=3u;
    if(compose_overlap)ram[STOCK_KEYBOARD_LEDGER_DIRTY]=1;
}
#ifdef AE64_NATIVE_USB
/* Encode the fixture's physical owner IDs as ordinary HID usages. The A usage
 * probe owns an extra bit and the modifier byte keeps its actual report ABI. */
static unsigned report_usage_at(const uint8_t *packet,bool boot,unsigned usage) {
    if(boot) {
        for(unsigned i=2;i<8u;i++)if(packet[i]==usage)return 1u;
        return 0;
    }
    const unsigned bit=usage-4u;
    return (packet[1u+bit/8u]>>(bit%8u))&1u;
}
static void managed_release_receive(unsigned kind,const uint8_t *packet,unsigned length) {
    const bool boot=kind==0;
    CHECK(length==(boot?8u:17u));
    if(!boot)CHECK(packet[0]==1u);
    if(drop_packets){drop_packets--;return;} /* Models a host missing the completed packet. */
    for(unsigned i=0;i<64u;i++)host_held[i]=report_usage_at(packet,boot,i+4u)!=0;
    host_a_usage=report_usage_at(packet,boot,0x70u)!=0;
    host_modifiers=packet[boot?0:16];
    host_frames++;
}
static void pack_usage(uint8_t *packet,bool boot,unsigned *index,unsigned usage) {
    if(boot) {
        CHECK(*index<8u);
        packet[(*index)++]=(uint8_t)usage;
    } else {
        const unsigned bit=usage-4u;
        packet[1u+bit/8u]|=(uint8_t)(1u<<(bit%8u));
    }
}
static bool managed_release_poll;
#endif

static void keyboard_send(void) {
    if(!(ram[0x8081c]&3))return;
    bool boot=(ram[0x8d2d5]&1)!=0;
    CHECK((ram[0x8081c]&3)==(boot?1:2));
    ram[0x8081c]&=(uint8_t)~3u;
    uint8_t modifiers=0;
    bool a_usage=false;
    for(unsigned i=0;i<ledger_count();i++) {
        const unsigned usage=ram[0x80608+2*i];
        if(usage>=0xe0u&&usage<=0xe7u)modifiers|=(uint8_t)(1u<<(usage-0xe0u));
        if(usage==0x04u)a_usage=true;
    }
    if(!boot&&ram[0x8d200]&&queued_modifiers==modifiers&&queued_a_usage==a_usage&&
       !memcmp(queued_held,keyboard_held,sizeof(queued_held)))return;
#ifdef AE64_NATIVE_USB
    uint8_t report[17]={0};
    if(!boot)report[0]=1u;
    if(!cleared_scratch) {
        unsigned index=2;
        report[boot?0:16]=modifiers;
        for(unsigned i=0;i<64u;i++)if(keyboard_held[i])pack_usage(report,boot,&index,i+4u);
        if(a_usage)pack_usage(report,boot,&index,0x70u);
    }
    if(!board_native_usb_push(boot?KEYBOARD_BOOT_RING:KEYBOARD_NKRO_RING,report))return;
#endif
    if(!boot) {
        memcpy(queued_held,keyboard_held,sizeof(queued_held));ram[0x8d200]=1;
        queued_modifiers=modifiers;queued_a_usage=a_usage;
    }
#ifndef AE64_NATIVE_USB
    if(drop_packets){drop_packets--;return;}
    host_modifiers=cleared_scratch?0:modifiers;host_a_usage=!cleared_scratch&&a_usage;
    if(cleared_scratch)memset(host_held,0,sizeof(host_held));
    else memcpy(host_held,keyboard_held,sizeof(host_held));
    host_frames++;
#endif
}
static void setup_keyboard_reports(bool boot) {
    setup_keyboard();schedule_model=keyboard_send;compose_model=keyboard_compose;
    cleared_scratch=false;memset(host_held,0,sizeof(host_held));host_frames=0;
    ram[0x8d2d5]=(uint8_t)boot;
    ram[0x8d2d1]=2; /* Native schedule active. */
    ram[0x8d280]=ram[0x8d281]=1;
#ifdef AE64_NATIVE_USB
    managed_receive=managed_release_receive;
    managed_release_poll=true;
#else
    ram[0x8d226]=ram[0x8d21e]=8;
#endif
    keyboard_write_status=0;
    drop_packets=0;host_modifiers=0;host_a_usage=false;
}
static void keyboard_schedule_at(uint32_t tick) {
    now=tick;
    board_schedule_hook();
#ifdef AE64_NATIVE_USB
    if(managed_release_poll) {
        board_native_usb_consume();
        for(unsigned ep=0;ep<2u;ep++)if(managed_dma[ep].owned)complete_managed(ep,0x8000u);
    }
#endif
    if(owned)complete();
}
static void drop_native_release(unsigned key) {
    /* The device has already removed the key, but the host held it when the
     * native release ring entry was dropped. An unrelated key stays held. */
    host_held[41]=true;keyboard_held[41]=true;host_held[key]=true;keyboard_held[key]=false;
    ram[0x8081c]|=(ram[0x8d2d5]&1)?1:2;
    ram[0x8d200]=0;
    unsigned before=host_frames;
    drop_packets=1;
    keyboard_schedule_at(now);
    CHECK(!drop_packets && host_held[key] && host_frames==before);
}
static void lost_release_reconciliation(void) {
    for(unsigned boot=0;boot<2;boot++) {
        setup_keyboard_reports(boot!=0);
        drop_native_release(29);
        while(now<49){keyboard_schedule_at(now+1);CHECK(host_frames==0);}
        ram[0x8081c]=0x18;keyboard_schedule_at(50);
        CHECK(!host_held[29] && host_held[41] && host_frames==1 && ram[0x8081c]==0x18);
        while(now<99){keyboard_schedule_at(now+1);CHECK(host_frames==1);}
        keyboard_schedule_at(100);CHECK(host_frames==2);
        event_callback(0,5);keyboard_schedule_at(150);CHECK(host_frames==2);
        event_callback(0,6);keyboard_schedule_at(150);CHECK(host_frames==3);
        ram[0x80584]=1;keyboard_schedule_at(200);CHECK(host_frames==3);
        ram[0x80584]=3;keyboard_schedule_at(200);CHECK(host_frames==4);
    }
}
static void switch_mode(uint8_t mode) {
    wasd_wire[5]=mode;
    CHECK(board_test_install(wasd_wire));
    board_scan_hook();
}
static void dropped_release_mode_transitions(void) {
    const uint8_t modes[]={GP_CONTROLLER_ONLY,GP_MIXED,GP_OFF};
    for(unsigned boot=0;boot<2;boot++)
        for(unsigned from=0;from<3;from++)for(unsigned to=0;to<3;to++) {
            if(from==to)continue;
            for(unsigned after=0;after<2;after++) {
                setup_keyboard_reports(boot!=0);
                switch_mode(modes[from]);
                keyboard_schedule_at(50);keyboard_schedule_at(100);keyboard_schedule_at(150);
                if(!after)drop_native_release(29);
                switch_mode(modes[to]);
                keyboard_schedule_at(200);
                if(after)drop_native_release(29);
                unsigned before=host_frames;
                keyboard_schedule_at(249);CHECK(host_frames==before);
                keyboard_schedule_at(250);CHECK(!host_held[29] && host_held[41] && host_frames==before+1);
                keyboard_schedule_at(300);CHECK(host_frames==before+2);
                keyboard_schedule_at(350);
                CHECK(host_frames==before+(modes[to]==GP_CONTROLLER_ONLY?3u:2u));
            }
        }
}
static void dropped_release_mapping_and_profile(void) {
    for(unsigned after=0;after<2;after++) {
        setup_keyboard_reports(false);
        /* Removing a binding with the physical key still held must keep it
         * gated until the native key processor consumes its release. */
        normal_event(29,1,true);step();CHECK(!keyboard_held[29]);
        if(!after)drop_native_release(29);
        wasd_wire[32]=GP_NONE;switch_mode(GP_CONTROLLER_ONLY);
        normal_event(29,1,true);step();CHECK(!keyboard_held[29]);
        if(after)drop_native_release(29);
        normal_event(29,11,false);step();board_key_process_hook();
        keyboard_schedule_at(50);CHECK(!host_held[29]);
        normal_event(29,1,true);step();CHECK(keyboard_held[29]);
        normal_event(29,11,false);step();CHECK(!keyboard_held[29]);

        /* Profile selection replaces the entire installed gamepad policy. */
        if(!after)drop_native_release(29);
        memset(profile_flash[1],0xff,sizeof(profile_flash[1]));
        ram[0x82ba8]=1;board_fn_load_hook();board_scan_hook();
        if(after)drop_native_release(29);
        keyboard_schedule_at(100);CHECK(!host_held[29] && host_held[41]);
        unsigned before=host_frames;
        keyboard_schedule_at(150);keyboard_schedule_at(200);keyboard_schedule_at(250);
        CHECK(host_frames==before+2 && host_held[41]);
    }
}
static void dropped_release_transport_gates(void) {
    for(unsigned boot=0;boot<2;boot++) {
        setup_keyboard_reports(boot!=0);switch_mode(GP_OFF);
        drop_native_release(29);
        uintptr_t ring=boot?0x8d224:0x8d21c;
        ram[ring]=(uint8_t)((ram[ring]+1u)%ram[ring+2u]);
#ifdef AE64_NATIVE_USB
        managed_release_poll=false;
#endif
        keyboard_schedule_at(50);CHECK(!host_frames && host_held[29]);
        ram[ring+1]=ram[ring];
#ifdef AE64_NATIVE_USB
        managed_release_poll=true;
#endif
        event_callback(0,5);
        keyboard_schedule_at(250);CHECK(!host_frames && host_held[29]);
        event_callback(0,6);
        ram[0x8d2d1]=0;
        keyboard_schedule_at(250);CHECK(!host_frames && host_held[29]);
        ram[0x8d2d1]=2;
        keyboard_schedule_at(250);CHECK(host_frames==1 && !host_held[29]);
        drop_native_release(29); /* A release lost again just after resume. */
        keyboard_schedule_at(300);CHECK(host_frames==2 && !host_held[29]);
        keyboard_schedule_at(350);CHECK(host_frames==3);
        keyboard_schedule_at(400);CHECK(host_frames==3);

        /* Keep the same cadence as the native millisecond counter wraps. */
        keyboard_schedule_at(UINT32_MAX-10u);CHECK(host_frames==4);
        switch_mode(GP_MIXED);
        drop_native_release(29);
        keyboard_schedule_at(UINT32_MAX-10u);CHECK(host_frames==4 && host_held[29]);
        keyboard_schedule_at(38);CHECK(host_frames==4 && host_held[29]);
        keyboard_schedule_at(39);CHECK(host_frames==5 && !host_held[29]);
    }
}
static void dropped_release_around_resume(void) {
    for(unsigned after=0;after<2;after++) {
        setup_keyboard_reports(false);switch_mode(GP_MIXED);
        keyboard_schedule_at(50);keyboard_schedule_at(100);keyboard_schedule_at(150);
        unsigned before=host_frames;
        keyboard_schedule_at(200);CHECK(host_frames==before);
        if(!after)drop_native_release(29);
        event_callback(0,5);
        keyboard_schedule_at(500);CHECK(host_frames==before);
        event_callback(0,6);
        if(after)drop_native_release(29);
        keyboard_schedule_at(550);CHECK(!host_held[29] && host_held[41]);
        keyboard_schedule_at(600);keyboard_schedule_at(650);
        CHECK(host_frames==before+3);
    }
}
static void switch_persona(bool enabled,uint8_t revision) {
    uint8_t *q=ram+0x8115c;
    const uint8_t request[]={0x10,0x27,1,73,'A','G','P','1',0,10,10,0,0x30,0,enabled,0,revision,0,0,0};
    memset(q,0,64);memcpy(q,request,sizeof(request));
    board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_OK && last_reply[17]==1);
    uint32_t started=now;
    keyboard_schedule_at(started+30);keyboard_schedule_at(started+31);
    CHECK(ram[0x80584]==1);
    usb_registers[0x1b4/4]=0;
    keyboard_schedule_at(started+281);
    CHECK(board_configuration(1)[4]==(enabled?4:3));
    event_callback(0,1);event_callback(0,7);
    CHECK(ram[0x80584]==3);
}
static void dropped_release_around_persona(void) {
    for(unsigned after=0;after<2;after++) {
        memset(profile_flash,0xff,sizeof(profile_flash));
        setup_keyboard_reports(false);switch_mode(GP_MIXED);
        keyboard_schedule_at(50);keyboard_schedule_at(100);keyboard_schedule_at(150);
        for(unsigned enabled=0;enabled<2;enabled++) {
            if(!after)drop_native_release(29);
            unsigned before=host_frames;
#ifdef AE64_NATIVE_USB
            const unsigned before_primes=managed_primes[1];
#endif
            switch_persona(enabled!=0,(uint8_t)enabled);
            CHECK(host_frames==before);
            if(after)drop_native_release(29);
            keyboard_schedule_at(now+50);CHECK(!host_held[29] && host_held[41] && host_frames==before+1);
            keyboard_schedule_at(now+50);keyboard_schedule_at(now+50);keyboard_schedule_at(now+50);
#ifdef AE64_NATIVE_USB
            /* The first managed report after configuration is already a
             * tagged refresh, including when the simulated host discards it. */
            CHECK(managed_primes[1]==before_primes+3);
            CHECK(host_frames==before+(after?2u:3u));
#else
            CHECK(host_frames==before+3);
#endif
        }
    }
}
static void consecutive_losses_preserve_modifier_ownership(void) {
    for(unsigned boot=0;boot<2;boot++) {
        setup_keyboard_reports(boot!=0);
        switch_mode(GP_MIXED);
        keyboard_schedule_at(50);keyboard_schedule_at(100);keyboard_schedule_at(150);

        /* Model a shifted A action and an unbound key owning left Shift
         * independently. A second unbound key owns right Shift. */
        ledger_append(0x04u,30);ledger_append(0xe1u,30);
        ledger_append(0xe1u,42);ledger_append(0xe5u,55);
        sync_keyboard();
        const uint8_t format=boot?1u:2u,shifts=(1u<<1)|(1u<<5);
        ram[0x8081c]=format;
        keyboard_schedule_at(160);
        const unsigned before=host_frames;
        CHECK(host_a_usage&&host_held[29]&&host_held[41]&&host_held[54]&&host_modifiers==shifts);

        switch_mode(GP_CONTROLLER_ONLY);
        sync_keyboard();
        CHECK(ledger_count()==2&&!keyboard_held[29]&&keyboard_held[41]&&keyboard_held[54]);
        /* Native composer runs before the scheduler. The fixture's
         * sync_keyboard() already rebuilt the current report state. */
        ram[STOCK_KEYBOARD_LEDGER_DIRTY]=0;
        /* Switching to an unbound profile here removes gamepad suppression.
         * The pending keyboard delivery still needs reconciliation. */
        memset(profile_flash[1],0xff,sizeof(profile_flash[1]));
        ram[0x82ba8]=1;board_fn_load_hook();board_scan_hook();
        const uintptr_t ring=boot?0x8d224u:0x8d21cu;
        ram[ring]=(uint8_t)((ram[ring]+1u)%ram[ring+2u]);
#ifdef AE64_NATIVE_USB
        managed_release_poll=false;
#endif
        ram[0x8081c]=0x18u;
        drop_packets=2;
        keyboard_schedule_at(210);keyboard_schedule_at(260);
        CHECK(drop_packets==2&&host_frames==before&&host_held[29]&&ram[0x8081c]==0x18u);

        event_callback(0,5);
        ram[ring+1]=ram[ring];
#ifdef AE64_NATIVE_USB
        managed_release_poll=true;
#endif
        keyboard_schedule_at(700);
        CHECK(drop_packets==2&&host_frames==before&&host_held[29]);
        event_callback(0,6);
        keyboard_schedule_at(700);CHECK(drop_packets==1&&host_frames==before&&host_held[29]);
        keyboard_schedule_at(749);CHECK(drop_packets==1&&host_frames==before);
        keyboard_schedule_at(750);CHECK(drop_packets==0&&host_frames==before&&host_held[29]);
        keyboard_schedule_at(799);CHECK(host_frames==before&&host_held[29]);
        keyboard_schedule_at(800);
        CHECK(host_frames==before+1&&!host_held[29]&&host_held[41]&&host_held[54]);
        CHECK(!host_a_usage&&host_modifiers==shifts&&ram[0x8081c]==0x18u);
        keyboard_schedule_at(850);CHECK(host_frames==before+1);

        /* After reconciliation, releasing the remaining owner clears only
         * its modifier. A different modifier retains its independent owner. */
        ledger_remove(0xe1u,42);sync_keyboard();
        ram[0x8081c]|=format;
        keyboard_schedule_at(851);
        CHECK(host_frames==before+2&&!host_held[41]&&host_held[54]&&host_modifiers==(1u<<5));
    }
}
static uint32_t runtime_u32(unsigned offset) {
    const uint8_t *p=last_reply+10u+offset;
    return p[0]|(uint32_t)p[1]<<8|(uint32_t)p[2]<<16|(uint32_t)p[3]<<24;
}
static void runtime_read(void) {
    uint8_t *q=ram+STOCK_VENDOR_REQUEST;
    memset(q,0,64);q[0]=0x10;q[1]=0x2f;q[2]=1;memcpy(q+4,"AGP1",4);
    board_dispatch_hook();
    CHECK(last_reply[8]==0&&last_reply[9]==54&&last_reply[10]==1);
}

static void idle_lost_release_reconciliation(void) {
    for(unsigned boot=0;boot<2;boot++) {
        setup_keyboard_reports(boot!=0);switch_mode(GP_OFF);
        keyboard_schedule_at(50);keyboard_schedule_at(100);keyboard_schedule_at(150);
        CHECK(host_frames==3);
        keyboard_schedule_at(200);
        drop_native_release(29);
        keyboard_schedule_at(399);CHECK(host_held[29]&&host_frames==3);

        const uintptr_t ring=boot?KEYBOARD_BOOT_RING:KEYBOARD_NKRO_RING;
        const uint32_t own=1u<<(boot?17u:18u);
        ram[ring]=(uint8_t)((ram[ring]+1u)%ram[ring+2u]);
#ifdef AE64_NATIVE_USB
        managed_release_poll=false;
#endif
        keyboard_schedule_at(400);CHECK(host_held[29]&&host_frames==3);
        ram[ring+1]=ram[ring];
#ifdef AE64_NATIVE_USB
        managed_release_poll=true;
#endif
        ram[STOCK_KEYBOARD_LEDGER_DIRTY]=1;
        compose_overlap=true;
        keyboard_schedule_at(400);CHECK(host_held[29]&&host_frames==3);
        compose_overlap=false;
        ram[STOCK_KEYBOARD_LEDGER_DIRTY]=0;
#ifdef AE64_NATIVE_USB
        const unsigned endpoint_control=(KB_ENDPOINT_REGISTER+(boot?0u:4u))/4u;
        usb_registers[endpoint_control]&=~(1u<<23);
#else
        ram[KEYBOARD_ENDPOINT_READY+(boot?0u:1u)]=0;
#endif
        keyboard_schedule_at(400);CHECK(host_held[29]&&host_frames==3);
#ifdef AE64_NATIVE_USB
        usb_registers[endpoint_control]|=1u<<23;
#else
        ram[KEYBOARD_ENDPOINT_READY+(boot?0u:1u)]=1;
#endif
        const unsigned fences[]={USB_PRIME,USB_FLUSH,USB_ENDPOINT_STATUS,USB_COMPLETE};
        for(unsigned i=0;i<4;i++) {
            usb_registers[fences[i]/4u]=own;
            keyboard_schedule_at(400);CHECK(host_held[29]&&host_frames==3);
            CHECK(usb_registers[fences[i]/4u]==own);
            usb_registers[fences[i]/4u]=0;
        }
        drop_packets=1;
        keyboard_schedule_at(400);CHECK(!drop_packets&&host_held[29]&&host_frames==3);
        keyboard_schedule_at(649);CHECK(host_held[29]&&host_frames==3);
        /* Equal-ledger native composition can have cleared its scratch
         * before returning. The retry must rebuild held unrelated owners. */
        cleared_scratch=true;
        keyboard_schedule_at(650);
        CHECK(!host_held[29]&&host_held[41]&&host_frames==4);
        runtime_read();
        #ifdef AE64_NATIVE_USB
        CHECK(last_reply[11]==0x07u);
#else
        CHECK(last_reply[11]==0xb7u);
#endif
        CHECK(last_reply[13u+(boot?0u:2u)]==1u);
        CHECK(runtime_u32(8)==2&&runtime_u32(12)==3&&runtime_u32(16)==7);
    }
}

static void refresh_preserves_native_transfer_fences(void) {
    setup_keyboard_reports(false);switch_mode(GP_OFF);
    keyboard_schedule_at(50);keyboard_schedule_at(100);keyboard_schedule_at(150);
    CHECK(host_frames==3);
    ledger_append(0xe1,42);sync_keyboard();
    host_modifiers=1u<<1;
    drop_native_release(29);

    uint8_t keyboard_buffer[17],vendor_buffer[64];
    memset(keyboard_buffer,0xa5,sizeof keyboard_buffer);
    memset(vendor_buffer,0x5a,sizeof vendor_buffer);
    memcpy(ram+0x810c8,keyboard_buffer,sizeof keyboard_buffer);
    memcpy(ram+0x810dc,vendor_buffer,sizeof vendor_buffer);
    const uint32_t endpoint=1u<<18;
    /* Simulate factory timeout setting ready while transfer state is unresolved.
     * The custom refresh path leaves the native timeout and transfer owner alone. */
    ram[KEYBOARD_ENDPOINT_READY+1]=1;
    CHECK(board_keyboard_ep2_timeout(101)==101);
    CHECK(board_keyboard_boot_timeout(133)==133);
    usb_registers[USB_PRIME/4]=endpoint;
    keyboard_schedule_at(400);keyboard_schedule_at(800);
    CHECK(usb_registers[USB_PRIME/4]==endpoint&&usb_registers[USB_FLUSH/4]==0&&host_frames==3);
    usb_registers[USB_PRIME/4]=0;
    usb_registers[USB_ENDPOINT_STATUS/4]=endpoint;
    keyboard_schedule_at(900);
    CHECK(usb_registers[USB_ENDPOINT_STATUS/4]==endpoint&&host_frames==3);
    usb_registers[USB_ENDPOINT_STATUS/4]=0;
    usb_registers[USB_FLUSH/4]=endpoint;
    usb_registers[USB_COMPLETE/4]=endpoint|USB_VENDOR_IN;
    board_keyboard_complete(0,0x82,3); /* Mouse or consumer control. */
    board_keyboard_complete(0,0x82,5); /* System control. */
    board_keyboard_complete(0,0x82,17); /* Can be a late callback. */
    keyboard_schedule_at(1000);keyboard_schedule_at(2000);
    CHECK(usb_registers[USB_FLUSH/4]==endpoint&&usb_registers[USB_COMPLETE/4]==(endpoint|USB_VENDOR_IN));
    CHECK(host_frames==3&&host_held[29]);
    CHECK(!memcmp(ram+0x810c8,keyboard_buffer,sizeof keyboard_buffer));
    CHECK(!memcmp(ram+0x810dc,vendor_buffer,sizeof vendor_buffer));

    /* The harness, acting as the native transport, resolves the old activity. */
    usb_registers[USB_FLUSH/4]=0;
    usb_registers[USB_COMPLETE/4]=USB_VENDOR_IN;
    keyboard_schedule_at(2010);
    CHECK(host_frames==4&&!host_held[29]&&host_held[41]&&host_modifiers==(1u<<1));
    CHECK(usb_registers[USB_COMPLETE/4]==USB_VENDOR_IN);
    runtime_read();CHECK(runtime_u32(50)==1&&keyboard_completion_calls==3);
    /* Count-only timeout telemetry has its own manually queried report. */
    ram[STOCK_VENDOR_REQUEST+1]=0x37;
    CHECK(board_keyboard_ep2_timeout(254)==254);
    board_dispatch_hook();
    CHECK(last_reply[8]==0&&last_reply[9]==12&&last_reply[10]==1);
#ifdef AE64_NATIVE_USB
    CHECK(!last_reply[11]); /* Factory timeout visibility is deliberately unavailable. */
#else
    CHECK(last_reply[11]==1);
#endif
    CHECK(runtime_u32(4)==1&&runtime_u32(8)==2);
    event_callback(0,1);event_callback(0,7);
    board_dispatch_hook();
    CHECK(runtime_u32(4)==1&&runtime_u32(8)==2);
}

static void switch_protocol_during_compose(void) {
    keyboard_compose();
    ram[0x8d2d5]^=1u;
}
static void refresh_during_protocol_switch(void) {
    setup_keyboard_reports(false);switch_mode(GP_OFF);
    keyboard_schedule_at(50);keyboard_schedule_at(100);keyboard_schedule_at(150);
    compose_model=switch_protocol_during_compose;
    ram[KEYBOARD_REPORT_FLAGS]=0x18;
    keyboard_schedule_at(400);
    CHECK(host_frames==3&&ram[KEYBOARD_REPORT_FLAGS]==0x18);
    CHECK(ram[STOCK_KEYBOARD_COMPOSED_PROTOCOL]==0xffu&&ram[STOCK_KEYBOARD_LEDGER_DIRTY]);
    /* The regular input task composes any new logical state before our next hook. */
    compose_model=keyboard_compose;ram[STOCK_KEYBOARD_LEDGER_DIRTY]=0;
    keyboard_schedule_at(401);
    CHECK(host_frames==4&&ram[KEYBOARD_REPORT_FLAGS]==0x18);
}
static void fake_scan_latency(void) { now+=3u; }
static void fake_schedule_latency(void) { now+=2u; }
static void diagnostic_stage_observations(void) {
    setup_keyboard_reports(false);switch_mode(GP_OFF);
    keyboard_schedule_at(50);keyboard_schedule_at(100);keyboard_schedule_at(150);
    const uint8_t bytes[17]={1};
    CHECK(board_keyboard_write(0,0x81,bytes,8)==0);
    CHECK(board_keyboard_write(0,0x82,bytes,17)==0);
    CHECK(board_keyboard_write(0,0x82,bytes,3)==0);
    keyboard_write_status=-2;
    CHECK(board_keyboard_write(0,0x82,bytes,17)==-2);
    keyboard_write_status=0;
    keyboard_schedule_at(199);CHECK(host_frames==3);
    keyboard_schedule_at(200);CHECK(host_frames==4); /* Rejection rearms the fast policy. */
    board_keyboard_complete(0,0x81,8);
    board_keyboard_complete(0,0x82,17);
    board_keyboard_complete(0,0x82,3); /* Consumer or mouse completion. */
    board_keyboard_complete(0,0x82,16); /* Short completion. */
    board_keyboard_complete(2,0x81,8);
    CHECK(keyboard_completion_calls==5&&keyboard_completion_bus==2&&
          keyboard_completion_endpoint==0x81&&keyboard_completion_length==8);
    scan_model=fake_scan_latency;
    now=UINT32_MAX-1u;
    board_scan_hook();
    schedule_model=fake_schedule_latency;
    board_schedule_hook();
    runtime_read();
    CHECK(last_reply[16]==3&&last_reply[17]==0&&last_reply[30]==2&&last_reply[31]==0&&runtime_u32(22)==0);
    CHECK(runtime_u32(26)==1&&runtime_u32(30)==1&&runtime_u32(34)==0&&runtime_u32(38)==1);
    CHECK(runtime_u32(46)==1&&runtime_u32(50)==1);

    const uint32_t heap=STOCK_HEAP_CONTROL,capacity=STOCK_HEAP_CAPACITY,used=804,peak=902;
    memcpy(ram+STOCK_HEAP_MANAGER,&heap,4);
    memcpy(ram+heap+0x24,&capacity,4);memcpy(ram+heap+0x28,&used,4);memcpy(ram+heap+0x2c,&peak,4);
    runtime_read();
    #ifdef AE64_NATIVE_USB
    CHECK(last_reply[11]==0x47u);
#else
    CHECK(last_reply[11]==0xf7u);
#endif
    CHECK(runtime_u32(42)==(peak|((capacity-peak)<<16)));
    memcpy(ram+heap+0x2c,&used,4);
    memcpy(ram+heap+0x28,&peak,4); /* Reject inconsistent allocator accounting. */
    runtime_read();
    #ifdef AE64_NATIVE_USB
    CHECK(last_reply[11]==0x07u&&runtime_u32(42)==0);
#else
    CHECK(last_reply[11]==0xb7u&&runtime_u32(42)==0);
#endif
}
int main(void) {
    existing_hold();backspace_is_not_key_up();normal_and_controller();calibration_guards();mode_passthrough();
    installed_policy_before_scan();lost_release_reconciliation();
    dropped_release_mode_transitions();dropped_release_mapping_and_profile();dropped_release_transport_gates();
    dropped_release_around_resume();dropped_release_around_persona();consecutive_losses_preserve_modifier_ownership();
    idle_lost_release_reconciliation();refresh_preserves_native_transfer_fences();
    refresh_during_protocol_switch();diagnostic_stage_observations();
    printf("PASS: keyboard held-list releases, consumed/idle events, unbound keys, digital latches, sensor faults, mode passthrough, dropped packets around mode/mapping/profile changes, rearm, USB persona changes, suspend/resume, consecutive drops, congested rings, duplicate modifier ownership, wrap, post-budget reconciliation, native transfer fences and runtime diagnostics; %u checks.\n",checks);
    return 0;
}

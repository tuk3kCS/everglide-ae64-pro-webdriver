/* Synthetic work-count and lifecycle regressions, not hardware latency tests. */
#define main base_board_tests
#define test_stock_ram performance_stock_ram
#include "test_board.c"
#undef test_stock_ram
#undef main
#include "stock_runtime_abi.h"
static uint64_t ram_accesses,maxima_reads;
void *test_stock_ram(uintptr_t address) {
    ram_accesses++;
    if(address>=PERFORMANCE_BASE+STOCK_PERFORMANCE_MAXIMUM&&address<PERFORMANCE_BASE+6u*STOCK_PERFORMANCE_ROW_STRIDE&&
       (address-PERFORMANCE_BASE)%STOCK_PERFORMANCE_COLUMN_STRIDE==STOCK_PERFORMANCE_MAXIMUM)maxima_reads++;
    return performance_stock_ram(address);
}
static uint32_t word(unsigned address) { uint32_t value;memcpy(&value,ram+address,4);return value; }
static void put32(unsigned address,uint32_t value) { memcpy(ram+address,&value,4); }
static bool neutral(void) {
    const struct gp_report *r=board_test_report();
    return !r->lx&&!r->ly&&!r->rx&&!r->ry&&!r->lt&&!r->rt&&!r->buttons&&!r->dpad;
}
static void quiet_scans(void) {
    fixture();event_callback(0,7);board_scan_hook();board_scan_hook();
    uint8_t history[64];for(unsigned k=0;k<64;k++)history[k]=ram[rec(k)+9];
    uint64_t before=ram_accesses;unsigned forced_frames=0,forced_records=0,changed_history=0;
    for(unsigned i=0;i<10000;i++) {
        ram[0x8d2d0]&=(uint8_t)~1u;
        for(unsigned k=0;k<64;k++)p16(rec(k),(*(uint16_t *)(ram+rec(k)))&~0x80u);
        board_scan_hook();forced_frames+=(word(0x8d2d0)&1u)!=0;
        for(unsigned k=0;k<64;k++) {
            forced_records+=(*(uint16_t *)(ram+rec(k))&0x80u)!=0;
            changed_history+=ram[rec(k)+9]!=history[k];
        }
    }
    uint64_t bound_accesses=ram_accesses-before;
    printf("Idle mapped scans=10000; simulated native-RAM accesses=%llu; forced input frames=%u; forced records=%u; changed event bytes=%u.\n",
           (unsigned long long)bound_accesses,forced_frames,forced_records,changed_history);
    CHECK(!forced_frames&&!forced_records&&!changed_history);
    CHECK(board_test_install(default_profile));board_scan_hook();
    before=ram_accesses;for(unsigned i=0;i<10000;i++)board_scan_hook();
    uint64_t empty_accesses=ram_accesses-before;
    printf("Empty-mapping scans=10000; simulated native-RAM accesses=%llu. Counts exclude native scanner cost and are not timing measurements.\n",
           (unsigned long long)empty_accesses);
    CHECK(empty_accesses<bound_accesses&&empty_accesses<=40000u);
}
static unsigned fn_action,fn_event;
static uint32_t resolved;
static void native_fn(void) {
    unsigned address=rec(60);ram[address+9]=(uint8_t)fn_event;
    board_key_context(address);
    resolved=board_key_action(address,fn_action);
    if(resolved<0xf100u||resolved>0xf103u)return;
    unsigned layer=resolved&3u;
    if(ram[address+9]==1){ram[0x82b9d]=(uint8_t)layer;ram[0x82b9e + layer]=1;ram[0x8d2d0]|=0x20;}
    else if(!ram[address+9]){for(unsigned i=layer;i<=3;i++)ram[0x82b9e + i]=0;ram[0x82b9d]=0;ram[0x8d2d0]&=(uint8_t)~0x20u;}
}
static void stock_fn_transitions(void) {
    fixture();memset(profile_flash,0xff,sizeof(profile_flash));board_fn_load_hook();process_model=native_fn;
    CHECK(rec(60)==0x82bb8+5*0x5e8+10*0x48);
    for(unsigned layer=1;layer<=3;layer++) {
        put32(0x8d260,800);key(60,3200,true);fn_action=0xf100u+layer;fn_event=1;board_key_process_hook();
        CHECK(ram[0x82b9d]==layer&&(ram[0x8d2d0]&0x20u)&&!word(0x8d260));
        unsigned before=fn_renders;board_fn_render_hook();CHECK(fn_renders==before+1&&word(0x8d084)==0x5a5a5a5au);
        put32(0x8d260,800);key(60,0,false);fn_action=4;fn_event=11;board_key_process_hook();
        CHECK(resolved==0xf100u+layer&&!ram[0x82b9d]&&!(ram[0x8d2d0]&0x20u)&&!word(0x8d260));
    }
}
static unsigned interrupt_event;
static void interrupt_evaluation(void) {
    evaluation_model=NULL;event_callback(0,(uint8_t)interrupt_event);
}
static void reset_during_evaluation(void) {
    const unsigned events_to_test[]={5,1,12};
    for(unsigned i=0;i<sizeof(events_to_test)/sizeof(events_to_test[0]);i++) {
        fixture();event_callback(0,7);board_scan_hook();board_scan_hook();key(15,3500,true);board_scan_hook();CHECK(board_test_report()->lt>0);
        interrupt_event=events_to_test[i];evaluation_model=interrupt_evaluation;board_scan_hook();
        CHECK(neutral()); /* The pre-interrupt result must not republish. */
        key(15,0,false);event_callback(0,interrupt_event==5?6:7);board_schedule_hook();
        board_scan_hook();board_scan_hook();CHECK(neutral());
        key(15,3500,true);board_scan_hook();CHECK(board_test_report()->lt>0);
    }
}
static void watchdog_during_evaluation(void) {
    evaluation_model=NULL;now+=51;board_schedule_hook();
}
static void watchdog_rejects_stale_frame(void) {
    fixture();event_callback(0,7);board_scan_hook();
    key(15,3500,true);board_scan_hook();CHECK(board_test_report()->lt>0);
    evaluation_model=watchdog_during_evaluation;board_scan_hook();CHECK(neutral());
    board_scan_hook();CHECK(neutral());
    key(15,0,false);board_scan_hook();CHECK(neutral());
    key(15,3500,true);board_scan_hook();CHECK(board_test_report()->lt>0);
}
static void change_mapping_during_evaluation(void) {
    evaluation_model=NULL;
    uint8_t wire[GP_WIRE_BYTES];memcpy(wire,default_profile,sizeof wire);
    wire[5]=GP_MIXED;wire[16]=63;
    CHECK(board_test_install(wire));
}
static void mapping_change_rejects_old_evaluation(void) {
    fixture();event_callback(0,7);board_scan_hook();board_scan_hook();
    key(15,3500,true);key(63,3500,true);board_scan_hook();
    CHECK(board_test_report()->lt>0);
    evaluation_model=change_mapping_during_evaluation;
    board_scan_hook();CHECK(neutral());
    board_scan_hook();CHECK(neutral()); /* New binding still held at install. */
    key(63,0,false);board_scan_hook();CHECK(neutral());
    key(63,3500,true);board_scan_hook();CHECK(board_test_report()->lt>0);
    key(63,0,false);board_scan_hook();CHECK(neutral()); /* Old binding still down. */
}

static void vendor_maxima_reads_are_scoped(void) {
    fixture();event_callback(0,7);
    uint8_t *q=ram+STOCK_VENDOR_REQUEST;
    uint64_t before=maxima_reads;
    memset(q,0,64);q[0]=1;q[1]=2;board_dispatch_hook();
    memset(q,0,64);q[0]=0x10;q[1]=0x20;q[2]=1;memcpy(q+4,"AGP1",4);board_dispatch_hook();
    CHECK(last_reply[8]==GP_VENDOR_OK);
    q[1]=0x23;board_dispatch_hook();CHECK(last_reply[8]==GP_VENDOR_FORMAT);
    memset(q,0,64);q[0]=0x10;q[1]=0x30;q[2]=1;memcpy(q+4,"FNR1",4);q[9]=2;board_dispatch_hook();
    CHECK(last_reply[8]==GP_VENDOR_OK);
    CHECK(maxima_reads==before);
    q[1]=0x23;q[9]=16;memcpy(q+4,"AGP1",4);board_dispatch_hook();
    CHECK(maxima_reads==before+GP_KEY_COUNT&&last_reply[8]==GP_VENDOR_CONFLICT);
}

static void all_sparse_record_addresses(void) {
    fixture();event_callback(0,7);
    uint8_t wire[GP_WIRE_BYTES];memcpy(wire,default_profile,sizeof wire);wire[5]=GP_MIXED;
    for(unsigned k=0;k<64;k++) {
        wire[16]=(uint8_t)k;CHECK(board_test_install(wire));
        board_scan_hook();CHECK(neutral());
        key(k,3500,true);board_scan_hook();CHECK(board_test_report()->lt>0);
        key(k,0,false);board_scan_hook();CHECK(neutral());
    }
}
static void partial_native_pass(void) {
    /* Native event shortens the scan before mapped trigger key 15. Its
     * previous idle travel is still visible even when physically held. */
    key(0,3500,true);ram[0x8d2d0]|=1;
}
static void complete_scan_with_trigger_held(void) { key(15,3500,true); }
static void partial_scan_keeps_release_guard(void) {
    fixture();event_callback(0,7);
    scan_model=partial_native_pass;board_scan_hook();CHECK(neutral());
    ram[0x8d2d0]&=(uint8_t)~1u; /* Native caller consumes pending event. */
    scan_model=complete_scan_with_trigger_held;board_scan_hook();CHECK(neutral());
    scan_model=NULL;
    key(15,0,false);board_scan_hook();CHECK(neutral());
    /* A steady-state event shortens the scan after writing the trigger's
     * new travel. Preserve that press and its short subsequent release. */
    ram[0x8d2d0]|=1;key(15,3500,true);board_scan_hook();CHECK(board_test_report()->lt>0);
    key(15,0,false);board_scan_hook();CHECK(neutral());
}
static bool early_button_down,early_button_changes,late_trigger_down;
static void armed_partial_scan_model(void) {
    key(0,early_button_down?3500:0,early_button_down);
    /* A change at the first key defers the last key's next sample. */
    if(early_button_changes) {
        ram[0x8d2d0]|=1;
        return;
    }
    key(63,late_trigger_down?3500:0,late_trigger_down);
}
static void armed_partial_pass_preserves_digital_edges(void) {
    fixture();event_callback(0,7);
    uint8_t wire[GP_WIRE_BYTES];memcpy(wire,default_profile,sizeof wire);wire[5]=GP_MIXED;
    wire[16]=63;wire[GP_WIRE_DIGITAL_OFFSET]=0;
    CHECK(board_test_install(wire));board_scan_hook();CHECK(neutral());

    scan_model=armed_partial_scan_model;
    early_button_down=false;early_button_changes=false;
    late_trigger_down=true;board_scan_hook();CHECK(board_test_report()->lt>0);

    late_trigger_down=false;
    early_button_down=true;early_button_changes=true;board_scan_hook();
    CHECK(board_test_report()->buttons==1); /* No full pass required for the fresh native edge. */
    CHECK(board_test_report()->lt>0); /* Characterize the still unread final key. */
    ram[0x8d2d0]&=(uint8_t)~1u;
    early_button_down=false;board_scan_hook();
    CHECK(board_test_report()->buttons==0&&board_test_report()->lt>0);
    ram[0x8d2d0]&=(uint8_t)~1u;
    early_button_changes=false;board_scan_hook();CHECK(neutral());
    scan_model=NULL;
}
static void sensor_diagnostics(uint8_t reason,uint8_t key_id,uint16_t consecutive) {
    uint8_t *q=ram+0x8115c;memset(q,0,64);
    q[0]=0x10;q[1]=0x2b;q[2]=1;memcpy(q+4,"AGP1",4);
    board_dispatch_hook();
    CHECK(last_reply[8]==0&&last_reply[9]==5&&last_reply[10]==1);
    CHECK(last_reply[11]==reason&&last_reply[12]==key_id);
    CHECK((last_reply[13]|last_reply[14]<<8)==consecutive);
    q[1]=0x2d;board_dispatch_hook();
    CHECK(last_reply[8]==0&&last_reply[9]==9&&last_reply[10]==1);
    CHECK(last_reply[12]==(consecutive?2:1));
    CHECK(last_reply[13]==(consecutive?reason:0)&&last_reply[14]==(consecutive?key_id:GP_NONE));
}
static void calibration_faults_require_full_release(void) {
    fixture();event_callback(0,7);board_scan_hook();
    sensor_diagnostics(0,GP_NONE,0);
    for(uint8_t fault=1;fault<=6;fault++) {
        key(15,3500,true);key(17,3500,true);board_scan_hook();
        CHECK(board_test_report()->lt>0&&board_test_report()->rt>0);
        switch(fault) {
            case 1:p16(rec(15),0);break;
            case 2:p16(rec(15),9);break;
            case 3:ram[perf(15)+8]=0;break;
            case 4:p16(perf(15)+2,10001);break;
            case 5:key(15,4001,true);break;
            case 6:p16(perf(15)+2,3200);key(15,3100,true);break;
        }
        board_scan_hook();CHECK(neutral());sensor_diagnostics(fault,15,1);
        for(unsigned i=1;i<260;i++)board_scan_hook();
        CHECK(neutral());sensor_diagnostics(fault,15,260);
        p16(rec(15),1);ram[perf(15)+8]=1;p16(perf(15)+2,4000);key(15,0,false);
        board_scan_hook();CHECK(neutral());sensor_diagnostics(fault,15,0);
        /* The previously healthy trigger is still held and prevents rearm. */
        key(15,3500,true);board_scan_hook();CHECK(neutral());
        key(15,0,false);key(17,0,false);board_scan_hook();CHECK(neutral());
    }
    key(15,3500,true);board_scan_hook();CHECK(board_test_report()->lt>0);
    event_callback(0,1); /* Bus reset discards current scan evidence. */
    uint8_t *q=ram+0x8115c;
    q[1]=0x2d;board_dispatch_hook();
    CHECK(last_reply[8]==0&&last_reply[9]==9&&last_reply[10]==1);
    CHECK(last_reply[12]==0&&last_reply[13]==0&&last_reply[14]==GP_NONE);
    q[1]=0x2b;board_dispatch_hook();
    CHECK(last_reply[8]==0&&last_reply[9]==5&&last_reply[10]==1);
    CHECK(last_reply[11]==6&&last_reply[12]==15&&last_reply[13]==0&&last_reply[14]==0);
}
static void request_scan_rate(void) {
    uint8_t *q=ram+STOCK_VENDOR_REQUEST;
    memset(q,0,64);
    q[0]=0x10;q[1]=0x36;q[2]=1;q[3]=0x19;
    memcpy(q+4,"AGP1",4);
    board_dispatch_hook();
}
static uint32_t scan_rate_word(unsigned offset) {
    const uint8_t *p=last_reply+10+offset;
    return (uint32_t)p[0]|(uint32_t)p[1]<<8|(uint32_t)p[2]<<16|(uint32_t)p[3]<<24;
}
static void check_scan_rate(uint32_t expected_count,uint32_t expected_tick) {
    request_scan_rate();
    CHECK(last_reply[0]==0x10&&last_reply[1]==0x36&&last_reply[2]==1&&last_reply[3]==0x19);
    CHECK(!memcmp(last_reply+4,"AGP1",4)&&last_reply[8]==GP_VENDOR_OK&&last_reply[9]==12);
    CHECK(last_reply[10]==1&&last_reply[11]==1&&last_reply[12]==0&&last_reply[13]==0);
    CHECK(scan_rate_word(4)==expected_count&&scan_rate_word(8)==expected_tick);
}
static void scan_rate_observations(void) {
    fixture();event_callback(0,7);
    const unsigned previous_scans=scan_count, previous_writes=writes;
    check_scan_rate(0,0);
    uint8_t wire[GP_WIRE_BYTES];
    memcpy(wire,default_profile,sizeof wire);
    CHECK(board_test_install(wire)); /* Empty controller configuration. */
    now=400;
    scan_model=partial_native_pass;
    board_scan_hook();board_scan_hook();
    scan_model=NULL;
    check_scan_rate(2,400); /* An early-return invocation is still an invocation. */

    /* Assign every available controller action, using 24 distinct keys. */
    for(unsigned i=0;i<GP_WIRE_ANALOG_COUNT;i++)wire[16+8*i]=(uint8_t)i;
    for(unsigned i=0;i<14;i++)wire[GP_WIRE_DIGITAL_OFFSET+i]=(uint8_t)(GP_WIRE_ANALOG_COUNT+i);
    for(uint8_t mode=GP_OFF;mode<=GP_MIXED;mode++) {
        wire[5]=mode;
        CHECK(board_test_install(wire));
        now+=2000;
        for(unsigned i=0;i<250;i++)board_scan_hook();
        check_scan_rate(2+250*(mode+1),now);
    }
    CHECK(scan_count==previous_scans+752&&writes==previous_writes);
    /* Unsupported sweep, ADC and polling metrics never acquire a synthetic count. */
    const uint8_t *q=ram+STOCK_VENDOR_REQUEST;
    CHECK(q[9]==0&&last_reply[22]==0);
    ram[STOCK_VENDOR_REQUEST+9]=1;
    board_dispatch_hook();
    CHECK(last_reply[8]==GP_VENDOR_FORMAT&&last_reply[9]==0);
    ram[STOCK_VENDOR_REQUEST+9]=0;
    ram[STOCK_VENDOR_REQUEST+1]=0x2f;
    board_dispatch_hook();
    CHECK(last_reply[8]==GP_VENDOR_OK&&last_reply[9]==54&&last_reply[10]==1);

    /* The two unsigned fields wrap independently and survive USB lifecycle. */
    board_test_seed_scan_count(UINT32_MAX-1);
    now=UINT32_MAX-8;
    board_scan_hook();check_scan_rate(UINT32_MAX,UINT32_MAX-8);
    event_callback(0,1);event_callback(0,7);
    now=4;
    board_scan_hook();board_scan_hook();
    check_scan_rate(1,4);
    fixture(); /* Device start resets the accumulator, not profile or USB changes. */
    check_scan_rate(0,0);
}
int main(void) {
    quiet_scans();stock_fn_transitions();reset_during_evaluation();watchdog_rejects_stale_frame();
    mapping_change_rejects_old_evaluation();vendor_maxima_reads_are_scoped();
    all_sparse_record_addresses();partial_scan_keeps_release_guard();armed_partial_pass_preserves_digital_edges();calibration_faults_require_full_release();
    scan_rate_observations();
    printf("PASS: %u scan-policy and scan-rate checks; native invocation counts, partial scans, all controller modes, wrapping and reboot snapshots; all sparse addresses, early-return rearm guard, mixed-age active scan and direct digital edges, deterministic calibration faults and scan/watchdog generation discard. No physical latency claim.\n",checks);
    return 0;
}

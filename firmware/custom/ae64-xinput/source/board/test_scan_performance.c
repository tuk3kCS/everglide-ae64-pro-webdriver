/* Synthetic work-count and lifecycle regressions, not hardware latency tests. */
#define main base_board_tests
#define test_stock_ram performance_stock_ram
#include "test_board.c"
#undef test_stock_ram
#undef main
static uint64_t ram_accesses;
void *test_stock_ram(uintptr_t address) { ram_accesses++;return performance_stock_ram(address); }
static uint32_t word(unsigned address) { uint32_t value;memcpy(&value,ram+address,4);return value; }
static void put32(unsigned address,uint32_t value) { memcpy(ram+address,&value,4); }
static bool neutral(void) {
    const struct gp_report *r=board_test_report();
    return !r->lx&&!r->ly&&!r->rx&&!r->ry&&!r->lt&&!r->rt&&!r->buttons&&!r->dpad;
}
uint8_t board_test_record_key(uintptr_t);
uintptr_t board_test_key_record(unsigned);
uintptr_t board_test_key_performance(unsigned);
static void verify_physical_addresses(void) {
    for(unsigned key=0;key<64;key++) {
        CHECK(rec(key)==board_test_key_record(key));
        CHECK(perf(key)==board_test_key_performance(key));
    }
    for(unsigned index=64;index<256;index++) {
        CHECK(!board_test_key_record(index)&&!board_test_key_performance(index));
    }
    const unsigned base=0x82bb8, span=6*0x5e8;
    for(unsigned addr=base-72;addr<base+span+72;addr++) {
        uint8_t expected=GP_NONE;
        for(unsigned key=0;key<64;key++)
            if(addr==base+fixture_positions[key][0]*0x5e8u+fixture_positions[key][1]*0x48u)expected=(uint8_t)key;
        CHECK(board_test_record_key(addr)==expected);
    }
    CHECK(board_test_record_key(0)==GP_NONE);
    CHECK(board_test_record_key(UINTPTR_MAX)==GP_NONE);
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
    const unsigned events_to_test[]={5,1,4,12};
    for(unsigned i=0;i<sizeof(events_to_test)/sizeof(events_to_test[0]);i++) {
        fixture();event_callback(0,7);board_scan_hook();board_scan_hook();key(15,3500,true);board_scan_hook();CHECK(board_test_report()->lt>0);
        interrupt_event=events_to_test[i];evaluation_model=interrupt_evaluation;board_scan_hook();
        CHECK(neutral()); /* The pre-interrupt result must not republish. */
        key(15,0,false);event_callback(0,interrupt_event==5?6:7);board_scan_hook();board_scan_hook();CHECK(neutral());
        key(15,3500,true);board_scan_hook();CHECK(board_test_report()->lt>0);
    }
}
#ifdef AE64_FAST_PHYSICAL_EVAL
static void expire_during_evaluation(void) {
    evaluation_model=NULL;now+=51;board_schedule_hook();
}
static void watchdog_during_evaluation(void) {
    fixture();event_callback(0,7);board_scan_hook();board_scan_hook();
    key(15,3500,true);board_scan_hook();CHECK(board_test_report()->lt>0);
    evaluation_model=expire_during_evaluation;board_scan_hook();CHECK(neutral());
    board_scan_hook();CHECK(neutral());
}
#endif
#ifdef AE64_PERF_TELEMETRY
#include "ae64_performance.h"
static void apf_packet(uint8_t *r,unsigned cmd,unsigned length) {
    memset(r,0,64);r[0]=0x10;r[1]=(uint8_t)cmd;r[2]=1;r[3]=37;memcpy(r+4,"APF1",4);r[9]=(uint8_t)length;
}
static bool apf_direct(struct perf_state *state,const uint8_t *q,uint8_t *r,uint32_t tick,
                       struct perf_counts c,bool busy) {
    return perf_request(state,q,r,tick,&c,busy,1,0,0,2);
}
static void apf_windows(void) {
    uint8_t q[64],r[64],key_id[4];
    uint32_t start=UINT32_MAX-100;
    struct perf_state s={0};
    struct perf_counts counts={.accepted=UINT32_MAX,.completed=10,.invalid=20,.busy=30,.expired=UINT32_MAX};
    apf_packet(q,0x40,0);CHECK(apf_direct(&s,q,r,start,counts,false)&&!r[8]&&r[9]==8);
    q[4]='x';CHECK(!apf_direct(&s,q,r,start,counts,false));
    apf_packet(q,0x45,0);CHECK(!apf_direct(&s,q,r,start,counts,false));
    apf_packet(q,0x42,4);q[10]=1;
    CHECK(apf_direct(&s,q,r,start,counts,true)&&r[8]==3&&!s.id);
    CHECK(apf_direct(&s,q,r,start,counts,false)&&!r[8]&&r[9]==4);
    memcpy(key_id,r+10,4);
    CHECK(apf_direct(&s,q,r,start,counts,false)&&r[8]==3);
    perf_sample(&s,PERF_SCAN,(struct perf_timer){s.id,start+10},start+11);
    perf_sample(&s,PERF_SCAN,(struct perf_timer){s.id,start+110},start+113);
    apf_packet(q,0x43,9);memcpy(q+10,key_id,4);q[14]=2;
    CHECK(apf_direct(&s,q,r,start,counts,false)&&r[8]==7);
    q[14]=1;q[18]=2;CHECK(apf_direct(&s,q,r,start,counts,false)&&r[8]==2);
    q[18]=0;CHECK(apf_direct(&s,q,r,start+200,counts,false)&&r[8]==4);
    counts.accepted=4;counts.completed=22;counts.expired=3;counts.watchdogs=2;counts.queued=7;
    CHECK(apf_direct(&s,q,r,start+1005,counts,false)&&!r[8]&&r[9]==52&&r[22]==2&&r[26]==4);
    q[18]=1;
    CHECK(apf_direct(&s,q,r,start+1006,counts,false)&&!r[8]&&r[9]==52&&r[22]==100&&r[26]==5&&r[30]==12&&r[44]==2);
    CHECK(r[50]==4&&r[54]==2&&r[58]==7&&r[59]==0);
    CHECK(apf_direct(&s,q,r,start+1009,counts,false)&&r[8]==3);
    CHECK(apf_direct(&s,q,r,start+1016,counts,false)&&!r[8]);
    CHECK(apf_direct(&s,q,r,start+6100,counts,false)&&r[8]==6);
    q[10]++;CHECK(apf_direct(&s,q,r,start+6100,counts,false)&&r[8]==5);
    apf_packet(q,0x42,4);q[10]=9;
    CHECK(apf_direct(&s,q,r,7000,counts,false)&&!r[8]);
    perf_sample(&s,PERF_SCAN,(struct perf_timer){s.id,7000},6999);
    apf_packet(q,0x43,9);q[10]=(uint8_t)s.id;q[14]=9;
    CHECK(apf_direct(&s,q,r,8000,counts,false)&&r[8]==6);
    apf_packet(q,0x42,4);q[10]=1;
    for(unsigned i=0;i<1024;i++) {
        unsigned byte=10+(i%50);
        if(byte<14)byte+=4;
        q[byte]=(uint8_t)(1+i%255);
        CHECK(apf_direct(&s,q,r,9000,counts,false)&&r[8]==2&&s.id==2);
        q[byte]=0;
    }
    q[2]=2;CHECK(apf_direct(&s,q,r,9000,counts,false)&&r[8]==2);
    q[2]=1;q[8]=1;CHECK(apf_direct(&s,q,r,9000,counts,false)&&r[8]==2);
    q[8]=0;q[9]=5;CHECK(apf_direct(&s,q,r,9000,counts,false)&&r[8]==2);
}
static void apf_board(void) {
    fixture();
    uint8_t *q=ram+0x80b00+0x65c,id[4];
    unsigned saves=fn_saves,dma=writes,native=dispatch_count;
    apf_packet(q,0x40,0);board_dispatch_hook();CHECK(!last_reply[8]&&last_reply[9]==8);
    apf_packet(q,0x42,4);q[10]=2;board_dispatch_hook();CHECK(!last_reply[8]&&last_reply[9]==4);
    memcpy(id,last_reply+10,4);
    event_callback(0,5);
    apf_packet(q,0x43,9);memcpy(q+10,id,4);q[14]=2;board_dispatch_hook();CHECK(last_reply[8]==3);
    event_callback(0,6);board_dispatch_hook();CHECK(last_reply[8]==7);
    CHECK(fn_saves==saves&&writes==dma&&dispatch_count==native);
}
#endif
int main(void) {
    verify_physical_addresses();quiet_scans();stock_fn_transitions();reset_during_evaluation();
#ifdef AE64_FAST_PHYSICAL_EVAL
    watchdog_during_evaluation();
#endif
#ifdef AE64_PERF_TELEMETRY
    apf_windows();apf_board();
#endif
    printf("PASS: %u scan-policy/performance checks; unchanged idle event history, sparse physical Fn/default overlays and interrupt-generation discard. No physical latency claim.\n",checks);
    return 0;
}

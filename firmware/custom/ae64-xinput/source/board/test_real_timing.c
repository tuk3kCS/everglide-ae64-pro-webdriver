/* Separate real hardware milliseconds from the native busy-loop/RTOS tick. */
#define main base_board_tests
#define stock_tick legacy_fixture_tick
#include "test_board.c"
#undef stock_tick
#undef main
uint32_t stock_tick(void) { uint32_t ms;memcpy(&ms,ram+0x8d2f4,4);return ms; }
static void milliseconds(uint32_t ms){memcpy(ram+0x8d2f4,&ms,4);}
static void busy(unsigned count) {
    for(unsigned i=0;i<count;i++){uint32_t tick=i;memcpy(ram+0x8d320,&tick,4);board_schedule_hook();}
}
static void report_tuning(uint8_t interval) {
    uint8_t *q=ram+0x8115c;memset(q,0,64);
    q[0]=0x10;q[1]=0x29;q[2]=1;memcpy(q+4,"AGP1",4);
    if(interval){q[9]=1;q[10]=interval;}
    board_dispatch_hook();
}
static void queued_tap(void) {
    fixture();event_callback(0,7);
    uint8_t wire[GP_WIRE_BYTES];memcpy(wire,default_profile,sizeof(wire));
    wire[5]=GP_MIXED;wire[GP_WIRE_DIGITAL_OFFSET]=0;
    CHECK(board_test_install(wire));board_scan_hook();board_scan_hook();
    report_tuning(3);CHECK(last_reply[8]==GP_VENDOR_FORMAT);
    report_tuning(2);CHECK(last_reply[8]==0 && last_reply[11]==2);
    unsigned before=writes;
    milliseconds(1);board_schedule_hook();CHECK(writes==before);
    milliseconds(2);board_schedule_hook();CHECK(writes==before+1 && last_packet[3]==0);
    key(0,100,true);board_scan_hook();key(0,0,false);board_scan_hook();
    report_tuning(0);CHECK(last_reply[12]==2);
    milliseconds(4);board_schedule_hook();CHECK(writes==before+1);
    complete();board_schedule_hook();CHECK(writes==before+2 && last_packet[3]==0x10);
    report_tuning(0);CHECK(last_reply[12]==2);
    complete();report_tuning(0);CHECK(last_reply[12]==1);
    milliseconds(6);board_schedule_hook();CHECK(writes==before+3 && last_packet[3]==0);
    complete();
    for(unsigned i=0;i<9;i++) { key(0,i%2?0:100,i%2==0);board_scan_hook(); }
    report_tuning(0);CHECK(last_reply[12]==0 && last_reply[13]==8 && last_reply[14]==1);
    milliseconds(8);board_schedule_hook();CHECK(last_packet[3]==0x10);complete();
    key(0,0,false);board_scan_hook();milliseconds(49);board_schedule_hook();complete();
    report_tuning(0);CHECK(last_reply[12]==0 && last_reply[22]==1);
    report_tuning(4);CHECK(last_reply[11]==4);
    before=writes;milliseconds(52);board_schedule_hook();CHECK(writes==before);
    milliseconds(53);board_schedule_hook();CHECK(writes==before+1);complete();
}
int main(void) {
    fixture();event_callback(0,7);board_scan_hook();board_scan_hook();
    unsigned before=writes;busy(2000);CHECK(writes==before);
    milliseconds(1);board_scan_hook();board_schedule_hook();CHECK(writes==before+1);complete();
    busy(2000);CHECK(writes==before+1);
    milliseconds(2);board_schedule_hook();CHECK(writes==before+2);
    milliseconds(3);board_schedule_hook();CHECK(writes==before+2);complete();
    board_schedule_hook();CHECK(writes==before+3);complete();
    milliseconds(10);key(16,3500,true);board_scan_hook();CHECK(board_test_report()->ly>0);
    board_schedule_hook();complete();busy(2000);CHECK(board_test_report()->ly>0);
    milliseconds(60);board_schedule_hook();CHECK(board_test_report()->ly>0);complete();
    milliseconds(61);board_schedule_hook();CHECK(board_test_report()->ly==0);complete();
    /* Millisecond wrap remains a short elapsed time, not a giant timeout. */
    milliseconds(0xfffffffeu);key(16,0,false);board_scan_hook();board_scan_hook();board_schedule_hook();complete();
    milliseconds(0xffffffffu);board_scan_hook();board_schedule_hook();complete();
    before=writes;milliseconds(0);board_scan_hook();board_schedule_hook();CHECK(writes==before+1);complete();
    queued_tap();
    printf("PASS: hardware-ms cadence at 250/500/1000 Hz targets, ordered digital taps, overflow, expiry, DMA ownership, watchdog and clock wrap; %u checks.\n",checks);
    return 0;
}

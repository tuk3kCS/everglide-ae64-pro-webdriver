/* Exercise the read-only pipeline snapshot with synthetic scanner activity. */
#define main base_board_tests
#include "test_board.c"
#undef main
#include "stock_runtime_abi.h"

volatile uint32_t adc_helper_invocations,adc_filter_publications,adc_scanner_traversals;

static uint32_t result_word(unsigned offset) {
    const uint8_t *p=last_reply+10u+offset;
    return (uint32_t)p[0]|(uint32_t)p[1]<<8|(uint32_t)p[2]<<16|(uint32_t)p[3]<<24;
}

static void during_scan(void) {
    adc_helper_invocations++;
    adc_filter_publications++;
    adc_scanner_traversals++;
}

int main(void) {
    fixture();
    adc_helper_invocations=UINT32_MAX;
    adc_filter_publications=UINT32_MAX;
    adc_scanner_traversals=3u;
    scan_model=during_scan;
    board_scan_hook();
    scan_model=NULL;
    board_scan_hook();
    uint8_t *q=ram+STOCK_VENDOR_REQUEST;
    memset(q,0,64);
    memcpy(q,(uint8_t[]){0x10,0x38,1,23,'A','G','P','1'},8);
    board_dispatch_hook();
    CHECK(!last_reply[8]&&last_reply[9]==36&&last_reply[10]==1&&last_reply[11]==0x1f);
    CHECK(result_word(4)==0&&result_word(8)==0);
    CHECK(result_word(12)==2&&result_word(16)==4&&result_word(20)==1);
    CHECK(result_word(24)==now&&result_word(28)==0&&result_word(32)==0);
    q[9]=1;
    board_dispatch_hook();
    CHECK(last_reply[8]==GP_VENDOR_FORMAT&&!last_reply[9]);
    puts("PASS: read-only pipeline snapshot, mixed interval count, 32-bit counter wrap and unsupported hardware fields.");
    return 0;
}

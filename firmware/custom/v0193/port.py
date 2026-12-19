"""XS117 013 rebasing rules. Offsets include the 4 KiB header. SPDX-License-Identifier: MIT"""
import re
BASE=0x80020000
HEAP_END=0x8ac7c
HEAP_START=0x8847c
STATE_END=0x8c47c
APPEND=0x8003f000
# Evidence: scheduler 6c7a, ring initialization 6956, dispatch 104be,
# EP handlers 1174e,11952,119ec, controller setup 11ee2 and 11f22.
addresses={
0x82ba8:0x836c0,0x82bb8:0x836d0,0x865cc:0x870e4,0x84f28:0x85a40,
0x8d2d0:0x8de1c,0x8cf1c:0x8da34,0x8081c:0x812fc,0x8d200:0x8dd14,
0x8d21c:0x8dd38,0x8d224:0x8dd40,0x8d280:0x8ddc4,0x80584:0x8058c,
0x8115c:0x81c74,0x8111c:0x81c34,0x8d2b0:0x8ddfc,0x8d2b1:0x8ddfd,
0x82b9d:0x836b5,0x82b9e:0x836b6,0x8d084:0x8db9c,0x8d260:0x8dd88,
0x8d1fc:0x8dd10,0x8d1f3:0x8dd07,0x8d1f4:0x8dd09,0x80608:0x810e8,
0x8d2d4:0x8de20,0x8d32c:0x8de7c,0x87964:0x8847c,
0x8d26c:0x8dd94,0x8d270:0x8dd98,0x8d274:0x8dd9c,0x8d278:0x8dda0,
0x80574:0x8057c,0x8d1f2:0x8dd06,0x8d800:0x8e800,0x8e000:0x8f000,
0x876dc:0x881f4,0x8d2c4:0x8de10,0x80920:0x81400,0x80898:0x81378,
0x8d214:0x8dd30,0x8088c:0x8136c,0x8d20c:0x8dd28,0x80880:0x81360,
0x8d204:0x8dd20,0x80858:0x81338,0x80038858:0x8003a7ac,
}
def symbols():
    offsets=dict(scan=0x7d62,scanner_math_fallback=0x822e,scanner_math_positive=0x8266,
      adc_search_after_hook=0x7c10,adc_accept_sensor=0x7c68,adc_return=0x7cf0,
      adc_helper_save=0x4bde,adc_helper_restore=0x4c1a,adc_traversal_continue=0x8b0c,
      adc_report_consumer=0xe138,native_usb_push=0x15802,native_usb_read_completion=0x11c80,
      ep2_dtd_builder=0x11d14,usb_prime=0x16d12,native_usb_scheduler_finish=0x6d34,
      link_reports=0xe0ac,nkro_skip_rejected_cache=0x6d2a,math_u32_to_binary32=0x4998,
      math_i32_to_binary32=0x48e2,math_binary32_divide=0x3f10,math_binary32_sqrt=0x17a6c,
      math_binary32_subtract=0x44d6,math_binary32_multiply=0x429c,math_travel_cutoff=0x8278,
      schedule=0x6c7a,keyboard_compose=0x5c20,save3=0x4c0e,save8=0x4bf4,save12=0x4bde,
      dispatch_continue=0x104c2,device_info=0xf2b8,ep0_continue=0x125f6,add_interface=0x13334,
      add_endpoint=0x1336a,usb_initialize=0x1347e,usb_event=0x115e4,write=0x12184,
      keyboard_complete=0x1174e,read=0x121de,vendor_reply=0x101e8,tick=0x15a7a)
    return {'stock_'+k:BASE+v for k,v in offsets.items()}

def hooks():
    yield 0x7ccc,'adc_save_event192',1
    yield 0x7ce8,'adc_dispatch192',1
    for fn,sites in {
        'board_scan_hook':[0x8cbc],'board_schedule_hook':[0x8d14],
        'board_endgame_publish_now':[0x730e,0x79bc],'board_endgame_link_reports':[0xe314],
        'board_dual_usb_consume':[0x7cec,0xe4a8],'board_dual_usb_push_boot':[0x6cb0],
        'board_dual_usb_push_nkro':[0x6d0a],'board_dual_usb_publish_aux':[0x6d4e,0x6d70],
        'board_dual_usb_capture_completion':[0x1232e],'board_keyboard_write':[0x11952,0x119ec],
        'board_keyboard_boot_timeout':[0xe234],'board_keyboard_ep2_timeout':[0xe26a],
        'board_usb_initialize':[0x1182a],'endgame_u17_to_binary32':[0x8190,0x819e,0x81da,0x81f6],
        'endgame_i16_to_binary32':[0x821e],'endgame_binary32_divide':[0x81a6,0x81fe,0x8216],
        'endgame_binary32_sqrt':[0x81aa,0x8202],'endgame_one_minus':[0x81b8,0x8210],
        'endgame_binary32_multiply':[0x8226],'endgame_travel_clamp':[0x8268],
    }.items():
        for site in sites:yield site,fn,1
    for site,fn in [(0x104be,'board_dispatch_hook'),(0x125f2,'board_ep0_hook'),
                    (0x7c0c,'board_adc_lookup'),(0x8b08,'board_adc_observe_traversal'),
                    (0x822a,'scanner_math_positive_guard'),(0xe4c8,'protocol_131')]:
        yield site,fn,0

def transform(name,s):
    if name=='board_port.c':
        def once(old,new):
            nonlocal s
            assert s.count(old)==1,old
            s=s.replace(old,new)
        a=s.index('#ifdef AE64_ENDGAME_TIMING')
        b=s.index('/* Optional AGP1 diagnostics',a)
        s=s[:a]+'#include "timing192.inc"\n'+s[b:]
        once('void board_dispatch_hook(void) {','#include "adc_event192.inc"\n#include "diagnostics192.inc"\nvoid board_dispatch_hook(void) {')
        once('    state.native_scan_invocations++;','    state.native_scan_invocations++; interval192();')
        once('stock_key_process();','START_STAGE(dispatch192);stock_key_process();FINISH_STAGE(DISPATCH192,dispatch192);')
        once('    keyboard_policy_update();','    START_STAGE(policy192);keyboard_policy_update();FINISH_STAGE(POLICY192,policy192);')
        once('board_scan_evaluate(adc_scanner_traversals!=before);','{ START_STAGE(x192);board_scan_evaluate(adc_scanner_traversals!=before);FINISH_STAGE(XINPUT192,x192); }')
        once('START_STAGE(compose_stamp);','const uint32_t compose_stamp=timer192();')
        key='const uint8_t *request=RAM(STOCK_VENDOR_REQUEST);'
        assert s.count(key)==1
        s=s.replace(key,key+'''
        if(diagnostic192(request,state.reply)) {stock_vendor_reply(state.reply);return;}
        extern int ns_command(const unsigned char *,unsigned char *);
        if(request[0]==17 && ns_command(request,state.reply)) {stock_vendor_reply(state.reply);return;}''')
    if name=='stock_runtime_abi.h':
        s=s.replace('12196u',str(HEAP_END-HEAP_START-88)+'u')
    if name=='native_usb_transport.c':
        # 013 link reset discards rings and has no 010 reconnect-history writer.
        a=s.index('    const uintptr_t history=')
        b=s.index('\n}',a)
        s=s[:a]+'    (void)kind; /* no writes into retired 010 history RAM */'+s[b:]
    if name=='native_usb_boot_switch.S':
        s=s.split('/* These sites were NOPs')[0]
    if name=='trampolines.S':
        s=s[:s.index('.globl board_key_context_active_trampoline')]+s[s.index('.globl stock_keyboard_reset_original'):s.index('/* A locked ordinary key')]+s[s.index('.globl board_fn_release_trampoline'):]
        s+='''
.globl protocol_131
.type protocol_131,@function
protocol_131:
    li a4,1
    sh a4,4(a5)
    ret
.size protocol_131, .-protocol_131
'''
    if name=='adc_observation.S':
        s='#include "adc_timing192.inc"\n'+s.replace('62(sp)','78(sp)')
        for counter,probe in [('adc_helper_invocations','stamp192'),('adc_filter_publications','finish192')]:
            code='    increment '+counter+', t1, t0'
            assert s.count(code)==1
            s=s.replace(code,code+'\n    '+probe)
    if name=='scanner_math.S':s=s.replace('s5','s6').replace('s8','s7').replace('0x8003d','0x8003e')
    if name=='endgame_travel_math.S':
        i=s.index('.section .text.endgame_travel_clamp')
        s=s[:i]+s[i:].replace('s5','s6')
    if name=='adc_lookup.S':
        # 013 saved mux, channel, direction in s4, s7, s6. Reproduce the
        # displaced factory prologue also on the out-of-range path.
        i=s.index('board_adc_lookup:')
        s=s[:i]+s[i:].replace('s7','s5base').replace('s5,','s7,').replace(', s5\n',', s7\n').replace('s6','s4').replace('s5base','s5').replace('0x8003b638','0x8003d5a0').replace('0x8003b','0x8003d')
        s=s.replace('board_adc_lookup:', '''board_adc_lookup:
    mv s0,a0
    mv s4,a1
    mv s7,a2
    mv s6,a3''').replace('or a4, a4, s5\n','or a4, a4, s7\n')
    return re.sub(r'0x[0-9a-fA-F]+',lambda m:hex(addresses[int(m[0],16)]) if int(m[0],16) in addresses else m[0],s)

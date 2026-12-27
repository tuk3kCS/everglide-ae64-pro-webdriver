/* Tagged NSL2 extension. Keep untagged requests and their replies identical.
 * The caller checks NSL2 magic, CRC, upload ownership and the active profile.
 * Readback covers the selected slot and protects against a stale editor. */
uint8_t board_light_set(uint8_t p,uint8_t before,uint8_t flags) {
    if(p>=STOCK_PROFILE_COUNT || flags>LIGHT_MASK || before>LIGHT_MASK)return 1;
    if(!state.initialized || !state.profile_valid || state.profile!=p ||
       load8(STOCK_ACTIVE_PROFILE)!=p || light_edit || state.cycle.pending ||
       state.usb_phase || state.suspended || state.usb_reset_pending ||
       UPLOAD_ACTIVE || (load32(STOCK_FLAGS)&STOCK_PROFILE_ACTION_BLOCK) ||
       (load32(STOCK_DEFERRED_FLAGS)&STOCK_PROFILE_SWITCH_PENDING))return 7;
    fn_ensure_current();
    if(!fn_colors.loaded || fn_colors.profile!=p || board_lighting_options!=before ||
       light_read(p)!=before)return 2;
    if(flags==before)return 0;
    light_edit=(uint8_t)(((p+1u)<<2)|flags);
    const bool ok=save_active_trailers(state.vendor.active,state.vendor.revision,
        state.usb_preference_enabled,state.usb_saved_revision,0,0);
    light_edit=0;
    const uint8_t active=load8(STOCK_ACTIVE_PROFILE);
    board_lighting_options=light_read(active);
    store32(STOCK_RGB_REFRESH_AT,0);
    if(p!=active)return 2;
    return ok && board_lighting_options==flags ? 0 : 6;
}
#include "adc_event192.inc"
#include "diagnostics192.inc"
static __attribute__((noinline)) void dispatch_standard(void) {
    if(state.initialized) {
        const uint8_t *request=RAM(STOCK_VENDOR_REQUEST);
        if(diagnostic192(request,state.reply)) {stock_vendor_reply(state.reply);return;}
#ifdef AE64_QOL_CONTROLS
        if(qol_request(request,state.reply)) { stock_vendor_reply(state.reply);return; }
#endif
#ifdef AE64_EP2_DIAGNOSTIC
        if(ep2_trace_request(request,state.reply)) { stock_vendor_reply(state.reply);return; }
#endif
#ifdef AE64_PROFILE_CYCLE
        if(profile_cycle_lease(request,state.reply)) { stock_vendor_reply(state.reply);return; }
        profile_cycle_observe_native_write(request);
#endif
        if(controller_diagnostics(request,state.reply)||controller_report_tuning(request,state.reply)||
           controller_sensor_diagnostics(request,state.reply)) {
            stock_vendor_reply(state.reply);return;
        }
        if(request[0]==0x05&&request[1]==0x04&&!stage_oem_colors(request)) {
            clear(state.reply,64);state.reply[0]=0x05;state.reply[1]=0x04;state.reply[2]=0xff;
            stock_vendor_reply(state.reply);return;
        }
        if(request[0]==0x10) {
            const uint32_t now=stock_tick();
            if(usb_switch_request(request,state.reply,now)) { stock_vendor_reply(state.reply);return; }
            if(state.usb_phase && request[1]>=0x21 && request[1]<=0x35) {
                clear(state.reply,64);copy(state.reply,request,8);state.reply[8]=GP_VENDOR_CONFLICT;
                stock_vendor_reply(state.reply);return;
            }
            if(fn_rgb_handle(&fn_protocol,UPLOAD_WORKSPACE,request,state.reply,now)) {
                stock_vendor_reply(state.reply);return;
            }
            /* Only an AGP1 commit decodes physical windows against live maxima. */
            if(request[1]==0x23&&request[2]==1&&!request[8]&&request[9]==16&&
               request[4]=='A'&&request[5]=='G'&&request[6]=='P'&&request[7]=='1')
                read_maxima(state.vendor.max_travel_um);
            if(gp_vendor_handle(&state.vendor,UPLOAD_WORKSPACE,request,state.reply,now)) {
                /* Native reply function copies into its persistent vendor-report queue. */
                stock_vendor_reply(state.reply);return;
            }
        }
    }
    stock_dispatch_original();
}
/* Keep the NSL2 save and the recovery proof locals on separate stacks.
 * 0x11 belongs exclusively to NSL2, including malformed NSL2 requests. */
static __attribute__((noinline)) void dispatch_lighting(void) {
    extern int ns_command(const unsigned char *,unsigned char *);
    if(ns_command(RAM(STOCK_VENDOR_REQUEST),state.reply))stock_vendor_reply(state.reply);
    else stock_dispatch_original();
}
void board_dispatch_hook(void) {
    if(state.initialized && load8(STOCK_VENDOR_REQUEST)==17)dispatch_lighting();
    else dispatch_standard();
}
void board_device_info(void) {
    /* Native 01:02 uses bytes 0â€“44 of its cleared 64-byte reply.
     * Keep the factory version and UID, then add a versioned tail marker. */
    static const uint8_t identity[]={'A','E','6','4',1,0,AE64_CUSTOM_MINOR,AE64_CUSTOM_PATCH,AE64_V016_VARIANT};
    stock_device_info();
    copy(RAM(STOCK_VENDOR_REPLY+48u),identity,sizeof(identity));
}
#ifdef AE64_HOST_TEST
const struct gp_report *board_test_report(void) { return &state.report; }
void board_test_seed_scan_count(uint32_t count) { state.native_scan_invocations=count; }
bool board_test_install(const uint8_t *wire) {
    struct gp_physical_config c;uint8_t t;read_maxima(state.maximum);
    if(!gp_wire_decode(wire,state.mapping.revision+1,state.maximum,&c,&t) || (t!=GP_CAP_XINPUT&&c.mode!=GP_OFF))return false;
    state.mapping=c;mapping_changed();reset_physical();return true;
}
#endif

#include "input_runtime.inc"

void board_scan_hook(void) {
    state.native_scan_invocations++; interval192();
    const uint32_t started=stock_tick();
#ifdef AE64_ADC_OBSERVATION
    const uint32_t publication=adc_filter_publications, before=adc_scanner_traversals;
#endif
    START_STAGE(scan_stamp);
    stock_scan();
    FINISH_STAGE(TIMING_SCAN,scan_stamp);
#ifdef AE64_ADC_OBSERVATION
    if(adc_filter_publications!=publication)state.adc_scan_overlaps++;
#endif
    if(!state.initialized)return;
    const uint32_t elapsed=stock_tick()-started;
    if(elapsed>state.max_scan_ms)state.max_scan_ms=elapsed>UINT16_MAX?UINT16_MAX:(uint16_t)elapsed;
    observe_task_stack();
    if(state.profile!=load8(STOCK_ACTIVE_PROFILE))gp_load_current();
    START_STAGE(policy192);keyboard_policy_update();FINISH_STAGE(POLICY192,policy192);
    if(adc_scanner_traversals!=before && state.provisional194)expire_early194();
    if(state.usb_enabled && state.mapping.mode!=GP_OFF && state.bound_keys){ START_STAGE(x192);board_scan_evaluate(adc_scanner_traversals!=before);FINISH_STAGE(XINPUT192,x192); }
}

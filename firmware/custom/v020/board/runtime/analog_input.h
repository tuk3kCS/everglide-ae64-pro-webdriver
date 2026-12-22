/* Disambiguate a changed calibration that still passes the native record
 * checks but makes an installed analog window physically unreachable. */
static uint8_t invalid_window_key(const struct gp_physical_config *mapping) {
    for(unsigned s=0;s<2;s++) {
        const struct gp_physical_stick *stick=&mapping->stick[s];
        const struct gp_physical_analog_key *bindings[]={
            &stick->x.negative,&stick->x.positive,&stick->y.negative,&stick->y.positive,
            &mapping->trigger[s],
        };
        for(unsigned i=0;i<5;i++) {
            const struct gp_physical_analog_key *binding=bindings[i];
            if(binding->key<GP_KEY_COUNT && binding->end_um>state.maximum[binding->key])
                return binding->key;
        }
    }
    return GP_NONE;
}
/* Profile decoding and evaluation use separate frames. Mapping installers
 * run at initialization or on the input task between evaluations. */
__attribute__((noinline)) static void board_scan_evaluate(bool complete) {
    uint32_t saved=irq_lock();
    if(state.usb_phase || state.suspended || state.usb_reset_pending || state.in_health!=IN_READY) {
        irq_unlock(saved);return;
    }
    const uint32_t generation=state.physical_generation;
    const bool reset=state.physical_reset_pending;
    state.physical_reset_pending=false;
    irq_unlock(saved);

    const struct gp_physical_config *mapping=&state.mapping;
    struct gp_physical_context *next=&state.physical;
    if(reset)gp_physical_reset(next);
    const bool was_rearming=next->needs_release;
    uint64_t valid=0,pressed=0;
    uint8_t fault=SCAN_NO_FAULT,fault_key=GP_NONE;
    uint64_t pending=state.bound_keys;
    while(pending) {
        unsigned key=(unsigned)__builtin_ctzll(pending);
        uint64_t remaining=pending&(pending-UINT64_C(1)),bit=pending^remaining;
        pending=remaining;
        uintptr_t r=key_record(key),p=key_performance(key);
        uint16_t flags=load16(r),maximum=load16(p+STOCK_PERFORMANCE_MAXIMUM);
        uint16_t travel=load16(r+STOCK_RECORD_TRAVEL);
        state.maximum[key]=maximum;state.travel[key]=travel;
        uint8_t reason=SCAN_NO_FAULT;
        if(!(flags&1u))reason=SCAN_INACTIVE_RECORD;
        else if(flags&8u)reason=SCAN_CALIBRATING;
        else if(load8(p+STOCK_PERFORMANCE_CALIBRATION)!=1)reason=SCAN_CALIBRATION_MISSING;
        else if(maximum<GP_PHYSICAL_MIN_STROKE_UM || maximum>GP_PHYSICAL_MAX_STROKE_UM)
            reason=SCAN_MAXIMUM_INVALID;
        else if(travel>maximum)reason=SCAN_TRAVEL_OUT_OF_RANGE;
        if(!reason)valid|=bit;
        else if(!fault) { fault=reason;fault_key=(uint8_t)key; }
        if(load8(r+STOCK_RECORD_LATCH)&1u)pressed|=bit;
    }
    struct gp_physical_frame frame={state.travel,state.maximum,valid,pressed,true,stock_tick()};
    /* An asynchronous reset clears the published state immediately. A
     * superseded evaluation cannot publish and must reset before reuse. */
    struct gp_report report;
    bool valid_frame=gp_physical_update_cached(next,mapping,&frame,&report);
    /* On XS117 013 only +8b08 confirms a complete traversal. */
    if(next->rearmed_on_frame && !complete) {
        next->needs_release=true;next->rearmed_on_frame=false;gp_reset(&next->analog);
    }
    if(!valid_frame && !fault) {
        fault_key=invalid_window_key(mapping);
        fault=fault_key==GP_NONE?SCAN_MAPPING_REJECTED:SCAN_WINDOW_OUT_OF_RANGE;
    }
#ifdef AE64_HOST_TEST
    board_test_evaluation_hook();
#endif
    saved=irq_lock();
    if(generation==state.physical_generation) {
        state.evaluations++;state.scan_observed=true;
        if(valid_frame)state.consecutive_invalid_frames=0;
        else {
            state.invalid_frames++;
            state.scan_fault_reason=fault;state.scan_fault_key=fault_key;
            if(state.consecutive_invalid_frames<UINT16_MAX)state.consecutive_invalid_frames++;
        }
        if(!valid_frame || next->needs_release || was_rearming) {
            discard_digital_queue();
            if(!valid_frame || next->needs_release)state.neutral_pending|=state.submitted_active;
        } else capture_digital_transition(&report,frame.now_ms);
        state.physical_frame_tick=frame.now_ms;
        state.physical_frame_published=valid_frame;
        state.physical_rearming=next->needs_release;
        state.report=report;
    }
    irq_unlock(saved);
}
static inline void observe_task_stack(void) {
#ifndef AE64_HOST_TEST
    uintptr_t sp;
    __asm__ volatile("mv %0,sp" : "=r"(sp));
    if(!state.min_task_sp||sp<state.min_task_sp)state.min_task_sp=sp;
#endif
}

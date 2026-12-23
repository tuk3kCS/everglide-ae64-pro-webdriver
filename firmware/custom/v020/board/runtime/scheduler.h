void board_schedule_hook(void) {
#ifdef AE64_INPUT_CONCURRENCY
    if(!report_producer_claim())return;
#endif
    uint32_t now=stock_tick();
    if(state.initialized)fn_transition();
#ifdef AE64_NATIVE_USB
    const bool managed=managed_keyboard_usb();
    if(managed) {
        board_native_usb_pause(state.usb_phase!=0);
        board_native_usb_publish_begin();
    }
    if((!managed||!board_native_usb_keyboard_sync_pending())&&load8(STOCK_KEYBOARD_LEDGER_DIRTY))compose_owned_report();
#elif defined(AE64_INPUT_CONCURRENCY)
    if(load8(STOCK_KEYBOARD_LEDGER_DIRTY))compose_owned_report();
#endif
#ifdef AE64_NATIVE_USB
    unsigned refresh_kind=2;
    if(state.initialized)keyboard_reconcile_tick(now,managed,&refresh_kind);
#else
    if(state.initialized)keyboard_reconcile_tick(now);
#endif
    const uint32_t started=stock_tick();
    START_STAGE(schedule_stamp);
    stock_schedule();
    FINISH_STAGE(TIMING_SCHEDULE,schedule_stamp);
#ifdef AE64_NATIVE_USB
    if(managed) {
        if(refresh_kind<2u)board_native_usb_refresh_end(refresh_kind);
        board_native_usb_publish_end();
    }
#endif
#ifdef AE64_INPUT_CONCURRENCY
    report_producer_release();
#endif
    if(!state.initialized)return;
    now=stock_tick();
    const uint32_t elapsed=now-started;
    if(elapsed>state.max_schedule_ms)state.max_schedule_ms=elapsed>UINT16_MAX?UINT16_MAX:(uint16_t)elapsed;
    observe_task_stack();
    keyboard_sample_queue(0,KEYBOARD_BOOT_RING);
    keyboard_sample_queue(1,KEYBOARD_NKRO_RING);
    uint32_t saved=irq_lock();
    /* A USB reset or resume IRQ can restart the grace period during queue
     * sampling. Compare against a timestamp taken after that IRQ. */
    now=stock_tick();
    usb_switch_tick(now);
    if(state.physical_frame_published && (uint32_t)(now-state.physical_frame_tick)>50u) {
        reset_physical();
        state.watchdogs++;
    }
    if(xbox_active() && !state.suspended && state.xusb.configured) {
        usb_finish_reset();
        arm_out(now);
        if(state.usb_reset_pending) { irq_unlock(saved);return; }
        usb_in_watchdog(now);
    }
    if(xbox_active() && !state.suspended && state.xusb.configured && (uint32_t)(now-state.last_submit)>=state.report_interval) {
        if(state.xusb.in_flight)state.busy_slots++;
        else {
            struct gp_report report=state.report;
            if(state.digital_count && (uint32_t)(now-state.digital_queue[state.digital_head].captured_at)>DIGITAL_QUEUE_AGE_MS) {
                state.expired_transitions++;
                discard_digital_queue();
            }
            if(state.neutral_pending)report=(struct gp_report){0};
            else if(state.digital_count) {
                report.buttons=state.digital_queue[state.digital_head].buttons;
                report.dpad=state.digital_queue[state.digital_head].dpad;
                state.queued_in_flight=true;
            }
            state.last_submit=now;
            if(ae64_xusb_submit(&state.xusb,&report)) {
                state.submissions++;state.neutral_pending=false;
                state.submitted_active=report.buttons||report.dpad||report.lt||report.rt||report.lx||report.ly||report.rx||report.ry;
            }
            else { state.queued_in_flight=false;state.rejected_submissions++; }
        }
    }
    irq_unlock(saved);
}

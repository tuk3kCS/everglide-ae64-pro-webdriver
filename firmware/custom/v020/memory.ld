/* Version-specific append-only patch. Original bytes/addresses never move. */
OUTPUT_ARCH(riscv)
ENTRY(board_usb_initialize)
MEMORY {
    PATCH (rx) : ORIGIN = 0x8003F000, LENGTH = 0x21000
    STATE (rw) : ORIGIN = 0x0008AC7C, LENGTH = 0x1800
}
PHDRS { code PT_LOAD FLAGS(5); const PT_LOAD FLAGS(4); state PT_LOAD FLAGS(6); }
SECTIONS {
    .text : {
        /* Factory machine-code calls and descriptor pointers have no ELF
         * relocations. Keep every external patch target explicitly. */
        KEEP(*(.text.adc_dispatch192 .text.adc_save_event192 .text.board_adc_lookup .text.board_adc_observe_traversal .text.board_advanced_config_copy .text.board_advanced_key_hook .text.board_calibration_stamp .text.board_configuration .text.board_device_descriptor .text.board_device_info .text.board_dispatch_hook .text.board_dual_usb_capture_completion .text.board_dual_usb_consume .text.board_dual_usb_publish_aux .text.board_dual_usb_publish_mouse .text.board_dual_usb_push_boot .text.board_dual_usb_push_nkro .text.board_endgame_link_reports .text.board_endgame_publish_now .text.board_ep0_hook .text.board_fn_load_hook .text.board_fn_release_trampoline .text.board_fn_render_hook .text.board_fn_save_hook .text.board_key_press_action .text.board_key_process_hook .text.board_keyboard_boot_timeout .text.board_keyboard_complete .text.board_keyboard_ep2_timeout .text.board_keyboard_press_hook .text.board_keyboard_release_hook .text.board_keyboard_reset_hook .text.board_keyboard_write .text.board_led_encode .text.board_native_socd_release .text.board_other_speed .text.board_power_on_startup .text.board_profile_cycle .text.board_profile_deferred .text.board_profile_scan_release .text.board_rgb_save_shared .text.board_scan_hook .text.board_schedule_hook .text.board_socd_hook .text.board_usb_initialize .text.endgame_binary32_divide .text.endgame_binary32_multiply .text.endgame_binary32_sqrt .text.endgame_i16_to_binary32 .text.endgame_one_minus .text.endgame_rgb_ripple .text.endgame_travel_clamp .text.endgame_u17_to_binary32 .text.input_dirty_row .text.input_event_row .text.input_layer_row .text.input_rebuild .text.ns_init .text.ns_select .text.ns_task .text.protocol_131 .text.scanner_math_positive_guard .text.usb_wait_clock .text.usb_wait_close .text.usb_wait_command .text.usb_wait_early_clock .text.usb_wait_init .text.usb_wait_phy .text.usb_wait_ready .text.usb_wait_reset .text.usb_wait_resume .text.usb_wait_setup .text.v194_adc_down .text.v194_adc_up .text.v194_fallback_up .text.v19_action .text.v19_dispatch .text.v19_eligible .text.v19_group_press .text.v19_group_release .text.v19_group_transition .text.v19_layer_release .text.v19_release .text.v19_timed .text.board_usb_initialize .text.board_device_info
               .text.board_device_descriptor .text.board_configuration .text.board_other_speed
               .text.board_dispatch_hook .text.board_ep0_hook
               .text.board_key_context_active_trampoline .text.board_timed_context_active_trampoline .text.board_key_action_trampoline
               .text.board_key_press_action .text.board_key_release_trampoline
               .text.board_key_dispatch_trampoline .text.board_fn_release_trampoline
               .text.board_native_socd_release .text.board_advanced_config_copy
               .text.board_keyboard_write .text.board_keyboard_complete
               .text.board_keyboard_boot_timeout .text.board_keyboard_ep2_timeout
               .text.board_keyboard_reset_hook .text.board_socd_hook
               .text.board_keyboard_press_hook .text.board_keyboard_release_hook .text.board_advanced_key_hook
               .text.board_fn_render_hook .text.board_fn_load_hook .text.board_fn_save_hook .text.board_rgb_save_shared
               .text.board_scan_hook .text.board_schedule_hook .text.board_key_process_hook
               .text.scanner_math_positive_guard .text.board_led_encode .text.board_adc_lookup
               .text.board_adc_observe_enter .text.board_adc_observe_publish .text.board_adc_observe_traversal
               .text.board_adc_report_consumer
               .text.board_endgame_publish_now .text.board_endgame_link_reports
               .text.endgame_*
               .text.board_native_usb_consume .text.board_native_usb_push .text.board_native_usb_push_nkro
               .text.board_native_usb_publish_aux
               .text.board_native_usb_completion_capture
               .text.board_native_ep2_factory_prime
               .text.board_profile_cycle .text.board_profile_deferred .text.board_profile_scan_release
               .text.board_power_on_startup .text.board_dual_usb_* .text.board_qol_native_mouse))
        KEEP(*(.text.timer_* .text.led_fn_gate .text.lamp_*))
        *(.text .text.*)
    } > PATCH :code
    .rodata : { KEEP(*(.rodata.scan195)) KEEP(*(.rodata.qol_defaults)) *(.rodata .rodata.* .srodata .srodata.*) } > PATCH :const
    .data : { *(.data .data.* .sdata .sdata.*) } > PATCH :const
    .bss (NOLOAD) : { __state_start = .; *(.bss .bss.* .sbss .sbss.* COMMON) __state_end = .; } > STATE :state
    /DISCARD/ : { *(.comment .eh_frame .eh_frame_hdr .riscv.attributes) }
}
ASSERT(SIZEOF(.data)==0, "Writable initializers require explicit startup copying")
ASSERT(__state_end<=0x8c47c, "Patch state exceeds reserved stock heap memory")
led_check_native = 0x8002cc9e;
led_effect_native = 0x8002c3e8;
led_encode_native = 0x8002c7a0;
led_erase_native = 0x80035900;
led_init_native = 0x80035a22;
led_restore_native = 0x8002c856;
led_send_native = 0x80035a52;
led_task_native = 0x8002cd84;
stock_adc_accept_sensor = 0x80027c68;
stock_adc_helper_restore = 0x80024c1a;
stock_adc_helper_save = 0x80024bde;
stock_adc_report_consumer = 0x8002e138;
stock_adc_return = 0x80027cf0;
stock_adc_search_after_hook = 0x80027c10;
stock_adc_traversal_continue = 0x80028b0c;
stock_add_endpoint = 0x8003336a;
stock_add_interface = 0x80033334;
stock_advanced_config_copy_original = 0x80024c7a;
stock_advanced_key_continue = 0x8002796c;
stock_calibration_raw = 0x8002d5f2;
stock_calibration_reject = 0x8002d528;
stock_calibration_type = 0x8002d5e4;
stock_close_done = 0x80036dc2;
stock_command_done = 0x80036c78;
stock_controller_init = 0x80036c52;
stock_descriptor_fill = 0x80024c90;
stock_device_info = 0x8002f2b8;
stock_dispatch_continue = 0x800304c2;
stock_ep0_continue = 0x800325f6;
stock_ep2_dtd_builder = 0x80031d14;
stock_flash_program = 0x8003592a;
stock_fn_load_continue = 0x8002d2b0;
stock_fn_release_continue = 0x80027812;
stock_fn_render = 0x80037456;
stock_fn_save_continue = 0x8002d3ec;
stock_init_resume = 0x80031c20;
stock_key_dispatch_generic = 0x80027332;
stock_key_press_action = 0x8002597e;
stock_lamp_probe = 0x80027b16;
stock_key_process = 0x80026d9c;
stock_key_release_action = 0x80025a8a;
stock_key_release_done = 0x800273ec;
stock_keyboard_complete = 0x8003174e;
stock_keyboard_compose = 0x80025c20;
stock_keyboard_press_continue = 0x800258f8;
stock_keyboard_release_continue = 0x80025a5e;
stock_keyboard_reset_continue = 0x80026378;
stock_link_reports = 0x8002e0ac;
stock_math_binary32_divide = 0x80023f10;
stock_math_binary32_multiply = 0x8002429c;
stock_math_binary32_sqrt = 0x80037a6c;
stock_math_binary32_subtract = 0x800244d6;
stock_math_i32_to_binary32 = 0x800248e2;
stock_math_travel_cutoff = 0x80028278;
stock_math_u32_to_binary32 = 0x80024998;
stock_native_usb_push = 0x80035802;
stock_native_usb_read_completion = 0x80031c80;
stock_native_usb_scheduler_finish = 0x80026d34;
stock_nkro_skip_rejected_cache = 0x80026d2a;
stock_phy_done = 0x80036b5c;
stock_power_on_rgb = 0x80035a22;
stock_profile_deferred = 0x8002d9f2;
stock_profile_four = 0x80024dc2;
stock_profile_one = 0x80024d18;
stock_profile_three = 0x80024d88;
stock_profile_two = 0x80024d50;
stock_read = 0x800321de;
stock_ready_done = 0x80036bce;
stock_recovery_restart = 0x80030492;
stock_recovery_uid = 0x800309fe;
stock_reset_done = 0x80036c50;
stock_resume_done = 0x80031fd8;
stock_rgb_from_hsv = 0x80029146;
stock_rgb_save_original = 0x8002d7cc;
stock_rgb_to_hsv = 0x800290aa;
stock_save12 = 0x80024bde;
stock_save3 = 0x80024c0e;
stock_save8 = 0x80024bf4;
stock_scan = 0x80027d62;
stock_scanner_math_fallback = 0x8002822e;
stock_scanner_math_positive = 0x80028266;
stock_schedule = 0x80026c7a;
stock_setup_done = 0x80031d32;
stock_socd_action = 0x8002669c;
stock_tick = 0x80035a7a;
stock_usb_event = 0x800315e4;
stock_usb_initialize = 0x8003347e;
stock_usb_prime = 0x80036d12;
stock_vendor_reply = 0x800301e8;
stock_write = 0x80032184;
v19_release_state = 0x80027566;

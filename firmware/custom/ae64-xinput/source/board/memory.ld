/* Version-specific append-only patch. Original bytes/addresses never move. */
OUTPUT_ARCH(riscv)
ENTRY(board_usb_initialize)
MEMORY {
    PATCH (rx) : ORIGIN = 0x8003D000, LENGTH = 0x23000
    STATE (rw) : ORIGIN = 0x0008A960, LENGTH = 0x1000
}
SECTIONS {
    .text : {
        /* Factory machine-code calls and descriptor pointers have no ELF
         * relocations. Keep every external patch target explicitly. */
        KEEP(*(.text.board_usb_initialize .text.board_device_info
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
        *(.text .text.*)
    } > PATCH
    .rodata : { KEEP(*(.rodata.qol_defaults)) *(.rodata .rodata.* .srodata .srodata.*) } > PATCH
    .data : { *(.data .data.* .sdata .sdata.*) } > PATCH
    .bss (NOLOAD) : { __state_start = .; *(.bss .bss.* .sbss .sbss.* COMMON) __state_end = .; } > STATE
    /DISCARD/ : { *(.comment .eh_frame .eh_frame_hdr .riscv.attributes) }
}
ASSERT(SIZEOF(.data)==0, "Writable initializers require explicit startup copying")
ASSERT(__state_end<=0x8B960, "Patch state exceeds reserved stock heap memory")
stock_scan = 0x80026ECE;
stock_scanner_math_fallback = 0x8002738E;
stock_scanner_math_positive = 0x800273C6;
stock_adc_search_after_hook = 0x80026D8E;
stock_adc_accept_sensor = 0x80026DDE;
stock_adc_return = 0x80026E5C;
stock_adc_helper_save = 0x80024BDE;
stock_adc_helper_restore = 0x80024C1A;
stock_adc_traversal_continue = 0x80027CCA;
stock_adc_report_consumer = 0x8002C740;
stock_native_usb_push = 0x80033962;
stock_native_usb_read_completion = 0x8002FDE0;
stock_ep2_dtd_builder = 0x8002FE74;
stock_usb_prime = 0x80034E26;
stock_native_usb_scheduler_finish = 0x80026554;
stock_native_usb_history_boot_press_return = 0x8002C6B6;
stock_native_usb_history_boot_release_return = 0x8002C6CA;
stock_native_usb_history_nkro_press_return = 0x8002C6F4;
stock_native_usb_history_nkro_release_return = 0x8002C70C;
stock_link_reports = 0x8002C68C;
stock_nkro_skip_rejected_cache = 0x8002654A;
stock_math_u32_to_binary32 = 0x80024998;
stock_math_i32_to_binary32 = 0x800248E2;
stock_math_binary32_divide = 0x80023F10;
stock_math_binary32_sqrt = 0x80035B1A;
stock_math_binary32_subtract = 0x800244D6;
stock_math_binary32_multiply = 0x8002429C;
stock_math_travel_cutoff = 0x800273D8;
stock_profile_deferred = 0x8002C4C8;
stock_profile_one = 0x80024D70;
stock_profile_two = 0x80024DA8;
stock_profile_three = 0x80024DE0;
stock_profile_four = 0x80024E1A;
stock_key_process = 0x800265B2;
stock_key_press_action = 0x80025778;
stock_key_release_action = 0x8002587A;
stock_socd_action = 0x80025EBA;
stock_advanced_config_copy_original = 0x80024C7A;
stock_key_dispatch_generic = 0x800267D8;
stock_key_release_done = 0x800269E4;
stock_fn_release_continue = 0x80026AB0;
stock_keyboard_reset_continue = 0x8002593C;
stock_keyboard_press_continue = 0x800256F2;
stock_keyboard_release_continue = 0x8002584E;
stock_advanced_key_continue = 0x80026B2C;
stock_schedule = 0x800263F4;
stock_keyboard_compose = 0x80025994;
stock_save3 = 0x80024C0E;
stock_save12 = 0x80024BDE;
stock_dispatch_continue = 0x8002E77A;
stock_recovery_restart = 0x8002E74A;
stock_recovery_uid = 0x8002ECA2;
stock_device_info = 0x8002DA42;
stock_ep0_continue = 0x80030756;
stock_add_interface = 0x80031494;
stock_add_endpoint = 0x800314CA;
stock_usb_initialize = 0x800315DE;
stock_usb_event = 0x8002F888;
stock_write = 0x800302E4;
stock_keyboard_complete = 0x8002F9B8;
stock_read = 0x8003033E;
stock_vendor_reply = 0x8002E4D8;
/* GPTMR channel 1 at 0xF000C000: clock/1000 reload, ISR increments 0x8D2F4. */
stock_tick = 0x80033B92;
stock_power_on_rgb = 0x80033B3A;
stock_fn_render = 0x8003556A;
stock_save8 = 0x80024BF4;
stock_fn_load_continue = 0x8002BE62;
stock_fn_save_continue = 0x8002BF9E;
stock_flash_program = 0x80033A42;
stock_rgb_save_original = 0x8002C29C;
stock_rgb_to_hsv = 0x80028204;
stock_rgb_from_hsv = 0x800282a0;

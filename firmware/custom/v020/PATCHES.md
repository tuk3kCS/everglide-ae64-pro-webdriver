# Native patch ledger

e9bc385d1447895d4f9c112924dc146c2b0f087a86e6d31c654011dbefb5fda9

All offsets include the factory container header. The pointer table uses little-endian words. ADC tail destinations use RAM execution addresses. The register notes are review contracts. Dynamic replay covers selected paths only.

| Offset | Bytes | Hook | Destination | Purpose and ABI |
|---|---:|---|---|---|
| 0x7ccc | 4 | adc_save_event192 | 0x8004159e | Save old +9 in dead a3, replay sb a4,9(a0), keep native operands through +7ce8. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x7ce8 | 4 | adc_dispatch192 | 0x800415a8 | Preserve original advanced handler and restore ordinary scanner event before +7cec. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8cbc | 4 | board_scan_hook | 0x80040766 | board scan hook JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8d14 | 4 | board_schedule_hook | 0x80040c76 | board schedule hook JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x730e | 4 | board_endgame_publish_now | 0x80040bc4 | board endgame publish now JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x79bc | 4 | board_endgame_publish_now | 0x80040bc4 | board endgame publish now JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xe314 | 4 | board_endgame_link_reports | 0x80040c3e | board endgame link reports JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x7cec | 4 | board_dual_usb_consume | 0x80041b88 | board dual usb consume JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xe4a8 | 4 | board_dual_usb_consume | 0x80041b88 | board dual usb consume JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6cb0 | 4 | board_dual_usb_push_boot | 0x80041bb0 | board dual usb push boot JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6d0a | 4 | board_dual_usb_push_nkro | 0x80041bd8 | board dual usb push nkro JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6d4e | 4 | board_dual_usb_publish_aux | 0x80041c28 | board dual usb publish aux JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6d70 | 4 | board_dual_usb_publish_aux | 0x80041c28 | board dual usb publish aux JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x1232e | 4 | board_dual_usb_capture_completion | 0x80041c00 | board dual usb capture completion JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x11952 | 4 | board_keyboard_write | 0x80040acc | board keyboard write JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x119ec | 4 | board_keyboard_write | 0x80040acc | board keyboard write JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xe234 | 4 | board_keyboard_boot_timeout | 0x80040b5a | board keyboard boot timeout JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xe26a | 4 | board_keyboard_ep2_timeout | 0x80040b6a | board keyboard ep2 timeout JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x1182a | 4 | board_usb_initialize | 0x80040362 | board usb initialize JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8190 | 4 | endgame_u17_to_binary32 | 0x8004188c | endgame u17 to binary32 JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x819e | 4 | endgame_u17_to_binary32 | 0x8004188c | endgame u17 to binary32 JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x81da | 4 | endgame_u17_to_binary32 | 0x8004188c | endgame u17 to binary32 JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x81f6 | 4 | endgame_u17_to_binary32 | 0x8004188c | endgame u17 to binary32 JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x821e | 4 | endgame_i16_to_binary32 | 0x800418a0 | endgame i16 to binary32 JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x81a6 | 4 | endgame_binary32_divide | 0x800418ec | endgame binary32 divide JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x81fe | 4 | endgame_binary32_divide | 0x800418ec | endgame binary32 divide JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8216 | 4 | endgame_binary32_divide | 0x800418ec | endgame binary32 divide JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x81aa | 4 | endgame_binary32_sqrt | 0x80041a88 | endgame binary32 sqrt JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8202 | 4 | endgame_binary32_sqrt | 0x80041a88 | endgame binary32 sqrt JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x81b8 | 4 | endgame_one_minus | 0x80041994 | endgame one minus JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8210 | 4 | endgame_one_minus | 0x80041994 | endgame one minus JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8226 | 4 | endgame_binary32_multiply | 0x80041a04 | endgame binary32 multiply JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8268 | 4 | endgame_travel_clamp | 0x80041b38 | endgame travel clamp JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x104be | 4 | board_dispatch_hook | 0x8004175a | board dispatch hook JAL x0. Keep original ra, stack and live native context to continuation. |
| 0x125f2 | 4 | board_ep0_hook | 0x80040650 | board ep0 hook JAL x0. Keep original ra, stack and live native context to continuation. |
| 0x7c0c | 4 | board_adc_lookup | 0x8003f000 | board adc lookup JAL x0. Keep original ra, stack and live native context to continuation. |
| 0x8b08 | 4 | board_adc_observe_traversal | 0x8003f16e | board adc observe traversal JAL x0. Keep original ra, stack and live native context to continuation. |
| 0x822a | 4 | scanner_math_positive_guard | 0x800425f8 | scanner math positive guard JAL x0. Keep original ra, stack and live native context to continuation. |
| 0xe4c8 | 4 | protocol_131 | 0x80050d40 | Retain the native protocol response shim. JAL x0. Keep original ra, stack and live native context to continuation. |
| 0x79b8 | 4 | v194_adc_down | 0x80043d34 | Forward a6 configuration identity through the early keyboard press. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x79e2 | 4 | v194_adc_up | 0x80043d3c | Forward a6 configuration identity through the early keyboard release. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x75c8 | 4 | v194_fallback_up | 0x80043d2c | Release a non-owned keyboard usage using the s8 physical record. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x7d6a | 4 | input_rebuild | 0x80042fbc | input rebuild JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6e04 | 4 | input_layer_row | 0x80043850 | input layer row JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6e92 | 4 | input_dirty_row | 0x80043c80 | At col zero only, inspect all 21 dirty bytes and advance s6/s7/s8/s11 and owner a1 to col 20 if empty. Return a5 to +6e96. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6f28 | 4 | input_event_row | 0x800438e2 | Return a5 at +6f2c for skips and fallback. For edges restore sp, set rows/columns at sp+100/104, a2=3 and a5=mask at +6fca. Preserve s6/s7/s8/s9. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8cd4 | 4 | board_key_process_hook | 0x8004009a | board key process hook JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x58f4 | 4 | board_keyboard_press_hook | 0x8003f8be | board keyboard press hook JAL x0. Keep original ra, stack and live native context to continuation. |
| 0x5a5a | 4 | board_keyboard_release_hook | 0x8003f96a | board keyboard release hook JAL x0. Keep original ra, stack and live native context to continuation. |
| 0x7968 | 4 | board_advanced_key_hook | 0x8003f9c8 | board advanced key hook JAL x0. Keep original ra, stack and live native context to continuation. |
| 0x6374 | 4 | board_keyboard_reset_hook | 0x80040018 | board keyboard reset hook JAL x0. Keep original ra, stack and live native context to continuation. |
| 0x7206 | 4 | v19_dispatch | 0x800439d4 | Resolve physical owner from s11 before ordinary dispatch. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x729a | 4 | v19_timed | 0x80043a7c | Resolve timed physical owner from s10. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x734c | 4 | v19_action | 0x80043acc | Resolve the original binding instead of a new layer lookup. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x744c | 4 | board_key_press_action | 0x80043d24 | board key press action JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x753a | 4 | v19_release | 0x80043b20 | Release the saved action and resume native release bookkeeping. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x7628 | 4 | board_fn_release_trampoline | 0x80050cf4 | board fn release trampoline JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x66fc | 4 | board_native_socd_release | 0x8003faa0 | board native socd release JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xf834 | 4 | board_advanced_config_copy | 0x8003fb18 | board advanced config copy JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xf8ce | 4 | board_advanced_config_copy | 0x8003fb18 | board advanced config copy JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x7956 | 4 | board_socd_hook | 0x8003fca2 | board socd hook JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6e0a | 4 | v19_group_transition | 0x80043c00 | Retain the logical layer until held owners end. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6f8e | 4 | v19_eligible | 0x80043b9c | Exclude suppressed and unarmed triple members. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x70b6 | 4 | v19_group_press | 0x80043bec | Record the exact physical triple winner. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x5b52 | 4 | v19_group_release | 0x800417bc | Release the cached winner through the original ledger. JAL x0. Keep original ra, stack and live native context to continuation. |
| 0x6eb4 | 4 | v19_layer_release | 0x80043bf8 | Preserve physical identity across a layer change. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x1072c | 4 | ns_task | 0x8004275a | ns task JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x15a6e | 4 | ns_select | 0x80042724 | ns select JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xbdec | 4 | endgame_rgb_ripple | 0x80042c30 | endgame rgb ripple JAL x0. Keep original ra, stack and live native context to continuation. |
| 0xc0ce | 4 | endgame_rgb_ripple | 0x80042c30 | endgame rgb ripple JAL x0. Keep original ra, stack and live native context to continuation. |
| 0xc83a | 4 | board_led_encode | 0x80042614 | board led encode JAL x0. Keep original ra, stack and live native context to continuation. |
| 0xc948 | 4 | board_fn_render_hook | 0x8003f4a6 | board fn render hook JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xd2ac | 4 | board_fn_load_hook | 0x8003f1d0 | board fn load hook JAL x0. Keep original ra, stack and live native context to continuation. |
| 0xd3e8 | 4 | board_fn_save_hook | 0x8003f2ae | board fn save hook JAL x0. Keep original ra, stack and live native context to continuation. |
| 0xda8c | 4 | board_rgb_save_shared | 0x8003f418 | board rgb save shared JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6d90 | 4 | board_dual_usb_publish_mouse | 0x80041c58 | board dual usb publish mouse JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8aa0 | 4 | board_profile_scan_release | 0x800425ac | board profile scan release JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xd5e0 | 4 | board_calibration_stamp | 0x80042580 | board calibration stamp JAL x0. Keep original ra, stack and live native context to continuation. |
| 0x10610 | 4 | board_profile_deferred | 0x8003f7fa | board profile deferred JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x106be | 4 | board_power_on_startup | 0x80042530 | board power on startup JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x1107e | 4 | usb_wait_early_clock | 0x80043f8a | Bound pre-timer USB clock, finite polls only, fault in t5. Resume at 0x80031082. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. Wait shim uses t0-t6 and dead a6 for saved MIE. |
| 0x1186c | 4 | usb_wait_clock | 0x80043fd2 | Bound SYSCTL clock ready bit 30 at 0xf40004d0, a0=0. Resume at 0x80031870. JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. Wait shim uses t0-t6 and dead a6 for saved MIE. |
| 0x11c16 | 4 | usb_wait_init | 0x80044032 | Defer clearing DMA memory until reset and quiescence. Resume at 0x80031c20. s0 = controller context, s1 = IRQ mask, saved s2 retains MIE. Native frame restored at +4c32. |
| 0x11d2a | 4 | usb_wait_setup | 0x80043f48 | Bound SETUPSTAT bit 0 at a4+0x1ac, a5 result. Resume at 0x80031d32. JAL x0. Keep original ra, stack and live native context to continuation. Wait shim uses t0-t6 and dead a6 for saved MIE. |
| 0x11fce | 4 | usb_wait_resume | 0x800440a8 | Bound PORTSC force resume at a4+0x184, a5 result or quarantine. Resume at 0x80031fd8. JAL x0. Keep original ra, stack and live native context to continuation. Wait shim uses t0-t6 and dead a6 for saved MIE. |
| 0x16b50 | 4 | usb_wait_phy | 0x80043e7e | Bound PHY control at a0+0x200, a4/a5 live result. Resume at 0x80036b5c. JAL x0. Keep original ra, stack and live native context to continuation. Wait shim uses t0-t6 and dead a6 for saved MIE. |
| 0x16bc6 | 4 | usb_wait_ready | 0x80043ec4 | Bound PHY status at s0+0x224, a5 result. Resume at 0x80036bce. JAL x0. Keep original ra, stack and live native context to continuation. Wait shim uses t0-t6 and dead a6 for saved MIE. |
| 0x16c3e | 4 | usb_wait_reset | 0x80043d42 | Bound PRIME / FLUSH / STAT at a0, a5 result. Resume at 0x80036c50. JAL x0. Keep original ra, stack and live native context to continuation. Wait shim uses t0-t6 and dead a6 for saved MIE. |
| 0x16c70 | 4 | usb_wait_command | 0x80043f06 | Bound controller reset bit at s0+0x140, a5 result. Resume at 0x80036c78. JAL x0. Keep original ra, stack and live native context to continuation. Wait shim uses t0-t6 and dead a6 for saved MIE. |
| 0x16da8 | 4 | usb_wait_close | 0x80043dd8 | Bound target a5 mask at a0, a3 result. Resume at 0x80036dc2. JAL x0. Keep original ra, stack and live native context to continuation. Wait shim uses t0-t6 and dead a6 for saved MIE. |
| 0x1a8e8 | 4 | board_profile_cycle | 0x8003f6c0 | board profile cycle Native function pointer to RV32 ILP32 callback, preserve sp and s0-s11. |
| 0x1c6bc | 4 | board_device_info | 0x80041782 | board device info Native function pointer to RV32 ILP32 callback, preserve sp and s0-s11. |
| 0x1eb8c | 4 | board_keyboard_complete | 0x80040b7a | board keyboard complete Native function pointer to RV32 ILP32 callback, preserve sp and s0-s11. |
| 0x1eb94 | 4 | board_keyboard_complete | 0x80040b7a | board keyboard complete Native function pointer to RV32 ILP32 callback, preserve sp and s0-s11. |
| 0x1ceec | 4 | board_device_descriptor | 0x80040310 | board device descriptor Native function pointer to RV32 ILP32 callback, preserve sp and s0-s11. |
| 0x1cef0 | 4 | board_configuration | 0x8004031a | board configuration Native function pointer to RV32 ILP32 callback, preserve sp and s0-s11. |
| 0x1cef8 | 4 | board_other_speed | 0x8004033e | board other speed Native function pointer to RV32 ILP32 callback, preserve sp and s0-s11. |
| 0x71c6 | 8 | ordinary cursor and column | inline | Reuse s11 record cursor, load s7 from sp+20, retain column increment. Preserve native control flow and unaffected registers. |
| 0x71e8 | 4 | ordinary event cursor | inline | Keep second latch read via a5=s11 before clearing bit 7. Preserve native control flow and unaffected registers. |
| 0x7e56 | 4 | scan cursor load | inline | Read the running sensor pointer in s10 into a4. Preserve native control flow and unaffected registers. |
| 0x7e5a | 4 | scan presence bit | inline | Test the enable flag in a4. Preserve native control flow and unaffected registers. |
| 0x7e08 | 8 | scanner byte table | inline | scanner byte table Preserve native control flow and unaffected registers. |
| 0x7e5e | 78 | scanner select | inline | scanner select Preserve native control flow and unaffected registers. |
| 0x8ac8 | 24 | scanner next column | inline | scanner next column Preserve native control flow and unaffected registers. |
| 0x8ae4 | 4 | scanner next row | inline | scanner next row Preserve native control flow and unaffected registers. |
| 0x8a58 | 28 | release cursor | inline | release cursor Preserve native control flow and unaffected registers. |
| 0x116e | 8 | board_adc_observe_enter | 0x8003f0a0 | board adc observe enter Relocated SRAM stub, t1 scratch, preserve interrupted context. |
| 0x1230 | 8 | board_adc_observe_publish | 0x8003f0da | board adc observe publish Relocated SRAM stub, t1 scratch, preserve interrupted context. |
| 0x11c0 | 104 | .ae64_adc_filter_only | inline | ae64 adc filter only Preserve native control flow and unaffected registers. |
| 0x1238 | 30 | .ae64_adc_compare | inline | ae64 adc compare Preserve native control flow and unaffected registers. |
| 0x1270 | 50 | .ae64_adc_update | inline | ae64 adc update Preserve native control flow and unaffected registers. |
| 0x1350c | 4 | heap end | inline | Load exclusive allocator end in a1, leaving 6,144 bytes reserved. Preserve native control flow and unaffected registers. |
| 0x13514 | 4 | heap end | inline | Load exclusive allocator end in a1, leaving 6,144 bytes reserved. Preserve native control flow and unaffected registers. |
| 0x1ec08 | 2 | bcdDevice | inline | Keep the Endgame USB device revision. Preserve native control flow and unaffected registers. |
| 0x7312 | 12 | owned compose | inline | Remove redundant composition after synchronous publication. No register writes. Preserve native control flow and unaffected registers. |
| 0x79c0 | 4 | owned compose | inline | Remove redundant composition after synchronous publication. No register writes. Preserve native control flow and unaffected registers. |
| 0x8d0c | 8 | owned compose | inline | Remove redundant composition after synchronous publication. No register writes. Preserve native control flow and unaffected registers. |
| 0x17468 | 4 | led_fn_gate | 0x8004449c | led fn gate JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xccf2 | 4 | lamp_online_a4 | 0x800444c4 | lamp online a4 JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xcd2e | 4 | lamp_online_a5 | 0x800444dc | lamp online a5 JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xcd9c | 4 | lamp_render_a5 | 0x800444f4 | lamp render a5 JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8d1c | 4 | lamp_key_activity | 0x80044520 | lamp key activity JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x7fb6 | 4 | timer_override_arm | 0x80044400 | timer override arm JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x7fd0 | 4 | timer_override_arm | 0x80044400 | timer override arm JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x874c | 4 | timer_rt_arm | 0x8004440c | timer rt arm JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8810 | 4 | timer_rt_arm | 0x8004440c | timer rt arm JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8962 | 4 | timer_rt_arm | 0x8004440c | timer rt arm JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8348 | 4 | timer_ap_gate | 0x80044460 | timer ap gate JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8400 | 4 | timer_scan_override | 0x8004447c | timer scan override JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x8890 | 4 | timer_rt_down | 0x80044418 | timer rt down JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x88be | 4 | timer_rt_up | 0x8004443c | timer rt up JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x7db4 | 4 | timer_scan_warm | 0x800443c4 | timer scan warm JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x7dd2 | 4 | timer_scan_second | 0x800443d8 | timer scan second JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x7f62 | 4 | timer_scan_steady | 0x800443ec | timer scan steady JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x5f96 | 4 | timer_mt_hold_commit | 0x8004417c | timer mt hold commit JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x72b6 | 4 | timer_mt_forced_commit | 0x800441a0 | timer mt forced commit JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x5fa4 | 4 | timer_mt_finish | 0x800441bc | timer mt finish JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xcdb2 | 4 | timer_led_effect | 0x80044354 | timer led effect JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xcdd0 | 4 | timer_led_effect | 0x80044354 | timer led effect JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xcdf4 | 4 | timer_led_frame | 0x80044368 | timer led frame JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x4fb4 | 4 | timer_long_arm | 0x800442a0 | timer long arm JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x4fca | 4 | timer_long_wait | 0x800442ac | timer long wait JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x5f76 | 4 | timer_mt_arm | 0x80044150 | timer mt arm JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x5f7e | 4 | timer_mt_wait | 0x8004420c | timer mt wait JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x5fc6 | 4 | timer_mt_release | 0x80044224 | timer mt release JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x5fd8 | 4 | timer_mt_tail | 0x800441f4 | timer mt tail JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x5fe2 | 4 | timer_mt_wait | 0x8004420c | timer mt wait JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6030 | 4 | timer_toggle_arm | 0x8004425c | timer toggle arm JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x605a | 4 | timer_toggle | 0x80044268 | timer toggle JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x60e0 | 4 | timer_end_wait | 0x80044280 | timer end wait JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6120 | 4 | timer_end_tail | 0x80044290 | timer end tail JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6ad2 | 4 | timer_macro_arm | 0x800442e0 | timer macro arm JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6aec | 4 | timer_macro_wait | 0x800442ec | timer macro wait JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6bf6 | 4 | timer_repeat_arm | 0x80044304 | timer repeat arm JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x6c1e | 4 | timer_repeat_wait | 0x80044314 | timer repeat wait JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x7254 | 4 | timer_mt_forced_tail | 0x80044200 | timer mt forced tail JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x72aa | 4 | timer_mt_force | 0x80044240 | timer mt force JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xda32 | 4 | timer_save_arm | 0x80044330 | timer save arm JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xda48 | 4 | timer_save_wait | 0x8004433c | timer save wait JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xda6e | 4 | timer_save_arm | 0x80044330 | timer save arm JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xda84 | 4 | timer_save_wait | 0x8004433c | timer save wait JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xdad2 | 4 | timer_save_arm | 0x80044330 | timer save arm JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xdae8 | 4 | timer_save_wait | 0x8004433c | timer save wait JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xdb0c | 4 | timer_save_arm | 0x80044330 | timer save arm JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0xdb22 | 4 | timer_save_wait | 0x8004433c | timer save wait JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands. |
| 0x83fc | 4 | scan current timestamp fast path | inline | scan current timestamp fast path Preserve native control flow and unaffected registers. |
| 0x7eac | 32 | scan unsigned sample | inline | scan unsigned sample Preserve native control flow and unaffected registers. |
| 0x7f18 | 56 | scan shared flag base | inline | scan shared flag base Preserve native control flow and unaffected registers. |
| 0x8326 | 14 | scan unsigned thresholds | inline | scan unsigned thresholds Preserve native control flow and unaffected registers. |
| 0x15a9e | 4 | timer_delay_guard | 0x8004437c | timer delay guard JAL x0. Keep original ra, stack and live native context to continuation. |
| 0x15a8e | 2 | elapsed rollover | inline | elapsed rollover Preserve native control flow and unaffected registers. |

Original bytes, replacements and instruction decodes are in [image-verification.json](image-verification.json). See [the USB audit](supervised/USB-WAITS.md) for the new wait contracts.

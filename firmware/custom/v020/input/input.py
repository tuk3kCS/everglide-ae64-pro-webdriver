"""Native XS117 0.1.3.0 input ABI. All offsets include the container header."""

def patches():
    return [(0x79b8,'efd07ffc','v194_adc_down',1),
            (0x79e2,'efe08f8a','v194_adc_up',1),
            (0x75c8,'efe02fcc','v194_fallback_up',1),
            (0x7d6a,'efe02feb','input_rebuild',1),
            (0x6e04,'8347db00','input_layer_row',1),
            (0x6e92,'83c70b00','input_dirty_row',1),
            (0x6f28,'8347db00','input_event_row',1),
            (0x8cd4,'efe08f8c','board_key_process_hook',1),
            (0x58f4,'9307c5ff','board_keyboard_press_hook',0),
            (0x5a5a,'eff24f9b','board_keyboard_release_hook',0),
            (0x7968,'efd26faa','board_advanced_key_hook',0),
            (0x6374,'efe2bf89','board_keyboard_reset_hook',0),
            (0x7206,'63960612','v19_dispatch',1),
            (0x729a,'8347cd03','v19_timed',1),
            (0x734c,'035b0700','v19_action',1),
            (0x744c,'efe02fd3','board_key_press_action',1),
            (0x753a,'130c8004','v19_release',1),
            (0x7628,'83c71700','board_fn_release_trampoline',1),
            (0x66fc,'eff0efb8','board_native_socd_release',1),
            (0xf834,'ef506fc4','board_advanced_config_copy',1),
            (0xf8ce,'ef50cfba','board_advanced_config_copy',1),
            (0x7956,'efe07fd4','board_socd_hook',1),
            (0x6e0a,'8347eb00','v19_group_transition',1),
            (0x6f8e,'03c88600','v19_eligible',1),
            (0x70b6,'efe09f8c','v19_group_press',1),
            (0x5b52,'eff2cf8b','v19_group_release',0),
            (0x6eb4,'efe07fbd','v19_layer_release',1)]

def substitutions():
    # The first pass at +7108 already walks a cursor. For the ordinary pass
    # s11 = 0x836d0 + row*1512 + column*72 (+7190, +73f0, +7426).
    # Reuse it for both reads. Preserve the native re-read before clearing
    # bit 7 and the column increment. +73ec kills a5 on the idle branch.
    return [(0x71c6,'524793078004e256','d24bee87984339a0','ordinary cursor and column'),
            (0x71e8,'b387fb02','ee8721a0','ordinary event cursor'),
            (0x7e56,'13078004','03270d00','scan cursor load'),
            (0x7e5a,'3307e902','13771700','scan presence bit')]

def symbols():
    offsets=dict(stock_lamp_probe=0x7b16,stock_key_process=0x6d9c,stock_key_press_action=0x597e,
                 stock_key_release_action=0x5a8a,stock_socd_action=0x669c,
                 stock_advanced_config_copy_original=0x4c7a,
                 stock_keyboard_reset_continue=0x6378,stock_keyboard_press_continue=0x58f8,
                 stock_keyboard_release_continue=0x5a5e,stock_advanced_key_continue=0x796c,
                 stock_fn_release_continue=0x7812,stock_key_dispatch_generic=0x7332,
                 stock_key_release_done=0x73ec,v19_release_state=0x7566)
    return {name:0x80020000+x for name,x in offsets.items()}

# Appended after the original 117 sites to retain their exact ordering.
TIMER_CALLS = (
    (0x17468, '93f70702', 'led_fn_gate'),
    (0xccf2, '032707e1', 'lamp_online_a4'),
    (0xcd2e, '83a707e1', 'lamp_online_a5'),
    (0xcd9c, '83a707e1', 'lamp_render_a5'),
    (0x8d1c, 'efe0bfdf', 'lamp_key_activity'),
    (0x7fb6, '2322ed04', 'timer_override_arm'),
    (0x7fd0, '2322ed04', 'timer_override_arm'),
    (0x874c, '2328dd02', 'timer_rt_arm'),
    (0x8810, '2328dd02', 'timer_rt_arm'),
    (0x8962, '2328dd02', 'timer_rt_arm'),
    (0x8348, '637fe422', 'timer_ap_gate'),
    (0x8400, '13671700', 'timer_scan_override'),
    (0x8890, '63f98612', 'timer_rt_down'),
    (0x88be, '63fa8612', 'timer_rt_up'),
    (0x7db4, '63f68700', 'timer_scan_warm'),
    (0x7dd2, '63f78700', 'timer_scan_second'),
    (0x7f62, 'e3ff87e4', 'timer_scan_steady'),
    (0x5f96, '232c0402', 'timer_mt_hold_commit'),
    (0x72b6, '62878147', 'timer_mt_forced_commit'),
    (0x5fa4, '639ae604', 'timer_mt_finish'),
    (0xcdb2, '636ef400', 'timer_led_effect'),
    (0xcdd0, '636ef400', 'timer_led_effect'),
    (0xcdf4, '6369f400', 'timer_led_frame'),
    (0x4fb4, '5cd88547', 'timer_long_arm'),
    (0x4fca, '6367d700', 'timer_long_wait'),
    (0x5f76, '232c3403', 'timer_mt_arm'),
    (0x5f7e, '63eef400', 'timer_mt_wait'),
    (0x5fc6, '63f9e402', 'timer_mt_release'),
    (0x5fd8, '9387a400', 'timer_mt_tail'),
    (0x5fe2, '63eef400', 'timer_mt_wait'),
    (0x6030, 'ca971cdc', 'timer_toggle_arm'),
    (0x605a, '636bf900', 'timer_toggle'),
    (0x60e0, '63ebf400', 'timer_end_wait'),
    (0x6120, 'e3ebf4fc', 'timer_end_tail'),
    (0x6ad2, '2320fd00', 'timer_macro_arm'),
    (0x6aec, 'e3e5e9fe', 'timer_macro_wait'),
    (0x6bf6, '23a03401', 'timer_repeat_arm'),
    (0x6c1e, 'e36eeafc', 'timer_repeat_wait'),
    (0x7254, 'c2470947', 'timer_mt_forced_tail'),
    (0x72aa, 'e361f7fa', 'timer_mt_force'),
    (0xda32, '1307471f', 'timer_save_arm'),
    (0xda48, '63f6e600', 'timer_save_wait'),
    (0xda6e, '1307471f', 'timer_save_arm'),
    (0xda84, '63f6e600', 'timer_save_wait'),
    (0xdad2, '1307471f', 'timer_save_arm'),
    (0xdae8, '63f6e600', 'timer_save_wait'),
    (0xdb0c, '1307471f', 'timer_save_arm'),
    (0xdb22, '63f6e600', 'timer_save_wait'),
)

# XS117. Both ADC and threshold samples come from LHU. The live flag
# reads retain their order and widths, with a5 shared across both loads.
SCAN_FAST = (
    (0x83fc, '6374d400', '6304d400', 'scan current timestamp fast path'),
    (0x7eac, 'b7e7080003a8c7e1c206c1822315dd001317480103568d0103550d026352070a', 'b7e7080003a8c7e12315dd001317480103568d0103550d026354070a13000000', 'scan unsigned sample'),
    (0x7f18, 'b7e7080003c797d5b7e7080083c687d583598d01558f631b071a637935013d473307e5024e9711832310ed0237e70800034707d56300071a', 'b7e7080003c797d583c687d583598d01558f631d071a637935013d473307e5024e9711832310ed0203c707d56304071a6f00800013000000', 'scan shared flag base'),
    (0x8326, 'ae8663f3e500ba86b247c206c182', 'ae8663f5e500ba866f004000b247', 'scan unsigned thresholds'),
)

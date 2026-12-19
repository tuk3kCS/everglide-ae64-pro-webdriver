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
            (0x7e5a,'3307e902','13771700','scan presence bit'),
            (0x7e5e,'c2573e97','6f00a000','scan presence branch')]

def symbols():
    offsets=dict(stock_key_process=0x6d9c,stock_key_press_action=0x597e,
                 stock_key_release_action=0x5a8a,stock_socd_action=0x669c,
                 stock_advanced_config_copy_original=0x4c7a,
                 stock_keyboard_reset_continue=0x6378,stock_keyboard_press_continue=0x58f8,
                 stock_keyboard_release_continue=0x5a5e,stock_advanced_key_continue=0x796c,
                 stock_fn_release_continue=0x7812,stock_key_dispatch_generic=0x7332,
                 stock_key_release_done=0x73ec,v19_release_state=0x7566)
    return {name:0x80020000+x for name,x in offsets.items()}

def transform(text):
    # Keep unqualified early edges separate from the scanner and SOCD locks.
    tail='};\nstatic struct board_state state;'
    assert text.count(tail)==1
    text=text.replace(tail,'''    volatile uint64_t provisional194;
    uint16_t provisional_action194[64];
    uint8_t grace194[64];
'''+tail)
    for old,new in (
        ('state.held_keys=0;', 'state.provisional194=0;state.held_keys=0;'),
        ('state.held_keys&=~added;', 'state.provisional194&=~added;state.held_keys&=~added;'),
        ('state.held_keys&=~blocked;', 'state.provisional194=0;state.held_keys&=~blocked;'),
        ('    keyboard_policy_update();', '    keyboard_policy_update();\n    if(adc_scanner_traversals!=before && state.provisional194)expire_early194();')):
        assert text.count(old)==(2 if old=='state.held_keys=0;' else 1),old
        text=text.replace(old,new)
    text=text.replace('previous_owners=state.held_keys|','previous_owners=state.provisional194|state.held_keys|')
    # USB reinitialization can overlap the ADC callback. Invalidate first,
    # before the byte-wise clear can expose any half-reset owner fields.
    init='    clear(&state,sizeof(state));state.original_event=original_event;state.usb_base=base;'
    assert text.count(init)==1
    text=text.replace(init,"""    const uint32_t init_irq=irq_lock();
    state.initialized=false;
    irq_unlock(init_irq);
"""+init)
    # Restrict the replacement to the Endgame board built by this version.
    start=text.index('void board_keyboard_press_hook(')
    end=text.index('void board_advanced_key_hook(',start)
    text=text[:start]+'#include "owners194.inc"\n'+text[end:]
    start=text.index('void board_key_press_action(')
    end=text.index('bool board_key_has_lock(',start)
    text=text[:start]+'#include "ordinary194.inc"\n'+text[end:]
    for signature in ('bool board_key_release_action(uintptr_t address,uint32_t owner)',
                      'uint32_t board_key_action(uintptr_t address,uint32_t action)'):
        old=signature+' {\n    const uint8_t key=state.key_context;'
        assert text.count(old)==1
        text=text.replace(old,old.replace('state.key_context','record_key(address)'))
    old='stock_key_release_action(state.held_action[key],owner);'
    assert text.count(old)==1
    text=text.replace(old,'(void)owner;stock_key_release_action(state.held_action[key],PHYSICAL_TAG194+key);')

    # The 0.1.3.0 writer copies 13 bytes for type 10, 16 for other types.
    text=text.replace('state.native_socd&&length==16u&&destination',
                      'state.native_socd&&(length==16u||length==13u)&&destination')
    text=text.replace('uint64_t fn_origin_keys;', 'uint64_t fn_origin_keys,triple_output;')
    text=text.replace('state.held_keys|state.socd_pressed|state.native_socd;',
                      'state.held_keys|state.socd_pressed|state.native_socd|state.triple_output;')
    text=text.replace('state.socd_pressed=0;state.socd_output=0;state.native_socd=0;',
                      'state.socd_pressed=0;state.socd_output=0;state.native_socd=0;state.triple_output=0;')
    text=text.replace('state.native_socd&=~added;', 'state.native_socd&=~added;state.triple_output&=~added;')
    text=text.replace('state.native_socd&=~blocked;', 'state.native_socd&=~blocked;state.triple_output&=~blocked;')
    # +6f30 sets SCAN_EVENT on every triple pass, including complete scans.
    # +8b08 observes actual traversal completion. The early exit at +8ac6
    # skips this increment, so use exactly one fresh traversal for rearming.
    text=text.replace('static void board_scan_evaluate(void)', 'static void board_scan_evaluate(bool complete)')
    start=text.index('    /* Native 0x6bce raises bit 0')
    end=text.index('        next->needs_release=true;',start)
    text=text[:start]+'''    /* On XS117 013 only +8b08 confirms a complete traversal. */
    if(next->rearmed_on_frame && !complete) {
'''+text[end:]
    text=text.replace('const uint32_t publication=adc_filter_publications;',
                      'const uint32_t publication=adc_filter_publications, before=adc_scanner_traversals;')
    text=text.replace('board_scan_evaluate();','board_scan_evaluate(adc_scanner_traversals!=before);')
    return text+'\n#include "input_runtime.inc"\n'

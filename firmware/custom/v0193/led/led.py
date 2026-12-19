"""AE64 XS117 013, file offsets including application header."""
def patches():
    return [
        # 0x106be is owned by power-on discovery, whose final tail calls ns_init.
        (0x1072c,"efc08fe5","ns_task",1),
        (0x15a6e,"efb04fa7","ns_select",1),
        (0xbdec,"ef823fdf","endgame_rgb_ripple",0),
        (0xc0ce,"ef821fb1","endgame_rgb_ripple",0),
        (0xc83a,"b316e800","board_led_encode",0),
        (0xc948,"efa0f030","board_fn_render_hook",1),
        (0xd2ac,"ef729f94","board_fn_load_hook",0),
        (0xd3e8,"ef727f82","board_fn_save_hook",0),
        (0xda8c,"eff01fd4","board_rgb_save_shared",1),
    ]
def substitutions():
    return []
def symbols():
    return dict(stock_fn_load_continue=0x8002d2b0, stock_fn_save_continue=0x8002d3ec,
                stock_fn_render=0x80037456,stock_rgb_save_original=0x8002d7cc,
                stock_rgb_to_hsv=0x800290aa,stock_rgb_from_hsv=0x80029146,
                stock_flash_program=0x8003592a,
                led_init_native=0x80035a22,led_task_native=0x8002cd84,
                led_check_native=0x8002cc9e,led_erase_native=0x80035900,
                led_send_native=0x80035a52,led_encode_native=0x8002c7a0,
                led_effect_native=0x8002c3e8,led_restore_native=0x8002c856)
def transform(text):
    return text.replace("0x20260929","0x20260625")

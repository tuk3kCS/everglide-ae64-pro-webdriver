"""JAL shims for native XS117 waits. File offsets include the 4 KiB header."""

def patches():
    return [
        (0x1107e, "ef600002", "usb_wait_early_clock", 1),
        (0x1186c, "ef503003", "usb_wait_clock", 1),
        (0x11c16, "ef30af87", "usb_wait_init", 0),
        (0x11d2a, "8327c71a", "usb_wait_setup", 0),
        (0x11fce, "83274718", "usb_wait_resume", 0),
        (0x16b50, "83270520", "usb_wait_phy", 0),
        (0x16bc6, "83274422", "usb_wait_ready", 0),
        (0x16c3e, "8327051b", "usb_wait_reset", 0),
        (0x16c70, "83270414", "usb_wait_command", 0),
        (0x16da8, "8326451b", "usb_wait_close", 0),
    ]


def symbols():
    return dict(stock_init_resume=0x80031c20, stock_controller_init=0x80036c52,
                stock_descriptor_fill=0x80024c90,
                stock_setup_done=0x80031d32, stock_resume_done=0x80031fd8,
                stock_phy_done=0x80036b5c,
                stock_ready_done=0x80036bce, stock_reset_done=0x80036c50,
                stock_command_done=0x80036c78, stock_close_done=0x80036dc2)


def substitutions():
    return []

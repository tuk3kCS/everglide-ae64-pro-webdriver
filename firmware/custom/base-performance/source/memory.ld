/* Diagnostics-only append to the exact factory application. */
OUTPUT_ARCH(riscv)
ENTRY(performance_scan)
MEMORY {
    PATCH (rx) : ORIGIN = 0x8003D000, LENGTH = 0x23000
    STATE (rw) : ORIGIN = 0x0008B924, LENGTH = 64
}
SECTIONS {
    .text : {
        KEEP(*(.text.performance_*))
        *(.text .text.*)
    } > PATCH
    .rodata : { *(.rodata .rodata.* .srodata .srodata.*) } > PATCH
    .data : { *(.data .data.* .sdata .sdata.*) } > STATE
    .bss (NOLOAD) : { *(.bss .bss.* .sbss .sbss.* COMMON) } > STATE
    /DISCARD/ : { *(.comment .eh_frame .eh_frame_hdr .riscv.attributes) }
}
ASSERT(SIZEOF(.data) == 0, "Factory startup does not copy diagnostics initializers")
ASSERT(SIZEOF(.bss) <= LENGTH(STATE), "Diagnostics exceed the reserved state block")

stock_scan = 0x80026ECE;
stock_schedule = 0x800263F4;
stock_dispatch = 0x8002E776;
stock_device_info = 0x8002DA42;
stock_tick = 0x80033B92;
stock_write = 0x800302E4;
stock_keyboard_complete = 0x8002F9B8;
stock_vendor_reply = 0x8002E4D8;

OUTPUT_ARCH(riscv)
ENTRY(ns_init)
MEMORY {
  code (rx) : ORIGIN = 0x8003D000, LENGTH = 0x7708
  state (rw) : ORIGIN = 0x8B560, LENGTH = 1024
}
SECTIONS {
  .text : { *(.text .text.*) *(.rodata .rodata.*) . = ALIGN(8); } > code
  .data : { *(.data .data.* .sdata .sdata.*) } > state
  .bss (NOLOAD) : { *(.bss .bss.* .sbss .sbss.* COMMON) } > state
  /DISCARD/ : { *(.comment .eh_frame .riscv.attributes) }
}
ASSERT(SIZEOF(.data) == 0, "No extra startup copies")
ASSERT(SIZEOF(.bss) <= 1024, "NS LED state overflow")
stock_save3 = 0x80024c0e;
stock_dispatch_continue = 0x8002e77a;
stock_info = 0x8002da42;
stock_reply = 0x8002e4d8;
stock_init = 0x80033b3a;
stock_task = 0x8002b9c0;
stock_sleep_check = 0x8002b8de;
stock_erase = 0x80033a18;
stock_program = 0x80033a42;
stock_send = 0x80033b6a;
stock_encode = 0x8002b456;
stock_effect = 0x8002b258;

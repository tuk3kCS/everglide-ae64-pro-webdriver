OUTPUT_ARCH(riscv)
ENTRY(ns_init)
MEMORY {
  code (rx) : ORIGIN = 0x8003EF88, LENGTH = 0x5820
  state (rw) : ORIGIN = 0x8B080, LENGTH = 5116
}
SECTIONS {
  .text : { *(.text .text.*) *(.rodata .rodata.*) . = ALIGN(8); } > code
  .data : { *(.data .data.* .sdata .sdata.*) } > state
  .bss (NOLOAD) : { *(.bss .bss.* .sbss .sbss.* COMMON) } > state
  /DISCARD/ : { *(.comment .eh_frame .riscv.attributes) }
}
ASSERT(SIZEOF(.data) == 0, "No extra startup copies")
ASSERT(SIZEOF(.bss) <= 5116, "NS LED state overflow")
stock_save3 = 0x80024c0e;
stock_dispatch_continue = 0x800304c2;
stock_info = 0x8002f2b8;
stock_reply = 0x800301e8;
stock_init = 0x80035a22;
stock_task = 0x8002cd84;
stock_sleep_check = 0x8002cc9e;
stock_erase = 0x80035900;
stock_program = 0x8003592a;
stock_send = 0x80035a52;
stock_encode = 0x8002c7a0;
stock_effect = 0x8002c3e8;

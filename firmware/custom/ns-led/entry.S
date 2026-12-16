.option norelax
.section .text.stock_dispatch,"ax",@progbits
.globl stock_dispatch
.type stock_dispatch,@function
stock_dispatch:
    jal t0, stock_save3
    j stock_dispatch_continue
.size stock_dispatch, .-stock_dispatch

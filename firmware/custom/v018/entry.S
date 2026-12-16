.option norelax
.section .text.stock_dispatch,"ax",@progbits
.globl stock_dispatch
.type stock_dispatch,@function
stock_dispatch:
    jal t0, stock_save3
    j stock_dispatch_continue
.size stock_dispatch, .-stock_dispatch

/* XS117 reports protocol 1.3.0.0 despite shipping the triple SOCD dispatcher.
   Keep the aligned store and original return address. Product version is separate. */
.globl protocol_131
.type protocol_131,@function
protocol_131:
    li a4,1
    sh a4,4(a5)
    ret
.size protocol_131, .-protocol_131

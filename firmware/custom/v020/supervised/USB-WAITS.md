# XS117 v0.20 USB waits

The [wait shims](usb_waits.S) and [site table](usb_waits.py) retain the v0.19.5 native wait contracts. The [linked replay](usb-wait-results.json) exercises ten patched sites, including controller reset, prime, flush and setup. The 480,000-tick timeout is paired with an independent 1,048,576-iteration cap. Early startup has separate restrictions on timer and RAM access.

[Verification](verify_waits.py) models the timer, controller and DMA. Actual hardware completion latency and bus recovery remain unmeasured. See the [application ledger](../PATCHES.md) for displaced instructions and continuation addresses.

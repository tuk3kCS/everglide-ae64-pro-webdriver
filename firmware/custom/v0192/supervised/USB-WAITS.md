# USB wait audit for Endgame v0.19.2

Application SHA-256 `12f3b1451b128aa7a4503d63a03ff9c036c0948b7cd97175c874c9d06d1b3151`

The candidate retains the v0.19.1 [bounded waits](usb_waits.S) at [ten patch sites](usb_waits.py). The [linked replay](usb-wait-results.json) checks the final application and ELF. The early clock gate uses a finite poll count before timer and normal RAM availability. Timed guards use a deadline of 480,000 machine-timer counts, nominally 20 ms, and an independent limit of 1,048,576 samples. These are engineering limits. No upper bound on silicon completion latency has been measured.

An overdue controller can still own descriptors. A terminal guard stops execution without returning success to the caller. The keyboard can become unresponsive. A stopped application cannot provide live diagnostics or honor an application-level recovery request. The early gate leaves evidence in t5 and subsequent gates use volatile fault storage at 0x8c244 in this ELF. A power cycle loses this evidence. Critical waits hold interrupts masked and restore the previous interrupt state on success. A stalled MMIO access itself remains outside the guard.

The modeled tests cover immediate, slow, deadline-adjacent, stuck and stopped-clock behavior, 144 timer cases, six early clock cases, 64 endpoint directions and 16 stale completions. Both transports cover reset, suspend, resume, controller recovery and reconfiguration. Real descriptor retirement, IRQ latency, DMA coherency and independent recovery require hardware qualification. See [recovery evidence](../recovery-verification.json) and the [physical checklist](../README.md#physical-qualification-order).

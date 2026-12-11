# v0.13.b stack and hardware measurement

The linked stack audit reports a fixed-edge custom stack sum and a second sum that includes identified indirect callbacks. The latter recognizes production AGP and FNR handlers, the profile-trailer flash wrapper, and XUSB IN submission. Each recorded edge needs a matching linked call offset and register plus a production callback registration in the board source. The build checks for missing expected sites. Review the bindings again when changing firmware registration or using a different compiler. See the [stack auditor](../../../firmware/custom/ae64-xinput/source/audit_stack.py) and [board implementation](../../../firmware/custom/ae64-xinput/source/board/board_port.c).

Re-auditing the v0.13.a ELF gives a 2,016-byte fixed-edge peak and a 2,416-byte callback-expanded peak. The larger path starts in vendor dispatch and passes through the AGP profile installer to stored profile validation. The candidate build manifest contains the corresponding v0.13.b values and any transfers the linked audit leaves unresolved. Frame sums include full frames at tail transfers and exclude computed control flow, native calls, and interrupt nesting. The native observations below add fixed caller bytes where the patched function stays inside a verified stock call chain.

## Pinned native stack evidence

The stock observations use factory v0.1.0.0 with SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. Addresses are logical instruction addresses. The shared save stub at `0x80024C0E` subtracts 16 bytes and saves `s2`, `s1`, `s0`, and `ra` before returning through `t0`.

| Custom entry | Proven outer stock allocation | Nested stock call sites leading to entry |
| --- | ---: | --- |
| Scan | 32 B | `0x8002E8AC`, `0x80027E08` |
| Scheduler | 32 B | `0x8002E8AC`, `0x80027E60` |
| Vendor dispatch | 48 B | `0x8002E8B0`, `0x8002CACA`, `0x8002E81A` |
| USB initialization | 32 B | `0x8002FAE4`, `0x8002FA70` |

The vendor path replaces the original register-save instruction at `0x8002E776`. The stock fallback trampoline runs that save separately. The v0.13.a vendor chain sum including the three proven outer native frames is 2,464 bytes. Other native ancestors and potential interrupt frames remain outside this measurement.

The stock Hall scan and key processing entries each allocate 128 fixed bytes, once through the large shared register saver and once in their own bodies. The shared saver at `0x80024BDE` also executes `sub sp, sp, t1` at `0x80024C08`; the fixed observations exclude this runtime operand. Native USB initialization and the original USB event callback each use the 16-byte save stub. The latter callback address is loaded at `0x8002FA64–0x8002FA68` and passed onward from `0x8002FA70`. USB read/write entries have a 16-byte branch-specific allocation, and the flash program function has 32 fixed bytes live before downstream calls. These callee observations represent separate points in the control flow. Use the active path when combining native and custom frames.

The known 12,284-byte native heap range is a reservation. Heap allocation high-water, auxiliary stack context bounds, processor context-save depth and nesting, USB DMA visibility, and maximum IRQ-disabled duration still need direct evidence. The startup stack pointer and highest static data address alone cannot establish a stack budget. See [hardware and toolchain](../hardware/HARDWARE_AND_TOOLCHAIN.md) and the [existing memory map](V013_RELIABILITY.md).

## Hardware measurement plan

Use a lab unit with a verified recovery path. First identify its MCU marking, PCB revision, and supported debug pins. Confirm which debugger features the exact silicon exposes and use passive external USB capture where it can answer the question. Keep recorded firmware hashes and workloads beside the traces.

| Measurement | Observable and workload |
| --- | --- |
| Stack and interrupts | With supported instruction trace, record the stack pointer or reconstruct its changes at stack switch points and native/custom entry and return points. Capture the active task, IRQ entry and exit, and maximum nesting. Exercise cold enumeration, sustained Hall scan with multi-key and Fn use, AGP/FNR profile operations, repeated USB resets and suspend/resume, and the missed-completion path. Include vendor-save and USB work occurring near one another. |
| Heap | Establish the native allocator and bounds before sampling. Capture allocation and free activity or read validated allocator watermarks. Record peak used bytes and minimum remaining bytes during startup, profile operations, and repeated USB persona changes. |
| IRQ occupancy | Correlate interrupt entry and exit with trace timestamps. When the core trace exposes status changes, record the longest interrupt-disabled interval and identify its path. Keep halted breakpoint captures separate from latency results. Compare against an external USB trace for stalls. |
| USB DMA | Correlate linked IN/OUT packet addresses and lengths with endpoint descriptor, prime, completion, and flush traces. Determine the actual DMA-visible address mapping, cache or PMA attributes, and alignment rules from verified silicon data. Include late completions after reset, disconnect, or watchdog recovery and check whether buffer ownership returns before reuse. External USB captures validate packet behavior and timing. |

If trace is unavailable, use debugger-supported hardware breakpoints for individual stack snapshots only if the probe and attach behavior are verified. A stack snapshot gives the depth at that point and may miss a deeper path. Leave canary writes and diagnostic buffers out of unknown stock RAM. Any dedicated instrumentation can be a separate lab build after establishing memory ownership, with its overhead reported alongside the data.

## Trace points for this candidate

Load the linked ELF as symbols only on a supported lab debugger or use these addresses in a non-halting trace filter. Confirm the exact image hash before recording. Prefer passive trace with no writes to RAM, interrupt masks or USB registers. If the probe or silicon cannot collect a signal in this mode, leave that measurement unverified.

| Signal | Address or trigger |
| --- | --- |
| Hall scan and publication | `board_scan_hook` at `0x8003D894`, `board_scan_evaluate` at `0x8004248E`; stock travel stores at `0x800273EE` and `0x8002769C`. |
| Scheduler and vendor save | `board_schedule_hook` at `0x8003DA40` and `board_dispatch_hook` at `0x8003E108`. Capture `sp` and the interrupt state register across the paths under load. |
| USB submission and callbacks | Native write/read at `0x800302E4` and `0x8003033E` and custom completions at `0x80042196` and `0x80042268`. Record endpoint, pointer and length at native submission. |
| Endpoint fences | Trigger on observed USB controller base plus `0x1B0`, `0x1B4`, `0x1B8`, and `0x1BC` for PRIME, FLUSH, endpoint status and completion. EP5 IN is bit 21. EP5 OUT is bit 5. |
| DMA buffer layout | The ELF places board state at `0x0008A980`. Zig RV32 record layout puts the 20-byte IN packet at `0x0008AD22` and the 64-byte-aligned OUT allocation at `0x0008B040`. OUT submits 32 bytes. Validate the actual controller-visible pointers in the trace, along with the memory attributes and data observed by the USB analyzer. |

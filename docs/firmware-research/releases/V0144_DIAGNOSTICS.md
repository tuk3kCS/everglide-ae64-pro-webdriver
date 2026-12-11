# AE64 Pro v0.14.4-Tung-beo

v0.14.4 is an offline diagnostic candidate based on v0.14.3. DeviceInfo reports `0.14.4.0`. The Web Driver continues to support factory firmware and the existing approved custom images. The candidate stays outside the release list. On a loopback address, the Web Driver offers that exact SHA-256 under **Development builds** for a manual hardware test. Review and explicit confirmation are required. Factory boot recovery, existing profile formats, and baseline USB recovery stay in use. The physical transactional storage backend remains disabled.

[Candidate image](../../../firmware/custom/ae64-xinput/v0.14.4/AE64-Pro-v0.14.4-Tung-beo-diagnostics.candidate) · [Build manifest](../../../firmware/custom/ae64-xinput/v0.14.4/build-manifest.json) · [Standard verification](../../../firmware/custom/ae64-xinput/v0.14.4/verification.json) · [ASan verification](../../../firmware/custom/ae64-xinput/v0.14.4/verification-address.json) · [UBSan verification](../../../firmware/custom/ae64-xinput/v0.14.4/verification-undefined.json)

## Keyboard delivery

The stock composer builds a report from logical key ownership. The scheduler queues it, the endpoint consumer pops it, and the native write API requests a USB transfer. That API returns acceptance before hardware completion and discards the descriptor builder's result. The completion callback supplies an endpoint and a byte count. The stock timeout can reopen the endpoint without fencing off late events, so a successful completion cannot retire a particular queued report. v0.14.4 records these observations independently. [Native USB trace](V0144_NATIVE_USB.md)

A rejected native boot or NKRO write rearms the three priority refresh attempts. The 50 ms priority policy also applies while controller keyboard filtering or release-to-rearm is active. The 250 ms periodic policy continues when the priority budget is exhausted, including with the controller disabled. A refresh defers while an ordinary keyboard report is pending, the working ledger is dirty, the selected ring is occupied, the endpoint is busy, or a USB suspend or persona change is underway. The fallback uses the stock composer to rebuild the current logical state, so a later corrective report preserves unrelated held keys and modifiers. It invalidates the composer's previous protocol byte to avoid its equal-state shortcut, which can leave cleared scratch. The ordinary scheduler still applies native filtering and queues the report. A protocol or lifecycle change during composition causes it to discard the synthetic result and leave recomposition to the native task. The fallback never writes transmit scratch, acknowledges a hardware completion, or initiates a USB disconnect.

The two native write callsites at `0x8002FB36` and `0x8002FB5C` call `board_keyboard_write()`. The EP1 and EP2 completion pointers at `0x8003CC04` and `0x8003CC0C` call `board_keyboard_complete()`, which forwards the original callback arguments. A completion increments a diagnostic count only for the expected endpoint and full keyboard report length. The original EP3 callback and the transfer descriptor paths remain in place. [Board port](../../../firmware/custom/ae64-xinput/source/board/board_port.c) · [Image patch policy](../../../firmware/custom/ae64-xinput/source/flash-safety-policy.json)

## Delegated SOCD continuity

Delegated SOCD keyboard sources now share the existing press-time action cache. They retain their original packed action and physical owner through Fn transitions. A logical release can take the generic dispatch path while Fn is active and release the cached action. The release also clears the SOCD record's native latch bit and sets the scan-event flag. Partner decisions remain delegated to the selected factory strategy. Byte-changing setting edits, suppression, profile changes, and genuine reset paths terminate affected lifetimes through their existing cleanup and release-to-rearm paths. This change preserves keyboard actions owned by delegated SOCD across Fn. Other advanced actions and mouse, media, and system controls retain the v0.14.3 behavior. [Layer and SOCD regression fixture](../../../firmware/custom/ae64-xinput/source/board/test_layer_continuity.c)

## Read-only runtime diagnostics

The **Diagnostics → Read runtime diagnostics** button reads one versioned volatile AGP1 snapshot when requested. Both Web Driver editions display sampled boot and NKRO ring depth and peak, native write accepts and rejects, full-length completion events, refresh and deferral totals, native scan and scheduler timing, minimum sampled task SP, and allocator peak accounted bytes and minimum unaccounted capacity. Unsupported firmware is handled without a write. The stock Web Driver path sends no AGP1 diagnostics requests. [Wire layout, memory ownership, and timer evidence](V0144_RUNTIME_EVIDENCE.md) · [Web Driver display](../../../js/app/runtime-diagnostics.js)

Stack high-water, native allocation failures, drops, report-specific acknowledgement, USB transfer errors and durations, and maximum interrupt-disabled duration remain unavailable. Queue peaks are sampled, and allocator headroom includes fragmented space. Scan and scheduler values use the factory 1 ms ISR timebase. The minimum SP is sampled at two task hooks and cannot establish the deepest frame or interrupt stack use. The firmware neither watermarks RAM nor persists telemetry.

## Build and verification

| Measurement | v0.14.3 | v0.14.4 | Change |
| --- | ---: | ---: | ---: |
| Firmware container | 152,240 B | 153,952 B | +1,712 B |
| Linked `.text` | 32,944 B | 34,632 B | +1,688 B |
| Linked `.rodata` | 507 B | 531 B | +24 B |
| Linked `.bss` | 3,376 B | 3,440 B | +64 B |
| Linked `.data` | 0 B | 0 B | 0 B |
| Used of 4,096 B reserved RAM | 3,408 B | 3,472 B | +64 B |
| Remaining reserved RAM | 688 B | 624 B | −64 B |
| Largest decoded custom frame | 688 B | 688 B | 0 B |
| Fixed-edge custom stack estimate | 2,000 B | 2,000 B | 0 B |
| Callback-expanded custom stack estimate | 2,176 B | 2,176 B | 0 B |
| Stack estimate with verified outer native frames | 2,224 B | 2,224 B | 0 B |

**Static evidence.** The extra instrumentation samples SP in two existing task hooks, reads two ring controls per initialized scheduler pass, adds timer probes around the stock calls, and increments one counter for each matching completion. The linked write wrapper adds a 16-byte frame. The completion wrapper has no added stack frame. A periodic refresh runs the existing native composer with interrupts enabled. Its statically traced composer and comparator frames total 560 bytes, beneath the 64-byte scheduler-hook frame. The linked peak remains on the existing Fn settings persistence path. These estimates omit unresolved native calls and interrupt nesting. Physical instrumentation cost remains unmeasured.

**Offline regression evidence.** All 20 named firmware suite and integration results passed in the standard, UBSan and ASan runs. The release suite passed 178,365 checks, including two lost periodic release paths, still-held modifiers, protocol change during compose, and full-length completion classification. The Fn and SOCD suite passed 415,284 assertions covering boot and NKRO, Fn1–3, logical Rapid Trigger, all native strategies, edits, resets, and the original held-W sequence. Both browser/C protocol integrations passed. The Web Driver passed all 28 Pages workflow commands, including 42,238 flasher checks and factory compatibility tests.

**Archived build evidence.** Zig 0.17.0 reproduced the candidate and linked ELF byte-for-byte on a second build. All 59 recorded source hashes match. The image audit independently decoded the new call and callback targets, checked native-code and flash-helper preservation, verified the container CRC, reassembled 2,750 wire packets, and confirmed the storage transaction engine is absent from the linked target. The archived Web Driver verification rejects this image in both update flows when run outside localhost. The localhost test flow checks the same exact bytes again before starting an update.

SHA-256 `42b826e92624d95a3b9a511296d6888bf09e9ae035cacf74de220e46ff765550`. Payload CRC-32 `AD3E0960`.

## Hardware status

No physical keyboard was flashed or measured. The exact image programs 602 blocks in the offline updater model. Its padded program range is `[0x80020000, 0x80045A00)`, in 38 modeled erase sectors through `0x80046000`. The model selects the new image and restores a separate stock backup after active-header damage. The candidate is 4,536 bytes larger than the largest captured installed image. Actual updater acceptance, erase footprint, backup independence, physical USB/DMA behavior and rollback remain open. [Updater model results](V0144_RUNTIME_EVIDENCE.md#physical-update-boundary)

Before release approval, use an independently recoverable keyboard with verified recovery entry and stock backup. Measure the actual updater erase and program ranges and verify stock restoration. Capture host boot and NKRO reports for hold W, press Fn, tap F1, release Fn, then release W. Require zero premature W releases and a final key-up in both USB personas. Compare telemetry with a USB trace in the presence of retries, reconnects and suspend. Runtime stack, heap and scan timing need hardware measurements before they can be treated as physical limits.

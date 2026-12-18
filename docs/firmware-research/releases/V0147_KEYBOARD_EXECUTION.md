# AE64 Pro v0.14.7-Tung-beo native keyboard execution

v0.14.7 starts from v0.14.6-Tung-beo at `d4667bbdde40241e9cdee3f6d4262f67e77db986`. Zig 0.17.0 reproduced the baseline candidate with SHA-256 `e863b6df190063dff631f8f302eb7398dd86df19ec16b871adb913fe4fa96897`. The baseline rebuild and its ELF were retained for differential testing. The selected v0.14.7 candidate uses the same pinned factory binary, RV32IMAC target, native timer and input semantics. [Baseline candidate and ELF](../../../firmware/custom/ae64-xinput/v0.14.6) · [v0.14.7 candidate (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/custom/ae64-xinput/v0.14.7/AE64-Pro-v0.14.7-Tung-beo-native-keyboard.candidate) · [Linked ELF](../../../firmware/custom/ae64-xinput/v0.14.7/ae64-xinput-experimental.elf)

## What changed

| Change | Evidence |
| --- | --- |
| The primary scanner uses the record pointer in `s11` for its enable check. | The 12-byte patch at payload `0x5FD0` retains the original enabled and disabled branch destinations and reads the same aligned 32-bit record word. Both paths overwrite the dead scratch register. The loop keeps its six rows, 21 slots per row, live enable and selector checks, calibration, Rapid Trigger, events, first-change early return and aggregate write. |
| Keyboard policy reads reuse the installed controller mask and current rearm bits. | Factory initialization, scan and key processing, scheduler persona application, profile-load hooks, and queued vendor edits own the mask. The USB lifecycle and completion callbacks update report recovery state and reconciliation requests. They have no path to a policy mask writer in the audited call graph. Mutations that compact the ledger or couple a release to its reconciliation request retain IRQ exclusion. |
| Ordinary actions resolve against the current physical owner with a frameless common path. | A key that owns a press returns the cached action even while a different layer is active. The native event byte is read only when the individual owner requires it. Untracked releases avoid an address-table read. A tracked release still requires an exact record-address match. The cold resolver preserves suppression, Fn, native special actions and delegated SOCD. |
| Fn reconciliation changes only incorrect native bytes. | Each held owner is checked against the native logical latch. The four Fn held bytes use two aligned halfwords in normal RAM. The active layer and flag are written only when their value changes. The Fn0 reset, native priority, flags outside Fn and the adjacent aggregate word are preserved. The no-Fn check occurs before entering the reconciliation frame. |
| SOCD live edits visit only active delegated owners. | The accepted settings writer still cancels an affected owner before replacing its action or partner. Reciprocal Last Override validation reuses the exact physical key identity. The logical latch, press-time pair, ownership and strategy checks are preserved. |
| The action trampoline saves the registers that can be live at the native continuation. | The original displaced load still supplies the action. The continuation audit proves that `t0`, `t1`, `a0`, `a2` and `a5` can be omitted from the save set. The frame remains 16-byte aligned. Other C helper paths use single-instruction direct JALs, and existing fast bypasses retain their behavior. |

The existing physical lookup still resolves every in-grid byte and rejects holes as controller owners. Its linked lowering uses integer multiply and table loads for bit scans on RV32IMAC. The bounded ownership trace verified all 9,072 grid bytes and six boundary addresses. The cold Fn release cleanup continues walking every native slot because timed and special-action state lacks a complete physical-only writer proof. [Physical ownership and native writers](V0147_NATIVE_OWNERSHIP.md) · [Register liveness and trampoline checks](V0147_TRAMPOLINES.md) · [Factory scanner control flow and exact patch bytes](V0147_NATIVE_SCANNER.md)

The stock alternate scanner remains intact. A `--stock-scanner` build restores the exact original primary scanner bytes while keeping the other v0.14.7 changes. The image auditor independently verifies either exact variant and rejects a mismatched manifest or altered branch. The comparison build has its own SHA and is outside the local hardware-test allowlist. Sparse traversal and cached calibration arithmetic remain research items because the bounded writer audit and synthetic fixtures do not establish their full lifetime and rounding behavior. Preserving the original 126-slot order also keeps the semantics of enabled holes, invalid selectors and the first changed event.

## Linked performance

The native scanner runs execute the original and modified RV32 instructions with identical synthetic filtered inputs, settings, ticks and record histories. Every paired record order, first event exit, data write, return register, modeled RAM state and boot/NKRO result matched. The removed stack read is the sole data-access difference. The differential covered 468 comparisons, including 192 randomized histories, calibration, invalid selectors, inactive records, bottom-of-grid events and the unchanged alternate scanner. Counts are instructions and depend on the fixture, including whether a pass returns early. [Machine-code measurements](../../../firmware/custom/ae64-xinput/v0.14.7/native-scanner-rv32.json)

| Scanner fixture | v0.14.6 median instructions | v0.14.7 median instructions |
| --- | ---: | ---: |
| Idle, full primary pass | 12,244 | 11,678 |
| W and Shift, boot and NKRO replay | 8,957 | 8,574 |
| Rapid Trigger, alternating A/D | 7,154 | 6,851 |
| Alternate scanner | 2,776 | 2,776 |

A standard full pass saves 566 instructions, or 4.62% of the modeled idle work. The instruction reductions depend on candidate positions visited. The scanner still executes the native filter, software math, calibration and actuation code. A complete processed visit does not establish a fresh acquisition from both ADC banks.

Keyboard costs below use Gamepad mode off in both Xbox-interface-enabled and keyboard-only USB personas. The isolated custom fixtures stub the native calls and check action results, forwarded arguments and state. The native processor replay runs 88 linked stock and custom key processor passes on seeded logical event histories, including SOCD strategies 0–3. It compares native RAM and expected keyboard ownership. [Per-stage custom fixtures](../../../firmware/custom/ae64-xinput/v0.14.7/keyboard-paths-rv32.json) · [Native processor replay](../../../firmware/custom/ae64-xinput/v0.14.7/native-key-replay.json) · [Trampoline-only replay](../../../firmware/custom/ae64-xinput/v0.14.7/trampoline-isolated-replay.json)

| Keyboard path | v0.14.6 instructions | v0.14.7 instructions |
| --- | ---: | ---: |
| Custom idle scan hook, Xbox interface enabled | 83 | 71 |
| Custom action resolution while W and Shift are held | 93 | 50 |
| Held W action during Fn resolution | 82 | 38 |
| Native action trampoline, wrapper alone | 40 | 29 |
| Custom Fn bookkeeping with two steady owners | 214 | 182 |
| Delegated SOCD settings edit with two active owners | 1,107 | 255 |
| Full native key processor, W and Shift down | 7,670 | 7,518 |
| Full native key processor, 24-key down | 21,127 | 19,100 |
| Full native key processor, 24-key release | 21,247 | 19,825 |
| Full native key processor, transparent F1 during W and Fn1 | 7,132 | 6,962 |

The 24-key down pass executes 9.59% fewer instructions. The longest modeled masked segment for ordinary W and Shift input dropped from 15 instructions to zero. The native release and cleanup paths that genuinely share ledger and report state still use their locks. In steady Fn reconciliation, six redundant stores became zero. The action trampoline uses 11 stores and 11 reloads, down from 16 each. The ordinary native processor's idle pass still calls the short context trampoline 126 times. Detailed per-case, p95, p99 and maximum scanner counts are archived. Modes with animated RGB, actual USB host traffic, native peripheral interrupts and bus contention require a physical timing comparison.

## Timing and hardware boundaries

The pinned scheduler at `0x8002E8B8–0x8002E8D0` reads the HPM machine timer at `0xE6000000` and writes a compare value 720 counts ahead. The register contract defines the 64-bit counter and compare. The 720-count delta alone supplies no frequency calibration. An opt-in profiling build can use high-low-high reads to avoid a torn value on RV32, subtract unsigned ticks across wraps, measure bracket overhead with an empty sample, and collect paired samples with normal IRQs enabled. An optional separate measurement can bracket selected IRQ exclusions and correlate report edges via external capture. Verify the effective timer frequency against a hardware reference after clock setup and across USB suspend. Keep physical clock measurements and executed instruction distributions distinct. [HPM5300 machine timer register contract](https://hpm-sdk.readthedocs.io/en/v1.13.0/api_doc/HPM5300_2ip_2hpm__mchtmr__regs_8h_source.html)

Both Web Driver editions use the explicit compatible-build set for native scan rate and watchdog commands. The active scan-rate view still uses 2,000 ms requests. Other diagnostics remain manual, and factory firmware performs no automatic custom request. Native USB descriptors, polling, scheduler order, XInput queues and fences, keyboard reconciliation cadence of 50/250 ms, and USB watchdog behavior follow the previous build. Physical transactional storage is disabled.

## Resource and verification results

| Metric | v0.14.6 | v0.14.7 |
| --- | ---: | ---: |
| Firmware container | 156,776 B | 156,528 B |
| Linked executable text | 37,116 B | 36,872 B |
| Read-only data | 872 B | 872 B |
| Used / reserved static RAM | 3,472 / 4,096 B | 3,472 / 4,096 B |
| Static RAM headroom | 624 B | 624 B |
| Native heap region | 12,284 B | 12,284 B |
| Largest direct custom stack frame | 656 B | 656 B |
| Ordinary action helper frame | 32 B | 0 B |
| Action trampoline frame | 64 B | 48 B |
| Known direct custom stack chain | 2,000 B | 2,000 B |
| Callback-expanded custom stack chain | 2,176 B | 2,176 B |
| Partial estimate including traced native frames | 2,224 B | 2,224 B |

The cold action resolver has a separate 16-byte frame. The deeper profile/storage call paths remain the governing stack estimates. These estimates exclude untraced native calls and asynchronous interrupt nesting.

- The pinned build manifest verifies 61 normalized source hashes. A separate source tree reproduced the candidate. ELF debug and symbol encoding can depend on the checkout path. [Build manifest](../../../firmware/custom/ae64-xinput/v0.14.7/build-manifest.json)
- Standard WASI, WASI UBSan and native Windows ASan passed the full firmware verifier, both browser/C protocol integrations, the image audit, 20 malformed-image rejections, six stack-audit tests and 224 linked trampoline cases. The keyboard suites include 413,534 Fn continuity, 184,122 release/reconciliation and 469,256 native-input assertions. The original W/Fn1/F1 sequence produced zero premature W release reports in the offline models. All 29 Pages regression commands passed. [WASI](../../../firmware/custom/ae64-xinput/v0.14.7/verification.json) · [UBSan](../../../firmware/custom/ae64-xinput/v0.14.7/verification-undefined.json) · [ASan](../../../firmware/custom/ae64-xinput/v0.14.7/verification-address.json) · [Trampoline evidence](../../../firmware/custom/ae64-xinput/v0.14.7/input-trampoline-verification.json)
- The 156,528-byte image fits the 256 KiB active application bank. The offline updater round-trip uses 2,796 HID packets. Programming spans 612 modeled 256-byte blocks through `0x800463FF` and covers at least 39 sectors by decoded geometry. Actual erase coverage and candidate acceptance remain unmeasured. [Stock-scanner comparison audit](../../../firmware/custom/ae64-xinput/v0.14.7/stock-scanner-audit.json)

The candidate SHA-256 is `72f8d6310c7a720faec6b1905b002f68d96e4ad794ce8a65d594071e8c3c691d`. Payload CRC-32 is `D3C1F187`. The archived linked ELF SHA-256 is `0e3b0facb30bc17a31b32bec56033bb4ae6e75700d513fd241d966c7ec86c92a`.

## Remaining physical verification

- Record updater write and erase commands, cold boot, rollback from the independent recovery path, and both Windows USB personas before extending release approval.
- Check boot and NKRO HID reports for actual W/Fn1/F1 continuity in both release orders, sustained W+Shift, Fn2/3 and multiple Fn sources, dense rollover, macros, timed actions and all SOCD strategies.
- Measure idle, animated/static RGB, Rapid Trigger, profile/calibration and Web Driver connected/disconnected fixtures. Capture validated high-resolution timer ticks, median, p95, p99, maximum and IRQ-disabled duration. Include suspend and resume. A separate acquisition-generation measurement would be needed to report full matrix cadence.

The public Web Driver lists these exact bytes as v0.14.7-Tung-beo under **Firmware → Custom firmware**. This replaced v0.14.2 in the public catalog. The tests above were offline, and no keyboard was flashed during development. [Public release image (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/AE64-Pro-v0.14.7-Tung-beo.bin)

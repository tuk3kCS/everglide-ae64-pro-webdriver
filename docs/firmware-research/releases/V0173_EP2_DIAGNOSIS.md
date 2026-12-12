# v0.17.3 physical EP2 completion diagnosis

This report describes a retired build. [Current v0.17.4 Endgame release](V0174_ENDGAME.md)

The measured v0.17.2.56 baseline recorded 299 EP2 submission attempts, 292 controller acceptances, zero successful completions, 299 stale completions, and 298 timeouts. The physical keyboard also booted through Esc + Space using the native USB route. The v0.17.3 candidates instrument the managed route while preserving its existing ownership, generation, queue-commit, and timeout policy. [Physical baseline report](V017_EP2_COMPLETION_PROBLEM.txt)

## Candidates

- **0.17.3.56** captures the existing custom descriptor publisher.
- **0.17.3.57** stages the same payload in the same linked bounce buffer and calls the factory builder for EP2 IN. Both diagnostic builds use the same queue ownership, poll rate sources, packet content and completion criteria.
- **0.17.3.52** keeps travel math, input concurrency and the fixed Esc + Space detector with the factory USB transport throughout. It retains configuration uploads and can be installed from Recovery without the managed upgrade prerequisite.

| DeviceInfo | Container bytes | SHA-256 | Static state headroom |
| --- | ---: | --- | ---: |
| 0.17.3.56 | 169,848 | `b36653f5170fc0847f070b6095142f68a0bc5130dcf921e199469c420cd0c0b0` | 284 B |
| 0.17.3.57 | 170,112 | `e925b69f7ce89a2b0c2eb0458c0e35968161f118e4de4afb5ac08c7f05fef1fe` | 284 B |
| 0.17.3.52 | 163,560 | `bb68cc7fdd18bc514abd902f034ce1b50c2f1c2718fc918a50b14699fad3ea35` | 504 B |

[Candidates, linked ELF files, and verification records](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/tree/8de6aeb3138debbd5faa6cad3176f13e21f6a077/firmware/custom/ae64-xinput/v0.17-endgame/ep2-diagnosis)

The published ELF files use generic paths in their debug sections. Each build manifest records the original ELF hash and the archive hash. The linked executable sections and candidate binaries retain their verified bytes.

Both diagnostic builds select managed USB only when both recovery keys match measured released bands. A full chord, a single held key, partial travel, invalid calibration or acquisition timeout routes to native USB. Chord confirmation and indeterminate fallback remain distinct in the Web Driver. The reported path is fixed before USB initialization for that power cycle. The fixed Hall reference bands originated on the tested keyboard.

## What the capture records

AGP1 command `0x3E` accepts one read-only page selector. Page zero returns the schema, publisher, capture state, stage mask and eleven completion-predicate bits. Each captured stage occupies two pages. A frozen failure survives application-side USB and profile changes until cold boot. An unavailable stage remains absent. One representative case is a completion with no live owner, which can freeze without a timeout or FLUSH.

The capture takes separate ordered samples before PRIME, on the first observed controller STAT acceptance, at COMPLETE before endpoint W1C, on the first scheduler service afterward, and before a timeout or FLUSH. The actual predicate inputs for dTD next, token, first buffer pointer and length are retained at the IRQ stage. The remaining registers are sampled through volatile MMIO and backing RAM reads. An earlier part of the factory ISR can already have acknowledged top-level USBSTS flags before the endpoint completion hook runs.

Each stage contains twenty little-endian words. The first eight are the raw dTD, followed by three dQH words and PRIME, FLUSH, STAT, COMPLETE and USBSTS. The last four preserve the linked expected DMA address, software owner generation, current generation and packed owner fields. The Web Driver exports both the raw and decoded values. There are no trace flash writes or diagnostic transmissions in the interrupt. Existing keyboard counters remain readable.

The pair of diagnostic images replaces the 412-byte custom gamepad and RGB transaction workspace with a 408-byte snapshot. Existing profiles and effects continue to load. AGP1 and FNR1 metadata and profile reads remain available. Their staged writes return unsupported during the trial. With alignment, the diagnostic images reserve 3,812 of the existing 4,096 bytes and leave 284 bytes, above the 256-byte minimum.

## Native builder and hardware contract

The pinned builder at `0x8002FE74` receives the controller context, endpoint address, data pointer and length in a0–a3. For fixed keyboard formats it creates one dTD, writes dQH.next, and calls the factory PRIME writer at `0x80034E26`. Return value 1 indicates that software issued PRIME. STAT and terminal observation still establish acceptance and completion. The diagnostic call-site wrapper captures managed EP2 immediately before PRIME, retains the pending-reset and suspend check, then calls the original writer. The native fallback and other endpoints bypass capture. [Pinned builder replay and ABI audit](V017_USB_DMA_OWNERSHIP.md)

The SDK stores expected byte count in the low halfword of dTD word 7. The next two bytes hold software bookkeeping. A replay of the pinned factory ISR with word 7 set to `0x55AA0011` returned a 17-byte completion length. Both diagnostics still compare the whole word because physical mutation has yet to be established. [HPM SDK dTD layout](https://github.com/hpmicro/hpm_sdk/blob/v1.13.0/components/usb/device/hpm_usb_device.h)

The SDK's page-pointer layout allows an offset in the first buffer pointer. The source and factory replay show how that pointer is initialized. Whether the hardware modifies the backing dTD offset or link bits, updates only the dQH overlay, or raises COMPLETE before backing dTD writeback remains a physical question. The HPM5301 SDK address conversion is an identity mapping and this firmware's bounce buffers are linked inside DLM. The diagnostic records the actual linked address and both publishers retain ordering fences. Physical cache visibility and writeback timing remain unmeasured. [HPM device implementation](https://github.com/hpmicro/hpm_sdk/blob/v1.13.0/components/usb/device/hpm_usb_device.c) · [HPM5301 local-to-system mapping](https://hpm-sdk.readthedocs.io/zh-cn/v1.6.0/_static/api_doc/html/HPM5300_2HPM5301_2hpm__misc_8h_source.html)

## Offline verification and instrumentation cost

Both diagnostic images link EP2's DMA buffer at `0x8B5E0`. In the linked replay, custom and factory initialization published identical final dTD fields for the same 17-byte NKRO report. The factory writes more intermediate bytes before PRIME. The pinned factory replay checks final descriptor and publication behavior on EP0, EP1, EP2, EP3 and EP5 with the managed owner inactive.

The permanent controller corpus passed 4,397 baseline and 4,624 diagnostic assertions. The early ACTIVE completion reproduced recovery without a timeout. The simulated buffer-offset and upper-length mutations reproduced one stale, timeout, flush and recovery per transfer, with zero successful completions. The trace correctly distinguished multiple simultaneous failures, duplicate COMPLETE, queue-commit failure and missing writeback. Native and sanitizer runs passed for the custom candidate. The factory and rollback candidates passed the native suites. The exact linked candidates each matched 788 scanner frames and passed 2,440,574 arithmetic comparisons against controls that omit only the travel math optimization.

| Linked RV32 instruction count | v0.17.2.56 | Custom diagnostic | Factory diagnostic |
| --- | ---: | ---: | ---: |
| Idle service | 316 | 318 | 314 |
| First observed EP2 submission | 953 | 1,239 | 1,585 |
| Longest masked sequence during that submission | 224 | 362 | 646 |
| Healthy completion IRQ | 254 | 483 | 483 |
| Buffer-mismatch completion IRQ | 209 | 452 | 452 |
| First scheduler service after healthy IRQ | 318 | 470 | 466 |

These counts are emulator instructions for matching fixtures, including the native ISR. The added reads can affect the physical race. Neither count nor linked stack size establishes physical latency or interrupt duration. The callback-expanded custom stack estimate is 2,000 bytes for each diagnostic and 2,176 bytes for rollback, under the existing 2,432-byte budget. The separate linked bootloader replay accepted 3,033 and 3,038 reports across 42 erased sectors for the diagnostic pair. Rollback accepted 2,921 reports across 40 sectors. All program ranges remained in the active bank. The bootloader code and physical board were not modified by these checks. [Linked replay with synthetic raw snapshots](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/8de6aeb3138debbd5faa6cad3176f13e21f6a077/firmware/custom/ae64-xinput/v0.17-endgame/ep2-diagnosis/linked-ep2.json)

## Physical trial

The comparison procedure specified the archived v0.17.3 custom and factory publishers, the same USB profile and polling configuration, and the EP2 capture in Diagnostics. [Archived trial procedure](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/8de6aeb3138debbd5faa6cad3176f13e21f6a077/docs/firmware-research/releases/V0173_EP2_DIAGNOSIS.md#physical-trial)

## Physical result for the custom publisher

On December 11, 2026, the connected keyboard reported `0.17.3.56` on a normal boot with Managed USB active. The exported snapshot recorded 437 shared EP2 attempts, 304 controller acceptances, 437 stale completions, 436 timeouts and zero completions counted by the firmware.

The first frozen interrupt shows the EP2 COMPLETE bit set (`0x40000`), with the token changing from `0x00118080` before PRIME to `0x00008000` at completion. The active bit had cleared and the token reported zero bytes remaining. The descriptor's first buffer pointer changed from the submitted `0x0008B5E0` to `0x0008B5F1`, a 17-byte advance that matched the submitted report length. The frozen diagnostic classified only the buffer pointer check as failed. The scheduler still had the same owner and descriptor in the following sample.

This capture reproduces the completion-accounting failure on the custom publisher. Host input delivery and the corresponding factory-publisher capture still require separate verification.

## Reproduction

Use Zig 0.17.0 and the pinned factory v0.1.0.0 image. Common build arguments are `--safe-mode-fixed-pair-only --safe-mode-reference-revision 3` and `--safe-mode-references firmware/custom/ae64-xinput/v0.16.1/esc-space-references.json`. Set `--endgame-features travel-math input-concurrency native-usb safe-mode` and use `--ep2-diagnostic custom` or `--ep2-diagnostic factory`. Set `--endgame-features travel-math input-concurrency safe-mode --native-endgame-rollback` for the native rollback.

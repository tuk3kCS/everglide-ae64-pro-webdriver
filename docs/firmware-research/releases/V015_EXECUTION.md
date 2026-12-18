# AE64 Pro v0.15 native execution and lighting

The development build uses v0.14.7-Tung-beo from `68eb5252607f3fc34efa20a7ab931e95b6a35437`. Zig 0.17.0 reproduced its candidate byte for byte at SHA-256 `72f8d6310c7a720faec6b1905b002f68d96e4ad794ce8a65d594071e8c3c691d`. Baseline and v0.15 use the pinned factory image with SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. The baseline ELF was retained. Rebuild paths can change ELF debug information without changing loadable code or the candidate. [Baseline archive](../../../firmware/custom/ae64-xinput/v0.14.7) · [v0.15 build manifest](../../../firmware/custom/ae64-xinput/v0.15/build-manifest.json)

## Implemented optimizations

- **Keyboard traversal.** The original inline ordinary `0x82` flag test and the timed type load gate their respective context hooks. Active-only trampolines restore the full caller state, replay the exact displaced multiplication or deadline load, and return to the original continuation. The earlier action trampoline keeps its 48-byte frame. Two short pointer-reuse patches use the incremental record pointers already maintained by the native loops. The firmware traverses all 126 slots and preserves inactive flags, nonphysical timed state, native SOCD, macros and the logical release of held actions. [Native keyboard control-flow and register audit](V015_NATIVE_KEYBOARD.md)
- **Fn lighting.** The overlay loads 45 aligned pairs of packed RGB565 values instead of 180 byte reads and converts each pair with shared shifts and masks. Exact 90-LED ARGB output, output writes, brightness, factory scheduling and profile persistence are preserved. The renderer still performs the native call because the composition buffer is overwritten and carries native mode/status effects. Bulk expanded frames and static reuse are deferred pending a durable buffer-ownership and invalidation proof. [Native renderer, memory traffic and invalidation audit](V015_NATIVE_RGB.md)
- **Native calibrated travel.** One nonlinking JAL guards the exact native multiply result. A strictly positive finite binary32 value can skip the unordered, FLT_MAX and zero comparisons. Zero, negative, NaN and infinity still execute the original comparisons. The result and the factory integer divisions, calibration, flooring and Rapid Trigger state machine retain their original arithmetic. The original scanner pointer optimization stays active. `--stock-scanner` restores both scanner sites to their exact factory bytes in an independently audited control build. [Native mathematical reconstruction and bit-exact proof](V015_NATIVE_MATH.md)

Gamepad mode was off during the keyboard comparisons, with both USB personas tested. Gamepad evaluation, report semantics, USB endpoints and recovery, ADC sampling, filter strength, and the keyboard reconciliation intervals of 50 ms and 250 ms follow v0.14.7. The diagnostic request still runs every two seconds under the existing active-page conditions. The two Web Driver editions share the same explicit compatibility check and recognize DeviceInfo `0.15.0.0`.

## Linked benchmarks

| Fixture | v0.14.7 instructions | v0.15 instructions |
| --- | ---: | ---: |
| Idle native key processor | 5,336 | 4,328 |
| W + Shift, native down pass | 7,518 | 6,128 |
| 24-key rollover, native down pass | 19,100 | 17,760 |
| Transparent F1 while W + Fn1 are held | 6,962 | 5,636 |
| Custom RGB565 overlay, one 90-LED frame | 2,203 | 1,402 |
| Positive finite scanner classification, median | 75 | 7 |
| W + Shift scanner fixture, median | 8,574 | 8,506 |
| Rapid Trigger A/D scanner fixture, median | 6,851 | 6,783 |

The idle native key processor drops 126 context jumps and 252 address multiplications from the two patched address sites while visiting the same slots. That is an 18.9% reduction in the linked idle fixture. The 116-pass final replay includes W/Fn/F1 in both release orders, type-3 timers and wraparound, all four native SOCD strategies, a hold macro and a pending nonphysical slot. Its counterpart, built with keyboard changes only, matched the same outcomes and compared the entire modeled working RAM below the stack. Context arguments, stack traffic, native visited positions and interrupt-disabled instruction counts are archived with each trace. [Final keyboard replay](../../../firmware/custom/ae64-xinput/v0.15/native-key-rv32.json) · [Keyboard-only build comparison](../../../firmware/custom/ae64-xinput/v0.15/native-key-rv32-isolated.json)

The math predicate passed 19,968 raw binary32 bit-pattern comparisons, including subnormals and exceptional values. Over 788 scanner frames the replay matched native RAM, returned registers, ordered state writes, event boundaries and modeled boot/NKRO reports. It observes 1,330 positive-finite guard hits, removing three classification calls per hit. Paired W + Shift and Rapid Trigger workloads save 68 instructions per guard hit. Unusual fallback classifications cost four to five extra instructions in the linked model and still use the original native result. The fixture distributions include median, p95, p99 and maximum. [Final math differential](../../../firmware/custom/ae64-xinput/v0.15/native-math-rv32.json) · [Math-only build comparison](../../../firmware/custom/ae64-xinput/v0.15/native-math-rv32-isolated.json)

The RGB overlay uses 75% fewer core RAM reads for the same 180 bytes of stored input, and it executes 36.4% fewer instructions in the isolated overlay. The run covers all 65,536 RGB565 words and both lanes, all four profiles and Fn1–3, repeated rendering and factory overwrite. The native compositor, status paths and output ordering were replayed with modeled LED I/O. The full static-Fn compositor fixture improved from 38,223 to 37,422 instructions. The no-Fn fixture stayed at 31,271. [RGB differential](../../../firmware/custom/ae64-xinput/v0.15/native-rgb-rv32.json) · [RGB-only build comparison](../../../firmware/custom/ae64-xinput/v0.15/native-rgb-rv32-isolated.json)

Twelve supplemental factory effect executions covered static mode 0 and animated modes 1 and 10. The two images produced the same native state and encoded Main and strip bytes at each modeled tick. [Effect replay evidence](../../../firmware/custom/ae64-xinput/v0.15/native-rgb-factory-effects.json) · [Effect replay tool](../tools/bench_native_rgb_effects.py)

## Resource and release evidence

| Metric | v0.14.7 | v0.15 |
| --- | ---: | ---: |
| Container | 156,528 B | 156,784 B |
| Linked executable text | 36,872 B | 37,128 B |
| Read-only data | 872 B | 872 B |
| Used / reserved static RAM | 3,472 / 4,096 B | 3,472 / 4,096 B |
| Static headroom | 624 B | 624 B |
| Native heap region | 12,284 B | 12,284 B |
| Maximum direct custom frame | 656 B | 656 B |
| Direct custom chain | 2,000 B | 2,000 B |
| Callback-expanded custom chain | 2,176 B | 2,176 B |
| Partial estimate with verified native frames | 2,224 B | 2,224 B |

The 156,784-byte candidate is in the active 256 KiB application bank. It covers 613 modeled 256-byte programming blocks through `0x800464FF` and at least 39 4 KiB flash sectors. Actual updater erase behavior and recovery still require physical validation. The candidate SHA-256 is `959f5d70cdb07357a10df2b768f279c25e29171f373042fa5a57fe59b367ae8f`. Its payload CRC-32 is `F3686836`. The linked ELF SHA-256 is `f0cd3863c9ad06b88222802c875a107673daacd1f57d24f37b271c35b140cdca`. [Candidate (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/custom/ae64-xinput/v0.15/AE64-Pro-v0.15-native-lighting.candidate) · [Linked ELF](../../../firmware/custom/ae64-xinput/v0.15/ae64-xinput-experimental.elf) · [Stock-scanner comparison](../../../firmware/custom/ae64-xinput/v0.15/stock-scanner-audit.json)

Standard WASI, WASI UBSan and native Windows ASan used the full firmware verifier, including both browser/C protocol integrations. Verification covers 62 source hashes, 224 archived trampoline cases, 288 current linked variants, 504 pointer boundary cases, 24 malformed-image rejections and six stack-audit fixtures. All 29 Pages regression commands passed for the v0.14.7 public release and the v0.15 branch. The W/Fn1/F1 release models show zero premature W releases. [Standard verification](../../../firmware/custom/ae64-xinput/v0.15/verification.json) · [UBSan](../../../firmware/custom/ae64-xinput/v0.15/verification-undefined.json) · [ASan](../../../firmware/custom/ae64-xinput/v0.15/verification-address.json)

## Hardware validation and local testing

GitHub Pages lists v0.14.7-Tung-beo under **Custom firmware** and v0.15 under **Development downloads**. The **Development builds** selector on localhost contains v0.1.0.0 base performance. Use **Firmware → Choose local firmware** on localhost to open the exact v0.15 candidate for explicitly confirmed testing. Physical transactional storage stays disabled.

The factory scheduler's machine timer at `0xE6000000` is a 64-bit measurement source. An opt-in measurement build can use a high-low-high read, measure its empty bracket cost and calibrate timer frequency against external instrumentation. The available benchmarks give linked instruction counts, simulated memory traffic and interrupt masking. Physical timings remain unmeasured, including median, p95, p99, jitter, LED bus activity and the end-to-end report boundary. The existing invocation counter does not measure complete matrix acquisition frequency. [HPM5300 timer register definition](https://hpm-sdk.readthedocs.io/en/v1.13.0/api_doc/HPM5300_2ip_2hpm__mchtmr__regs_8h_source.html)

A physical comparison should record USB reports for the Apex chord, Rapid Trigger, macro and SOCD cases in both personas. Capture stationary, animated and reactive lighting alongside the same keyboard workload both with and without the Web Driver, and record power-cycle, USB suspend, calibration and profile changes. Independent updater and recovery tests are still outstanding. No hardware was flashed in this work.

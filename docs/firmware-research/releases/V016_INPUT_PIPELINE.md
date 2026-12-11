# AE64 Pro v0.16 input pipeline

v0.16 builds on the successful v0.15.1 hardware installation reported by the owner. Zig 0.17.0 reproduced the v0.15.1 baseline at commit `052eda145360329f374e70d3b219217aa06229ea` and SHA-256 `ce0da1ecf5e32da4e7d0161e8d43f8340e79acdb48019c2f0b9f56152a5dcbb7`. The pinned factory SHA-256 is `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. [Baseline archive](../../../firmware/custom/ae64-xinput/v0.15.1/) · [v0.16 build manifest](../../../firmware/custom/ae64-xinput/v0.16/build-manifest.json)

## Native changes

- **Exceptional ADC lookup.** The nonlinking branch at `0x80026D8A`, payload offset `0x5D8A`, replaces factory bytes `B7 B7 03 80` after the first guard. The leaf validates the three coordinates, uses one byte of a generated 64-byte inverse table, rechecks the exact factory selector, checks the single runtime record's enable bit and computes its row and column. The unchanged native continuation at `0x80026DDE` performs the second guard, filtered/reference comparison, event selection, native owner token calculation, advanced dispatch and follow-up. Invalid coordinates or a mismatched selector enter the original search. There is no lookup RAM or additional stack frame. [Implementation](../../../firmware/custom/ae64-xinput/source/board/adc_lookup.S) · [Linked lookup replay](../../../firmware/custom/ae64-xinput/v0.16/native-adc-lookup.json)
- **Filter execution.** Three equal-length windows run in the original relocated instruction RAM. A linear loop handles the countdown branch. The normal branch reuses incrementing pointers and retains both raw reads across the original native callback. Accumulator arithmetic stays unsigned and bit-exact. The factory ready store, IRQ wrapper, filter publication order and ADC configuration retain their original behavior. [Relocation and filter evidence](V016_ADC_FILTER.md)
- **Acquisition and scheduling.** The new snapshot counts helper invocations, completed filter publications, scanner invocations, completed software traversals and scan calls with an overlapping publication. A manual request can also return coherent raw machine-timer ticks. The GPIO-multiplexer DMA interrupt and the two ADC result rings have different boundaries, so the snapshot leaves fresh full hardware matrices unavailable. Factory ADC clocks, GPIO and ADC trigger phase, task order and completion-relative wait are kept for physical comparison. [Hardware and scheduler audit](V016_ACQUISITION_SCHEDULING.md)
- **Native report consumer.** An offline interleaving reproduced a duplicate dequeue and skipped report when the ADC interrupt interrupted the same consumer in the task. The two entry sites now use a short ownership claim. A contending call leaves pending reports queued for the next visit. The original exceptional action dispatch remains synchronous. The guard preserves MIE at entry to the native report consumer. [Interleaving replay](../../../firmware/custom/ae64-xinput/v0.16/native-adc-interleave.json)
- **Profile Cycle.** The formerly inert keymap entry `0xF204` now advances 1 → 2 → 3 → 4 → 1 through the factory deferred profile loader. A consumed source stays suppressed across reload until the scanner reaches a genuine logical event-11 release. Both Web Driver editions show the action only for DeviceInfo `0.16.0.0`. They reserve the active slot while applying edits and check the slot before keymap writes and saves. Stock and older custom builds retain raw readback and export of the code. [Native lifecycle and driver protocol](V016_PROFILE_CYCLE.md)

## Linked replay measurements

| Workload | v0.15.1 instructions | v0.16 instructions |
| --- | ---: | ---: |
| Enabled exceptional sensor search, median | 855.5 | 40 |
| Enabled exceptional sensor search, maximum | 1,583 | 40 |
| Whole exceptional function with event and modeled services, median | 940 | 124.5 |
| Disabled sensor search | 1,654 | 38 |
| Countdown/filter-only IRQ, isolated filter | 1,575 | 960 |
| Stable normal IRQ, isolated filter | 2,377 | 1,737 |
| Stable normal IRQ, combined build | 2,377 | 1,753 |
| Countdown/filter-only IRQ, combined build | 1,575 | 976 |

The 40-instruction lookup replaces up to 120 stock record visits with one selected record validation. The filter reduces accumulator loads from 192 to 64 per publication. Observation adds 16 instructions per IRQ in the modeled path. The compiled Profile Cycle observer takes a 64-byte task frame on a logical release, and the report-consumer owner takes 16 bytes with short interrupt exclusion around claim and release. Replay instruction counts do not measure MCU time, physical input latency or the frequency of exceptional callbacks.

## Verification and resource footprint

- The linked lookup matched 774 cases, including all 64 identities in both directions, selector mismatch fallback, disabled records and guard boundaries. The relocated filter replay covers all 65,536 raw values in each branch, sequential histories, unsigned wrap, threshold edges, raw DMA changes between reads, counters and wrapper return. [Lookup](../../../firmware/custom/ae64-xinput/v0.16/native-adc-lookup.json) · [Filter and publication](../../../firmware/custom/ae64-xinput/v0.16/native-adc-filter.json)
- Standard WASI, WASI UBSan and native Windows ASan passed 24 C and browser/C suites. The suite includes 19,799 Profile Cycle assertions, the exhaustive 24-bit RGB test and 32 malformed-image cases. The combined linked replay covers both keyboard USB personas, the original W/Fn1/F1 continuity model, all four profile presets, Fn layers, the LED encoder and all 20 effect modes. The exact scanner arithmetic replay retains 788 frames and 19,968 binary32 patterns in the filter-only comparison, with the new scanner observer hooks verified separately. [Verification](../../../firmware/custom/ae64-xinput/v0.16/verification.json) · [Profile replay](../../../firmware/custom/ae64-xinput/v0.16/native-profile-cycle.json) · [Comparison builds](../../../firmware/custom/ae64-xinput/v0.16/comparisons.json)

| Metric | v0.15.1 | v0.16 |
| --- | ---: | ---: |
| Application container | 157,040 B | 159,792 B |
| Linked executable text | 37,320 B | 40,004 B |
| Read-only flash data | 936 B | 1,000 B |
| Used / reserved custom RAM | 3,472 / 4,096 B | 3,549 / 4,096 B |
| Static RAM headroom | 624 B | 547 B |
| Native heap reservation remaining | 12,284 B | 12,284 B |
| Callback-expanded custom stack estimate | 2,176 B | 2,176 B |
| Factory patches | 42 | 54 |
| Calculated 4 KiB sector coverage | 39 | 40 |

The IRQ check accounts for 176 bytes of known wrapper and filter frames, 224 bytes through the native exceptional lookup, and 256 bytes through the known advanced or report-consumer frames. Native descendants, nested interrupts and runtime stack high-water remain outside that estimate. The original task stack budgets stay in force.

The candidate covers 625 modeled 256-byte programming blocks through `0x800470FF` within the 256 KiB active bank. Its CRC-32 is `79619EDF`. SHA-256 is `6f1e2224f4616eb6e314b4ec18950fbf6e7fc37d6095829606268fb1a1f9b1da`. The linked ELF SHA-256 is `f18c6ccdbe6d177a0b3098ceb3db7332c930fb4b4cf07302e5bf985ce209a4ed`. [Candidate](../../../firmware/custom/ae64-xinput/v0.16/AE64-Pro-v0.16-input-pipeline.candidate) · [Linked ELF](../../../firmware/custom/ae64-xinput/v0.16/ae64-xinput-experimental.elf)

## Manual test

Open the localhost Web Driver from the `firmware/v0.16` checkout. In **Firmware → Development downloads**, click **Load v0.16 for review**. The exact candidate is also accepted by **Choose local firmware**. Use **Review and flash firmware** after connecting the target keyboard. The risk acknowledgment and explicit Start remain required.

A physical trial should compare matched configurations with gamepad off, including W/Fn1/F1, Rapid Trigger, rollover, SOCD, calibration, both USB personas, lighting effects and Profile Cycle with held keys. The extra calculated flash sector, independent recovery, ADC bank coherence, acquisition latency, scheduler jitter and stack high-water need measurements on a real keyboard. Faster ADC clocks and deadline-relative scheduling remain deferred pending that evidence.

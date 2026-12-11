# AE64 Pro v0.13 development report

The source and candidate build workflow are preserved at `research/v0.13-performance`. The current custom release and default build are v0.12. [Current project state](../PROJECT_STATE_V012.md)

The three builds are development candidates. The baseline fits the v0.12 logical payload range. Diagnostics and optimized exceed it by 2,456 and 2,608 bytes respectively. The Web Driver rejects all three candidates. No keyboard, bootloader, or flash was accessed during development and verification.

## Baseline and build evidence

The development branch is `firmware/v0.13-performance-telemetry`, based on release commit `e392ae725d8fcb24494a1ab933c3629dcd516151` and source checkpoint `381c033`. The pinned Zig 0.17.0 build reproduced the v0.12 container byte for byte before this work. Its SHA-256 is `d7412013a83ad47b32fe3d98b1ff958a73ccc86ddfda0990b3560665a233cfd4`. The pinned factory app SHA-256 is `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. A direct comparison found that the v0.13 baseline differs from v0.12 only in the custom version byte and the container CRC.

Run [build.py](../../../firmware/custom/ae64-xinput/source/build.py) with `--profile baseline`, `--profile diagnostics` or `--profile optimized`, the pinned factory image, Zig 0.17.0 and an output directory outside the flash catalog. The telemetry, key lookup, and sparse physical evaluation flags can be changed independently. The manifests record each compiler command, link, section, feature flag, final hash and logical application range.

| Profile | Container | Payload | Logical end, exclusive | .text | .rodata | .bss | Static SRAM used / free |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| v0.12 reproduced | 148,480 B | 144,384 B | `0x80044400` | 29,082 B | 608 B | 3,056 B | 3,088 / 1,008 B |
| v0.13 baseline | 148,480 B | 144,384 B | `0x80044400` | 29,082 B | 608 B | 3,056 B | 3,088 / 1,008 B |
| v0.13 diagnostics | 150,936 B | 146,840 B | `0x80044D98` | 31,534 B | 612 B | 3,172 B | 3,204 / 892 B |
| v0.13 optimized | 151,088 B | 146,992 B | `0x80044E30` | 31,298 B | 1,004 B | 3,172 B | 3,204 / 892 B |

All builds have zero initialized custom `.data`. The custom SRAM reservation remains 4,096 bytes at `[0x0008A960, 0x0008B960)` and the native heap capacity remains 12,284 bytes at `[0x00087964, 0x0008A960)`. Diagnostics adds 116 bytes of statically reserved SRAM. The nominal custom code allocation is 143,360 bytes at `[0x8003D000, 0x80060000)`. The inferred upper linker boundary is separate from the smaller update footprint.

## Physical input and worker ownership

| Path | Identified context and ownership |
| --- | --- |
| `board_scan_hook`, `board_key_process_hook`, `board_schedule_hook` | Foreground hooks inside stock `0x6DEC`, called by the main loop at payload offset `0xD8AC`. The stock scan runs before mapped physical travel is read. The scan owns the working travel and maximum arrays. |
| `board_dispatch_hook`, `install`, `gp_load_current` | The vendor hook replaces the native dispatcher at `0xD776`. A settings change publishes only after the existing save and readback succeed. Native save helpers can stall normal processing. The exact calling contexts and interrupt nesting of all stock vendor paths remain unverified. |
| USB event and IN completion callbacks | Can invalidate evaluator state, alter USB availability, and release an owned transfer. The scan publishes only when its generation still matches, and the interrupt-protected scheduler preserves DMA ownership. |
| Watchdog and invalid frames | Scheduler watchdog neutralization increments the generation in the optimized path. An invalid scan clears active report state and pending digital work. USB reset, disconnect, suspend, profile reload and mapping install retain the existing reset and release-to-rearm behavior. |

The optimized scan visits the set bits in the bound-key mask in physical order. Read-only forward and reverse tables resolve record and performance addresses and preserve sparse positions after wide keys, including Enter. Fn reconciliation uses the same forward lookup. The optimized vendor handler reads 64 travel ceilings only for a candidate gamepad commit with the correct envelope and transaction owner. A transport query or RGB packet avoids those reads. Synthetic mapped idle scans still made 310,000 simulated native-RAM reads for 10,000 iterations. The measured change is in lookup and iteration work, with no physical speedup established. [Factory execution trace](PATCH_FEASIBILITY.md)

The existing protected mapping and evaluator snapshots remain in place. A pinned immutable mapping slot or a reduced mutable snapshot would need stronger evidence for all native caller and reset paths. The same cached evaluator runs across the three profiles. Its 163,958 differential frames passed against the reference evaluator. Sparse acquisition, every physical record byte across the matrix region, and a watchdog firing before scan publication were exercised by the host regressions.

## Compiler observations

Capstone 5.0.7 decoded 383 static instructions in the diagnostics scan hook and 370 in the optimized hook. The direct scan stack frame falls from 656 to 640 bytes. With the cached evaluator's 416-byte frame, the two direct frames total 1,056 bytes in the optimized build. That total excludes callers, callees and interrupt frames.

Switching only the gamepad evaluator translation units to `-O2` or `-O3` produced identical 157,672-byte containers, 6,584 bytes larger than the optimized `-Os` container. The cached evaluator contains 441 static instructions in those builds versus 344 under `-Os`, and its direct stack frame is 400 bytes versus 416. The linked symbol inventories showed no `*di3` or `*si3` helpers. The regular development builds retain `-Os`. Static instruction counts do not measure per-path cycles or latency. Both key lookup and physical evaluation also compiled independently with the other flag disabled.

## Performance measurements

The Web Driver adds **Performance → Firmware measurements**. Monitoring starts on demand, uses the serialized WebHID transport, and retains its latest 120 snapshots in the browser. JSON and CSV include the observed values, session sequence, actual window length, build feature flags, settings profile, controller mode, requested report target and clock provenance. They contain no keypress history.

APF1 uses family `0x10`, commands `0x40` through `0x44` for capabilities, status, start, page read and stop. The pinned native table has only command `0x00` in that family. AGP1 occupies `0x20` through `0x29`, FNR1 occupies `0x30` through `0x35`, and the updater uses family `0x08`. Two 52-byte pages use the same snapshot ID and duration. The capability reply identifies board `0030000A`, APF1 feature flags, and the native clock source. Subsequent requests validate lengths, reserved fields, token, page and current session. A one-second window seals within 1,250 ms or expires, snapshots time out after five seconds, new starts are limited to one per second, and repeated reads of an individual page are throttled. Suspend, disconnect, profile or mapping changes, persona changes and report-target changes invalidate the session. Browser polling stops on pause, exit, loss of focus or a conflicting operation.

| Metric | Source and units |
| --- | --- |
| Native scanner calls and maximum interval | Calls and start-to-start gaps observed at the native scanner hook. Calls per second use the actual window. |
| Scanner, key processing, gamepad evaluation, native Fn rendering and scheduler | Inclusive elapsed milliseconds across observed calls, with 1 ms clock resolution. Counters record hook calls even when a short call spans zero clock ticks. |
| Gamepad USB | Accepted submissions and IN completion callbacks. The configured 250, 500 or 1,000 Hz target is reported separately. Busy checks, queue depth, overflows, expirations, invalid frames and watchdog events use existing counters. |
| Linked memory and stack frames | Final ELF and package manifests. Runtime native heap usage and peak stack occupancy remain unavailable. |
| CPU frequency, ADC and USB speed | Actual CPU frequency, cycle timing, utilization, fresh ADC frames, acquisition timing and negotiated USB speed remain unavailable. |

The hardware evidence is consistent with the HPM5300 family. HPMicro lists up to 480 MHz, 288 KB SRAM and 1 MB flash for that family. The exact silicon, clock configuration, ADC acquisition generation and required timer or cycle-counter access are still unverified. This implementation uses the existing native tick and adds no ADC, USB, clock or flash configuration operations. Precise interrupt latency, native keyboard delivery rates, persistence timing, and the passive and active profiling overhead targets remain open hardware measurements. [MCU reference](https://www.hpmicro.com/en/product-center/microcontroller/hpm5300) · [Board evidence](../hardware/HARDWARE_AND_TOOLCHAIN.md)

## Independent flash audit and recovery

[verify_flash_safety.py](../../../firmware/custom/ae64-xinput/source/verify_flash_safety.py) independently validates both pinned reference containers, the candidate container and RV32 ELF, the pinned patch allowlist, and the candidate manifest. It reconstructs the candidate payload from factory bytes, the permitted instructions and literals, linked sections and padding. It checks section overlap, segment coverage, relocations, address arithmetic and SRAM placement. The current audit exits 0 for a fully validated image within the 256 KiB application bank and 1 for an invalid image. It reports whether the image exceeds the historical v0.12 footprint. Every v0.13 audit sets `flash_approved` to false and `erase_sectors` to null.

| Range or transfer | Evidence |
| --- | --- |
| Logical destination | Application starts at `0x80021000`; payload extent includes alignment bytes. |
| Host transfer | 64-byte vendor reports carry up to 56 bytes of the complete container per chunk, including its 4,096-byte header. The offsets are within the uploaded file. |
| App-side boot entry | Factory app copies `[0x80020000, 0x80060000)` to `[0x80060000, 0x800A0000)` and changes a boot marker. Its own helpers use 4,096-byte pages. |
| Persistent settings | Existing shared RGB starts at `0x800A2000`. Profile storage starts at `0x800B2000` with a `0x4000` stride. Calibration ownership and preservation across an update are unresolved. |
| Bootloader and erase | The production writer, validator and restart handlers are absent from the factory app. Actual programmed header placement, page buffering, full erase limits, sector rounding, staging ownership and recovery behavior remain unverified. |

The existing Web Driver catalog and published v0.12 artifacts were preserved. The local-file flasher enforces the 148,480-byte footprint ceiling and rejects the v0.13 identity tag even when a candidate is renamed. The rollback manifest hashes the pinned factory and v0.12 containers, rebuilt v0.12 ELF, build and verification results, source archive with the Web Driver, and the historical gamepad-only profile. A current export of all four profiles, verified calibration backup, complete device readback and verified physical rollback are outstanding. The referenced HE30 project's README independently confirms its updater is disabled, while the specific incident history comes from the project brief. [Native updater trace](../protocol/NATIVE_HANDLERS.md) · [HE30 project](https://github.com/z750sasr/epomaker-he30-alternate-web-driver/blob/main/README.md)

## Verification results

- All three primary profiles passed the linked-image and trampoline checks plus the existing Node/WASI firmware suite. The v0.13 host checks covered sparse key positions, record holes and alignment, watchdog interruption, APF1 format and rate limits, counter wrap, clock discontinuity, expiry and suspend.
- The independent verifier accepted the pinned reference and rejected 17 malformed-image cases. The fixture includes an overflowing ELF segment, inconsistent program extent, protected-range placement, unauthorized stock edits, altered JALs, overlapping sections, unsupported writable initialization, relocations, and stale manifests. Unknown erase geometry kept flash approval false.
- All 28 Node Web Driver suites passed, covering previous stock and custom protocol paths, simulated updater handoffs and APF1 page assembly, timeout, pause and unsupported firmware. Separate content checks accepted the pinned stock and v0.12 images and rejected the three v0.13 candidates.
- Hardware boot, Windows XInput behavior, update and rollback, physical scan and ADC rates, and worst-case timing remain untested for these candidates.

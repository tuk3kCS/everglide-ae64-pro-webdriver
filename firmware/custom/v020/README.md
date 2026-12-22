# AE64 Pro v0.20 · Unified runtime, first offline candidate

**XS117 only. No hardware qualification or flash approval.** This branch does not add an update entry. No keyboard was connected by the test harness. The unmodified factory application is XS117 C048P010 0.1.3.0 with SHA-256 `f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81`.

[Build manifest](build-manifest.json) · [Patch ledger](PATCHES.md) · [Runtime](board/board_port.c) · [Boundary audit](audit/boundary-results.json) · [Verification](verify_gate.py)

| Item | Value |
|---|---|
| Application | `AE64-Pro-v0.20.candidate` |
| SHA-256 | `584be43401c1a1ae6615c686a8c876311db9ac28079218fc9a1920a8abcad79a` |
| Exact v0.19.5 reference | `70addd4388bb5dc1a093643a78d4f27070b42154dbc59daf4eb5acbac39dcdef` |
| Identity | Factory 0.1.3.0, custom 0.20.0.0 |
| Application footprint | 202,648 bytes including the 4 KiB header, 50 sectors in recovery replay |
| Custom static reservation | 5,776 of 6,144 bytes, 368 bytes remaining |
| Reserved heap | 10,240 bytes |
| Stack estimates | 656 bytes direct, 2,000 linked, 2,288 with callbacks against 2,432 bytes |
| Idle scan | 11,103 instructions in linked replay, down from 12,677 on v0.19.4 |

## Design decision

This is the compatibility stage of the architecture change. Separate source reorganization from observable behavior changes. Any executable difference from the reviewed v0.19.5 baseline fails the build. Only offsets 0x10–0x13 (payload CRC) and 0x311e4–0x311e5 (version) differ in the application. The upgrade retains the same instructions, cycle-sensitive decisions, 117 native edits and 90 native symbols. It does not claim a reduction in RAM, stack or hook count. The compiler can now build the board code directly without applying Python string substitutions to older C or assembly files.

### One runtime

- [Composition root](board/board_port.c) defines the order of the private runtime modules. They share one translation unit to preserve inlining, interrupt boundaries and stack usage. [Platform](board/runtime/platform.h) owns the state layout, and [contracts](board/runtime/contracts.h) guard the identity, mandatory features, USB packet buffer sizes, matrix stride and storage ranges.
- [Ownership](board/runtime/ownership.h) centralizes physical owner masks for ordinary presses, tentative ADC edges, two-key arbitration, delegated strategies and three-key groups. Reset and profile replacement share the same invalidation operation. Controller suppression and Fn cleanup retire different sets of tentative edges. Pair history remains available until the strategy-specific resolver runs. Both physical release paths use the same interrupt-protected cleanup. The indexed bitsets preserve the existing diagnostic layout.
- [Scan](board/runtime/scan.h) invokes the native scanner with the verified v0.19.5 selector table and cursor edits. It handles profile changes, controller suppression, expiry and XInput evaluation. [Layer lifetime](board/runtime/layer_lifecycle.h), [SOCD](board/runtime/socd_pairs.h), [controller policy](board/runtime/controller_policy.h) and [analog inputs](board/runtime/analog_input.h) are separate from [USB lifecycle](board/runtime/usb_lifecycle.h), [delivery](board/runtime/report_transport.h) and [scheduling](board/runtime/scheduler.h). The existing native and managed USB implementations, power-on safe mode, travel math and factory calibration are retained.
- [Profile storage](board/runtime/profile_storage.h), [profile installation](board/runtime/profile_install.h), [palette journal](board/runtime/palette_journal.h) and [lighting](led/led_max.c) share the pinned [profile layout](board/stock_profile_abi.h). Native keymap trailers remain in the 8 KiB erase pairs. The last pair ends immediately before 0x800c0000. The legacy palettes are read-only. The two NSL3 sectors occupy 0x800d0000–0x800d1fff. No additional persistent storage or migration was introduced.
- The [build](build20.py) generates sensor and recovery selector tables from the pinned application. The C and assembly sources and [linker layout](memory.ld) are directly reviewable. The common gamepad and RGB libraries remain shared. [Independent reconstruction](verify_layout.py) verifies the ELF, every patch, memory ranges, source hashes and lock. Never regenerate the review lock just to bypass a failed check.

## Driver compatibility

The [Web Driver](../../../protocol.js) recognizes v0.20 and the v0.19.5 reference explicitly. Stock devices use their existing paths. The previously published driver has exact-version gates and needs these local changes to expose every custom control. Neither candidate is added to the flashing catalog.

[Protocol and recovery evidence](audit/boundary-results.json) covers 978 OEM and 141 custom exchanges, 53 command pairs in total. The comparator permits a custom identity tail at bytes 48–56 of 01 02 relative to stock and two version bytes at 54–55 relative to v0.19.5. It compares linked firmware replies using synthetic RAM, a synthetic UID and modeled USB. [Web packet tests](../../../tests/firmware/v020-compatibility-tests.cjs) compare request encoding. This does not verify the manufacturer website on real hardware or every possible device state.

## Recovery and switching firmware

The application bank starts at 0x80020000 and ends before 0x80060000. The complete 128 KiB at 0x80000000–0x8001ffff is excluded from the image. [Recovery replay](audit/verify_boundary.py) executed the linked 08 01 entry on all four applications and the captured loader in Unicorn with modeled ROM services, NOR, reset and USB.

- The active app staged 1,024 backup blocks of 256 bytes. Each successful transfer reached the first instruction at 0x80021000. Loading v0.20 programmed 792 blocks with last erase byte 0x80051fff.
- All six directions between v0.20 and factory 0.1.0.0, factory 0.1.3.0 and custom v0.19.5 preserved the entire low region. Six interrupted transfers between 0.1.3.0 and v0.20 restored the staged backup. A corrupt active image with valid backup recovered. Two invalid images stayed in recovery.
- This is a code and emulator result. It cannot guarantee access to recovery on a physical board, successful USB enumeration, power-failure recovery, or compatible settings after changing factory generations. Keep exports and calibration records separate from the firmware.

## Verification and remaining work

| Evidence | Result |
|---|---|
| [Firmware](test-results.json) and [driver](web-verification.json) | 26 offline jobs and 42 browser/Node jobs passed |
| [Clean rebuild](rebuild-verification.json) | 96 source inputs plus factory image reproduced application, ELF, map, linker and manifest |
| [Replay](replay/v020.json) | 39 matched traces, 48,252 scans, 4,031 balanced press/release pairs, 2,355 boot and 5,109 NKRO submit entries |
| [Live edits in emulation](ordinary-verification.json) | 704 remap scenarios across 64 keys, 134,336 frames, zero failed checks |
| [Selector and cursor](replay/cursor.json) | 1,008 cases with no mismatches |
| [Lighting](led/verification.json) | Three Fn layers, four profiles, 60/75/90/120 Hz settings and journal rotation cases |
| [Ownership stress](host/test_ownership.c) | 32,768 randomized transitions, 2,097,152 per-key comparisons under trapping UBSan |
| Rejection tests | 30 image/layout mutations, 11 boundary mutations and 15 invalid feature or identity configurations |

[Timing replay](replay/sensitivity.json) preserves the known 16-complete-traversal expiry. At imposed 8 and 13 kHz rates, 12 of 60 waveform pairs produced different NKRO counts. No real rate or field incidence follows from that experiment. A profile switch between palette body and seal can still force read-only recovery across the four palettes. The runtime intentionally retains that conservative fallback. Extending atomic storage, changing timing policy, reducing patch count or replacing the native scheduler would require a new reviewed execution image.

The next physical qualification must measure stack and heap peaks, sensor cadence, real USB completion and host edges under load, Fn-held movement, aliased keys, SOCD, calibration, LED switching and independent recovery. This project did not perform those operations.

## Reproduction on Windows

Use 64-bit Windows with Python 3.14, the packages in [requirements.txt](requirements.txt), Node, Playwright with Edge/Chromium and pinned Zig 0.17.0. Set `ZIG` to the full path of the compiler. Run from this folder with Python assertions enabled.

```powershell
python -B verify_gate.py
python -B verify_gate.py --check-reports
python -B verify_evidence.py
```

The first command builds, repeats the build in an isolated folder, runs the firmware and Web Driver suites and checks the reports. The second checks existing reports. The third tests rejection of nine stale or incomplete report variants in memory. For compilation alone use `python -B build20.py`. Preserve checkout line endings for digest verification. The complete local verification needs the v0.19.1 and v0.19.4 reference ELFs next to their applications, v0.19.5 candidate and manifest in the sibling v0195 folder, and the private digest-pinned 128 KiB capture under `firmware/stock firmware`. These fixtures are available in the development worktree. Do not publish the private capture.

The local Graphify board graph and preprocessed C graph provide navigation. Assembly and conditional includes require direct inspection. Static REA analysis parsed both driver bridge scripts. The Linux-only firmware signature scanner was unavailable on Windows. Native conclusions here use direct byte comparison, Capstone RV32 instruction checks, pyelftools and Unicorn replay.

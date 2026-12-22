# AE64 Pro v0.20 · Full-feature unified runtime

**XS117 only. No hardware qualification or flash approval.** This branch does not add an update entry. No keyboard was connected by the test harness. The unmodified factory application is XS117 C048P010 0.1.3.0 with SHA-256 `f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81`.

[Build manifest](build-manifest.json) · [Patch ledger](PATCHES.md) · [Runtime](board/board_port.c) · [Boundary audit](audit/boundary-results.json) · [Verification](verify_gate.py)

| Item | Value |
|---|---|
| Application | `AE64-Pro-v0.20.candidate` |
| SHA-256 | `0c36486e1d242e67a3efa57da7d1236d8afa68416765b4835da217fe10d56937` |
| Exact v0.19.5 reference | `70addd4388bb5dc1a093643a78d4f27070b42154dbc59daf4eb5acbac39dcdef` |
| Identity | Factory 0.1.3.0, custom 0.20.0.0 |
| Application footprint | 203,356 bytes including the 4 KiB header, 50 sectors in recovery replay |
| Custom static reservation | 5,536 of 6,144 bytes, 608 bytes remaining |
| Reserved heap | 10,240 bytes |
| Stack estimates | 512 bytes direct, 1,792 linked, 2,144 with callbacks against 2,432 bytes |
| Idle scan | 11,103 instructions in linked replay, down from 12,677 on v0.19.4 |

## What changed since v0.19.5

The first v0.20 checkpoint (7bdea4a) separated the board source from the old build-time text substitutions and preserved the original instructions. This candidate adds three changes to runtime behavior and reduces memory use. The build pins the new execution image. Both versions use the same 117 native patch sites and 90 native ABI entries. The [layout comparison](audit/boundary-results.json) accounts for moved addresses.

1. **Early key reports have a time limit.** Every tentative press gets its own timestamp. The first scanner return at or after 48,000 nominal 24 MHz ticks retires an unconfirmed press, including on a partial traversal. A repeated observation of the same action cannot renew it. A new action receives its own deadline. Confirmed presses keep normal ownership. Unsigned subtraction handles timer rollover and a 128-return cap bounds the lifetime if the clock stalls. No busy wait is introduced.
2. **An LED save can finish safely when the profile changes.** Once a record body has been programmed, the journal verifies every byte, verifies the unused tail is erased, and seals that same record before stopping on a switch. The caller gets a profile-change result and should reload. A verified write to the original profile can therefore be present even after that result. Failed writes or ambiguous pre-existing records still block further writes. No automatic erase or repair is attempted.
3. **The factory Main color command works on the active profile.** The original dispatcher stages the colors and the existing delayed save writes them through the same profile storage as the custom driver. See the protocol details below.

The LED rotation helper now holds one record on its stack only while copying it. This removes 432 bytes of permanent LED state. The [state layout](board/runtime/platform.h) fits 32 bytes of counters into existing alignment space and adds 256 bytes of timestamps. Total static use is 240 bytes lower. The [gamepad restore path](board/gp_storage.c) validates the trailer and decodes into a private mapping once, then publishes the mapping with the current revision. Its 64 protocol limits share a read-only table. Actual switch calibration still applies at runtime. The callback-expanded stack estimate fell by 144 bytes and the application grew by 708 bytes.

### One runtime

- [Composition root](board/board_port.c) defines the order of the private runtime modules. They share one translation unit to preserve inlining, interrupt boundaries and stack usage. [Platform](board/runtime/platform.h) owns the state layout, and [contracts](board/runtime/contracts.h) guard the identity, mandatory features, USB packet buffer sizes, matrix stride and storage ranges.
- [Ownership](board/runtime/ownership.h) centralizes physical owner masks for ordinary presses, tentative ADC edges, two-key arbitration, delegated strategies and three-key groups. Reset and profile replacement share the same invalidation operation. Controller suppression and Fn cleanup retire different sets of tentative edges. Pair history remains available until the strategy-specific resolver runs. Both physical release paths use the same interrupt-protected cleanup. The indexed bitsets preserve the existing diagnostic layout.
- [Scan](board/runtime/scan.h) invokes the native scanner with the verified v0.19.5 selector table and cursor edits. It handles profile changes, controller suppression, expiry and XInput evaluation. [Layer lifetime](board/runtime/layer_lifecycle.h), [SOCD](board/runtime/socd_pairs.h), [controller policy](board/runtime/controller_policy.h) and [analog inputs](board/runtime/analog_input.h) are separate from [USB lifecycle](board/runtime/usb_lifecycle.h), [delivery](board/runtime/report_transport.h) and [scheduling](board/runtime/scheduler.h). The existing native and managed USB implementations, power-on safe mode, travel math and factory calibration are retained.
- [Profile storage](board/runtime/profile_storage.h), [profile installation](board/runtime/profile_install.h), [palette journal](board/runtime/palette_journal.h) and [lighting](led/led_max.c) share the pinned [profile layout](board/stock_profile_abi.h). Native keymap trailers remain in the 8 KiB erase pairs. The last pair ends immediately before 0x800c0000. The legacy palettes are read-only. The two NSL3 sectors occupy 0x800d0000–0x800d1fff. No additional persistent storage or migration was introduced.
- The [build](build20.py) generates sensor and recovery selector tables from the pinned application. The C and assembly sources and [linker layout](memory.ld) are directly reviewable. The common gamepad and RGB libraries remain shared. [Independent reconstruction](verify_layout.py) verifies the ELF, every patch, memory ranges, source hashes and lock. Never regenerate the review lock just to bypass a failed check.

## Driver compatibility

The [Web Driver](../../../protocol.js) recognizes v0.20 and the v0.19.5 reference explicitly. Stock devices use their existing paths. The previously published driver has exact-version gates and needs these local changes to expose every custom control. Neither candidate is added to the flashing catalog.

[Protocol and recovery evidence](audit/boundary-results.json) covers 978 OEM and 141 custom exchanges, 53 command pairs in total. The comparator permits a custom identity tail at bytes 48–56 of 01 02 relative to stock and two version bytes at 54–55 relative to v0.19.5. It compares linked firmware replies using synthetic RAM, a synthetic UID and modeled USB. [Web packet tests](../../../tests/firmware/v020-compatibility-tests.cjs) compare request encoding. This does not verify the manufacturer website on real hardware or every possible device state.

### Factory lighting commands

[Additional OEM tests](audit/lighting-results.json) cover 47 exchanges, including nonzero live frames, Main and strip writes, advanced actions, and macro data in RAM. The separate transcript compares against XS117 factory 0.1.3.0. v0.19.5 rejects all nine Main packets in this comparison.

- At application offset `+0xfe5a`, `05 04 00` maps nine 15-entry packets from a 6 × 21 address space to a 6 × 15 matrix. Each entry contains blue, green, red and a flag. The documented flags are `00` and `ff`. Invalid flags on real cells and writes during a profile transition are rejected. Unused columns are ignored. The final packet is entirely padding. `05 03` reads the live rendered frame, which can lag the upload.
- The factory service at `+0xda5c` sets the quiet deadline. In the fixture no save occurred through tick 500, then `+0xda8c` called the [save hook](board/runtime/profile_install.h) at tick 501. The initial USB echo confirms staging only. Reloading or switching before the deadline cancels the pending Main owner. Wait until the save completes before changing profiles or unplugging.
- Main uses the active slot's existing MRG1 area. The strip stays shared. Unconfigured slots keep the original shared colors. Returning to stock exposes the stock shared colors. Valid custom data is retained by the custom save path, though the gamepad revision and checksum may change. The native keymap and Main timers can cause two erases of the same pair if both expire together. Four simulated slots retained both changes. Avoid repeatedly saving both in a tight loop.

## Recovery and switching firmware

The application bank starts at 0x80020000 and ends before 0x80060000. The complete 128 KiB at 0x80000000–0x8001ffff is excluded from the image. [Recovery replay](audit/verify_boundary.py) executed the linked 08 01 entry on all four applications and the captured loader in Unicorn with modeled ROM services, NOR, reset and USB.

- The active app staged 1,024 backup blocks of 256 bytes. Each successful transfer reached the first instruction at 0x80021000. Loading v0.20 programmed 795 blocks with last erase byte 0x80051fff.
- All six directions between v0.20 and factory 0.1.0.0, factory 0.1.3.0 and custom v0.19.5 preserved the entire low region. Six interrupted transfers between 0.1.3.0 and v0.20 restored the staged backup. A corrupt active image with valid backup recovered. Two invalid images stayed in recovery.
- This is a code and emulator result. It cannot guarantee access to recovery on a physical board, successful USB enumeration, power-failure recovery, or compatible settings after changing factory generations. Keep exports and calibration records separate from the firmware.

## Verification and remaining work

| Evidence | Result |
|---|---|
| [Firmware](test-results.json) and [driver](web-verification.json) | 29 offline jobs and 42 browser/Node jobs passed |
| [Clean rebuild](rebuild-verification.json) | 96 source inputs plus factory image reproduced application, ELF, map, linker and manifest |
| [Replay](replay/v020.json) | 12 byte-exact and 27 timing-aware trace comparisons, 48,252 scans, 4,031 balanced press/release pairs, 2,355 boot and 5,101 NKRO submit entries |
| [Live edits in emulation](ordinary-verification.json) | 704 remap scenarios across 64 keys, 134,336 frames, zero failed checks |
| [Selector and cursor](replay/cursor.json) | 1,008 cases with no mismatches |
| [Lighting](led/verification.json) | Three Fn layers, four profiles, 60/75/90/120 Hz settings and journal rotation cases |
| [Ownership stress](host/test_ownership.c) | 32,768 randomized transitions, 2,097,152 per-key comparisons under trapping UBSan |
| Rejection tests | 30 image/layout mutations, 14 candidate and 13 reference boundary mutations and 15 invalid feature or identity configurations |
| [Gamepad restore](audit/restore-results.json) | 132 cold loads, 8 sequential loads including revision rollover, 1,920 single-bit corruptions, zero flash writes |
| [OEM colors](audit/lighting-results.json) | 8 Main saves across 4 profiles, 32 fresh loads and 8 deferred-save scenarios |
| [LED journal](led/verification.json) | 112 switches, 112 successful subsequent saves, 4 corrupted slots rejected |

[Timing tests](replay/time-verification.json) cover 128 position and clock boundary cases. First expiry in 12 pulse cases occurred at simulated 2.000–2.073 ms. [Paired waveform tests](replay/sensitivity.json) impose 8 and 13 kHz scan rates. These tests use the v0.19.4 ELF as the timing reference. Its two scan rates gave different report counts for 12 of 60 waveform pairs. All 60 now agree. [Long replay](replay/v020.json) preserves both historical baselines and checks the four expected extra release/repress pairs are absent. Submit entries are observations at an emulated call boundary. No field failure rate, physical scan frequency or host delivery measurement follows from these experiments.

The Windows host harness used trapping UBSan. This toolchain did not include an ASan runtime. The next physical qualification must measure stack and heap peaks, sensor cadence, real USB completion and host edges under load, Fn-held movement, aliased keys, SOCD, calibration, LED switching and independent recovery. This project did not perform those operations.

## Reproduction on Windows

Use 64-bit Windows with Python 3.14, the packages in [requirements.txt](requirements.txt), Node, Playwright with Edge/Chromium and pinned Zig 0.17.0. Set `ZIG` to the full path of the compiler. Run from this folder with Python assertions enabled.

```powershell
python -B verify_gate.py
python -B verify_gate.py --check-reports
python -B verify_evidence.py
```

The first command builds, repeats the build in an isolated folder, runs the firmware and Web Driver suites and checks the reports. The second checks existing reports. The third tests rejection of 22 stale or incomplete report variants in memory. For compilation alone use `python -B build20.py`. Preserve checkout line endings for digest verification. The complete local verification needs the v0.19.1 and v0.19.4 reference ELFs next to their applications, v0.19.5 candidate and manifest in the sibling v0195 folder, and the private digest-pinned 128 KiB capture under `firmware/stock firmware`. These fixtures are available in the development worktree. Do not publish the private capture.

The local Graphify board graph (397 nodes, 1,241 edges) and preprocessed C graph (326 nodes, 1,215 edges) provide navigation. Assembly and conditional includes require direct inspection. Static REA analysis parsed both driver bridge scripts. The Linux-only firmware signature scanner was unavailable on Windows. Native conclusions here use direct byte comparison, Capstone RV32 instruction checks, pyelftools and Unicorn replay.

# AE64 Pro v0.20 · SOCDv2 and non-SOCDv2 builds

**XS117 only. Offline verification only.** Select **v0.20 - SOCDv2** under **Custom firmware** or **v0.20 - non-SOCDv2** under **Experimental builds**. Both require development image review, an exact SHA-256 match and recovery checks. Neither has general release approval. No keyboard was connected by the test harness. The unmodified factory application is XS117 C048P010 0.1.3.0 with SHA-256 `f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81`.

[Build manifest](build-manifest.json) · [Patch ledger](PATCHES.md) · [Runtime](board/board_port.c) · [Boundary audit](audit/boundary-results.json) · [Verification](verify_gate.py)

| Item | Value |
|---|---|
| Application | `AE64-Pro-v0.20.candidate` |
| SHA-256 | `e9bc385d1447895d4f9c112924dc146c2b0f087a86e6d31c654011dbefb5fda9` |
| Exact v0.19.5 reference | `70addd4388bb5dc1a093643a78d4f27070b42154dbc59daf4eb5acbac39dcdef` |
| Identity | Factory 0.1.3.0, custom 0.20.0.0 |
| Application footprint | 208,880 bytes including the 4 KiB header, 51 sectors in recovery replay |
| Custom static reservation | 5,568 of 6,144 bytes, 576 bytes remaining |
| Reserved heap | 10,240 bytes |
| Stack estimates | 512 bytes direct, 1,552 linked, 1,904 with callbacks against 2,432 bytes |
| Idle scan | 10,903 instructions in linked replay, down from 12,677 on v0.19.4 |

## Paired builds

Run `python -B build20.py` once to produce both files. The first table describes the SOCDv2 build. Both have the same application size and memory layout.

| Variant | Custom ID | Idle instructions | Application |
|---|---|---:|---|
| SOCDv2 | 0.20.0.0 | 10,903 | [AE64-Pro-v0.20.candidate](AE64-Pro-v0.20.candidate) |
| Non-SOCDv2 | 0.20.0.1 | 10,306 | [AE64-Pro-v0.20-non-SOCDv2.candidate](AE64-Pro-v0.20-non-SOCDv2.candidate) |

The [non-SOCDv2 manifest](non-socdv2-manifest.json) pins SHA-256 `9f6a25206fb7b61efd72ede300f87ac9cb7ba63a48219989b121351eb07ee25a`. The [paired builder](variant20.py) applies twelve checked edits and refreshes the container CRC. Both variants use the same linked addresses. The disabled build bypasses three-key execution and keeps the unused code in the image. Two-key SOCD remains available. On the disabled build, existing three-key records remain dormant and can be read, exported or removed. Creating or restoring those groups requires the enabled build.

### Lighting without Fn overrides or a USB host

Open **RGB Settings → More settings** on Main effects, Per-key RGB or Light strip. Hover over a switch or focus it to see its description. They are off by default and stored per onboard profile. Choose the options and select **Apply changes**. An earlier v0.20 with the same version marker keeps its original UI until it answers the tagged capability check.

- **Keep effect on Fn** continues the current Main effect, static colors or split animation across Fn 1–3. Factory and custom Fn overlays are skipped. Saved Fn colors, key actions, lock indicators and safe-mode amber are retained. Turn it off to use the saved Fn layers again.
- **Keep lights on when PC is off** starts the profile lighting after 1.5 seconds with power and no USB host activity, or after a recognized disconnect. It preserves the selected effects, brightness and enabled lighting areas. In **Settings → RGB sleep timer**, set the idle time in minutes or use zero to stay on. After timeout, release any held keys and make a deliberate full press to wake the lights. The offline probe uses the factory movement threshold and 12 ms qualification. It does not send the wake press to a host.
- The USB port has to keep supplying power. A computer can leave USB suspended when it shuts down. A suspended connection stays dark. Attaching a host immediately returns control to normal USB handling. A port or charger that signals a host can block standalone entry. Standalone lighting does not repair USB enumeration, retry initialization or enter recovery.

[Standalone runtime](board/runtime/standalone.h) leaves startup order intact. It observes the USB events and allows a lighting-only alternative at +ccf2, +cd2e and +cd9c. The offline call at +8d1c retains the original +7b16 key probe. The original +cc9e service owns inactivity and rail shutdown. The Fn hook at +17468 affects only rendering. No USB status, DMA ownership, input latch or Fn flag is forged.

[Storage](board/runtime/lighting_options.h) uses 12 bytes at +0x1bb0 in each existing 8 KiB keymap erase pair. The record is LGT1, slot number, flags, two zero bytes and a little-endian CRC32 of the preceding eight bytes. Bit 0 keeps the Main effect on Fn and bit 1 permits standalone lighting. Missing or invalid data falls back to both off. A change reuses a normal verified keymap save. Unchanged options and lamp activity cause no erase. Back up before writing, as a power cut during erase can still damage the profile.

The Web Driver sends NSL2 status with LGT1 at bytes 9–12 only to the two known v0.20 identities. A successful reply echoes that tag at 16–19 with flags at 20. Untagged status is unchanged. Operation 7 requires the active slot, zero chunk and enable fields, the tag at 9, previous and desired flags at 13 and 14 and CRC32 of bytes 1–14 at 15. The driver verifies by rereading status. Exports include optional `custom.perLedRgb.lightingFlags`. Import keeps existing choices when the source omits them and discards them for unsupported destinations.

| Offline tests on each variant | Coverage |
|---|---|
| [Fn continuity](audit/verify_keep_rgb.py) | 100 native frames, 132 split frames, 6 mid-hold toggles, 72 input frames |
| [Standalone operation](audit/verify_standalone.py) | All 4 profiles and 64 wake keys, 5 timeout cases including rollover, 12 USB transitions and 4 direct guards |
| [Persistence](audit/verify_light_options.py) | 20 changes, 20 rejected requests, unchanged saves, cold reads and profile switches |

The controller, sensor inputs, rail outputs and flash services are simulated. Physical power draw, wake sensitivity, startup with a real charger and host handoff are unverified.

### Scan comparison

The numbers below come from [the RV32 replay](verify_perf.py) with a single simulated key moving, a 7 ms clock step, and no controller or RGB service. The first three columns count a single full idle pass. The last column sums scanner instructions over 25 measured frames in standard mode. The clock step sets test input timing and does not measure execution time.

| Build | Standard | Continuous RT | RT | Standard, 25 frames |
|---|---:|---:|---:|---:|
| v0.19.5 | 11,103 | 11,167 | 11,167 | 247,705 |
| Earlier v0.20 at `69139d6` | 11,103 | 11,167 | 11,167 | 247,705 |
| v0.20 SOCDv2 | 10,903 | 10,967 | 10,967 | 244,696 |
| v0.20 non-SOCDv2 | 10,306 | 10,370 | 10,370 | 229,771 |

To reproduce the four rows, run `verify_perf.run(verify_perf.Board(image_bytes, {}), False, mode, 0)` on each application with modes 0, 1 and 2. Read `idle[0]` and `scan`. The no-symbol fixture compares only the scanner. Dispatch statistics may differ from the full symbol-aware replay. Confirming 13 kHz requires physical measurements.

### Changes since the first timer revision

- **One physical stroke, one press.** When a scanner down event arrives on the 2 ms provisional deadline, the [expiry handler](input/ordinary194.inc) lets that event finish first. An unclaimed entry expires at dispatch exit or on the next scan if dispatch is skipped. [Confirmation tests](audit/verify_confirmation.py) interrupt the handoff and inspect composed reports.
- **Mod-Tap.** A release first observed when Hold becomes due gets a 10 ms Hold pulse. The [timer audit](TIMER-AUDIT.md) also covers the scanner, factory lighting, split lightbar and bounded delay.
- **Scanner cost.** The [instruction census](replay/census.json) compares identical synthetic inputs. The enabled build uses 200 fewer idle instructions than the previous 11,103. [Block comparisons](audit/verify_scan20.py) check 2,048 executions and 7,424 ordered memory accesses. No physical scan rate can be inferred.
- **Save preflight.** Validate a private snapshot and recheck the profile before erasing. [Tests](audit/verify_preflight.py) exercise 92 invalid records, 16 slot changes and 12 source mutations per image. Preflight and programming now use separate stack frames. Estimated callback headroom rises from 288 to 528 bytes. Native callees and interrupt nesting remain uncertain. Power loss after erase can still damage the profile. No new flash area is claimed.
- **Recovery.** [Paired recovery tests](audit/paired/verify_rollback.py) exercise six additional routes and six interrupted restores with the captured loader in emulation. The low 128 KiB and the staged backup remain unchanged. Real power loss and recovery remain untested.

## What changed since v0.19.5

The first v0.20 checkpoint (7bdea4a) separated the board source from the old build-time text substitutions and preserved the original instructions. Both builds retain the original application bank and reduce static memory use. The build pins the new execution image. The original 117 patch sites and 90 native ABI entries remain. The timer, scanner and lighting revisions add 54 edits for 171 sites total. The one additional ABI entry calls the original offline key probe at +7b16. The [layout comparison](audit/boundary-results.json) accounts for moved addresses.

1. **Early key reports have a time limit.** Every tentative press gets its own timestamp. The first scanner return at or after 48,000 nominal 24 MHz ticks retires an unconfirmed press, including on a partial traversal, subject to the one-dispatch handoff above. A repeated observation of the same action cannot renew it. A new action receives its own deadline. Confirmed presses keep normal ownership. Unsigned subtraction handles timer rollover and a 128-return cap bounds the lifetime if the clock stalls. No busy wait is introduced.
2. **An LED save can finish safely when the profile changes.** Once a record body has been programmed, the journal verifies every byte, verifies the unused tail is erased, and seals that same record before stopping on a switch. The caller gets a profile-change result and should reload. A verified write to the original profile can therefore be present even after that result. Failed writes or ambiguous pre-existing records still block further writes. No automatic erase or repair is attempted.
3. **The factory Main color command works on the active profile.** The original dispatcher stages the colors and the existing delayed save writes them through the same profile storage as the custom driver. See the protocol details below.
4. **Simultaneous keymap and Main color changes share a save.** The original scheduler still owns its deadlines. When the keymap is the next writer and already due, its mandatory save includes the pending Main colors. The same profile pair needs only one erase. A later deadline, rearmed timer or intervening task can still require separate writes.
5. **The native keymap now has a readback check.** The factory save at `+0xd3e8` provides no success status. The [storage code](board/runtime/profile_storage.h) verifies the active slot, both header words, and all 1,449 payload words against RAM at 0x85a40–0x870e3 after restoring the neighboring records. A mismatch fails the internal save and withholds a new profile 0 recovery proof. This does not undo an interrupted erase, restore lost data, or turn the original USB staging echo into a durability guarantee.
6. **Three-key SOCD arbitration runs on changes.** Each active group samples the three effective key states once. A change goes straight to the factory handler in the same scan. A stable group keeps its press order and skips arbitration.
7. **Mod-Tap survives the millisecond clock rollover.** The [timer audit](TIMER-AUDIT.md) covers the fixes for timed keys, macros, delayed writes, USB scheduling and the startup indicator. It also documents assumptions about stale timestamps and the remaining indicator timers.

The LED rotation helper now holds one record on its stack only while copying it. This removes 432 bytes of permanent LED state. The [state layout](board/runtime/platform.h) fits 32 bytes of counters into existing alignment space and adds 256 bytes of timestamps. Total static use is 208 bytes lower. The [gamepad restore path](board/gp_storage.c) validates the trailer and decodes into a private mapping once, then publishes the mapping with the current revision. Its 64 protocol limits share a read-only table. Actual switch calibration still applies at runtime. Compared with v0.19.5, the callback-expanded stack estimate fell by 384 bytes and the application grew by 6,232 bytes.

### Event-driven three-key SOCD

[Input dispatch](input/input.c) and [membership checks](input/input_runtime.inc) use the validated 13-byte native configuration cache, the existing owner grid and the precomputed physical key table. The scanner still checks live configuration and latches. OEM writes, Rapid Trigger transitions, controller suppression and release-to-rearm can change eligibility without a dirty event. Trusting dirty flags alone would miss those changes.

- At `+0x6f28` the hook acknowledges the native flags and builds a three-bit eligible mask. It compares that mask with the saved one and checks the ordered members against a 64-byte read-only table. Unexpected history or a stale winner forces arbitration. Unchanged valid groups return through `+0x6f2c`.
- A changed group resumes at `+0x6fca` with the mask and three coordinates. Factory code still owns simultaneous press ordering, both priority modes, neutral mode, and action transitions. The custom layer and physical ownership hooks remain active. Invalid routes fall back to the original sampling path.
- **Timing** follows the factory rule. Every pending SOCD change is due in the current scan. The factory dispatcher never read the extra 16-bit setting during 12,304 simulated dispatches. The candidate matched across another 12,304 with values 0 and 50, including clock wraparound. The field remains readable, writable and part of cache validation. No future timer or poll was added. The [Mod-Tap regression](input/verify_timers.py) compares wrapped Hold and Tap behavior with non-wrapping reference traces.

[Linked replay](input/verify_events.py) compares the candidate with v0.20 commit `49038f3`. These counts cover configuration validation and key processing in the RV32 emulator. They do not measure wall time, scan frequency or USB latency.

| 21 configured groups | Previous instructions | Current instructions | Reduction | Groups arbitrated |
|---|---:|---:|---:|---:|
| Idle | 21,012 | 18,188 | 13.4% | 0 |
| All keys held | 25,282 | 19,161 | 24.2% | 0 |
| One key changes | 25,931 | 19,942 | 23.1% | 1 |
| Simultaneous presses | 29,609 | 25,127 | 15.1% | 21 |
| Remaining keys released | 26,116 | 24,673 | 5.5% | 21 |

With no groups, this test fell from 6,662 to 6,647 instructions. Both variants occupy 51 sectors with the same static RAM footprint. [Boundary tests](audit/boundary-results.json) check 3,840 frames, 576 native continuations and 20,000 combinations of mode, mask, order and winner. The [factory comparison](supervised/verify_socd_timing.py) also tests 640 deliberate history corruptions. [Full results](test-results.json) include 3,506 compared states and 1,516 matching OEM packets.

### One runtime

- [Composition root](board/board_port.c) defines the order of the private runtime modules. They share one translation unit to preserve inlining, interrupt boundaries and stack usage. [Platform](board/runtime/platform.h) owns the state layout, and [contracts](board/runtime/contracts.h) guard the identity, mandatory features, USB packet buffer sizes, matrix stride and storage ranges.
- [Ownership](board/runtime/ownership.h) centralizes physical owner masks for ordinary presses, tentative ADC edges, two-key arbitration, delegated strategies and three-key groups. Reset and profile replacement share the same invalidation operation. Controller suppression and Fn cleanup retire different sets of tentative edges. Pair history remains available until the strategy-specific resolver runs. Both physical release paths use the same interrupt-protected cleanup. The indexed bitsets preserve the existing diagnostic layout.
- [Scan](board/runtime/scan.h) invokes the native scanner with the verified v0.19.5 selector table and cursor edits. It handles profile changes, controller suppression, expiry and XInput evaluation. [Layer lifetime](board/runtime/layer_lifecycle.h), [SOCD](board/runtime/socd_pairs.h), [controller policy](board/runtime/controller_policy.h) and [analog inputs](board/runtime/analog_input.h) are separate from [USB lifecycle](board/runtime/usb_lifecycle.h), [delivery](board/runtime/report_transport.h) and [scheduling](board/runtime/scheduler.h). The existing native and managed USB implementations, power-on safe mode, travel math and factory calibration are retained.
- [Profile storage](board/runtime/profile_storage.h), [profile installation](board/runtime/profile_install.h), [palette journal](board/runtime/palette_journal.h) and [lighting](led/led_max.c) share the pinned [profile layout](board/stock_profile_abi.h). Native keymap trailers remain in the 8 KiB erase pairs. The last pair ends immediately before 0x800c0000. The legacy palettes are read-only. The two NSL3 sectors occupy 0x800d0000–0x800d1fff. No additional persistent storage or migration was introduced.
- The [build](build20.py) generates sensor and recovery selector tables from the pinned application. The C and assembly sources and [linker layout](memory.ld) are directly reviewable. The common gamepad and RGB libraries remain shared. [Independent reconstruction](verify_layout.py) verifies the ELF, every patch, memory ranges, source hashes and lock. Never regenerate the review lock just to bypass a failed check.

## Driver compatibility

The [Web Driver](../../../protocol.js) recognizes both v0.20 variants and the v0.19.5 reference explicitly. Stock devices use their existing paths. The current driver offers both candidates on supported origins. It checks each candidate against the manual development allowlist. Ordinary release preparation still rejects both images. Back up all profiles. Save a USB preference and verify both Esc + Space tests in Diagnostics on profile 1 before flashing either variant. The driver reads the recovery proof twice and requires the results to agree.

[Protocol and recovery evidence](audit/boundary-results.json) covers 978 OEM and 141 custom exchanges, 53 command pairs in total. The comparator permits a custom identity tail at bytes 48–56 of 01 02 relative to stock and two version bytes at 54–55 relative to v0.19.5. It compares linked firmware replies using synthetic RAM, a synthetic UID and modeled USB. [Web packet tests](../../../tests/firmware/v020-compatibility-tests.cjs) compare request encoding. This does not verify the manufacturer website on real hardware or every possible device state.

### Factory lighting commands

[Additional OEM tests](audit/lighting-results.json) cover 47 exchanges, including nonzero live frames, Main and strip writes, advanced actions, and macro data in RAM. The separate transcript compares against XS117 factory 0.1.3.0. v0.19.5 rejects all nine Main packets in this comparison.

- At application offset `+0xfe5a`, `05 04 00` maps nine 15-entry packets from a 6 × 21 address space to a 6 × 15 matrix. Each entry contains blue, green, red and a flag. The documented flags are `00` and `ff`. Invalid flags on real cells and writes during a profile transition are rejected. Unused columns are ignored. The final packet is entirely padding. `05 03` reads the live rendered frame, which can lag the upload.
- The factory service at `+0xda5c` sets the quiet deadline. In the fixture no save occurred through tick 500, then `+0xda8c` called the [save hook](board/runtime/profile_install.h) at tick 501. The initial USB echo confirms staging only. Reloading or switching before the deadline cancels the pending Main owner. Wait until the save completes before changing profiles or unplugging.
- Main uses the active slot's existing MRG1 area. The strip stays shared. Unconfigured slots keep the original shared colors. Returning to stock exposes the stock shared colors. Valid custom data is retained by the custom save path, though the gamepad revision and checksum may change. The first build with OEM writes (8c74014) erased the same pair twice when both timers expired together.
- The [deferred scheduler tests](audit/coalescing-results.json) compare that earlier build to this candidate. The native scheduler snapshots time at 0x8dda4, checks the RGB deadline at 0x8dd94, and checks the keymap deadline at 0x8dd9c. The handoff requires a nonzero keymap deadline strictly in the past relative to the same snapshot using modular time, clear low dirty bits and no other due macro write. A late rearm falls back to the standalone Main path on scheduler return. The strip still uses its own shared sector.

### Profile backup compatibility

The [migration tool](../../../js/app/profile-migration.js) accepts 21 disjoint three-key SOCD groups on the qualified v0.20 target. [Cloud validation](../../../cloud-worker/schema.js) checks reciprocal assignments and requires the 0.1.3.0 base, Per LED RGB palette and refresh rate for v0.20. Single profiles and four-slot backups use the same record parser. Older destinations retain their existing limits. These changes are local until the Web Driver and worker are published together.

## Recovery and switching firmware

The application bank starts at 0x80020000 and ends before 0x80060000. The complete 128 KiB at 0x80000000–0x8001ffff is excluded from the image. [Recovery replay](audit/verify_boundary.py) executed the linked 08 01 entry on all four applications and the captured loader in Unicorn with modeled ROM services, NOR, reset and USB.

- The active app staged 1,024 backup blocks of 256 bytes. Each successful transfer reached the first instruction at 0x80021000. Loading v0.20 programmed 816 blocks with last erase byte 0x80052fff.
- All six directions between v0.20 and factory 0.1.0.0, factory 0.1.3.0 and custom v0.19.5 preserved the entire low region. Six interrupted transfers between 0.1.3.0 and v0.20 restored the staged backup. A corrupt active image with valid backup recovered. Two invalid images stayed in recovery.
- This is a code and emulator result. It cannot guarantee access to recovery on a physical board, successful USB enumeration, power-failure recovery, or compatible settings after changing factory generations. Keep exports and calibration records separate from the firmware.

## Verification and remaining work

| Evidence | Result |
|---|---|
| [Firmware](test-results.json) and [driver](web-verification.json) | 48 offline jobs and 43 browser/Node jobs passed |
| [Clean rebuild](rebuild-verification.json) | 101 source inputs plus factory image reproduced both applications, ELF, map, linker script and both manifests |
| [Replay](replay/v020.json) | 12 byte-exact and 27 timing-aware trace comparisons, 48,252 scans, 4,031 balanced press/release pairs, 2,355 boot and 5,101 NKRO submit entries |
| [Live edits in emulation](ordinary-verification.json) | 704 remap scenarios across 64 keys, 134,336 frames, zero failed checks |
| [Selector and cursor](replay/cursor.json) | 1,008 cases with no mismatches |
| [Lighting](led/verification.json) | Three Fn layers, four profiles, 60/75/90/120 Hz settings and journal rotation cases |
| [Ownership stress](host/test_ownership.c) | 32,768 randomized transitions, 2,097,152 per-key comparisons under trapping UBSan |
| Rejection tests | 30 image/layout mutations, 14 candidate and 13 reference boundary mutations and 15 invalid feature or identity configurations |
| [Gamepad restore](audit/restore-results.json) | 132 cold loads, 8 sequential loads including revision rollover, 1,920 single-bit corruptions, zero flash writes |
| [Combined saves](audit/coalescing-results.json) | 60 scheduler scenarios and 16 rollover cases. Eight simultaneous updates used 8 profile erases, down from 16 |
| [Native readback](audit/native-save-results.json) | 8 successful reloads, 72 rejected faulty writes, 18 cases with recovery proof withheld |
| [SOCD profile restore](audit/dense-results.json) | 21 groups per profile. All 252 records matched after reloading four slots through the driver and emulated firmware |
| [Cloud profiles](../../../tests/profiles/v020-cloud-tests.cjs) | Checked 1, 4, 5 and 21 groups and rejected duplicate or inconsistent records |
| [OEM colors](audit/lighting-results.json) | 8 Main saves across 4 profiles, 32 fresh loads and 8 deferred-save scenarios |
| [LED journal](led/verification.json) | 112 switches, 112 successful subsequent saves, 4 corrupted slots rejected |

[Timing tests](replay/time-verification.json) cover 128 position and clock boundary cases. First expiry in 12 pulse cases occurred at simulated 2.000–2.073 ms. [Paired waveform tests](replay/sensitivity.json) impose 8 and 13 kHz scan rates. These tests use the v0.19.4 ELF as the timing reference. Its two scan rates gave different report counts for 12 of 60 waveform pairs. All 60 now agree. [Long replay](replay/v020.json) preserves both historical baselines and checks the four expected extra release/repress pairs are absent. Submit entries are observations at an emulated call boundary. No field failure rate, physical scan frequency or host delivery measurement follows from these experiments.

The Windows host harness used trapping UBSan. This toolchain did not include an ASan runtime. The next physical qualification must measure stack and heap peaks, sensor cadence, real USB completion and host edges under load, Fn-held movement, aliased keys, SOCD, calibration, LED switching and independent recovery. This project did not perform those operations.

### Physical qualification still open

No row below has physical evidence for this build. Record the tested image digest, host, keyboard revision, calibration state, profile and captures alongside each result. Keep device identifiers out of shared reports.

| Area | Evidence needed before release |
|---|---|
| Recovery | Independently demonstrate recovery entry and return to both supported factory applications on a test board. Verify the low region and separately confirm which settings survived. |
| USB delivery | Compare real host reports with press/release sequences in boot and NKRO modes, including resume, reconnect, XInput changes and repeated controller-only WASD presses. Check for duplicate, missing, stuck or leaked keyboard events. |
| Key ownership | Hold W, press Fn and 1, release 1 and Fn, then release W. Require zero premature W releases. Repeat with Fn2 and Fn3, two-key arbitration, three-key groups and aliased outputs. |
| Input timing | Correlate sensor movement, native latch, tentative action and actual host packets for short taps, partial travel and fast reversals. Verify calibration across cold starts. |
| Lighting and persistence | Confirm all four slots on both drivers and the three custom Fn layers on the project driver. Reconnect after ordinary and combined edits. Check actual north/south timing at each refresh setting and verify strip independence. |
| Resource limits | Measure real stack and heap usage under combined USB, LED rotation, profile reload and rapid input. Record unavailable measurements explicitly. |

## Reproduction on Windows

Use 64-bit Windows with Python 3.14, the packages in [requirements.txt](requirements.txt), Node, Playwright with Edge/Chromium and pinned Zig 0.17.0. Set `ZIG` to the full path of the compiler. Run from this folder with Python assertions enabled.

```powershell
python -B verify_gate.py
python -B verify_gate.py --check-reports
python -B verify_evidence.py
```

The first command builds, repeats the build in an isolated folder, runs the firmware and Web Driver suites and checks the reports. The second checks existing reports. The third tests rejection of 45 stale or incomplete report variants in memory. For compilation alone use `python -B build20.py`. Preserve checkout line endings for digest verification. The complete local verification needs the v0.19.1 and v0.19.4 reference ELFs next to their applications, v0.19.5 candidate and manifest in the sibling v0195 folder, and the private digest-pinned 128 KiB capture under `firmware/stock firmware`. These fixtures are available in the development worktree. Do not publish the private capture.

Keep commit 69139d6 for the previous scanner fixture. For the SOCDv2 comparison, keep local Git history through commit 49038f3. For the erase comparison, keep local Git history through commit 8c74014. The verifier can also use that commit’s pinned candidate and manifest in `graphify-out/phase2`. For the additional six worker/API and headless browser checks use `npm ci --ignore-scripts` and `npm test` in `cloud-worker` with the matching Playwright Chromium installed. These tests use a temporary local MongoDB instance and mock browser requests. They are separate from the 43 Web Driver jobs.

The local Graphify board graph (402 nodes, 1,263 edges) and preprocessed C graph (195 nodes, 788 edges) provide navigation. Assembly and conditional includes require direct inspection. Static REA analysis parsed both driver bridge scripts. The Linux-only firmware signature scanner was unavailable on Windows. Native conclusions here use direct byte comparison, Capstone RV32 instruction checks, pyelftools and Unicorn replay.

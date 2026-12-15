# Recovery v2 candidate verification

The three development builds appear under Custom firmware. The tests below ran offline. No updater command was sent and no physical boot, USB delivery, reset, reconnect, or recovery was tested. The previously captured Hall samples are replay inputs only.

| Candidate and evidence | Firmware SHA-256 | ELF SHA-256 |
| --- | --- | --- |
| [v0.16.2-Safe-Mode](../../../firmware/custom/ae64-xinput/candidates/v0.16.2-Safe-Mode) | `d4ce3b2c187514510659d290613a5c73a0373b2b255449703525a4d807a468db` | `794d59ab12cdb5e4798c5d5144e6d6323c403d6ffa81e2d79ff44431046079c4` |
| [v0.17.5.2-Endgame](../../../firmware/custom/ae64-xinput/candidates/v0.17.5.2-Endgame) | `57775eb0a775a7788a6dae6a22b0821db3e31334a42bb1240b97572fc2d9e63d` | `127342131bfa992fe989c84ad6a5964cdc4f971123728e2cd4a38526c2d97a29` |
| [v0.17.6-beta](../../../firmware/custom/ae64-xinput/candidates/v0.17.6-beta) | `349b46965be7beea0bfa934030e98f9524d72ccea1ba21f419213105fb6cd014` | `9c7b0627901985b32ec636d675dab4a23e0ca71d1946833a3a77dbb652a47ba8` |

The revised v0.16.2 ignores legacy thresholds without a matching device-bound recovery record. Synthetic board tests seeded each slot with 28,000 and 48,000. The linked dispatch replay also checked the actual response, with both limits at 65,535, mouse speed at 750 and revision 7 unchanged. Ordinary boots still load a valid device-bound record. After a Web Driver flash, v0.16.2 operation 5 instead writes both sentinels and clears proof. The board fixture checked blank storage, a verified record, conflicting commands, preserved mouse speed and preference, and rereading empty proof after both startup captures. Simulated WebHID transfers checked all four initial profiles and refused success on rejection or inconsistent readback. The bootloader and its transfer protocol are unchanged.

## Image and resource audit

| Build | Container bytes | Program end exclusive | Minimum 4 KiB sectors | Reserved RAM used / remaining | Malformed images rejected |
| --- | ---: | --- | ---: | ---: | ---: |
| v0.16.2 | 166,056 | `0x80048900` | 41 | 3,624 / 472 | 38 |
| v0.17.5.2 | 175,616 | `0x8004ae00` | 43 | 3,828 / 268 | 42 |
| v0.17.6-beta | 176,520 | `0x8004b200` | 44 | 3,828 / 268 | 44 |

The independent ELF parser in [verify_flash_safety.py](../../../firmware/custom/ae64-xinput/source/verify_flash_safety.py) reconstructed the expected payload from the pinned factory application, authorized changes and linked sections. It checked original signatures, container CRC, DeviceInfo, native reset and UID bindings, recovery sentinels, features, section permissions and the 256-byte padded program range within the existing application bank. The covered sectors are a geometric lower bound. Updater erase coverage and acceptance remain unmeasured. The bootloader and protection configuration were untouched.

Each build has 97 normalized source hashes in its manifest. The three bundles use a common source tree. Both Endgame images and their linked ELF files remain byte-identical to the previous candidates. The 4,096-byte static reservation retains a minimum of 256 bytes of headroom. The Endgame builds have just 12 bytes above that minimum. Their 64-byte DMA report allocation is 32-byte aligned and disjoint from the 136-byte transport state and 412-byte configuration workspace. Deferred-success probing and physical transactional storage remain absent. Only the beta has the two L19 and L20 renderer patches.

All three links have a maximum direct frame of 656 bytes, longest decoded custom call path of 2,000 bytes and callback-expanded maximum of 2,288 bytes. The limits are 1,024, 2,048 and 2,432 bytes. The longest expanded path starts at `board_dispatch_hook` and reaches gamepad configuration validation via the shared trailer save. The stack audit now includes the QoL and recovery writer callbacks. These are static bounds on modeled paths. Unresolved indirect jumps, native callees, interrupt nesting and physical high-water marks remain outside that estimate.

## Native and integrated tests

Each image passed both AddressSanitizer with the MSVC x64 runtime and trapping UndefinedBehaviorSanitizer using Zig 0.17.0. See `verification-address.json` and `verification-undefined.json` in each evidence directory. Each run includes 32 named suites or integration checks plus the board and range fixtures. Fourteen board suites compile with the actual board flags including `AE64_QOL_CONTROLS` and `AE64_RECOVERY_V2`. Endgame adds the managed controller model, input concurrency and dual USB. The reference-band classifier is also built separately for regression coverage. Linked assembly and the beta renderer have separate replay tests.

- The main board fixture passed 3,505 checks on v0.16.2 and 4,832 per Endgame image. It exercises real vendor dispatch, full-width readings, invalid edits, revision conflict, unchanged saves, profile selection, preservation through keymap erasure, mouse scaling, proof creation or refusal and startup routing. Reset checks cover stale requests, active uploads, queued commands, deferred saves, configuration leases and suspend.
- Recovery storage tests cover legacy thresholds, two distinct startup observations, all 256 capture flag combinations, 352 record bit flips and 44 interrupted writes. Boot and query paths issue no modeled flash writes. The shared profile erase remains vulnerable to loss of the current copy during power interruption.
- Fn continuity passed 413,534 checks on Factory USB and 494,830 on each Endgame link configuration with zero premature W releases in the synthetic trace. Browser-to-C integration covered 423 lighting packets and 126 gamepad checks. The [driver workflow](RECOVERY_WEB_DRIVER.md) documents the browser-facing controls.

## Linked RV32 replay

Unicorn 2.1.4 executed the exact packaged code with modeled RAM, peripherals and identity. The evidence in each candidate directory is bound to its SHA-256.

- [Startup and QoL replay](../tools/bench_qol_controls_rv32.py) ran 26 cases under two interrupt states per candidate. It used recorded released and held ranges, synthetic calibration and modified records for missing configuration, a different UID, CRC and revision errors, mixed keys, ADC faults, partial travel, changed calibration, and threshold boundaries. `linked-qol.json` includes the input captures. Maximum modeled startup stack span was 256 bytes with the sensor probe and UID routine stubbed.
- [QoL dispatch replay](../tools/bench_qol_dispatch_rv32.py) initialized the linked board, obtained settings, rejected seven unsafe restart requests and reached the existing PPOR store at `0x8002e750` with interrupts masked for the verified request. Emulation stopped on the first 32-bit write of 10 to `0xf410001c`. A normal query executed 5,245 or 5,249 modeled instructions with no measured masked interval. This does not establish wall-clock timing or confirm a real restart.
- The [v0.16.2 scanner replay](../tools/bench_native_math_rv32.py) checked 404 full or partial frames and 19,968 guard classifications with 64 random frames. Four separate pipeline hooks were checked against their linked targets and isolated from this math comparison.
- Each [Endgame math replay](../tools/bench_endgame_travel_math_rv32.py) used the same-link control, 10,000 deterministic pipeline inputs, 490,574 linked arithmetic comparisons, 788 full or partial scanner frames and 19,968 classifications. Forced-preemption and 96 startup register cases passed per Endgame build. Both links passed 60 partial-transfer cases and eight pending-writeback cases, including the bounded deadline. See [beta RGB verification](V0176_RGB.md) for separate rendering, scanner and input results.

## Web Driver and reproducibility

The [Web Driver offline workflow](../../../firmware/custom/ae64-xinput/candidates/web-tests.json) passed all 33 checks and suites, including 49,809 firmware checks. The simulated updater completed both Endgame candidates through a manually selected blank-serial bootloader and verified the returning application. A mismatched readable bootloader ID blocked writing, and a changed or missing application ID prevented success. The [linked packet test](../../../tests/firmware/recovery-linked-tests.cjs) checked the production JavaScript decoder, upgrade eligibility and restart request against the three RV32 packet captures. The [browser simulation](../../../tests/firmware/recovery-browser-tests.cjs) checked both picker groups, the new feature and performance columns, the profile 1 notice, the disabled review on an unconfigured keyboard, review after qualification and cancellation before transfer. No browser test has permission to substitute for a physical cold boot.

[Source restore checks](../../../firmware/custom/ae64-xinput/candidates/restore-checks.json) reassembled all three 98-section bundles and rebuilt each from an independent path. Container bytes and allocated ELF sections were identical. Only debug information differed in the relocated ELF files. For packaging and storage limitations see the [candidate notes](../../../firmware/custom/ae64-xinput/candidates/README.md).

## Physical release gates

- [ ] Verify independent bootloader recovery and updater behavior for each exact container, especially the beta's 44-sector footprint.
- [ ] On each test keyboard install v0.16.2, set the thresholds manually and perform separate released and held Esc + Space cold boots. Confirm settings readback before upgrading.
- [ ] Check Factory USB, Managed USB, both startup preferences, emergency fallback, ambiguous startup and recalibration on each Endgame image. Confirm restart and actual transport after reconnection.
- [ ] Verify profile and lighting preservation, native and managed mouse movement, host HID continuity, DMA retirement, suspend/resume and unplug/reconnect on hardware. Measure real stack, heap, scanner and USB timing under load.
- [ ] Check all physical lighting modes and overlapping L19/L20 waves, including saturation, rapid keypresses and profile changes. Keep all candidates outside the release allowlist pending qualification.

# AE64 Pro v0.13.b reliability follow-up

v0.13.b builds on v0.13.a and reports custom version `0.13.2.0` in DeviceInfo. The standard release remains v0.12. This candidate passed offline verification. This work did not flash the keyboard or validate bootloader acceptance, rollback, Windows XInput, USB recovery timing, or input latency on hardware.

[Candidate (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/custom/ae64-xinput/v0.13.b/AE64-Pro-v0.13.b-reliability.candidate) · [Build manifest](../../../firmware/custom/ae64-xinput/v0.13.b/build-manifest.json) · [Verification](../../../firmware/custom/ae64-xinput/v0.13.b/verification.json) · [UBSan](../../../firmware/custom/ae64-xinput/v0.13.b/verification-undefined.json) · [ASan](../../../firmware/custom/ae64-xinput/v0.13.b/verification-address.json)

## Changelog

- **Late Xbox IN recovery.** The scheduler continues to observe a quarantined endpoint after a missing completion and an expired PRIME wait. When EP5 IN PRIME eventually clears, it issues one direction-specific flush and gives it a fresh 20 ms deadline. The in-flight buffer stays owned until FLUSH, PRIME and ACTIVE are clear. The scheduler clears only this endpoint's stale completion latch and checks it again before releasing the buffer. It submits neutral before accepting a new press. A flush that remains active leaves the endpoint quarantined. The late-PRIME regression covers recovery with no completion callback, a stuck flush, stale completion and preservation of unrelated endpoint bits. The existing USB lifecycle suite covers bus reset, suspend/resume, late configuration and enumeration failure.
- **USB startup and traffic.** Retains the five-second, one-time, keyboard-only retry after a bus reset that fails to reach configuration. Charger-only power leaves the startup timer unarmed. Repeated awake resets share the deadline. Suspend pauses the attempt and resume or a new reset starts its next window. A configuration event can cancel a pending retry before detach. An OUT setup failure or absence of driver traffic leaves the configured persona in place. These signals provide no reliable basis for another automatic disconnect. The fallback leaves the saved setting and profile flash intact. [Startup state machine](V013A_USB_STARTUP.md#startup-behavior)
- **Repeated USB preference.** Retrying the already saved choice requires no native profile erase or trailer program, including after a failed detach or the keyboard-only startup fallback. The runtime USB revision remains the Web Driver's transition/acknowledgment token and advances for every accepted transition. The durable GPU1 generation advances only when a different preference saves successfully. Cold boot seeds the runtime revision from the durable generation. Native keymap, Fn and Main RGB saves preserve the durable generation. An already settled choice advances neither counter. Identical-data checks for Fn RGB, Main RGB and gamepad mappings remain in place. A hardware preview or separate explicit save would need a RAM-only override with unambiguous apply/cancel, profile-switch lifetime and disconnect behavior. The existing custom commit operations continue to persist.
- **Calibration diagnostics.** A new read-only AGP1 reply distinguishes an invalid currently evaluated frame, a valid one and an unevaluated state after reset or a scan watchdog. The existing last-fault command still preserves the last reason and key alongside the consecutive-invalid count. Calibration faults still neutralize the entire controller and require release before rearm. Per-control fault isolation remains deferred until the safety of resuming unaffected controls can be demonstrated on hardware.
- **Keyboard delivery.** Added regressions for two consecutive lost keyboard reports, ring congestion, suspend/resume, controller mode and profile transitions, and duplicate modifier ownership. In the fixture, the third eligible reconciliation frame clears stale HID A from boot and NKRO reports while retaining both Shift bits for their owners. The native completion callback at payload offset `0xE9B8` calls the readiness path at `0xB662`. That path does not identify which keyboard report completed or whether its contents reached the host. Reconciliation still uses bounded retry requests.
- **Sensor coherence.** The stock scan can return at the first changed native key event (payload `0x6BB6–0x6C0A`). Later travel records may still contain the previous sample when an armed controller reads them. The new regression demonstrates stale travel alongside two consecutive fresh digital edges, then refresh on a full pass. The existing complete-pass gate for release-to-rearm is retained. Gating every armed frame on a full pass would also hold back fresh digital events, with potential loss of rapid taps. No native actuation, rapid trigger, or advanced-key hook changed. No coherent native sample epoch was established.
- **Stack audit.** Resolves 17 production callback sites in the linked image, records five unresolved transfers, and includes fixed native caller frames where call sites are proven. [Stack, heap, DMA and IRQ measurement plan](V013B_STACK_MEASUREMENT.md)

### AGP1 diagnostics

Send command group `0x10`, opcode `0x2D`, protocol version 1, with an empty payload. The nine-byte reply starts with version byte 1.

| Payload offset | Value |
| --- | --- |
| 1 | XUSB traffic bits. Bit 0 indicates an expected IN transfer completed. Bit 1 indicates an accepted XUSB LED or rumble OUT packet. |
| 2 | Sensor state. 0 is unassessed, 1 is last evaluated frame valid, 2 is last evaluated frame invalid. |
| 3, 4 | Current fault reason and physical key. Without an active fault these are 0 and `0xff`. |
| 5–8 | Durable USB preference generation, unsigned little-endian. |

The traffic bits capture evidence since bus reset or persona initialization. An old bit after resume means a packet completed earlier in the session. USB configuration and queue submission alone do not set either bit. Even an accepted OUT packet cannot establish that a Windows game or tester sees valid input. AGP1 `0x2B` retains historical fault data and `0x2C` retains the startup-fallback state. Older firmware can continue using the existing protocol and host UI.

## Persistence and flash ownership

The [portable A/B engine](../../../firmware/custom/ae64-xinput/source/portable/ae64_transactional_storage.c) accepts an entire record and alternates between two independent erase domains. It checks the erase, writes and reads back the generation/header CRC and payload CRC, then programs a separate commit marker last. Recovery accepts only fully committed CRC-valid records and compares generations across counter wrap. Ambiguous equal or half-range generations and read failures stop the operation. A failed save can leave the complete old or complete new value recoverable, depending on when the interruption occurred. The host suite includes 6,096 byte-offset cuts over erase, staging and commit, 417 injected read failures and 2,656 single-bit corruptions.

All 64 sampled 4 KiB pages from `0x800C0000` through `0x800FFFFF` had zero nonblank bytes and erased-page CRC-32 `F154670A` in the extended inventory. All 64 matched the later raw capture, which held 262,144 consecutive `FF` bytes there. This describes reads from that keyboard. It leaves ownership, independent erase geometry, aliasing, updater and factory-reset behavior, and recovery after power interruption unverified. The A/B engine ships as host-tested source with no device backend and consumes no bytes in the candidate image. The device still writes its existing profile trailers under the prior address and readback guards. A save can still be interrupted between native erase and trailer reconstruction. [Physical flash readback](../hardware/PHYSICAL_FLASH_READBACK.md)

## Recovery scope

The captured second-stage bootloader V1.0.4.0 owns the board's USB recovery interface. If it is already enumerated, the Web Driver can select it explicitly, verify the board and use a bundled factory image. That route does not depend on the application running at the time of the transfer. Independent entry into that mode with a broken, CRC-valid AE64 application remains unverified.

The captured dispatcher can reject an active image with bad magic, board ID or payload CRC and attempt a restore from a valid backup. A CRC-valid application that hangs can pass those startup checks. The trace shows a restore branch, while physical interruption and restoration remain untested. The application update keeps the bootloader, its configuration, the backup bank, calibration and native settings outside the audited candidate write range. The erase geometry reported by the trace and the modeled transfer checks do not establish the complete erase footprint on hardware. [Bootloader readback and restore conditions](../protocol/BOOTLOADER_READBACK.md)

HPM5300-family documentation exposes serial ISP paths in MCU boot ROM. A recovery procedure would need the actual MCU marking and PCB revision, verified boot-select access and wiring, and a successful read-only connection on a recovery-capable lab unit before any restore trial. No manufacturer-documented AE64 cold-entry sequence was established. [HPM5300 datasheet](https://www.hpmicro.com/Public/Uploads/uploadfile/files/20250205/HPM5300DSV011.pdf#page=11) · [HPM5300 evaluation board guide](https://hpm-sdk.readthedocs.io/en/v1.11.0/boards/hpm5300evk/README_en.html)

## Image size and RAM

| Measurement | v0.13.a | v0.13.b | Change |
| --- | ---: | ---: | ---: |
| Full candidate, including 4,096-byte header | 147,248 B | 147,456 B | +208 B |
| Application payload | 143,152 B | 143,360 B | +208 B |
| Linked extension `.text` | 27,934 B | 28,162 B | +228 B |
| Linked extension `.rodata` | 526 B | 506 B | −20 B |
| Linked extension `.data` | 0 B | 0 B | 0 B |
| Linked extension `.bss` | 3,120 B | 3,120 B | 0 B |
| Custom RAM used with alignment | 3,152 B | 3,152 B | 0 B |
| Free in 4,096-byte custom RAM reservation | 944 B | 944 B | 0 B |
| Native heap reservation after custom carve-out | 12,284 B | 12,284 B | 0 B |
| Largest decoded custom frame | 672 B | 672 B | 0 B |
| Fixed-edge custom chain | 2,016 B | 2,016 B | 0 B |
| Callback-expanded custom chain using the new auditor | 2,416 B | 2,416 B | 0 B |
| Deepest chain above plus proven native outer frames | 2,464 B | 2,464 B | 0 B |

The total stack depth including unresolved native calls and interrupt nesting remains unmeasured. The stack sums and heap reservation do not measure physical high-water use. Measuring per-key freshness requires synchronizing repeatable physical actuation, the last stock travel write for each contributing key, and the USB report. A USB trace alone can measure actuation-to-report latency. Use first, middle and last scan positions with quiet input, rapid changes, rapid trigger, Fn and mixed keyboard/controller congestion. Confirm emitted boot and NKRO reports in the same capture.

The project limit at the time of this build was 148,480 bytes. The current tools allow a 262,144-byte application container, leaving 114,688 bytes between this candidate and the bank boundary. The archived manifests describe the original build. [Current size limit and bootloader evidence](../protocol/BOOTLOADER_READBACK.md#application-bank-size) The audited 256-byte-padded programming range is `[0x80020000, 0x80044000)`, within the active bank ending at `0x80060000`. Payload CRC-32 is `09B92F82`. SHA-256 is `9e5688d0bd851ccaceca540baf53896c91dd3eb3a246a805356f62a0ed62e5ad`.

## Verification and manual test

- Zig 0.17.0 rebuilt the candidate byte-for-byte. The independent image audit exercised 18 malformed containers, validated the linked extension and original-byte boundaries, and reassembled all 2,634 vendor write packets. The stack auditor passed six tests.
- The original and new host checks passed with standard WASI, WASI UndefinedBehaviorSanitizer and native AddressSanitizer. They include 17,008 USB checks, 1,043,475 A/B checks, 163,183 keyboard release checks, 2,939,445 scan-policy checks, 163,958 differential evaluator frames, 100,000 malformed vendor mutations, and both JavaScript/C integration suites.
- The Web Driver smoke, firmware UI and flasher suites passed. The ordinary release path still accepts stock and v0.12. The v0.13.b file is available only under the explicit local-file test path, with a matching SHA-256 and acknowledgment. Substituted files are rejected even when they have the same size and a valid container CRC.

In the local Web Driver, open **Firmware → Choose local firmware** and select the original `.candidate`. The development entry opens for review. The test starts only after target review and acknowledgment. Physical flashing was left to the user.

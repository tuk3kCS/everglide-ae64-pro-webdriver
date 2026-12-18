# AE64 Pro v0.14.3-Tung-beo

This offline candidate is based on v0.14.2. DeviceInfo reports `0.14.3.0`. The Web Driver keeps the five bundled factory images and the exact approved custom releases available, including normal factory recovery. It verifies size and SHA-256 before review and before USB writes. Development identity is decoded independently of the version. Even a CRC-correct image with its version marker removed needs an approved hash. Existing exact archived test images retain their manual flow. The new candidate remains outside both allowlists.

[Candidate image (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/custom/ae64-xinput/v0.14.3/AE64-Pro-v0.14.3-Tung-beo-hardening.candidate) · [Build manifest](../../../firmware/custom/ae64-xinput/v0.14.3/build-manifest.json) · [Verification](../../../firmware/custom/ae64-xinput/v0.14.3/verification.json)

## Changes

- **Last Override ownership.** The native advanced-settings command replaces live RAM before its 500 ms deferred save. It does not reset the working keyboard ledger first. A Last Override press now locks its action and partner by physical key. Release and restoration use that snapshot even after an action, strategy, partner or record changes. If a new logical press names a key whose live snapshot points to another partner, the two lifetimes stay independent. Subsequent presses use the newly selected settings.
- **Suppression handoff.** Removing the winning owner restores the original surviving action only when its reciprocal lifetime is live, the native logical latch is still down and the combined suppression and release-to-rearm mask allows it. The suppressed lifetime ends. A released or reset key cannot be restored from its old snapshot. Mode changes and genuine resets continue to reconcile the working ledger without writing queued HID or DMA buffers.
- **Factory SOCD strategies.** Strategy 1 retains factory no-restore behavior. Strategies 2 and 3 retain the native first-priority and neutral event decisions. The shared factory release call now resolves the actual partner for strategies 0 and 1 on native press. Strategy 3's neutral event still releases self. Delegated keyboard lifetimes affected by a changed live advanced record are retired before its payload is copied and logically held sources rearm on release. Byte-identical SOCD updates preserve the active lifetime. The native keymap reload invalidates delegated lifetimes. Only keyboard Last Override uses the custom pairing algorithm.
- **Fn cleanup.** Preserves ordinary keyboard and Last Override working-ledger owners and retains previous keyboard report comparisons. Factory Fn cleanup clears mouse, consumer and system report values and pending per-key timers. Those lifetimes remain native. The three bypassed functions remove currently emitted macro entries without stopping the macro timeline. Native full reset and emergency paths still use the factory reset. Shared report fields and advanced multi-action lifetimes lack evidence for safely extending continuity to them. [Pinned native audit](V0143_NATIVE_AUDIT.md)
- **Persistence.** GPR2 validates before allocating aligned program buffers and checks the complete record byte-for-byte after the final write. This removes overlapping decode and write stack frames. The host-only ATX1 engine skips identical records and distinguishes a potentially committed transaction after a marker or validation I/O failure. No physical ATX1 backend is linked and no new flash domain is allocated. Existing custom and native profile saves can still lose data during a power cut. [Flash map, storage design and validation gates](V0143_PERSISTENCE.md)
- **Read-only diagnostics.** AGP1 `0x2E` accepts an empty payload. Its reply `[1, 0]` identifies schema 1 with physical storage disabled. Generation, domain, migration, mirror and operation counters are unavailable in this state. The Web Driver queries the command only after a custom capability check. Older custom and factory firmware retain their existing behavior.

## Build and verification

| Measurement | v0.14.2 | v0.14.3 |
| --- | ---: | ---: |
| Container including 4 KiB header | 150,104 B | 152,240 B |
| Linked `.text` | 30,808 B | 32,944 B |
| Linked `.rodata` | 507 B | 507 B |
| Linked `.bss` | 3,248 B | 3,376 B |
| Used of 4,096 B custom RAM | 3,280 B | 3,408 B |
| Remaining custom RAM | 816 B | 688 B |
| Largest decoded custom frame | 688 B | 688 B |
| Fixed-edge custom peak | 2,016 B | 2,000 B |
| Callback-expanded custom peak | 2,416 B | 2,176 B |
| Peak incl. verified outer native frames | 2,464 B | 2,224 B |

The callback-expanded budget stays at 2,432 bytes. Native dynamic frames, unresolved calls and interrupt nesting leave the physical stack high-water unmeasured. The 688-byte remainder is in the static custom RAM reservation.

New patch sites are `0x80025F1E` (factory bytes `eff0df95`, shared native SOCD release) and `0x8002D8AC` (factory bytes `ef70efbc`, accepted advanced payload copy). The independent audit verifies both JAL targets, the original advanced type store and argument setup, and the absence of ATX1 symbols from the device image.

Zig 0.17.0 rebuilt the candidate byte-for-byte. The standard, UBSan and ASan runs passed the complete offline firmware suite. The boot and NKRO fixtures passed 296,150 Fn and SOCD checks. The portable ATX1 fixture passed 1,044,383 checks and the GPR2 fixture passed 1,628,076. The Web Driver passed all 28 Pages regression commands, including 42,238 flasher checks.

SHA-256 `d664b28b40b548aca082b7fb11353cbe650f37aa962c26347daa70bd9ad9b74e`. Payload CRC-32 `376CC052`.

## Hardware status

The largest captured installed container was 149,416 bytes. This candidate exceeds it by 2,824 bytes. The offline model puts its padded write range at `[0x80020000, 0x80045300)`, covering at least 38 address-aligned 4 KiB sectors within the application bank. Actual updater writes, acceptance, rollback and physical input timing remain unverified. The device has not been flashed with this build.

A bench check requires an independently recoverable unit and explicit approval of the exact image. Capture the host's boot and NKRO reports during the original hold-W, hold-Fn1, tap-F1 and release-Fn1 sequence. Require zero W-up reports before native logical W release, no duplicate press, and correct release at the Rapid Trigger point. Repeat for both USB personas, each SOCD strategy, a live SOCD edit and a suppression handoff. Use the separate flash report for the physical persistence evidence needed before approving a storage backend. [Bootloader evidence](../protocol/BOOTLOADER_READBACK.md#application-bank-size)

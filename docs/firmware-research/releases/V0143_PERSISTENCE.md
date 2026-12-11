# v0.14.3 persistence status

The physical transactional backend remains disabled. Existing native saves still erase and reconstruct the selected keymap allocation and its custom trailers. A cut after native erase can still lose that profile or leave its records at different revisions. The new portable ATX1 changes run only in synthetic tests. [Native layout](../fn-rgb/fn-storage/FINDINGS.md) · [Prior reliability analysis](V013B_RELIABILITY.md#persistence-and-flash-ownership)

## Flash evidence

Ranges are mapped addresses with exclusive ends. Together the two supplied captures span a 1 MiB address window. This is an observed read range. Exact chip identity, physical address decoding, erase independence and write reachability are still unverified. [Board identification evidence](../hardware/HARDWARE_AND_TOOLCHAIN.md) · [HPM5300 family documentation](https://www.hpmicro.com/en/product-center/microcontroller/hpm5300)

| Mapped range | Evidence and ownership |
| --- | --- |
| `[0x80000000, 0x80020000)` | Low flash containing the second-stage loader and its configuration. |
| `[0x80020000, 0x80060000)` | Active application container. |
| `[0x80060000, 0x800A0000)` | Updater backup. The pinned app stages this with a computed destination equal to active address plus `0x40000`. |
| `[0x800A0000, 0x800A4000)` | Native shared settings, calibration, RGB and a native page that can legitimately read blank. |
| `[0x800A4000, 0x800B0000)` | 12 pages read as erased. Ownership unknown. |
| `[0x800B0000, 0x800C0000)` | Four factory profile slots. Each uses a settings page, macro page and two-page keymap allocation. |
| `[0x800C0000, 0x80100000)` | 64 pages read as erased. Ownership, protection, aliasing and independent erase remain unverified. No domain is allocated. |

All 64 upper pages were rechecked against both earlier captures. Each inventory entry records zero nonblank bytes and CRC-32 `F154670A` for 4,096 bytes. Each matches 4,096 actual `FF` bytes in the later raw capture. The static audit below uses the factory container pinned by SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. [Physical readback](../hardware/PHYSICAL_FLASH_READBACK.md) · [Bootloader readback](../protocol/BOOTLOADER_READBACK.md)

| Pinned stock evidence | Implication |
| --- | --- |
| Payload `0xB600` directly calls the native keymap saver at `0xAF9A`. That saver loads the third word of a profile-indexed 12-byte table at `0x1958C`, erases `0x2000` bytes at `0xAFC0`, writes the `0x16A4`-byte payload at `0xAFF4`, then writes the eight-byte native header at `0xB008`. | The save destroys the old native copy before programming the new one. v0.14.3 retains that ordering. |
| The full-reset branch at payload `0xB38E–0xB3C8` requests erases for `0x800A0000`, `0x800A2000`, and each computed settings, macro and keymap address from the same table. | The traced factory reset owns the native profile range. Absence of an upper erase in this branch says nothing about other paths, future builds or platform service behavior. |
| App erase at payload `0x12A18` schedules 4 KiB requests by shifting count 12 bits. Program at `0x12A42` rounds the byte count to a word count. The leaves at `0xDD08` and `0xDD5C` mask inputs to 20-bit offsets and run relocated ILM helpers. | The wrapper-level request sizes are known. The lower-level physical erase/program units and address aliasing remain unverified. The second-stage loader's 256-byte blocks are a transfer buffer size. |
| The ILM helpers delegate via the table rooted at `0x2001FF00`, through the nested table's `0x18` and `0x28` slots. The erase and program leaves clear MIE around the call and unconditionally set MIE afterward. The production wrapper exposes no useful failure result to the caller. | The existing void wrappers cannot meet ATX1's verified bounds, independently erasable domains, reliable error/timeout propagation and interrupt-state preservation contracts. `fence.i` in the ILM helpers does not validate coherent mapped data reads after media changes. |
| The V1.0.4.0 loader uses CRC checks, sequential writes and a bounded backup restore path. The captured controller still lacks an observed independent recovery entry for an otherwise valid image that hangs. | Static byte ranges and a passing offline packet model do not establish physical acceptance of the new image or rollback after power loss. |

Payload addresses exclude the factory image's 4 KiB header. These traces include computed addresses and the observed indirect service dispatch. They do not reconstruct ROM implementations or execution/cache behavior under flash programming. [Stock handler trace](../protocol/NATIVE_HANDLERS.md#updater-boundary-the-application-does-not-implement-flash-writes) · [HPM ROM API](https://hpm-sdk.readthedocs.io/en/v1.8.0/_static/api_doc/html/HPM5300_2HPM5301_2hpm__romapi_8h_source.html)

## Candidate layout and recovery

No addresses are assigned to new storage. The following comparison assumes, only for sizing, independently erasable 4 KiB sectors and programming units of at most 256 bytes. It excludes format metadata, bad-sector reserve and separate keyboard-wide settings. Actual geometry can change every estimate.

| Option | Lower bound under those assumptions | Consequence |
| --- | ---: | --- |
| A/B custom-only per profile | 32 KiB for four pairs | One selected 4 KiB sector per changed save. Keeps custom RGB and gamepad settings coherent within a profile generation. Native settings have no recovery copy. |
| A/B snapshot of all custom profiles | 16 KiB for one pair | A profile change rewrites all four custom records. Shared global commit can protect cross-profile changes at the cost of more reads and writes per edit. |
| A/B complete keymap per profile with custom trailers | 64 KiB for four pairs | Compact native keymap and custom records fit an 8 KiB domain if segment descriptors also fit. This does not include the native settings or macro pages, so wider profile edits still need coverage. |
| A/B complete native profile plus its custom records | At least 128 KiB for four pairs | Needs a streaming format to span native settings, macro and keymap data. Independent keyboard-wide preference should have its own lifecycle and revision. |
| Append journal with alternating reclaim domains | Layout depends on committed payloads and workload | Cuts erase frequency for small edits. Reclamation must write and verify a new authoritative snapshot before erasing the prior domain. Adds boot scans and migration complexity. |

A custom-only snapshot needs 1,176 bytes for the compact Fn record, gamepad record and Main RGB record before format metadata. A compact keymap snapshot adds 5,804 bytes, totalling 6,980 bytes. Fn RGB, Main RGB, gamepad bindings and curves belong to the active profile. The profile's native keymap and the advanced actions and SOCD settings stored with it belong to the same generation if edits relate them. Resolve native slot settings, actuation and RT, and macro ownership separately before adding those records. Keep shared switch calibration factory-owned unless an authorized save demonstrably mutates it. GPU1 is a separate keyboard-wide preference generation.

A future implementation can stream each record through the verified physical program unit and incrementally validate CRC and exact bytes. Keep bounded scratch inside the existing reservation and serialize operations in the configuration task. Host success follows verified commit and runtime publication. A power cut before commit leaves the previous generation authoritative. A marker or acknowledgment failure requires a read-only recovery check to decide between the complete old and new generations. If the native allocation is retained as a compatibility mirror, copy it only after the authoritative commit. Read and verify that generation before touching the mirror, and verify the mirror at the next startup before marking it synchronized. Every retry must tolerate a cut anywhere in erase, data program, header program or verification. Independent layout validation and power-cut verification are required before that design can protect native keymaps.

Migration would validate each native segment and FNR1/FNR2, GPR2, GPU1 and MRG1 record individually, then stage a new authoritative generation while leaving the old records intact. Keep absent/corrupt records distinct from valid disabled features. Test all four slots, mixed formats and interrupted migration before selecting the new generation. For downgrade or stock restore, provide explicit export or a verified native mirror. On return to custom firmware, compare recorded native revisions or per-segment fingerprints and require an explicit resolution of divergent data. An older committed snapshot must not silently replace settings changed while running older firmware.

## Wear, stack and real-time behavior

In the portable engine, resubmitting the identical committed bytes keeps the generation and skips erase/program. Comparison is streamed after selecting a valid, unambiguous committed copy. A read fault before mutation returns a definite I/O failure. A failed marker operation or final verification read returns an uncertain result so the caller can recover and retry safely. The WASI and UBSan suites each passed 1,044,383 checks, including 6,096 modeled byte-offset cuts, 417 read failures, 2,656 corruptions and the lost-commit-acknowledgment case. Existing physical-profile no-op checks for Fn RGB, Main RGB, gamepad configuration and the saved Xbox preference still run in the same code paths.

For illustration, with 256-byte units and the ATX1 header and marker aligned to separate units, the custom-only example programs about 1,792 bytes per 1,176-byte save. The compact keymap example programs about 7,680 bytes per 6,980-byte save, excluding extra descriptors. An A/B pair erases each domain about once per two changed saves. At 10 non-identical saves per day concentrated on one profile, each of its two domains sees roughly 1,825 erases per year. Given a verified endurance rating of `E` erases per sector, the nominal wear time under that example is `E / 1825` years. No endurance rating, update timing or save rate is asserted for this keyboard.

The GPR2 save path validates the wire image before entering the phase with aligned program buffers. After header programming it verifies the header and payload byte-for-byte, so it never reconstructs another decoded mapping just to validate identical bytes. This catches payload damage during the header write and keeps the existing CRC and semantic validation on loads. The targeted linked build with the v0.14.2 board code lowered the callback-expanded peak from 2,416 B to 2,176 B without changing the 2,432 B budget or the 3,280 B static reservation use. The release manifest records the values for the integrated image. [Storage codec](../../../firmware/custom/ae64-xinput/source/board/gp_storage.c) · [Stack measurement method](V013B_STACK_MEASUREMENT.md)

The measured stack numbers are linked estimates. Flash latency, instruction-fetch stalls, USB service gaps, watchdog behavior, cache invalidation and IRQ-disabled duration require hardware traces. Do not move erases or programming into the sensor loop or USB interrupt hooks. Suggested bench trace correlates native flash routine entry/exit and MIE changes with USB reports, native logical edges and capture timestamps, taking separate samples for erased and worn domains. Preserve DMA ownership and leave normal input, Fn and SOCD free of flash writes.

## Hardware gates and diagnostics

1. Record the exact chip, flash device and PCB revision. Verify supported read-only identification, mapping, controller protection, cache requirements and capacity. Establish independent recovery and verify backups. Compare mapped range and aliases with repeated read-only captures.
2. Verify a bounded driver on a separately authorized test unit. Establish minimum independent erase size, programming granularity, alignment, interrupt preservation, cache coherence and actual error/timeout behavior. Guard adjacent and protected sectors with before/after readback. Exercise factory reset, upgrade, downgrade and rollback before assigning permanent ownership.
3. Only after those gates, model that geometry in the board-level fault suite. Exercise migration, interrupted native-mirror restoration and repeated recovery cuts. Route only exact approved domains through the physical backend. Keep read-only diagnostics versioned and report domain, generation, status, migration and counters only when implemented. Preserve the normal factory protocol and keep raw erase and program inaccessible to browsers. Production approval requires physical flash and recovery evidence.

| Milestone | Status |
| --- | --- |
| Portable ATX1 engine | Tested offline, with idempotent saves and uncertain commit outcomes. |
| Physical backend and flash ownership | Disabled. Domain independence, aliasing, protection, propagation of errors, and physical ownership require bench evidence. |
| Custom configuration and native keymap atomicity | Both unimplemented on the device. Native erase still precedes reconstruction. |
| Legacy migration | Layout and downgrade behavior outlined. No transactional migration writes occur. |
| Wear reduction | Identical portable commits skip erases. Existing device no-op detection remains in use. |
| Hardware validation and production approval | Pending. No device operations or automatic flashing were performed. |

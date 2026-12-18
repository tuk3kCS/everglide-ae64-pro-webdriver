# AE64 Pro v0.19.1 Endgame qualification candidate

**Development only. Hardware qualification is outstanding.** This replaces v0.19 under **Experimental builds** in the [Web Driver](https://tuk3kcs.github.io/everglide-ae64-pro-webdriver/#firmware). This build does not modify the bootloader. No hardware was flashed.

Application SHA-256 `9161ed8bb70e162a0f3c3fad7bb84f3bf26c03a80e7772eb7d865411b30fb41d` · payload CRC-32 `10484492` · board `0030000A`

[Application](AE64-Pro-v0.19.1.candidate) · [Image audit](image-verification.json) · [Emergency recovery](EMERGENCY-RECOVERY.md)

## Findings and disposition

| Issue | Status | Evidence and remaining limit |
|---|---|---|
| Native USB waits | **Mitigated, pending physical qualification** | [Ten new native hooks](supervised/USB-WAITS.md) bound the identified polls. The new failure path sacrifices availability to preserve DMA ownership. Physical controller timing, hardware writeback and interrupt latency remain unmeasured. |
| Independent emergency recovery | **Partially resolved, with documented limitations** | [Recovery matrix and guide](EMERGENCY-RECOVERY.md). The pinned loader can reject an invalid active bank, restore a valid backup or enter its own recovery path when both banks are invalid. **Independent recovery of a valid-CRC, unresponsive application is unresolved.** All ten injected stalls were selected again on both attempts. No independently verified hardware override was found. |
| Exact linked-image identity | **Resolved and independently verified offline** | The [independent decoder](verify_layout.py) reconstructs every flashed byte from the pinned stock input, ledger and ELF. [Clean rebuild](rebuild-verification.json) matches the entire application, ELF, map and generated files. The audit establishes identity and placement. Some indirect call behavior, native frame depths and hardware effects remain outside the static proof. |

This build reserves 6,144 bytes of custom RAM and supports selectable split refresh. The base stays XS117 C048P010 factory 0.1.3.0. The source baseline is [3932e54](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/commit/3932e54b0e18f02b64e0713cfe12c6631132eb43), v0.19 SHA-256 `0c6557686223178380d5849a9543d5ee3ec8f35936cc5e0b22e7ab550f7ced55`. The prior patch contract is archived in [reference19.json](reference19.json).

## User-visible changes

Open **RGB Settings → Per LED RGB → Refresh per side** and apply 60, 75, 90 or 120 Hz. Each bank has its own time slot. Try 75 or 90 first for flicker. The rate is independent of the animation speed. These are targets. The [linked lighting replay](led/verification.json) achieved 120, 150, 180 and 240 total submissions per modeled second. It cannot measure actual flicker or brightness.

All four profile rates live in RAM. After a power cycle the keyboard starts at 60 Hz until this browser reconnects and restores the preferences for the same device. Missing or unusable IDs disable persistence. Changing only the rate leaves the lighting journal untouched. [Rate protocol, timing and compatibility](led/README.md).

The Web Driver recognizes the exact 0.19.1.0 marker on 0.1.3.0. Direct upgrades to this exact candidate accept running custom firmware v0.16.2 or later, including the separate v0.18 NSLED marker. Review and transfer read the live keyboard identity. Neither requires stored recovery proof or a saved preference for this upgrade. This does not qualify Safe Mode or enable Managed USB. The original firmware-side recovery checks and the older release installers remain unchanged. Disconnect other AE64 Pro keyboards because an anonymous recovery device cannot be matched by serial. Changing bases may reset settings or require recalibration. Back up profiles and calibration first. The current Web Driver exports Per LED RGB settings with each profile. Older backups may omit them.

## Changes relative to v0.19

- [USB handling](supervised/usb_waits.S) covers both USB clock sites, PHY enable and readiness, reset PRIME/FLUSH/STAT, command reset, endpoint closure, setup status, force resume and initialization ordering. [The detailed table](supervised/USB-WAITS.md) explains the ten patches, native callers and continuations. The existing controller reset runs before clearing the 10 KiB descriptor area. Software checks inactivity first. This adds no additional reset command.
- The first USB clock poll uses a sample cap without assuming RAM or timer availability. Later waits use a 480,000-tick window (nominal 20 ms at 24 MHz) and a 1,048,576-sample backstop. Close issues at most three targeted FLUSH requests. Timeout never means a successful transfer. Terminal quarantine masks interrupts and waits without recycling descriptors, writing persistent data or requesting a restart. A critical timeout can make the keyboard unresponsive until power is removed. Another boot may also fail. The fault is debugger-visible only, in t5 before RAM initialization or the eight-byte volatile record at the linked usb_wait_fault symbol later. A halted USB stack cannot report a fresh diagnostic to the browser.
- [Recovery startup](supervised/recovery_port.py) retains required factory setup, calibration checks and device-specific thresholds. It avoids redundant early custom profile loading and defers optional payload decoding on forced keyboard boots until native USB initialization succeeds. Esc + Space still requires application execution. No speculative ROM entry, retained flag, watchdog reset, fallback flash write or bootloader patch was added.
- The existing scanner, continuous Rapid Trigger, two-key ownership, triple arbitration, XInput, Managed USB, Fn1–3 and split effects are retained. Higher rate settings add 16 bytes. Fault state adds eight bytes. The 64-byte linker alignment adds four bytes of initial padding. There are no new persistent flash regions.

| Measurement | v0.19 | v0.19.1 |
|---|---:|---:|
| Application bytes | 194,512 | 196,076 |
| 4 KiB application sectors | 48 | 48 |
| Bytes remaining in 256 KiB application bank | 67,632 | 66,068 |
| Native patches | 97 | 107 |
| Custom reservation | 5,500 | 6,144 |
| Consumed including alignment | 5,268 | 5,296 |
| Custom headroom | 232 | 848 |
| Native heap, gross | 10,884 | 10,240 |
| Native allocator nominal capacity | 10,796 | 10,152 |
| Two native thread allocations | 8,528 | 8,528 |
| Largest further allocation in replay | 2,268 | 1,624 |
| Direct / linked / callback stack estimate | 656 / 2,000 / 2,288 | 656 / 2,000 / 2,288 |
| Static split half-frame instructions | 3,266 | 3,273 |

The native heap is [0x8847c, 0x8ac7c). The extension owns [0x8ac7c, 0x8c47c). Linked BSS starts at 0x8ac80. A further request for 1,628 bytes failed in the two-thread fixture. This is a capacity measurement for one workload, not a runtime low-water mark. Stack budgets remain 1,024 / 2,048 / 2,432. The [stack report](stack-audit.json) excludes nine unresolved transfers, factory/ROM depths and asynchronous or nested interrupts. Successful reset and close samples increased from 112 to 151 and 31 to 72 retired instructions respectively. These are emulator counts for selected paths.

## Verification evidence

- [Manifest](build-manifest.json), [review lock](review-lock.json), [linker script](memory.ld), [per-patch ABI notes](PATCHES.md) and [image verification](image-verification.json) bind 69 source inputs plus the pinned application. The linked ELF has exactly three loadable segments. Only .text and .rodata supply extension flash bytes. .bss has no file payload. The audit covers 107 native patches, 90 continuation or native symbol addresses, 21,675 extension instructions and 3,528 direct targets including 458 AUIPC/JALR pairs. The disassembler explicitly marks 30 unrecognized halfwords or words in the linear factory region, which includes inline data. No extension instruction was undecoded. Static register contracts and directed replay do not prove every possible dynamic call.
- [30 negative cases](negative-verification.json) exercise independent rejection gates, including resealed native and extension changes, ELF sections, symbol contracts, ABI, jump targets, lengths, source, map and compiler arguments.
- [USB](usb-verification.json) covers 144 timer and interrupt combinations, six early-clock cases, ten initialization paths, four EP0 and four EP2 caller cases, 64 direction masks and 16 stale or duplicate callbacks. The four C suites use trapping UBSan. An AddressSanitizer link probe failed because this Windows Zig setup lacks the ASan runtime. No ASan result is claimed.
- [Recovery](recovery-verification.json) includes both USB modes, 45 startup and descriptor cases, 11 interrupted operations and ten valid-CRC stalls. The pinned V1.0.4.0 loader processes the exact candidate with modeled ROM, NOR and USB. [Platform evidence](supervised/platform-results.json) covers the allocator and complete XInput transfers.
- [Input](input/input-verification.json) covers 1,852 directed and randomized scanner frames, 864 triple transitions, 57 Fn sequences, 28 changes and resets, 14 owner collisions and 172 internal XInput frames. [Lighting](led/verification.json) includes 836 client requests and 47,872 pixel comparisons. [Driver replay](driver-verification.json) uses the actual protocol modules. [Web regression results](web-verification.json) cover 36 suites including simulated browser sessions and deployment exclusions. [Test transcript](test-results.json) records the tools and individual runs.
- No device was contacted. A stalled MMIO transaction, unverified ROM state, unrelated system clocks and actual DMA ordering are outside the model. No test substitutes for a recovery method independent of the application.

## Rebuild and audit

Use a short checkout path on Windows x64. The ELF, map, disassembly and standalone verification archives are generated locally. Before rebuilding from Git, check the source hashes in `build-manifest.json`. Git can normalize line endings. If a file differs only by LF or CRLF, use the variant that matches its recorded SHA-256. Full emergency replay and packaging also require the pinned V1.0.4.0 bootloader fixture at `firmware/bootloader/build/AE64-Pro-V1.0.4.0-bootloader.bin`, which is excluded from the public checkout. Use the complete pinned Zig Windows x64 distribution, version 0.17.0, with executable SHA-256 `f54b14f02a4d7d8ac62a94a0663486eb166bba3745d85b466238c1b93e723d46`. This is the installed project toolchain. The hash identifies the executable used here. No upstream signature validation is claimed. Set ZIG to its absolute executable path or place zig.exe on PATH. The recorded target is RV32IMAC ILP32. [build19.py](build19.py) generates the port, compiles the translation units and links directly with Zig's LLD. The recorded commands use $ROOT for the extraction root and $BUILD for a fresh temporary directory.

Use Python 3.14.7 with assertions enabled, Node 26.7.0 and the versions in [requirements.txt](requirements.txt). Run these commands from firmware/custom/v0191.

```text
python -m pip install -r requirements.txt
python -B build19.py
python -B verify_suite.py
python -B verify_bundle.py
```

The suite runs each linked verifier and host test. The archive includes the exact ELF and linker map. The factory application and reconstructed loader are binary fixtures. Never install the loader fixture, ELF or map as firmware. Review-lock changes require a new audit. An earlier build used absolute assembler paths, shifting debug section sizes and non-loaded symbol offsets. The delivered build uses source-relative input names and fixed debug compilation directories. Empty-directory rebuilds compare all bytes of the ELF, map and application.

For the separate repository-wide browser regression, use this checkout with Playwright 1.66.0 and Edge. Run `python -B verify_suite.py --web`. The archive contains the relevant driver source and recorded results. It excludes the installed toolchain, browser, site artwork and unrelated release binaries.

## Prioritized physical qualification

1. **P0, before risking an installed keyboard.** Establish an independent recovery path on a serviceable test board with manufacturer guidance. Confirm it works before trusting any valid-CRC hang scenario. Preserve configuration, calibration, factory image, backup and identity evidence. Avoid intentional corruption or interruption on the user's keyboard.
2. **P0, startup and update.** Qualify both cold starts through v0.16.2 and verify device identity and preference. With a confirmed recovery plan, check normal and forced Factory USB boots, both USB preferences, profile migration, programming footprint, actual restart and rollback on the test board.
3. **P1, USB and input.** Trace host boot, NKRO, media and XInput traffic during repeated suspend, disconnect and bus reset. Measure DMA ownership, MIE-off durations, heap and stack under load. Confirm no premature W release across Fn and correct paired and triple release.
4. **P1, lighting.** Begin dim at 60 per side. Measure north/south voltage settling, current, temperature, submission timing, scan jitter and flicker at 75, 90 and 120. Check Fn overlays, profile changes, reconnect restoration and the 60 Hz default without the driver. Lower the target if margins are poor.

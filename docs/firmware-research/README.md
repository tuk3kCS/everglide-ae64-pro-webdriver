# AE64 Pro firmware research

Start with the [v0.12 project state](PROJECT_STATE_V012.md) for the current release, flash map, bootloader and serial findings, and archived experiments. See [v0.14-Tung-beo](releases/V014_TUNG_BEO.md) for the Fn held-key debugging build and [v0.13.b](releases/V013B_RELIABILITY.md) for the preceding reliability work.

The v0.17-endgame candidate optimizes native Hall travel and fixes reproduced keyboard ledger and composer races. The separate managed USB comparison remains experimental. [v0.17 report](releases/V017_ENDGAME.md) · [Verification and remaining hardware tests](releases/V017_VERIFICATION.md)

The v0.16 development build reduces work inside the ADC interrupt, adds software pipeline counters and adds the Profile Cycle keymap action. [Native input pipeline and verification](releases/V016_INPUT_PIPELINE.md)

The v0.15.1 development build reduces linked RV32 instructions for the Main and strip encoder while preserving all 24 color bits. [Encoder implementation, measurements and verification](releases/V0151_RGB_ENCODER.md)

The v0.15 development build optimizes native keyboard traversal, Fn lighting conversion and calibrated travel classification. [v0.15 execution and lighting report](releases/V015_EXECUTION.md)

The v0.14.7 release optimizes the native Hall scan and normal keyboard processing, with gamepad mode off in the primary benchmarks. [Native keyboard execution report](releases/V0147_KEYBOARD_EXECUTION.md)

The v0.14.6 candidate reduces executed instructions, scan stack usage and work inside interrupt exclusion. [Execution report and linked benchmarks](releases/V0146_EXECUTION.md)

The v0.14.5 diagnostic candidate adds live native scan-loop monitoring and traces the remaining USB DMA ownership boundaries. [Scan rate and native USB evidence](releases/V0145_SCAN_RATE.md)

The [v0.14.4 diagnostic candidate](releases/V0144_DIAGNOSTICS.md) records the native USB queue and callback audit, delegated SOCD continuity, and runtime and updater verification.

This directory incorporates the earlier firmware investigation into the web-driver repository:

- `CHANGELOG_RECONSTRUCTED.md`: differences inferred from the five factory binaries, separated from unavailable manufacturer patch notes.
- `DEVELOPMENT_PIPELINE.md`: architecture, reconstruction, build and flashing workflow.
- `protocol/`: container/flash protocol reconstruction, original host snippets, native dispatch tables and offline container tooling.
- `hardware/`: startup memory maps, MCU-family evidence and source references.
- `gamepad/`: portable mapper, physical adapter, configuration and XUSB research notes.
- `tools/`: scripts for reconstructing binary analysis and checking evidence.
- `full-research.zip`: the complete original research bundle, including disassemblies, analysis data, symbols, evidence and original binary archive. Extract it into a separate folder to use its original relative paths.

Research reports record the evidence and uncertainties at the time of each investigation. For the current release, see the [custom firmware guide](../../firmware/custom/ae64-xinput/README.md), [physical keyboard testing](VALIDATION.md#physical-keyboard-testing), and [firmware library](../../firmware/README.md).

The [v0.10 SRAM and flash charts](gamepad/POLLING_AND_HEADROOM_V010.md#mcu-speed-and-build-budgets) show the custom RAM reservation, application bank, and persistent profile allocations.

The [physical flash readback report](hardware/PHYSICAL_FLASH_READBACK.md) identifies the active and backup builds, verifies the persisted profile records, and measures which pages read as erased on the captured keyboard.

The [second-stage bootloader readback](protocol/BOOTLOADER_READBACK.md) locates the recovery code in low flash and traces automatic backup restoration and USB update handling.

Factory binaries and their original API metadata are retained in `../../firmware/`. No original factory binary was modified. The custom image is a separately named file with source, build evidence and tests.

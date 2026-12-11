# AE64 Pro project state for v0.12

**v0.12 RGB Memory Optimization is the current custom release.** The supported board is `0030000A` with factory USB ID `1CA6:300A`. The release is based on factory v0.1.0.0. Its complete application image is **148,480 bytes** with SHA-256 `d7412013a83ad47b32fe3d98b1ff958a73ccc86ddfda0990b3560665a233cfd4`. [Release image and compatibility](../../firmware/README.md) · [Source and rebuild procedure](../../firmware/custom/ae64-xinput/README.md)

## Current firmware and Web Driver

- The Web Driver supports the native configuration path on the bundled stock firmware and verifies custom capabilities before enabling onboard controller mappings, USB controller visibility, and custom RGB. Stock and custom firmware share the native press-distance interface. [Protocol reference](../AE64_PROTOCOL.md) · [Web Driver validation](INTEGRATION_VALIDATION.md)
- v0.12 retains the v0.10 four-point analog curves, per-profile controller mappings, and USB visibility preference. Report targets of **250, 500, and 1,000 Hz** passed the synthetic timing tests. Actual host-observed rates and effect on latency remain unmeasured. [Controller integration](gamepad/CONTROLLER_V011.md)
- v0.12 packs Fn1–Fn3 into RGB565 and shares the configuration-upload buffer. The gamepad, USB preference, and Main RGB records keep their existing formats. Compact and legacy Fn records were both found on the same keyboard. Legacy conversion is written on the next actual profile save. [RGB memory and rollback](fn-rgb/RGB_MEMORY_V012.md) · [Physical profile records](hardware/PHYSICAL_FLASH_READBACK.md#native-settings-and-profile-records)
- The release uses **3,088 bytes** of its **4,096-byte custom SRAM reservation**, including alignment. That leaves **1,008 bytes** in the reservation and **12,284 bytes** of native heap capacity. This allocation is a measured firmware budget. It does not measure total MCU RAM usage or the stack high-water mark. [v0.12 memory report](fn-rgb/RGB_MEMORY_V012.md#baseline-and-build)

## MCU, identity, and boot flow

- The factory label is **XS117**. RISC-V startup code and peripheral addresses strongly match the **HPM5300** family. HPMicro lists 1 MiB flash, 288 KiB SRAM, and a separate 128 KiB boot ROM for that family. The exact part, running CPU clock, and debug access state remain unverified. [MCU evidence](hardware/HARDWARE_AND_TOOLCHAIN.md)
- The Web Driver S/N comes from the first 12 bytes of the MCU's OTP **die-trace** field. The application returns them in DeviceInfo, and the Web Driver concatenates their decimal values for display. In the recovered second-stage bootloader, the same field is zero-filled. [Serial-number trace](protocol/SERIAL_NUMBER.md)
- The HPM boot header points to the second-stage **AE64 bootloader V1.0.4.0** at `0x80003000`. Its declared executable is 30,000 bytes and includes its own USB HID recovery code. The MCU boot ROM is a different memory space. Its public interfaces are documented, and its implementation was outside the flash captures. [Bootloader readback](protocol/BOOTLOADER_READBACK.md)
- On ordinary startup the bootloader verifies the active image's format marker, board ID, and payload CRC-32. If validation fails and the backup validates, it restores the backup into the active bank and validates the result. A deliberate update request or failure to find a valid image leads to recovery. Before entering update mode, the application stages the old active bank as the backup. The captured backup matched the previous running image. [Boot and restore trace](protocol/BOOTLOADER_READBACK.md#startup-and-restore-decisions) · [C reference model](protocol/bootloader_reference.c)

## Flash map and capacity

The captures used different diagnostic builds at different times. Blank counts describe the observed pages in each capture.

| Flash range | Size | Observed result |
| --- | ---: | --- |
| `0x80000000–0x8001FFFF` | 128 KiB | NOR configuration, HPM boot header, AE64 bootloader, and a boot configuration record. 21 of 32 pages read as erased. |
| `0x80020000–0x8005FFFF` | 256 KiB | Active application including its container header. 27 of 64 pages read as erased in the upper capture. |
| `0x80060000–0x8009FFFF` | 256 KiB | Updater backup. Its image matched the previously installed application. |
| `0x800A0000–0x800A3FFF` | 16 KiB | Native shared settings, switch calibration, and RGB. The erased page at `0x800A3000` has a factory save path. |
| `0x800A4000–0x800AFFFF` | 48 KiB | The capture reads as erased throughout. |
| `0x800B0000–0x800BFFFF` | 64 KiB | Four native profile slots, including saved keymaps and custom profile records. |
| `0x800C0000–0x800FFFFF` | 256 KiB | The capture reads as erased throughout. |

The backup is part of the update and restore process. The unclassified gap and upper range total **304 KiB** of observed erased space. Their allocation and retention through updates remain unverified. Blank pages alone establish neither available storage nor a larger supported application size. [Upper flash readback](hardware/PHYSICAL_FLASH_READBACK.md) · [Low flash readback](protocol/BOOTLOADER_READBACK.md#image-and-location)

The largest diagnostic application used for hardware readback was **149,416 bytes**. The **256 KiB** active bank establishes the copy and restore extent. The largest bootable image, interrupted-update behavior, and physical rollback limits remain unverified. The current main Web Driver keeps the **148,480-byte release cap**. [Hardware validation](VALIDATION.md#december-2026-flash-readbacks) · [Current flasher](../../js/firmware/flasher.js)

## Archived experiments

| Local tag | Preserved material |
| --- | --- |
| `v0.12` | Exact release source and packaged build at `e392ae7`. |
| `research/v0.12-diagnostics` | Complete diagnostic sequence through `358b678`, including the 64-page inventory, the 224-page scan and binary export, and the 32-page low-flash scan and binary export. |
| `research/v0.13-performance` | Unshipped telemetry, optimized scan candidates, flash safety audit, and reproducible build material at `fc49e88`. [Development report](gamepad/PERFORMANCE_V013.md) |

The main Web Driver can read a keyboard already running one of the archived diagnostic builds. The archived diagnostic checkout contains its matching binaries and flasher. The release catalog remains on v0.12 with the existing stock releases and rollback images. Personal device captures are kept locally under the ignored `firmware/stock firmware/` folder and are excluded from catalog generation and Pages packaging.

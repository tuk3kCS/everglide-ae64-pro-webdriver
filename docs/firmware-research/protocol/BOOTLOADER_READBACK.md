# AE64 Pro second-stage bootloader readback

The supplied 128 KiB binary covers `0x80000000–0x8001FFFF` on AE64 Pro board `0030000A`. All 32 pages match the earlier low-flash inventory by CRC-32 and non-blank byte count. The file's SHA-256 is `29dc1a39f1ee6c0cacde9a3f9f0d24e36cd147730ae9821ef90199ef5ac90a86`. This report uses offline byte comparison and targeted RV32 disassembly. No recovery or flash commands were sent during analysis.

The [C reference model](bootloader_reference.c) expresses the traced startup, backup restoration, and normal buffered update flow using caller-supplied RAM buffers. Its buffer bounds are for safe host-side analysis. It is independently reconstructed source for the observed paths, with hardware flash services, USB transport, and execution handoff outside the model. Offline WASI checks passed for image validation, the update marker, backup restore, buffered writes, and serial byte order.

## Image and location

| Flash address | Observed contents |
| --- | --- |
| `0x80000400` | A 16-byte HPM NOR configuration block starting with `0xFCF90002`. |
| `0x80001000` | A 144-byte HPM boot header with tag `0xBF` and one executable descriptor. |
| `0x80003000` | The descriptor names this address as both the load address and entry point. The declared image is 30,000 bytes. RISC-V startup code, recovery USB handling, and the application-selection logic are in this image. |
| `0x8000A530–0x8000A627` | Another 248 non-erased bytes follow the descriptor's declared image span. Their full role remains unclassified. |
| `0x8001F000` | A separate 20-byte bootloader configuration record. Its first two words are the format magic and board ID. Board-ID checks use this record, and USB descriptor setup reads the VID and PID from it. |

The descriptor layout and startup address match the HPM5301 SDK's public format. The low-flash program prints boot version **V1.0.4.0**, protocol **V1.0.0.0**, and a build timestamp of **June 20, 2025 at 18:52:47**. This locates the keyboard's second-stage bootloader in low flash. The readback covers flash addresses and leaves the MCU's separate boot ROM outside the capture. [HPM boot header structure](https://hpm-sdk.readthedocs.io/en/v1.5.0/_static/api_doc/html/HPM5301_2boot_2hpm__bootheader_8h_source.html) · [HPM5301 linker layout](https://github.com/hpmicro/hpm_sdk/blob/main/soc/HPM5300/HPM5301/toolchains/gcc/flash_xip.ld)

## Startup and restore decisions

The dispatcher at `0x80004E8A` returns a boot-or-stay decision. The caller at `0x8000504C` jumps to the application on success and initializes the recovery path otherwise.

1. The dispatcher checks the magic of the bootloader configuration record at `0x8001F000`. An invalid record leads to recovery.
2. If the active bank carries the application-to-bootloader marker, the bootloader clears its header page and stays in recovery for the requested update. The otherwise valid backup is preserved on this transition.
3. On a normal startup, it checks the active image's magic, board ID, and declared payload CRC-32. If they match, it starts the application.
4. If active validation fails, it runs the same checks on the backup at `0x80060000`. A valid backup is copied back into the active bank. The code erases the active 256 KiB bank, copies the backup in 256-byte blocks, and validates the result before it allows the application to start.
5. If backup validation or validation after restore fails, it stays in recovery.

The restore implementation at `0x80004DF4–0x80004E36` establishes the source and destination ranges. The CRC-32 routine at `0x800075F0` uses the standard reflected polynomial. This static trace establishes that the automatic restore path exists. Its behavior during a physical interrupted update remains untested. [Stock application staging trace](NATIVE_HANDLERS.md#updater-boundary-the-application-does-not-implement-flash-writes) · [Active and backup capture](../hardware/PHYSICAL_FLASH_READBACK.md#active-and-backup-images)

The active-image magic is `0xBEAF5AA5`. The board ID must match the bootloader configuration record, which contains `0x0030000A` in this capture. The CRC covers the declared payload start and byte count. The routine compares its result with the CRC field in the image header. The recovery DeviceInfo handler returns a zero-filled serial field. In normal application mode, the Web Driver's serial comes from the MCU's die-trace identifier. [Serial-number storage trace](SERIAL_NUMBER.md#where-the-serial-comes-from)

## USB update path

The command entries in the bootloader table confirm the three operations the Web Driver uses after recovery entry.

| Command | Recovered handler | Normal behavior |
| --- | --- | --- |
| `08 02` | `0x8000509C` | Accepts the host's sequential chunks, with up to 56 data bytes per packet. The writer accumulates data in 256-byte buffers before programming the active bank. |
| `08 03` | `0x80005090` | Flushes the final buffered block and reports whether the active image passes the header, board-ID, and CRC checks. |
| `08 04` | `0x80005440` | Enters the reset path after processing the reply. Startup then checks the active application. |

### Application-bank size

The application container occupies `[0x80020000, 0x80060000)`. Its 4,096-byte header leaves a maximum application payload of 258,048 bytes (252 KiB). The Web Driver and build tools enforce the 262,144-byte container limit, including the header. The host bounds both the complete image and each chunk. The independent audit also checks that the final 256-byte program block ends at or before `0x80060000`, where the updater backup starts.

In the captured V1.0.4.0 code, `0x800050B4–0x800050BC` compares the packet's starting offset with `0x40000`. The buffered writer enforces sequential input at `0x80004CF4–0x80004CFC` and programs the active bank in 256-byte blocks starting from `0x80020000` (`0x80004D3E–0x80004D64`). The starting-offset check alone does not bound the end of a packet. At exactly 262,144 bytes, the last host report carries 8 bytes at offset `0x3FFF8`, completing the last 256-byte block. The validation path at `0x80004D90–0x80004D96` skips another block write when its buffer is empty.

A full-size fixture passed the builder and independent audit, and the Web Driver reassembled all 262,144 bytes in a simulated transfer. The builder and driver rejected one extra byte. The prior 148,480-byte v0.12 footprint remains an audit comparison. Physical flashing and rollback of a full-bank image remain unverified. [Image auditor](../../../firmware/custom/ae64-xinput/source/verify_flash_safety.py)

The writer clears its 256-byte buffer between full blocks and commits a full block when flushing a short final block. This explains the zero padding to a 256-byte boundary observed in the upper-flash dump. The bootloader also calls services through the HPM ROM API table. The flash image shows the keyboard's recovery decisions and callers. The internals of the ROM services and the device's debug access state remain outside this finding. [Host flashing protocol](FLASH_PROTOCOL.md#observed-host-upgrade-sequence) · [HPM ROM API](https://hpm-sdk.readthedocs.io/en/v1.9.0/_static/api_doc/html/HPM5300_2HPM5301_2hpm__romapi_8h.html)

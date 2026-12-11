# AE64 Pro physical flash readback

The December 10, 2026 capture covers **917,504 bytes (896 KiB)** on board `0030000A`. File offset `0x00000` maps to `0x80020000` and the final byte maps to `0x800FFFFF`. The supplied copy in `firmware/stock firmware/` is byte-identical to the downloaded capture. Both application images inside it are custom builds derived from stock v0.1.0.0.

## Active and backup images

| Bank | Flash start | Container length | Payload CRC-32 | Exact image match | Bytes immediately after container |
| --- | --- | ---: | --- | --- | --- |
| Active | `0x80020000` | 149,072 B | `089830B9` | v0.12-ex-readback, revision `b857d91` | 176 zero bytes at `0x80044650–0x800446FF` |
| Updater backup | `0x80060000` | 148,968 B | `AF361ACC` | v0.12-ex-extended, revision `4f2c204` | 24 zero bytes at `0x800845E8–0x800845FF` |

Both containers have magic `0xBEAF5AA5`, board ID `0x0030000A`, and a 4,096-byte header. Their declared payload lengths and CRC-32 values validate against the captured bytes. Each exact comparison includes its header. The zero tails end at the next 256-byte boundary. The remaining 112,896 bytes of the active bank and 113,152 bytes of the backup bank all read `0xFF`. The zero padding is directly observed. The capture leaves its writer unidentified.

The backup matches all 64 application pages of the preceding extended inventory by CRC-32 and non-blank byte count. That corroborates the factory updater's staging copy on this device. The bootloader's recovery decisions remain unresolved. [Stock updater trace](../protocol/NATIVE_HANDLERS.md#updater-boundary-the-application-does-not-implement-flash-writes)

Of the five bundled factory references, v0.1.0.0 is the base for both images. Each captured container differs from that stock image by 73 bytes within the original payload extent, plus seven length and CRC bytes in the header. The 23 recorded patch sites and the header updates in each diagnostic build manifest account for all these differences. The custom code is appended after the stock payload.

## Observed flash occupancy

A blank page in this table contains 4,096 actual `0xFF` bytes in the binary capture.

| Region | Dump start | Flash range | Blank pages | Blank whole-page space |
| --- | --- | --- | ---: | ---: |
| Active application | `0x00000` | `0x80020000–0x8005FFFF` | 27 / 64 | 108 KiB |
| Updater backup | `0x40000` | `0x80060000–0x8009FFFF` | 27 / 64 | 108 KiB |
| Shared settings | `0x80000` | `0x800A0000–0x800A3FFF` | 1 / 4 | 4 KiB |
| Unclassified gap | `0x84000` | `0x800A4000–0x800AFFFF` | 12 / 12 | 48 KiB |
| Profile slots | `0x90000` | `0x800B0000–0x800BFFFF` | 5 / 16 | 20 KiB |
| Unclassified upper flash | `0xA0000` | `0x800C0000–0x800FFFFF` | 64 / 64 | 256 KiB |
| **Captured total** | | | **136 / 224** | **544 KiB** |

All 96 pages outside the active and backup banks match the preceding inventory by CRC-32 and non-blank byte count. The 48 KiB gap and 256 KiB upper range are separate candidates for storage investigation. Their allocation and retention through firmware updates remain unverified. The 108 KiB active-bank figure measures whole erased pages, while the maximum image size the bootloader accepts remains unverified.

## Native settings and profile records

- `0x800A0000`, `0x800A1000`, and `0x800A2000` have the expected native two-word header, `0x20250508` and `0x20260929`. At `0x800A1000` the occupied extent is exactly the eight-byte header plus 126 ten-byte switch and calibration records. The shared RGB loader addresses its matrices at `0x800A2200` and `0x800A2400`. [Stock calibration and RGB traces](../../AE64_PROTOCOL.md)
- **`0x800A3000` is blank in the capture and has a native save path.** In stock v0.1.0.0, payload offsets `0xB32C` and `0xB33E` load this address for the common loader at `0xABE8`. The save path passes the same address at `0xB358` and `0xB36A` to `0xAC1E`. On its rewrite path, that routine calls the native erase and program wrappers at offsets `0x12A18` and `0x12A42`. An erased page can still belong to the factory firmware.
- All four native keymap headers match the expected two-word signature. All four pages assigned to native macros read as erased. [Profile address table](../fn-rgb/fn-storage/FINDINGS.md#proven-native-layout)

Each identified custom record below has a matching profile index and CRC-32 at its documented offset. [Fn and Main RGB codec](../../../firmware/custom/ae64-xinput/source/board/fn_storage.c) · [Gamepad and USB codec](../../../firmware/custom/ae64-xinput/source/board/gp_storage.c)

| Profile | Keymap base | Fn RGB at `+0x1700` | Gamepad at `+0x1C00` | USB preference at `+0x1D00` | Main RGB at `+0x1D20` |
| --- | --- | --- | --- | --- | --- |
| 1 | `0x800B2000` | `FNR2`, 544 B payload | `GPR2` containing `AGC2` | `GPU1` | `MRG1` |
| 2 | `0x800B6000` | `FNR1`, 1,136 B payload | `GPR2` containing `AGC2` | `GPU1` | Erased |
| 3 | `0x800BA000` | `FNR1`, 1,136 B payload | `GPR2` containing `AGC2` | `GPU1` | `MRG1` |
| 4 | `0x800BE000` | `FNR1`, 1,136 B payload | `GPR2` containing `AGC2` | `GPU1` | `MRG1` |

The compact RGB565 record in profile 1 coexists with three valid legacy Fn records. This is consistent with the v0.12 design, which migrates a legacy record on that profile's next save. [v0.12 storage design](../fn-rgb/RGB_MEMORY_V012.md)

## Evidence and coverage

- Raw capture SHA-256 `d6af48c8c21138346a0261480db354290fb5a346cd0ff1c1f1719222e95f99c8`.
- Preceding extended inventory SHA-256 `5a5fc59e46941b97debe30dcb9f475dc8dd1596e76d937b637df9a6f8ef3895f`.
- Active container SHA-256 `2c758c605939e843ca7a8f686b700eef99e2fdef5e85b738c664d8cbd142cd86`.
- Backup container SHA-256 `ead83ca84f9ae5ce52fa33ac73c7e045d747cda1a9c880a9a1890b19596d689e`.
- Factory v0.1.0.0 reference SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`.

REA's archive inventory verified both input member hashes in a temporary analysis archive. Evidence IDs `ev_91a54627d25febb4f5b2cf635a14838af043455e0d6742be34ecbc701897ff73` and `ev_54194e1e5edfcb32c9442410be214ec9429cb85df2445d45e3f9c891fd95c6e6` cover input identity. The Linux-only REA Binwalk integration was unavailable on the Windows host. The region findings come from exact byte comparisons, CRC recalculation, the stock address table, and targeted RISC-V disassembly of the stock firmware with Capstone.

The low region `0x80000000–0x8001FFFF` was outside this capture. The later [second-stage bootloader readback](../protocol/BOOTLOADER_READBACK.md) locates the recovery code and confirms its automatic restore path. The read-protection state remains unresolved. This analysis used the supplied files and issued no keyboard commands. Raw captures contain board-specific settings. Keep them outside the public firmware catalog because the catalog treats `.bin` files under `firmware/` as installable application images.

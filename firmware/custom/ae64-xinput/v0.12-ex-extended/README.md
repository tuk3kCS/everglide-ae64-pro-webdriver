# AE64 Pro v0.12-ex-extended

The regional flash inventory extends the v0.12-experimental scan for board `0030000A`. DeviceInfo reports build `0.12.0.2`. The image uses the same v0.12 configuration formats.

## Run the scan

1. Export your keyboard profiles. In **Firmware**, select **v0.12-ex-extended · Regional flash inventory**, review the image, and flash it.
2. Confirm the keyboard reports **v0.12-ex-extended** after reconnecting. Open **Diagnostics** and choose **All scan regions** or an individual region such as **Unclassified gap** or **Unclassified upper flash**.
3. Select **Scan selected flash** and then **Export JSON**. Each page record contains its address, CRC-32, and count of bytes other than `0xFF`. The application pages also report the portion after the packaged image.

If the scan stops, the extended report retains the first unconfirmed page and the completed page results. It remains exportable if the keyboard disconnects while the page stays open. An interrupted page is unconfirmed and has no blank status.

## Scan ranges

| Region | Address range | Size | Pages |
| --- | --- | ---: | ---: |
| Active application | `0x80020000–0x8005FFFF` | 256 KiB | 64 |
| Updater backup | `0x80060000–0x8009FFFF` | 256 KiB | 64 |
| Shared settings area | `0x800A0000–0x800A3FFF` | 16 KiB | 4 |
| Unclassified gap | `0x800A4000–0x800AFFFF` | 48 KiB | 12 |
| Profile slots | `0x800B0000–0x800BFFFF` | 64 KiB | 16 |
| Unclassified upper flash | `0x800C0000–0x800FFFFF` | 256 KiB | 64 |
| **Total offered for scanning** | **`0x80020000–0x800FFFFF`** | **896 KiB** | **224** |

Low flash and the boot area at `0x80000000–0x8001FFFF` remain unscanned. The upper boundary is inferred from the stock firmware's address handling and the likely HPM5300 family. The exact part and board-wide mapping remain unconfirmed. Region labels follow the project's flash reconstruction. [HPM5300 family overview](https://www.hpmicro.com/en/product-center/microcontroller/hpm5300) · [Reconstructed flash map](../../../../docs/firmware-research/gamepad/POLLING_AND_HEADROOM_V010.md#flash-storage)

The firmware accepts a bounded page index through the existing HID scanner, performs normal memory-mapped reads, and returns aggregate statistics. The scan has no erase or program operation. Entering recovery from a running keyboard can update the [updater backup](../../../../docs/firmware-research/protocol/NATIVE_HANDLERS.md#updater-boundary-the-application-does-not-implement-flash-writes), so the backup you observe is the one present after this installation. If the current install stages the prior image, compare those backup-page checksums to the first experiment's application-page checksums. A blank or repeated page alone cannot establish physical capacity or storage ownership.

## Build and verification

The [firmware binary](../../../AE64-Pro-XInput-FnRGB-v0.12-ex-extended.bin) is 148,968 bytes. SHA-256 is `ead83ca84f9ae5ce52fa33ac73c7e045d747cda1a9c880a9a1890b19596d689e`. The first byte after the packaged image is `0x800445E8`. The custom SRAM reservation uses 3,088 of 4,096 bytes, including alignment.

Build using the [same commands as v0.12-experimental](../v0.12-experimental/README.md#build-and-verification), with a separate output directory. The image audit and synthetic firmware tests passed. The Web Driver test covers both scan protocols, the full regional scan, single-region selection, and an interrupted scan that stays exportable. Running the extended image and confirming the new ranges on the physical keyboard are still pending.

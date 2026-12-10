# AE64 Pro v0.12-ex-readback

This build reads the bytes behind the 224-page flash inventory on AE64 Pro board `0030000A`. DeviceInfo reports build `0.12.0.3`. The v0.12 profile formats and the earlier checksum-only inventories are supported.

## Capture a binary

1. Export any onboard profiles you want to keep. In **Firmware**, choose **v0.12-ex-readback · Flash binary export**, review the update, and flash it.
2. Reconnect to the updated keyboard. In **Diagnostics**, select **Read all 224 pages**. Keep Diagnostics open until the progress reaches 224 pages.
3. Select **Download binary** to save `ae64-pro-flash-80020000-800fffff.bin`. **Export JSON** saves the accompanying page addresses and checksums.

The binary is **917,504 bytes (896 KiB)**. File offset zero corresponds to `0x80020000`. The last byte corresponds to `0x800FFFFF`. Every byte is transferred, including bytes in blank pages. The file contains the active application, updater backup, shared settings, profile storage, and the unclassified gap and upper regions. It may contain saved mappings and macros. The browser keeps the bytes in memory until the local download. [Region map](../v0.12-ex-extended/README.md#scan-ranges)

The low boot area at `0x80000000–0x8001FFFF` is outside the readback range. The binary is a diagnostic copy. The firmware updater accepts packaged AE64 application images and rejects the larger diagnostic export.

The capture checks each assembled page against the CRC-32 reported by the keyboard before transfer. A disconnect, cancellation, or checksum mismatch prevents a binary export. Export JSON remains available for an interrupted read that reached the page-transfer stage. Reads are sequential and represent each page when it was read. Entering recovery to install this build may stage the former active firmware in the backup bank, so the exported bytes describe what is present after installation. [Updater staging evidence](../../../../docs/firmware-research/protocol/NATIVE_HANDLERS.md#updater-boundary-the-application-does-not-implement-flash-writes)

## Build and verification

The [flashable firmware image](../../../AE64-Pro-XInput-FnRGB-v0.12-ex-readback.bin) is 149,072 bytes. SHA-256 is `2c758c605939e843ca7a8f686b700eef99e2fdef5e85b738c664d8cbd142cd86`.

Use the [v0.12-experimental build commands](../v0.12-experimental/README.md#build-and-verification) with a separate output directory. The offline firmware audit exercises the packet bounds, including the final 40 bytes on the last page. The Web Driver test reconstructs the entire binary byte for byte and rejects corrupted data and mismatched block replies. On-device readback speed and reliability remain unmeasured.

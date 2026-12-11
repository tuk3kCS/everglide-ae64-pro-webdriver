# AE64 Pro v0.12-ex-lowflash

This image adds a manual read-only inventory of `0x80000000–0x8001FFFF`, the first 128 KiB of the inferred flash map on board `0030000A`. DeviceInfo reports build `0.12.0.4`. Normal operation and the previous 224-page scan and binary export use the same interfaces as v0.12-ex-readback.

## Run the experiment

1. In **Firmware**, select **v0.12-ex-lowflash · Low flash inventory**, review the update, and flash it.
2. Reconnect and open **Diagnostics → Scan low flash**.
3. Select **Export JSON**. The file `ae64-pro-low-flash-inventory.json` contains the page addresses, CRC-32, counts of bytes other than `0xFF`, and any header candidates.

The 32-page scan uses ordinary reads from the existing flash mapping. Low flash has an independent, summary-only request. The existing binary export starts at `0x80020000`. A failed or interrupted scan records the first unconfirmed page, and the report remains exportable while the page is open. If the keyboard stops responding, reconnect it. The scan starts only when selected.

The scan checks a few public format patterns. It looks for the HPM serial NOR configuration tag at flash offset `0x400`, a structurally plausible HPM boot header at offset `0x1000`, and the known AE64 application header at page starts. These are candidate indicators. They do not prove that any particular code runs after reset or that a page is available for writing. [HPM5301 linker layout](https://github.com/hpmicro/hpm_sdk/blob/main/soc/HPM5300/HPM5301/toolchains/gcc/flash_xip.ld) · [HPM boot header format](https://hpm-sdk.readthedocs.io/en/v1.5.0/_static/api_doc/html/HPM5301_2boot_2hpm__bootheader_8h_source.html) · [HPM NOR configuration tag](https://github.com/hpmicro/hpm_sdk/blob/main/boards/hpm6750evk2/board.c)

## Access to the separate boot ROM

HPMicro documents the ROM service interfaces in its SDK. The stock AE64 application uses a service-table address matching the SDK's ROM API table. We can study those interfaces today. The low flash scan measures a different physical region. [HPM5301 ROM API reference](https://hpm-sdk.readthedocs.io/en/v1.9.0/_static/api_doc/html/HPM5300_2HPM5301_2hpm__romapi_8h.html) · [AE64 stock updater trace](../../../../docs/firmware-research/protocol/NATIVE_HANDLERS.md#updater-boundary-the-application-does-not-implement-flash-writes)

To obtain ROM bytes, first identify the chip and revision from its package marking or a supported identification read. A hardware route would then require the board's confirmed JTAG pads, a compatible debug probe, and a device state that permits ROM reads. A vendor-provided ROM image for that exact revision would also supply the bytes. The AE64 Pro's debug access state is unverified. This build leaves debug and memory access settings as configured by the device. [HPM5300 datasheet, memory and debug sections](https://www.hpmicro.com/Public/Uploads/uploadfile/files/20250205/HPM5300DSV011.pdf)

## Build and verification

The [flashable image](../../../AE64-Pro-XInput-FnRGB-v0.12-ex-lowflash.bin) is 149,416 bytes. SHA-256 is `c9882684077be7c4039f64554820c16bcbe1410f7021fe337618d5993eac72f6`. Use the [diagnostic build commands](../v0.12-experimental/README.md#build-and-verification) with a separate output directory.

The image audit and synthetic firmware tests cover all 32 page indices, the low region boundary, recognized header patterns, and rejection of low-flash binary requests. The Web Driver tests cover the complete scan and partial export when a read fails. Physical boot and low-flash accessibility are unverified.

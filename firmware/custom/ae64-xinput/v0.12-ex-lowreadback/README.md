# AE64 Pro v0.12-ex-lowreadback

This diagnostic build adds binary readback for the 32 low-flash pages previously inventoried on board `0030000A`. The earlier scan found HPM configuration and boot-header candidates and eight consecutive occupied pages starting at `0x80003000`. DeviceInfo reports build `0.12.0.5`. [Low-flash inventory procedure](../v0.12-ex-lowflash/README.md)

## Export the low flash

1. In **Firmware**, select **v0.12-ex-lowreadback · Low flash binary export**, review the image, and flash it.
2. Reconnect, open **Diagnostics**, and select **Read all 32 low-flash pages**.
3. Select **Download low-flash binary** to save `ae64-pro-flash-80000000-8001ffff.bin`. **Export JSON** saves the corresponding page addresses, CRC-32 values, and header candidates.

The binary contains **131,072 bytes (128 KiB)**. Offset zero corresponds to `0x80000000` and the final byte maps to `0x8001FFFF`. The firmware sends every byte from the CPU's normal mapped flash view, including erased bytes. The browser checks every assembled page against the keyboard's CRC-32 before enabling the download. An interrupted read or checksum mismatch leaves available page results in JSON and prevents the binary download.

This diagnostic export covers low flash. Boot ROM is a separate memory. Use the packaged application image for flashing. The earlier 224-page binary export remains available as a separate action.

## Build and verification

The [flashable image](../../../AE64-Pro-XInput-FnRGB-v0.12-ex-lowreadback.bin) is 149,416 bytes. SHA-256 is `e944a3cb0b7ea6435b0fa5db31c3b21d1c826ae2ae31a1219ced38cb02692483`. Use the [diagnostic build commands](../v0.12-experimental/README.md#build-and-verification) with a separate output directory.

The firmware audit and synthetic board tests verify the first block, last block, and region boundaries. The Web Driver tests verify both binary exports, including byte-for-byte reconstruction of all 32 low-flash pages and rejection of a corrupted last block. Physical byte readback with this build remains unverified.

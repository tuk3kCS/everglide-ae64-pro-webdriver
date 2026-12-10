# AE64 Pro v0.12-experimental

This build adds read-only inspection of the application flash bank to the v0.12 firmware for board **0030000A**. The Web Driver recognizes it by the DeviceInfo build marker **0.12.0.1**. Gamepad mapping and RGB use the v0.12 storage formats.

## Running the experiment

1. Export the keyboard profiles in the Web Driver. In **Firmware**, choose **v0.12-experimental · Flash inventory**, then review and flash it.
2. After reconnecting, confirm the device reports **v0.12-experimental**. Open **Diagnostics** and select **Scan application flash**.
3. Open **Page results** or select **Export JSON**. The report records a CRC-32 and a count of bytes other than `0xFF` for each page. Its tail counts also include the part of the final firmware page beyond the image boundary.

**Stop scan** keeps the collected results available for export during the same device session. Use **Experimental RGB memory optimization v0.12** in Firmware to return to the original v0.12 build. See the [profile export and rollback procedure](../../../../docs/firmware-research/fn-rgb/RGB_MEMORY_V012.md).

## Flash layout

| Region | Address range | Bytes |
| --- | --- | ---: |
| Full application bank | `0x80020000–0x8005FFFF` | 262,144 |
| Container header | `0x80020000–0x80020FFF` | 4,096 |
| Linked application payload with alignment | `0x80021000–0x800445CF` | 144,848 |
| Tail beyond the packaged image | `0x800445D0–0x8005FFFF` | 113,200 |

The stock application's [updater backup loop](../../../../docs/firmware-research/protocol/NATIVE_HANDLERS.md#updater-boundary-the-application-does-not-implement-flash-writes) establishes the source range the scan uses. The scan accepts one page index at a time in that fixed range and returns aggregate statistics. It does not issue flash erase or program commands. The updater backup, low flash and regions above the application bank are outside the scan.

An all-`0xFF` page was blank at the time of the scan. Flashing may erase or replace data, so this experiment cannot reconstruct what occupied the tail beforehand or establish whether another firmware component reserves it.

## Build and verification

The [binary](../../../AE64-Pro-XInput-FnRGB-v0.12-experimental.bin) is 148,944 bytes. SHA-256 is `f294dfc97c0f2a9deab9a8716fd28b8ea648fa5af353455716e4094d1ab3f630`. The image grew by 464 bytes over v0.12. The custom SRAM reservation still uses 3,088 of 4,096 bytes, including alignment.

Source is in [the board port](../source/board/board_port.c) and [the Web Driver scan](../../../../js/app/flash-inventory.js). From the checkout root, with Python, Zig on PATH, and Node installed, run:

```powershell
$out = "build-v0.12-experimental"
$stock = "firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin"
$zig = (Get-Command zig -CommandType Application).Source
python firmware/custom/ae64-xinput/source/build.py --zig $zig --stock $stock --out $out
python firmware/custom/ae64-xinput/source/verify.py --zig $zig --stock $stock --image-dir $out --work "$out/host-tests" --wasi
node tests/firmware/flash-inventory-tests.cjs
```

The image audit and synthetic firmware tests passed with Zig 0.17.0. The Web Driver test covers build detection, all 64 pages, JSON export, cancellation, malformed replies and disconnects. Physical boot, scan timing, and on-device results remain unverified.

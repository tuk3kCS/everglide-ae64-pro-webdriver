# v0.18 manufacturer driver review

Checked December 16, 2026. This is a static review of public web assets and an offline emulation of a local firmware build. No hardware was opened, configured or flashed.

## Does the current vendor application recognize it?

The [XSYD hub](https://hub.xsyd.top/) serves web version 1.5.10. Its [V2 keyboard application](https://hub.xsyd.top/keyboard/) lists the AE64 Pro as eligible in its online product catalog. The same public GET used by the hub, `/api/v1/getAllDevices` on the manufacturer's public API, returned HTTP 200 and 577 entries. The parsed JSON bytes had SHA-256 `46aac11699cf80aef5512d0cdc3663e77ce84ada3bfa9564380058e3d792bcdc`. Entry `7334-12298` (VID 1CA6 PID 300A) is public, `protocol_version` v2, usage page 0xFFB0, usage 1. No keyboard data was sent. The bundled fallback filters omit this PID, so a failed catalog fetch can prevent the site from offering the keyboard.

* SDK `getDeviceProtocolData` decodes response bytes 2 to 5 of 01 01. The version comparator in useVersionHooks compares all four fields numerically. The gate is separate from `getDeviceInfoData` application version bytes 8 to 11 of 01 02.
* The keyboard API requires protocol ≥1.3.0.0 for Continuous RT and ≥1.3.1.0 for SOCDV2. The advanced-key UI checks that capability before showing the menu item, selecting the group or editing it. The API checks again before saving. No explicit app 0.1.3.0 check was found on these paths. The double-color probe already activates at 1.3.0.0. The only 1.3.1.0 gate found in the inspected assets is SOCDV2. This review cannot rule out future vendor changes.
* XS117 stock 0.1.3.0 handler at file +0xE4B8 returns 1.3.0.0, which hides SOCDV2 even though the native engine accepts type 10. v0.18 changes the response to 1.3.1.0 and leaves the device identity and application version intact. SDK getDeviceInfoData consumes only bytes 2 to 40, leaving the split-lighting marker at bytes 48 to 53 outside those fields. The version-field names include “hardwareVersion” but are internal to this four-part protocol version.

## Vendor packets and fixtures

Use WebHID report ID zero with exactly 64 bytes. Hex examples omit trailing zero padding. Word fields are little endian.

* SDK RT modes are 0 fixed, 1 RT (continuous), 2 IntervalRT. The switch sets mode alone. The SDK re-encodes the full performance record. Reads use `04 01 row col`. Writes use `04 02 row col mode`, then normal press, normal release, initial actuation, RT press, RT release, press dead zone and release dead zone in micrometers. Byte 19 is axis, byte 20 is calibration, words 21/23/25 are axis ID, range max and coefficient. Keep other fields from readback.
* SOCDV2 writes three sequential 06 02 reports. A single record can work in native RAM but is insufficient for all three vendor UI selections. Each begins `06 02 row col 0A`, then two other row/column pairs, three 16-bit key actions in that same local order, a 16-bit delay (the manufacturer UI accepts 0–50 ms), and the local mode. Wire compatibility does not verify the real timing effect of the delay word.
* For priority mode 2 the C report reverses A and B so its priority member remains B. The manufacturer import check compares each member’s position/action mapping, delay and physical priority. Read each with `06 01 row col`; clear all three with sequential `06 02 row col 00`. Verify all three after edits. Removing only the earliest anchor can leave the group operational. The web app requires positive actions; the XS117 engine bounds them below 0x1000.

| Chosen strategy | Record orders | Per-record mode bytes |
|---|---|---|
| 0 Cover | ABC, BAC, CAB | 0, 0, 0 |
| 1 Priority A | ABC, BAC, CAB | 1, 2, 2 |
| 2 Priority B | ABC, BAC, CBA | 2, 1, 2 |
| 3 Neutral | ABC, BAC, CAB | 3, 3, 3 |

The following examples came from the actual SDK encoder, for a W/A/D group with a 25 ms delay and B priority. The performance fixture is synthetic, uses no axis overrides and sets the two fixed distances equal.

```text
04 02 02 02 01 D0 07 D0 07 78 05 B4 00 DC 00 96 00 96 00 00 00 00 00 00 00 00 00
06 02 02 02 0A 03 01 03 03 1A 00 04 00 07 00 19 00 02
06 02 03 01 0A 02 02 03 03 04 00 1A 00 07 00 19 00 01
06 02 03 03 0A 03 01 02 02 07 00 04 00 1A 00 19 00 02
```

The native 02 02 handler (+0xE4CE) rejects nonzero selectors. Do not rely on group-save packets for performance or advanced writes. The native worker +0xDAF4 schedules flag 4 at 0x8DE20 for the counter at 0x8DDA4 plus 500 and calls +0xD3E8 once the deadline is exceeded. A later successful RAM read does not prove flash durability.

## Verification

On linked image `13c9716519ddfbd7d7a614c4a00e6ddd3f42bce888256015738ca3db911a6f11`, the exact manufacturer codec from esm-mdYkopS2.js was isolated in Node 26.7.0. Without its USB stack, network or application runtime, it generated reports consumed by Unicorn 2.1.4 through `verify.Test.request` at the firmware dispatcher +0x104BE. The reply hook at +0x101E8 supplied the bytes back to the original SDK decoders. 55 requests and responses passed.

1. Query the protocol version.
2. For each of modes 0, 1, 2, write then read the example performance record.
3. For each of strategies 0 to 3, write all three group records in order, read all three, delete all three in order, and read all three cleared slots. Check returned modes, positions, keycodes, delay and strategy against the vendor encodings.

SHA-256 of all concatenated requests is `8b182f8b1b6c964a2145ed0da688d3b82e997f6b4fce9126a88225af4eb5ecfb`. The hash of the concatenated responses is `a0aa96fcf151dcb49334cda373faf9be72d3d65c01c7968a73cfbc9ffb6ecaba`. No physical HID traffic or UI interaction was involved.

### Independent Web Driver parity check

A separate Node test compared the repository's `protocol.js` output directly with the vendor codec. All 3,672 triple reports were byte-identical across six source permutations, four strategies and every integer delay from 0 to 50 ms. All opened as coherent groups through `tripleGroup`. In 918 of these openings the A/B labels changed after canonical ordering while the priority physical key stayed the same. Another 12,000 performance reports matched the SDK for three modes and all integer values from 1 through 4,000 micrometers, including nonzero axis metadata.

### Independent native memory check

The allocator initialization at +0x1425C accepts 0x8847C to 0x8B080 for the reduced native heap, leaving the upper 5116 bytes for custom state. The two direct thread creation sites +0x13682 and +0x106EA call +0x14E94 with a 4096-byte stack each. The object table at 0x80388 reports a 144-byte object. Replaying both native creation calls produced four allocations (144, 4096, 144, 4096) with 12-byte headers. The initial 11268 bytes include 88 bytes of allocator overhead. Emulated counters reported 11180 usable, 8528 used and 2652 remaining. These counters reflect the simulated allocations only. Physical heap peaks, stack depth, flash ownership, real erase footprint, RGB timing, power and host behavior remain unmeasured.

## Asset checksums

The cited scripts are publicly served at [the hub](https://hub.xsyd.top/) under /assets or /keyboard/js. The locally cached files are excluded from the repository.

| Resource | Bytes | SHA-256 |
|---|---:|---|
| /assets/_virtual_brand-profile-Dg9FDSlH.js | 9913 | 68364c8315a521ce2076e6426c4cb69d7a47b829a7231ef36fb00bd8d76bfb20 |
| /assets/ConnectPage-mKI-YnIg.js | 118313 | a187a3e45ac2849f866ebe13d527682373302f128c0c62d68e54742ca2e0ccf4 |
| /assets/index-C0Ej5nWb.js | 5765 | ce338573ef83995ac0ec4e60e923285330da72473634af6a20b42136ad40afcb |
| /keyboard/ | 10824 | 1db1d121849d32162c34b96236569bf748986d8e2abe0a62f4220430a29e13ce |
| /keyboard/js/advanced-key-DBEPf7wo.js | 47104 | 3f01413c1e38fe036047271cb8eea136b40138ab37b0493a3e374baf8dc242bf |
| /keyboard/js/command-b2Kak5c7.js | 307 | 087e4b83d74b915a59ed8e0dbe8d676621124c245bb735fcf59a28df96c1676c |
| /keyboard/js/device-client-Ds9YLtqi.js | 4339 | a3a5e5c67d7367772275a25e791a34366914a4100a28544c52d597148f5f5e2b |
| /keyboard/js/esm-mdYkopS2.js | 281859 | 90069c00d26165dc0ed7ef8ac852374a243f613e712b69e7bf3c58deaeb6f26f |
| /keyboard/js/keyboard-api-1XdzV3P6.js | 99841 | 8003b4261b6ceab663c82890dbae415cec28ea98c7c3b43ba52d7026f9f5d81c |
| /keyboard/js/keyboard-DaUoFu6J.js | 5556 | cbdd204f4bfe083741abbe0406260b963910d89af3edda691ce579661b17c46a |
| /keyboard/js/main-I5aHpMHy.js | 365471 | 89db196852d6545f4dce3f8e41ebf19cd170ef587bbc6fb6a5b8b04f88961e9c |
| /keyboard/js/useVersionHooks-Djx798m7.js | 238665 | b54b6d95a8c91fed638980ff0ab2697e496b0c8a80ad5e0242217bfa6cc53ab9 |
| /assets/plugin-DIjY6oSc.js | 10873 | e89dd9acc919280309557f9b703fc6549f6af84505c6c037644fcc82fc167175 |
| /assets/src-B5oK88iY.js | 860 | 6b95274c4f08a1f19a1d54fbd398875e74418c0daeeeb101ba520e13507bb88c |
| /assets/src-pr8kx9yx.js | 4822 | 7310054992de83f780a75b87779a676d893860390885ff3e11acea2ee9e5d25d |

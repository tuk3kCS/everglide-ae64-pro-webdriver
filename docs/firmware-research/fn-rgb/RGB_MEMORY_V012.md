# AE64 Pro v0.12 — RGB Memory Optimization

v0.12 packs the 90 LEDs used by each Fn renderer into 180 bytes. Fn1–Fn3 use RGB565. Main uses the existing 360-byte BGR+override representation and retains exact colors and flags. The updated Web Driver negotiates both Fn formats and keeps the editor's 6 × 21 address space. The six unused columns in each row export as black on v0.12.

## Baseline and build

The v0.11 Stage C baseline is `9defc320eacc9918ffd0013e361e8b99796b842b` with source checkpoint `e2b1ab3`. The reproduced baseline SHA-256 was `06e6a739c432908335dffad3663a1bcc63bd0aa7bbd6fac5992c3b2c0ce50749`. Both builds use Zig 0.17.0 and the original factory `XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin` with SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`.

The v0.12 image SHA-256 is `d7412013a83ad47b32fe3d98b1ff958a73ccc86ddfda0990b3560665a233cfd4`. DeviceInfo bytes 48–56 contain `41 45 36 34 01 00 0C 00 00`. The factory application identity and USB descriptor cache IDs are carried forward.

| Target measurement | v0.11 Stage C | v0.12 |
| --- | ---: | ---: |
| Complete image | 147,808 B | 148,480 B |
| Linked executable | 28,418 B | 29,082 B |
| Read-only data | 604 B | 608 B |
| Writable initialized data | 0 B | 0 B |
| Static BSS | 3,920 B | 3,056 B |
| Custom reservation used, including alignment | 3,952 B | 3,088 B |
| Free within the 4 KiB reservation | 144 B | 1,008 B |
| Native heap | 12,284 B | 12,284 B |
| Active-profile Fn cache | 1,144 B | 552 B |
| Board state | 2,304 B | 2,048 B |
| Fn protocol context | 468 B | 40 B |
| Shared upload workspace | Separate allocations | 412 B |
| Fn flash record per profile | 1,152 B | 560 B |

Linked BSS falls by **864 bytes**. The compact cache and independent RGB staging checkpoint used 3,344 bytes including alignment. Sharing the workspace reduces that by a further 256 linked bytes. The reserved linker range remains `0x0008A960–0x0008B95F`. No recovered flash space is allocated to another feature.

## Persistent format and migration

At the existing profile-relative keymap offset `0x1700`, the 16-byte header contains `FNR2`, storage version 2, the profile index, little-endian payload length 544, revision, and CRC32. CRC covers the first 12 header bytes followed by the 544-byte payload. It stores three 180-byte, row-major, little-endian RGB565 layers at payload offsets 0, 180, and 360. Offset 540 contains the three-bit enabled mask. Offsets 541–543 are zero.

The reader validates the complete legacy `FNR1` header, payload and CRC before converting mapped RGB888 colors directly into the compact active-profile cache. It retains the enabled flags and revision. Boot and load only read flash. The next successful native, Main, or Gamepad profile save restores the compact Fn record along with the other trailers, using the existing erase, program, and readback sequence. A matching Fn color and enable request returns the current revision and skips the native save. A legacy no-op leaves the legacy record in place for the next actual save.

Main remains at `0x1D20`, Gamepad at `0x1C00`, and USB preference at `0x1D00`. The saved record frees 592 bytes per profile inside the existing erase allocation. That allocation still shares a non-atomic native erase cycle. A CRC can reject incomplete records, but cannot recover data lost during the erase.

## Wire format and workspace

The FNR1 USB envelope and commands `10:30–35` retain their 64-byte packet format. Fn capabilities advertise bit 3, six rows, 15 columns, and the existing 20-byte reply layout. RGB565 Fn BEGIN requires encoding 1 at payload offset 3. Main retains encoding 0, its 360-byte payload, and its original capability flags. The v0.12 Web Driver accepts older 6 × 21 RGB888 Fn capabilities and switches encoders accordingly. CRC and readback compare the canonical bytes.

Both writers share one word-aligned staging region and receipt bitmap. BEGIN acquires the workspace, and commit, owner-qualified abort, expiration after five seconds, or profile reload releases it. Committed reads do not use it. A conflicting retransmit fails before writing any of its bytes. Failed commits keep ownership until a successful retry, explicit abort, expiration, or reload. Cross-protocol commands cannot use each other's tokens. AGP1 command layouts, active mappings, and controller evaluation stay compatible.

## Stack and work comparison

| Direct RV32 stack frame | v0.11 Stage C | v0.12 |
| --- | ---: | ---: |
| RGB protocol request processor | 432 B | 80 B |
| RGB protocol handler | 32 B | 32 B |
| Incremental RGB payload CRC helper | Inline in processor | 64 B |
| Fn storage decoder | 16 B | 64 B |
| Fn renderer | 16 B | 16 B |
| Shared profile save | 416 B | 416 B |
| Keyboard scan hook | 656 B | 656 B |
| Cached controller evaluation | 416 B | 416 B |

These are direct linked frames. Total stack occupancy under interrupts and native call chains remains unmeasured. Metadata and range operations no longer allocate a whole color layer. Legacy conversion uses the mapped record and no 1,136-byte temporary. The renderer reads 180 source bytes per Fn frame, down from 270 consumed bytes, and performs one integer expansion per pixel followed by the same 90 native framebuffer writes. It still invokes the factory renderer on each invocation.

The same Web Driver workflow against compiled v0.11 and v0.12 harnesses used **579 and 423 packets** respectively. A Fn read uses 4 rather than 8 data chunks, and a Fn write uses 5 rather than 9. Both firmware test runs counted **310,000 synthetic native RAM accesses** over 10,000 idle scans with the mapped controller fixture. The target intervals passed at 250/500/1,000 Hz in the synthetic clock tests. Packet and access counts are work measurements. Physical LED latency, scheduler timing, and host report rate still need measurements on the keyboard.

## Verification and rollback

The target image compiled and passed the stock signature and patched-byte checks, RV32 ABI and trampoline checks, existing RGB engine byte comparisons, container checksum, and independent reconstruction from 2,652 update packets. Host tests cover all 65,536 RGB565 words in C and JavaScript, corrupt records, all four profiles and three Fn layers, lazy and no-op saves, flash failure, Main RGB readback, and shared workspace ownership, timeout and USB exclusion. The Web Driver regression suites also passed.

Hardware acceptance is pending for cold and warm boot, recovery, USB enumeration, native RGB effects, brightness and strip lighting, all Fn layers, saved-color migration on hardware, flash persistence, and concurrent keyboard, gamepad and lighting use. The keyboard was left unflashed.

1. Before upgrading, use **My Profiles → Export** for each of the four profiles while they still contain the original 24-bit Fn colors. Keep those exports and use the updated Web Driver.
2. If rolling back after a v0.12 save, export again to preserve the latest settings, then select the bundled v0.11 Stage C image in the Firmware tab. Restore the pre-upgrade JSON if you need the exact original Fn colors. Import the new JSON to keep the latest mappings and expanded RGB565 color values.
3. v0.11 reads the legacy FNR1 record only. A slot rewritten as FNR2 requires import after rollback. RGB565 quantization cannot reconstruct the original 24-bit Fn colors.

[Target build manifest](../../../firmware/custom/ae64-xinput/v0.12/build-manifest.json) · [Firmware verification](../../../firmware/custom/ae64-xinput/v0.12/verification.json) · [Trampoline verification](../../../firmware/custom/ae64-xinput/v0.12/input-trampoline-verification.json)

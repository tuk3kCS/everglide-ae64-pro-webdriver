# AE64 Pro v0.15.1 native 24-bit RGB encoder

v0.15.1 builds on v0.15 from `bf388c434fb76671e848f6030320aa547efe5abb`. A clean Zig 0.17.0 rebuild reproduced its SHA-256 `959f5d70cdb07357a10df2b768f279c25e29171f373042fa5a57fe59b367ae8f`. Both builds use factory v0.1.0.0, SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. [v0.15 baseline](V015_EXECUTION.md) · [v0.15.1 build manifest](../../../firmware/custom/ae64-xinput/v0.15.1/build-manifest.json)

## Implementation

The factory encoder scales the 32-bit input, applies alpha, brightness and per-channel gains, packs the 24 output bits in its native order and calculates the output pointer. The v0.15.1 hook replaces the first instruction of the bit loop at virtual address `0x8002B4F0` and payload offset `0xA4F0`. Exact bytes `B3 16 E8 00` become `6F 40 41 21`, a nonlinking jump to the leaf at `0x8003F704`. There is no additional stack frame. [Factory callers, registers, cache and DMA audit](V0151_ENCODER_OWNERSHIP.md) · [Assembly implementation](../../../firmware/custom/ae64-xinput/source/board/led_encode.S)

The leaf uses six flash reads from a 64-byte table and six aligned word stores to encode all 24 bits as the factory byte stream. It checks word alignment, the complete 24-byte destination range, the native starting bit index and both LED channels in the read-only HDMA enable register. An unaligned or unfamiliar destination, a nonstandard start or a busy LED DMA channel takes the original byte sequence. The Main and strip terminating bytes, submission order, four-tick gap, DMA setup and timing remain unchanged. The Fn RGB565 overlay, Main precision, profile storage, keyboard processing and USB protocol retain their v0.15 behavior.

## Linked execution counts

| Fixture | v0.15 instructions | v0.15.1 instructions | Change |
| --- | ---: | ---: | ---: |
| 24-bit encoding stage, individual pixel | 193–217 | 52–56 | 71–76% fewer |
| Main encoding stage, 68 pixels, no Fn | 13,124 | 3,740 | 71.5% fewer |
| Strip encoding stage, 38 pixels, no Fn | 7,334 | 1,976 | 73.1% fewer |
| Main scaler and encoder, 68 pixels, no Fn | 16,864 | 7,480 | 55.6% fewer |
| Strip scaler and encoder, 38 pixels, no Fn | 9,424 | 4,066 | 56.9% fewer |
| Complete compositor, no Fn | 31,271 | 16,529 | 47.1% fewer |
| Complete compositor, static custom Fn | 37,422 | 21,903 | 41.5% fewer |
| Complete compositor, calibration | 41,032 | 25,746 | 37.3% fewer |
| Complete compositor, simulated LED DMA busy | 31,271 | 32,959 | 5.4% more |
| Isolated custom Fn overlay | 1,402 | 1,402 | Unchanged |

For the idle-HDMA frame, 2,544 byte stores become 636 aligned word stores, with 636 table reads and 106 read-only status checks. The busy fixture retains the byte stores and pays for the fallback guards. The leaf executes without altering interrupt state. These are linked RV32 instruction counts in modeled factory conditions with gamepad off. Real flash lookup latency, scan jitter and end-to-end input latency await measurement. [Replay methods and scope](V0151_ENCODER_REPLAY.md) · [Compositor results](../../../firmware/custom/ae64-xinput/v0.15.1/native-compositor.json)

## Verification

- The shared lookup definition matched the original bit loop for all 16,777,216 packed inputs. Every test checked 24 output bytes and adjacent guards. The build verifies the 64 table bytes from an independent definition and audits the exact hook and protected stock regions. [Exhaustive test](../../../firmware/custom/ae64-xinput/source/board/test_led_encode.c) · [Linked verification](../../../firmware/custom/ae64-xinput/v0.15.1/verification.json)
- The actual factory and linked candidate matched 1,791 encodings, including all observed pixel positions, native control values, fallback cases, output ordering, boundaries, register post-state and return. The full compositor matched 36 profile/layer cases and all RGB565 inputs in both overlay lanes. Effect replay matched all 20 native modes over two ticks each, with extra captures for static and animated modes. [Linked encoder](../../../firmware/custom/ae64-xinput/v0.15.1/linked-native-encoder.json) · [All native effects](../../../firmware/custom/ae64-xinput/v0.15.1/native-effects-all.json)
- Standard WASI, WASI UBSan and native Windows ASan passed all 22 host suites and both browser/C protocol integrations. The verifier checked 65 source hashes, both trampoline audits, six stack audit fixtures, an offline update of 2,805 packets and 27 malformed images. All 29 Pages checks passed, including the factory path, the two-second Diagnostics polling conditions and the flash gating of both new downloads. [UBSan](../../../firmware/custom/ae64-xinput/v0.15.1/verification-undefined.json) · [ASan](../../../firmware/custom/ae64-xinput/v0.15.1/verification-address.json) · [Linked trampoline audit](../../../firmware/custom/ae64-xinput/v0.15.1/input-trampoline-verification.json)
- The scanner replay matched 788 frames and 19,968 binary32 classifications. Both keyboard USB personas matched v0.15, including W/Fn1/F1 continuity, Rapid Trigger, SOCD, timed keys and macros. [Keyboard replay](../../../firmware/custom/ae64-xinput/v0.15.1/native-key-rv32.json) · [Scanner replay](../../../firmware/custom/ae64-xinput/v0.15.1/native-math-rv32.json)

## Build footprint

| Metric | v0.15 | v0.15.1 |
| --- | ---: | ---: |
| Firmware container | 156,784 B | 157,040 B |
| Linked executable text | 37,128 B | 37,320 B |
| Read-only flash data | 872 B | 936 B |
| Used / reserved static RAM | 3,472 / 4,096 B | 3,472 / 4,096 B |
| Static RAM headroom | 624 B | 624 B |
| Native heap region | 12,284 B | 12,284 B |
| Callback-expanded custom stack estimate | 2,176 B | 2,176 B |
| Partial stack estimate with verified native frames | 2,224 B | 2,224 B |
| Calculated 4 KiB flash sector coverage | 39 | 39 |

The image occupies 614 modeled 256-byte programming blocks through `0x800465FF` in the 256 KiB active application bank. Payload CRC-32 is `84BF7F43`. Candidate SHA-256 is `ce0da1ecf5e32da4e7d0161e8d43f8340e79acdb48019c2f0b9f56152a5dcbb7`. Linked ELF SHA-256 is `0cd003cc45329cb20aa514026c07564e58333d24751d8390fc267ef24f3db51f`. The `--stock-rgb-encoder` control restores the exact factory encoder bytes and retains the v0.15 scanner and Fn improvements. [Candidate (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/custom/ae64-xinput/v0.15.1/AE64-Pro-v0.15.1-native-rgb.candidate) · [Linked ELF](../../../firmware/custom/ae64-xinput/v0.15.1/ae64-xinput-experimental.elf) · [Control image audit](../../../firmware/custom/ae64-xinput/v0.15.1/stock-rgb-encoder-audit.json)

## Availability and hardware validation

GitHub Pages offers both versions under **Firmware → Development downloads**. For an explicitly confirmed test, open the downloaded file under **Firmware → Choose local firmware** on a localhost copy of the Web Driver. The public flash selector keeps v0.14.7-Tung-beo and the earlier approved images. The firmware identifies itself as DeviceInfo `0.15.1.0`. Physical transactional storage remains disabled.

Before approving a wider release, capture HDMA ownership and the Main and strip LED waveforms during Fn changes, calibration and each effect class. Compare scan jitter and USB input-report latency with gamepad off, including the original W/Fn1/F1 chord. Verify actual updater erase and programming behavior and independent recovery. No hardware was flashed for the offline verification.

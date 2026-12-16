# AE64 Pro v0.1.0.0-NS-LED

Retired intermediate build for [NzySL-Max](../nzysl-max/README.md) · [Reproducible build manifest](build-manifest.json) · [Offline evidence](verification.json)

The two first LED inputs share a data node. This image experiments with **alternating the powered side**. A side receives its own static color frame while the opposite rail is off. The two sides never intentionally display simultaneously in this mode. A near-zero DC voltage with a side disabled leaves transient rise, fall, inrush, backfeed through DIN, latch timing, and long-term power cycling uncharacterized.

**No physical flash or electrical validation has been performed here.** The mode defaults off for blank profiles. Enabling it and applying changes persists the experiment across reconnects. Any test should start with dim values on a few LEDs. Avoid full-bank white until current and rail behavior have been measured. Disable Per LED RGB and apply to restore ordinary main lighting. A non-NS application ignores this extra store and an ordinary profile reset may leave it intact.

## Build and replay

Use xPack GNU RISC-V Embedded GCC 15.2.0 and Python with Unicorn 2.1.4. Run from the repository root. The prefix can include an absolute toolchain directory.

```sh
python firmware/custom/ns-led/build.py --prefix riscv-none-elf-
python firmware/custom/ns-led/verify.py
python firmware/custom/ns-led/cross_test.py
```

The builder checks the exact [NozySlay base](../nozyslay/AE64-Pro-v0.1.0.0-NozySlay.bin) and every patch site, links an RV32IMC extension, updates the application length and payload CRC, and emits the image and manifest. The [independent Web Driver replay](REVIEW.md) also requires Node.js. All three scripts operate offline.

| Property | Value |
| --- | --- |
| Application | 121,696 bytes, 30 calculated 4 KiB sectors |
| SHA-256 | `468c440d8d72bd1979db9b79a2b5c73250cc882ec7f90b753977546086f7ad42` |
| Payload CRC-32 | `a27a7420` |
| Appended code and constants | 2,912 bytes at `0x8003D000` plus 8 bytes of preceding alignment |
| Reserved memory | 1,024 bytes at `0x8B560`, 540 bytes occupied |
| Native heap span | 15,356 bytes before allocator overhead, end lowered by 1,028 bytes |
| Largest added direct frame | 64 bytes, excluding callers, native callees and interrupts |

[nsled.c](nsled.c) owns the protocol, journal, bank state machine and strip scheduling. [nsled.ld](nsled.ld) pins the extension and native ABI addresses. [entry.S](entry.S) replays the displaced vendor dispatcher prologue for all ordinary commands. No bootloader, recovery, input scanner, or USB endpoint implementation is replaced.

## Timing and display limits

The hook runs from the existing lighting task. PA11 is treated as north, PA10 as south, and PA9 remains the perimeter strip. The replacement fixed GPIO mask clears outputs before setting new ones. In alternating mode the firmware clears both main bits together, encodes one frame into an idle main buffer, waits at least 100 µs with both off, enables one rail, waits at least 600 µs, and submits 1,633 bytes on the native main channel. It waits at least 3 ms after submission and checks DMA enable and SPI active before reuse. These intervals assume the nominal 24 MHz machine timer. The [HPM5300 SPI register header](https://raw.githubusercontent.com/hpmicro/hpm_sdk/main/soc/HPM5300/ip/hpm_spi_regs.h) defines the active bit used by the guard.

Each bank gets a nominal half-cycle slot of 200,000 timer ticks every 400,000 ticks. The target is **120 main submissions per second, 60 per side**. A late foreground loop extends the slot and keeps alternating. It never sends a burst to catch up. Visible on-time is less than 50% per side because power settling, shifting and latching consume part of each slot. The task adds no spin wait for rail timing. Encoding and persistence still cost CPU time. The independent strip keeps the factory effect and symbol encoder with a separate best-effort deadline.

While enabled, static main colors are absolute RGB888 values. The main effect, native brightness scaling, main-area switches and temporary main overlays including Fn indicators are bypassed. The wire format uses GRB with the [native bit symbols](../../../docs/firmware-research/releases/V0151_ENCODER_OWNERSHIP.md). Rows 1, 3 and 5 are reversed for transmission. The UI order is five left-to-right rows of 14, 14, 13, 14 and 13 positions. Five Space positions replace one physical key. The 408-byte array contains 68 north triplets followed by 68 south triplets.

## Persistence and host protocol

The [archived readback](../../../docs/firmware-research/hardware/PHYSICAL_FLASH_READBACK.md) shows erased bytes in this area on one device. Blank space alone cannot establish permanent ownership, compatibility with future vendor features or the physical erase behavior of every unit. The 64 KiB experimental area immediately follows the native profile slots. The original four slots remain separate.

| Profile | NS-LED allocation |
| --- | --- |
| 1 | `0x800C0000–0x800C3FFF` |
| 2 | `0x800C4000–0x800C7FFF` |
| 3 | `0x800C8000–0x800CBFFF` |
| 4 | `0x800CC000–0x800CFFFF` |

Each 16 KiB slot has 32 journal records of 512 bytes. A record contains a 12-byte versioned header, 408 color bytes, CRC-32, a four-byte final seal and an erased tail. The entire selected slot must be blank or recognizable before programming. Unchanged saves produce no write. On rollover only a 4 KiB page of verified older records can be recycled. The newest record stays on another page. The firmware reads back the body before writing the seal and verifies the result. A foreign byte or detected torn write anywhere in that slot blocks further programming and selects ordinary lighting. A surviving older record can still be read through the protocol. The Web Driver refuses to overwrite a conflicted slot. The [native flash wrappers and ILM functions](../../../docs/firmware-research/protocol/NATIVE_HANDLERS.md) call platform services whose physical behavior remains unverified.

DeviceInfo bytes 48–53 contain ASCII `NSLED` and protocol version 1. The application version remains 0.1.0.0. All byte offsets below are zero-based in the vendor payload.

| 64-byte request | Field |
| --- | --- |
| 0–4 | `0x11`, operation, profile 0–3, chunk index, enabled flag |
| 5–8 | ASCII `NSL1` |
| 9 onward | 51 data bytes or little-endian CRC-32, then zero padding |

The response echoes bytes 0–4, with resolved profile and saved enable state on reads. Byte 5 gives status. Bytes 6–8 are ASCII `NS` and version 1. Data begins at byte 9. Operations 0 through 4 are info, read, stage, commit and abort. Info accepts profile 255 for the active slot and returns 0 blank, 1 stored or 2 conflicted at byte 9. Eight 51-byte chunks must be staged in sequence for the active profile with at most ten seconds between steps. Commit checks the CRC over the 408 colors, profile, mode and pending switch flags. A profile change observed during staging cancels it.

## What the tests establish

[verify.py](verify.py) executes the linked binary, including the vendor dispatcher, stock DeviceInfo, factory compositor, flash wrappers and relocated ILM up to the platform flash calls. It compares all 68 positions, checks register writes and outgoing symbols, exercises all four profiles, 28 foreign-storage cases, two interrupted-program cases, journal rotation, profile changes, busy DMA/SPI, long sleep and timer wrap. It models SPI submission, platform flash operations, cache control, controller setup, UID and reply transport.

At fixed simulated task intervals of 250, 500, 1,000 and 1,750 µs the model submitted 60 north and 60 south frames per second. At 2 ms it submitted 60 and 59. At 2.5 ms it submitted 50 and 50. At 10 ms it still alternated, at 17 and 16. The model assigns time between task calls and does not measure processor cycles or completion interrupts. Verification on the bench still needs simultaneous capture of both rails, shared DIN, current, actual frame cadence under input load, suspend/resume, flash readback after power cycling, and independent recovery.

# AE64 Pro v0.18 development build

[Image](../../AE64-Pro-v0.18.bin) · [Build manifest](build-manifest.json) · [Input and vendor protocol](input.md) · [Input replay](input-verification.json) · [Lighting, allocator and storage replay](verification.json)

Experimental firmware for the AE64 Pro only. The executable base is the exact XS117 C048P010 factory 0.1.3.0 image with SHA-256 `f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81`. The SU66 Max is a protocol and behavior reference. No SU66 executable, board addresses or pinout enter the image. Lighting derives from this repository's [NzySL-Max](../nzysl-max/README.md) and [NS-LED](../ns-led/README.md), revision `dada765fae2bdb14a4493b7d29906ed63a73104f`. The extension adds no XInput interface.

## Web Driver and compatibility

Choose **Experimental builds → v0.18** in the [Web Driver](https://tuk3kcs.github.io/everglide-ae64-pro-webdriver/#firmware) or a local checkout. The driver requires the exact size and SHA-256. Selecting an entry reads and checks its bytes. Flashing is a separate manual action.

**Before changing bases**, save your profile files and record calibration and LED settings. The 0.1.0.0 and 0.1.3.0 settings markers differ. Expect possible reset and recalibration in either direction. The current Web Driver exports Per LED RGB settings with each profile. Older backups may omit them. Never rely on an older profile surviving once the other base saves its settings. Keep an independent recovery method available.

- In Performance, select keys and enable Rapid Trigger. The Continuous Rapid Trigger switch chooses continuous (1) or bounded (2). Turning off Rapid Trigger restores fixed operation (0).
- In Advanced, choose Three-key SOCD. Set A, B and C, output keys, strategy and delay. Stage, release the keys and apply. On reopening a group the A/B labels can swap because of the manufacturer's reciprocal encoding. The priority stays with the same physical key. [Vendor review and packet evidence](vendor-review.md) and [input test details](input.md) describe the implementation.
- The driver checks the active slot immediately before native profile writes. It waits 750 ms after the last tracked write to allow the factory deferred writer to run. This mitigates timing races but cannot lock a slot or guarantee durable flash. Keep the keyboard powered, avoid physical profile changes while applying, then reconnect to check persistence. Interrupted three-record edits can leave a partial group. Reload and remove incomplete records before recreating it.
- In Lighting, enable Per LED RGB for the NzySL-Max effects. The split lighting extension uses its own protocol. The manufacturer's app can configure RT and SOCD through its native paths. It does not provide the split editor.
- This build follows XS117 input behavior. The previously identified factory two-key SOCD issue with a remapped output released during Fn remains outside this change. The v0.17 managed USB, controller, and custom Fn extensions are not part of this build.

Run the two v0.18 Node tests under `tests/firmware` after rebuilding and regenerating both reports. The browser test requires Playwright and Edge. It intercepts all browser requests locally and supplies a simulated HID device. The build test checks the base and output hashes, linked evidence, all nine source hashes, memory boundaries, and factory packet fixtures. The other firmware test suites check approval, update flows and recovery UI. Physical tests must separately check enumeration, missed releases, profile switching and persistence before treating the build as hardware validated.

## Reproduce offline

Use xPack RISC-V GCC 15.2.0-1, Python 3.10 or newer with Unicorn 2.1.4, and Node.js. In this directory with `riscv-none-elf-*` on PATH run

```sh
python -B build.py
python -B verify.py
python -B input_verify.py
```

The builder also accepts `--prefix` with an absolute path ending in `riscv-none-elf-`. It verifies the factory digest and displaced bytes, links for RV32IMC/ILP32, checks extension size, disallows initialized writable data and emits the application with its updated factory size and CRC. The manifest records every patch, LF-normalized input hashes, compiler flags, direct stack frames and final digest. Keep Python assertions enabled. Rebuilds overwrite the local image and manifest. Each verifier emits a separate report bound to the image digest. Neither suite needs a connected device.

## ABI and input changes

- File offsets include the 4 KiB image header. Add `0x80020000` for absolute application addresses. Executable additions start at `0x8003ef88`. The 149,416-byte cap is a conservative build constraint. The recovery image, bootloader and updater protocol are unchanged.
- The factory dispatcher and address layout remain in use. The protocol request `01 01` now replies with version bytes `01 03 01 00` to expose SOCDV2 to vendor clients that gate on this protocol level. The branch at `+0xe4c8` changes only the final aligned halfword store. DeviceInfo `01 02` retains product version `00 01 03 00` and adds `NSLED 03` at byte 48. This distinction matters when detecting features. No compatibility claim extends to all future manufacturer features.
- Continuous Rapid Trigger and three-key SOCD use the XS117 native configuration, scanner and state transitions. [Input hooks](input.c) and [patch descriptions](input_patch.py) avoid redundant row computation and revalidation. Invalidated selections fall back to the factory rebuild. The native delayed settings writer remains responsible for saving advanced and sensor settings.
- Command family `11` uses the existing NSL2 client, eight ordered 51-byte chunks and a profile, enable, schema, pixel and tuning CRC. A switch, stale upload, CRC failure or out-of-order chunk cancels the commit. The linked dispatcher delegates other families to the factory.

## LED rendering

Per LED RGB uses 68 north and 68 south RGB888 cells. The renderer advances phase once per pair, schedules the banks separately and retains static painting, ten Max animations, paint modulation, brightness, speed and the 12-ring reactive diamond effect. With the extension disabled, Main lighting runs the original 0.1.3.0 task, including its original Main L20. The separate older Main L20 patch is not applied to this different factory image.

Each channel expands through two four-symbol lookups. Static frames are encoded once per bank and copied from private storage into the controller buffer only after DMA and SPI are idle. The perimeter strip uses its own channel and factory effect deadline `0x8dd90`. A regression sentinel protects adjacent deferred settings timer `0x8dd94`. The timing target is alternating 60 Hz per side on a 24 MHz timer with both sides off for at least 100 μs, 600 μs after gate selection and at least 3 ms after transfer submission. These are programmed intervals. Slow scheduling reduces throughput.

## Compact storage

All four profiles share two 4 KiB erase pages at `0x800d0000–0x800d1fff`. The 8 KiB footprint is 87.5% smaller than four 16 KiB journals. The archived upper flash dump reads erased in this range. Blank data alone does not establish exclusive ownership across revisions or future firmware. A physical test must independently verify these addresses and erase boundaries.

Each page holds eight 512-byte slots. A 432-byte NSL3 record contains a 12-byte header, 408 RGB bytes, four tuning bytes, CRC32, and a four-byte commit marker. The remaining 80 bytes must stay erased. The writer checks both pages, skips identical saves, appends the body, compares readback, and writes the marker last. Rotation can erase only a page with no latest profile heads. It carries forward the other profiles before appending the updated one. Native profile flash is never a destination of this writer.

The old `0x800c0000–0x800cffff` range is read-only. If a profile lacks an NSL3 record, a valid NSL1 v1 or v2 palette can be read with the per-LED mode forced off. Apply explicitly to enable that profile. Legacy v1 defaults to static at full brightness. Native profile reset does not erase the independent LED journal. To disable a stored profile, turn off Per LED RGB and apply while that profile is active.

Unknown contents, malformed records, gaps and ambiguous serials lock the journal against writes and fall back to native lighting. A single interrupted tail with an unambiguous next serial keeps intact older data accessible to raw read requests. Status remains read-only (byte 9 = 2, byte 14 = 1 for recoverable data). The normal Web Driver refuses saving over damaged storage. Torn writes may need external recovery. There is no automatic reformat.

## Resource accounting and evidence

The factory pool spans `[0x8847c,0x8c47c)`. Its upper bound is changed at `+0x1350c` and `+0x13514` to `0x8b080`, a 64-byte aligned boundary. The extension owns the last 5,116 bytes, up from the historical 4,096-byte reservation. Static usage is 4,848 bytes with 268 bytes remaining. The two frame caches consume 3,264 bytes. The linked allocator starts with an 11,268-byte pool, creates two 4,096-byte thread stacks plus control structures, then accepts a 2,652-byte additional request and rejects 2,656 bytes. This trace describes simulated allocations. The runtime heap low point remains unmeasured. Compiler frame sizes exclude nested factory calls, interrupts and scheduler frames.

[verify.py](verify.py) runs the linked RV32 code against the actual browser LED client and preview under Node. It compares 47,872 pixel projections across 352 frame pairs, the factory compositor's 68 positions, 120 alternating submissions, busy channels, sleep and wake, profile changes, repeated page rotations, restarts at all nine erase, payload and seal boundaries of a full rotation, damaged storage and legacy import. The sample instruction counts cover one south task under a synthetic timer. They do not measure device latency or physical frame rates.

| Sampled south task | [Earlier NzySL-Max](../nzysl-max/verification.json) | [v0.18](verification.json) |
| --- | ---: | ---: |
| First static frame | 25,632 | 11,048 |
| Cached static frame | No frame cache | 2,245 |
| L3 row sweep | 27,889 | 10,841 |
| L20 with twelve rings | 45,734 | 29,503 |

The comparison includes the change of factory base. The emulator models platform flash service calls, SPI submission, cache operations, USB transport and GPIO effects. No hardware was flashed or measured. Real USB enumeration, factory website interaction, electrical switching, power interruption, flash ownership and updater recovery still require bench validation.

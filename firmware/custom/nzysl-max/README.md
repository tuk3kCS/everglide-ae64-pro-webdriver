# v0.1.0.0-NzySL-Max

[Application](../../AE64-Pro-v0.1.0.0-NzySL-Max.bin) · [Build manifest](build-manifest.json) · [Offline verification](verification.json) · [NS-LED bank timing](../ns-led/README.md)

This specialized AE64 Pro application replaces the lighting extension of the exact NS-LED image. The original NozySlay L20 patch, native keyboard scanner, USB endpoints, startup heap boundary and factory Main effects remain in place. Repository baseline 140d94cbd30ddeee9c1766f2061bbaf184164b34 with the local NS-LED build pinned by SHA-256.

## Offline Windows build kit

[Download the NzySL-Max ZIP](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/raw/refs/heads/main/firmware/custom/AE64-Pro-v0.1.0.0-NzySL-Max-source.zip) and extract it. On Windows x64, open **BUILD.cmd** to compile all three stages offline. The script checks each stage and puts the verified binary under **Rebuilt**. **Ready-to-Flash** contains the matching prebuilt image. Use only the final Max image on board `0030000A`. No intermediate installation is needed. The builder never contacts USB.

- ZIP SHA-256 `322ce466868948795509195ec0df3f1db18456307a49659108b93feecf3aa545`
- Firmware SHA-256 `c74ef46cb08000038b53ec9791c6913dc487096cfa733fa4d0d1efacb613ca5e`

## Using the effects

1. In the local Web Driver, choose **Firmware → Specialized firmware → v0.1.0.0-NzySL-Max**. Installation requires explicit confirmation.
2. Reconnect, open **RGB Settings** and turn on **Per LED RGB**. Main effects become unavailable while this is enabled. The strip remains independent.
3. Choose **Static per LED** for the existing two-row editor. Drag across cells, Ctrl/⌘-select, or select a side. Five cells on each side of Space can be painted individually.
4. Select an animation. **Spectrum** generates colors, **My LED colors** animates the saved artwork. Unpainted black cells stay dark in the latter. Brightness applies to every preset. Animated effects also have speed. Speed zero is slowest. Use the pause button for the local preview. L20 reacts to clicks in the preview and to actual presses on the board.
5. **Apply changes** writes and verifies the selected profile. Slider motion and local playback do not send frames or save automatically. Turn off Per LED RGB and apply to return to ordinary Main lighting.

The browser shows a local projection. The Live hardware RGB control can still monitor the strip. Preview and keyboard clocks run independently. The browser respects reduced motion. Pause affects only the preview.

## Preset selection

The brightest changes from splitting banks are along the vertical axis. Each effect below evaluates 136 points using individual x, y, radius and angle values. Horizontally staggered rows follow the key widths. The two halves of a key are half a row apart. One animation phase is captured on the north frame and used for south as well.

| Source | New preset | What uses the extra rows |
|---|---|---|
| Static | Static per LED | Full RGB888 artwork with nondestructive brightness |
| L3 | Row sweep | A traveling gradient crosses the ten rows |
| L4 | Pulse rings | Radial bands expand through individual half keys |
| L5 | Spiral | Two rotating arms use both radius and angle |
| L6 | Diagonal bands | Light fronts cross the key midpoint at an incline |
| L7 | Curved bands | Bowed fronts advance vertically |
| L11 | Wave | A traveling crest follows sub-row positions |
| L12 | Twin waves | Two mirrored crests cross and exchange colors |
| L15 | Falling streaks | Staggered trails move down through the banks |
| L16 | Orbit | A soft moving spot follows a two-axis path |
| L20 | Diamond ripple | Up to 12 overlapping fronts start at physical key centers |

These are new spatial renderers inspired by the numbered originals. L1, L2, L8, L10 and L19 are mostly uniform or horizontal. L9, L13, L14, L17 and L18 emphasize blocks, random flashes or individual keys and neighborhoods. They remain available through the original 20-effect Main list. The perimeter's five effects remain separate.

## Persistence and transport

Max reads NS-LED v1 records as static at brightness 100 and speed 50. An empty slot starts disabled with brightness 35. Reading, previewing or submitting unchanged settings does not migrate the journal. A changed save writes v2. **After saving with Max, an older NS-LED installation treats that profile as foreign and falls back to ordinary lighting.** Reinstall Max to access the split settings again. The current Web Driver exports Per LED RGB settings with each profile. Older backups may omit them.

The four 16 KiB slots still occupy 0x800C0000–0x800CFFFF. A 512-byte slot entry contains the 12-byte NSL1 header, 408 bytes of RGB888, four new bytes for effect ID, brightness, speed and painted-color flag, a CRC-32 over the first 424 bytes, a four-byte final seal and an erased tail. The header version is 2. v1 entries have the CRC and seal starting four bytes earlier. Unrecognized or torn records inhibit writes and restore factory lighting. No additional sectors are claimed.

DeviceInfo identifies Max with NSLED and version 2 at bytes 48–53. The 0x11 transport uses NSL2 at offsets 5–8 and reply version 2 at offset 8. Info bytes 10–13 contain tuning and bytes 60–63 of info and read replies carry the serial counter. The eight 51-byte RGB uploads keep the original ordering. Commit offsets 9–12 carry little-endian CRC-32 of profile, enabled, 2, 0, RGB bytes and tuning. Tuning follows at 13–16. Apply verifies RGB, settings and active profile.

## Build and validation

From the repository root, with xPack RISC-V GCC 15.2.0, Python, Unicorn 2.1.4 and Node.js installed, run the following. The browser test additionally uses Playwright and Edge.

```sh
python -B firmware/custom/ns-led/build.py --prefix riscv-none-elf-
python -B firmware/custom/nzysl-max/geometry.py
python -B firmware/custom/nzysl-max/build.py --prefix riscv-none-elf-
python -B firmware/custom/nzysl-max/verify_max.py
node tests/lighting/ns-led-tests.cjs
node tests/lighting/ns-led-browser-tests.cjs
```

The extension shares the original NS-LED linker script and vendor entry trampoline. It occupies 5,376 bytes, up 2,464. Static state is 744 of the same 1,024 reserved bytes, leaving 280. The largest added direct compiler stack frame is 112 bytes. These figures exclude native callees and interrupts.

The linked Web Driver test sent 836 requests. All 352 paired frames matched the JavaScript projection across 47,872 LED samples. It checked the static layout and each animation at four combinations of speed, brightness and palette, including black output at zero brightness. Additional tests exercised all four v1 profile slots, malformed tuning, bad checksums, interrupted writes, sector rollover, sleep, DMA exclusion and bank timing.

In an isolated south-bank render sample, static used 25,632 emulated instructions. Continuous spatial effects used 26,618–28,789. L20 with 12 active fronts used 45,734. This includes the scheduler visit, encoding and any key sampling during that visit. It excludes earlier and later scheduler visits and cannot establish real scan latency. The ideal schedule submitted 120 main frames per simulated second on every preset. The static timing sweep dropped to 50 per side when the foreground was only called every 2.5 ms.

The replay uses actual linked RV32 instructions with modeled platform services, SPI submission and timer increments. Physical refresh, power stability, brightness, flash behavior on this board, performance under load and keyboard latency remain unmeasured. Start dim. The scheduler targets 120 alternating submissions per second and extends late slots. GPIO dead time, rail settling, DMA exclusion and strip scheduling retain the NS-LED design. The user reported working independent colors on NS-LED. Max itself has only been exercised offline.

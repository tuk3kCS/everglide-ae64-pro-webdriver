# v0.1.0.0-NozySlay

Experimental AE64 Pro build for [issue #49](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/issues/49). Use only with board `0030000A`. This image is based directly on the archived factory v0.1.0.0. It has no XInput extension, custom Fn lighting or Esc + Space Safe Mode.

## What changed

The factory Main descriptor at `0x8003C020` points to a table of 20 initializer and frame handler pairs at `0x8003C0B0`. The last pair, L20, calls `0x8002A7D6` on entry and `0x8002AF52` on each frame. The latter reads logical states at byte 9 of the 72-byte records at `0x82BB8`. At `0x8002AFE4` each new press replaces the only origin and resets progress. The loop at `0x8002AFFC` clears the radial intensity history. That explains why a second key interrupts the first wave. The local browser animation is illustrative. It does not control the onboard renderer.

The replacement uses the same press transitions, frame rate field, 15 × 6 geometry and factory RGB/HSV helpers. The factory initializer already clears the count at effect context offset `0xA6` and initializes 24 bytes at `0xA8`. The patch reuses those bytes for 12 origin/age pairs. Each wave follows the factory attack, outer ring and decay at the current speed. The brightest contribution wins at each pixel, with newer colors winning ties. At capacity, extra presses have no lighting effect until a slot opens. Holding a key does not generate a backlog. Changing speed in the middle of a wave can change the remainder of its fade.

## Binary boundary

- Both images are 118,776 bytes. The replacement occupies 618 bytes of the original 628-byte handler. There is no added static RAM, appended code, new flash storage, changed dispatch table or new DeviceInfo marker.
- Only file offsets `0xAF52–0xB1BB` and the required payload CRC at `0x10–0x13` may differ. 610 bytes differ in total. The startup, USB, key handling, updater, other effect handlers and calibration code remain byte-identical.
- The driver checks the exact image hash before transfer. Reconnection reports factory `0.1.0.0` and therefore cannot independently distinguish this build from stock. Check the physical effect.
- [Build manifest](build-manifest.json) includes both SHA-256 hashes, compiler and flags. [Verification](verification.json) records the emulated checks. No physical device was used for verification.

## Rebuild and test

Use xPack RISC-V GCC 15.2.0, Python 3 and Unicorn 2.1.4. Run from this folder with the GCC tools on PATH or supply the full tool prefix ending in `riscv-none-elf-` via `--prefix`.

```sh
python build.py
python verify.py
python preview.py
```

The verifier runs the linked factory dispatcher from both images. Across all 64 physical positions, six speed bands and additional palette cases, 75,456 single-key frames matched byte for byte. 3,060 multi-press frames matched the independently composed factory traces. A further 228 frames across L1–L19 matched, including the compared RAM range. Tests cover a 64-key burst, held keys, mode reentry, repeated presses and 1,000 frames of rapid input. Sampled instruction counts include 10,319 for a single active wave and 48,891 for 12 at frame 31. They are emulated handler counts. Physical timing, input latency, storage compatibility, LED output and recovery still need testing.

## Hardware checklist

1. Export your profiles and keep the factory image available. Flashing can leave the keyboard unusable. Recovery requires a reachable bootloader. Use a reliable direct USB connection and avoid power interruptions.
2. Open the [Web Driver](https://tuk3kcs.github.io/everglide-ae64-pro-webdriver/#firmware). Choose **Custom firmware → v0.1.0.0-NozySlay**. Firmware and Recovery use the same list and require explicit review.
3. After restarting, select **RGB Settings → Main → L20** and apply. Disable per-key overrides on test keys. Tap W, then P, then G before each preceding wave finishes. For an optional slowed comparison, run `preview.py` locally and open the generated `dist/nozyslay.html`.
4. Check a single press, repeated taps, a chord, a held key, and sustained typing. Try rainbow and a fixed color at slow and fast speeds. Check that the lights settle after release, that input stays responsive and that switching to L19 and back clears old waves. Reconnect and repeat.
5. For rollback, select **Factory firmware → Factory v0.1.0.0** in Firmware or Recovery if available. The original factory hash is listed in the manifest.

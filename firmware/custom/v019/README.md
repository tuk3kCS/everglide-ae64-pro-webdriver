# AE64 Pro v0.19 Endgame development candidate

**Archived experimental candidate. [v0.19.1](../v0191/README.md) replaces this build in the Web Driver.** This build is for the XS117 AE64 Pro. It ports the v0.17.6-beta Endgame code onto the v0.1.3.0 application used by v0.18. SU66 was a behavior reference. There are no SU66 executable bytes or addresses in this build.

[Candidate (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/custom/v019/AE64-Pro-v0.19.candidate) · [Manifest](build-manifest.json) · [Source archive builder](verify_bundle.py)

The 194,512-byte application has SHA-256 `0c6557686223178380d5849a9543d5ee3ec8f35936cc5e0b22e7ab550f7ced55`. The builder preserves the 256 KiB application boundary. It neither builds nor installs a replacement bootloader.

## Using the Web Driver

Choose **Experimental builds → v0.19 Endgame** in the [Web Driver](https://tuk3kcs.github.io/everglide-ae64-pro-webdriver/#firmware) or a local checkout. The flasher accepts this exact image only through the experimental review. The Web Driver recognizes the 0.19.0.0 extension on factory 0.1.3.0. Stock and v0.18 devices keep their separate capability sets. Firmware selection does not bypass the Endgame safety checks.

**A direct upgrade from v0.18 is blocked.** The flasher requires a running keyboard with matching device identity, a saved USB preference and both verified power-on tests from the v0.16.2 Recovery v2 setup in Diagnostics. It repeats the reads before changing modes. Being in the bootloader cannot supply proof. Managed USB and XInput are separate settings.

Back up profiles and calibration before changing bases. The factory profile markers changed. A different base can load defaults and subsequent saves can overwrite existing settings. The startup path can read compatible legacy calibration for recovery without rewriting it. Plan for recalibration. The current Web Driver exports Per LED RGB settings with each profile. Older backups may omit them.

## Implementation and differences

- [build19.py](build19.py) pins the XS117 base by hash, generates the sensor and startup tables, builds RV32IMAC sections with Zig and updates length and CRC. [port.py](port.py) adapts addresses, hooks and the 013 ABI. Original Endgame files stay intact. The bundle includes the generated board sources and linker script under `rendered/` for review.
- Boot and NKRO paths use the Endgame selectable USB transport, DMA ownership checks, completion handling, auxiliary report policy and native watchdogs. XInput uses the gamepad protocol, physical mapping, suppression and release-to-rearm logic. The build retains optimized travel math, ADC filtering, input concurrency and observation, diagnostics, profile cycling and adjustable mouse speed. [Recovery changes](supervised/recovery_port.py) adapt Esc + Space, device-bound Recovery v2 and calibration access. The 013 link reset path replaces writes to obsolete 010 history fields.
- [Input details](input/README.md) cover continuous Rapid Trigger, two-key press ownership, three-key arbitration, live edits, suppression and Fn transitions. The port fixes a stuck Fn action and a scan-completion test that kept XInput neutral when a triple was active.
- [Lighting details](led/README.md) cover custom Fn1–3, Main L19/L20 overlap, optimized GRB encoding and Max split RGB. Fn and safe-mode amber take precedence over split lighting. The four profiles share the existing two-page 8 KiB LED journal at 0x800d0000–0x800d1fff. No additional 64 KiB profile bank was introduced.
- Split lighting uses 1,408 static bytes versus 4,848 in v0.18. Removing two frame caches saves RAM but increases the simulated static half-frame from 2,245 to 3,266 instructions. The model reached 120 submissions per second, 60 per side. This is a scheduling target, not a physical refresh measurement.

## Offline verification

| Evidence | Result |
| --- | --- |
| [Independent image reconstruction](image-verification.json) | 67 source digests, 97 patches, CRC and linked sections reproduced the entire image. 48 calculated 4 KiB sectors. |
| [Input](input/input-verification.json) | 1,852 scanner frames, 864 triple transitions, 57 Fn sequences, 28 edit/reset scenarios, 14 owner collisions, 172 internal XInput scheduler frames. |
| [Lighting](led/verification.json) | 424 encoder comparisons, 36 overlap frames, 836 client requests, 47,872 pixels, all four saves and nine journal rollover boundaries. |
| [Driver](driver-verification.json) | 88 browser codec requests and eight modeled flash operations. All 36 repository Web Driver suites including smoke passed separately. |
| [USB replay](verify_usb.py) | Native descriptors, eight ISR fixtures and two forced early completion cases. The four [host runs](verify_host.py) passed 139,484, 139,715, 139,683 and 252,176 assertions with trapping UBSan. |
| [Startup](supervised/verify_recovery.py) | 45 startup and USB descriptor cases, four loader rejections, 24 cycle/guard cases, eight queued mouse reports and both watchdogs. |
| [Platform](supervised/platform-results.json) | Linked XInput endpoint 5 in both USB modes including in-flight ownership and completion. Pinned V1.0.4.0 loader replay transferred 3,474 chunks, modeled 48 erases and 760 page programs, then handed off to 0x80021000. Tested good and damaged bank combinations. |

The ordinary-key loop now reuses the native cursor. Across 1,008 comparisons covering every slot and eight flag patterns, the tested block fell from 14 to 10 instructions when idle and 19 to 13 on an event, including a check that the second read observes intervening changes. The first pass already uses this optimization on 013. These counts apply to that block alone.

The extension consumes 5,268 of 5,500 static bytes, leaving 232 bytes. The remaining native heap spans 10,884 bytes gross. Two native threads consumed 8,528 bytes in allocator replay. A further 2,268-byte allocation succeeded and 2,272 failed. Static stack estimates are 656 bytes direct, 2,000 linked and 2,288 with modeled callbacks against limits of 1,024, 2,048 and 2,432 respectively. Nine unresolved indirect transfers, native and ROM depths and interrupts preclude a physical stack bound.

**Residual risks.** An application can pass the loader CRC and still hang. The modeled loader repeatedly entered a deliberately stalled valid-CRC fixture. Some factory USB close/reset waits still depend on hardware progress. Real DMA timing, interrupt load, Windows enumeration and HID delivery, live stack/heap margins, LED power switching, flash ownership, programming and independent recovery remain unverified. These tests do not establish that installation is safe.

## Reproduce

From this directory, use Python 3 with assertions enabled, Zig 0.17.0 on PATH or in the ZIG variable, Unicorn 2.1.4, pyelftools 0.33 and Node.js. Build before running verifiers. The final two optional commands require a separate V1.0.4.0 loader reference. See [the platform replay](supervised/verify_platform.py) for the paths and [its report](supervised/platform-results.json) for the required SHA-256. This device-specific fixture is excluded from the public package. The archive builder uses the reconstructed file under firmware/bootloader/build. ELF debug paths can differ across directories. Compare the application digest.

```text
python -B build19.py
python -B verify_image.py
python -B input/verify_input.py
python -B led/verify_led.py
python -B verify_usb.py
python -B verify_host.py
python -B verify_driver.py
python -B supervised/verify_recovery.py
python -B supervised/verify_platform.py
python -B verify_bundle.py
```

The text bundle includes the firmware build inputs, generated board code, local Web Driver source, reports and offline fixtures. The factory application is a required binary input. The bootloader fixture is for emulation only. Neither is a recovered copy of the manufacturer's original C project. The full historical release gallery, visual assets, environment and toolchains are outside the source bundle. The separate repository-wide browser suites also depend on historical releases and browser tooling.

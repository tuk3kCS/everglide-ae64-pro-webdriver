# AE64 Pro experimental native XInput and per-profile RGB firmware

Current release [v0.12 RGB Memory Optimization](../../AE64-Pro-XInput-FnRGB-EXPERIMENTAL-v0.12.bin), **148,480 bytes**, SHA-256 `d7412013a83ad47b32fe3d98b1ff958a73ccc86ddfda0990b3560665a233cfd4`. It stores Fn colors in RGB565 and preserves the v0.11 controller and profile formats. [v0.12 implementation and rollback](../../../docs/firmware-research/fn-rgb/RGB_MEMORY_V012.md)

The v0.13 reliability branch includes an [offline-verified candidate](v0.13/AE64-Pro-v0.13-reliability.candidate), [build evidence](v0.13/build-manifest.json), and a [technical report with recovery gates](../../../docs/firmware-research/releases/V013_RELIABILITY.md). The Web Driver supports a manual hardware test when you load the original `.candidate` file and explicitly confirm. Startup and recovery on hardware remain unverified.

Previous builds include [v0.11 Stage C](../../AE64-Pro-XInput-FnRGB-EXPERIMENTAL-v0.11.bin) and [v0.10 with four-point analog curves](../../AE64-Pro-XInput-FnRGB-EXPERIMENTAL-v0.10.bin). [v0.11 controller report](../../../docs/firmware-research/gamepad/CONTROLLER_V011.md)

v0.10 adds four editable analog points per trigger and stick direction. The browser checks the four-point capability before reading or writing a gamepad profile. Export older onboard gamepad mappings from the earlier driver before flashing and import the JSON into the new editor. Main RGB, Fn colors, and the Xbox USB preference retain their storage formats. See the [curve investigation and firmware format](../../../docs/firmware-research/gamepad/ANALOG_CURVES_V010.md).

v0.9 saves a checksummed Main per-key RGB record in the existing keymap allocation for each onboard slot. Slots without a valid record inherit the old shared Main matrix. The driver displays **v0.9.0.0 custom based on v0.1.0.0** and checks the Main RGB capability before it writes. v0.8.1 introduced persistent Xbox USB visibility and restores it before USB initialization. See the [persistence report](../../../docs/firmware-research/gamepad/USB_PERSISTENCE_V081.md).

`source/` builds the v0.14.7-Tung-beo localhost test candidate. The local Web Driver lists this build under **Firmware → Development builds** with exact SHA-256 verification and explicit hardware-test confirmation. [Candidate](v0.14.7/AE64-Pro-v0.14.7-Tung-beo-native-keyboard.candidate) · [Native keyboard execution and validation report](../../../docs/firmware-research/releases/V0147_KEYBOARD_EXECUTION.md) · [v0.14.6 baseline](../../../docs/firmware-research/releases/V0146_EXECUTION.md)

Earlier releases document [live scan rate, native USB watchdogs, and build evidence](../../../docs/firmware-research/releases/V0145_SCAN_RATE.md), the [v0.14.4 input delivery baseline](../../../docs/firmware-research/releases/V0144_DIAGNOSTICS.md), and the [v0.14.3 SOCD and persistence baseline](../../../docs/firmware-research/releases/V0143_HARDENING.md). The approved v0.14.2-Tung-beo release preserves Last Override SOCD keys across Fn layer changes. [v0.14.2 report](../../../docs/firmware-research/releases/V014_TUNG_BEO.md#v0142-socd-continuity-across-fn). [v0.13.b candidate and verification](../../../docs/firmware-research/releases/V013B_RELIABILITY.md) · [v0.13.a USB startup fallback](../../../docs/firmware-research/releases/V013A_USB_STARTUP.md) Version directories retain the linked ELF, build manifest, and verification evidence. The pinned stock base is v0.1.0.0, SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. The physical readback evidence and diagnostic source references are summarized in the [v0.12 project state](../../../docs/firmware-research/PROJECT_STATE_V012.md).

The [v0.9 storage map](../../../docs/firmware-research/hardware/AE64-Pro-v0.9-storage-map.svg) shows the flash banks, the four profile records, and the custom SRAM reservation.

## Configure and flash

Use the main web driver's **Gamepad mode → Hardware Solution** to edit assignments. It shares the driver's keyboard connection. Use **Firmware** to select the released v0.12 image or any bundled factory release. The standalone `/gamepad` page no longer exists.

Configure or import a mapping and click **Apply changes** in the top bar. Saved v0.10 mappings survive power loss and native keymap or RGB saves. A slot without a valid v0.10 record starts empty. The Xbox USB visibility switch saves its choice independently of the selected profile.

Digital controls follow the native normal/RT latch, and analog controls use calibrated travel. Saved custom windows are not silently changed when a switch’s available range changes; invalid calibration/ranges remain neutral until corrected. A repeated USB configuration notification preserves existing transfer-buffer ownership.

## Rebuild

From the repository root, using Python 3 and Zig 0.17.0:

```powershell
python firmware/custom/ae64-xinput/source/build.py --zig C:\path\to\zig.exe --stock firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin --out build/ae64-xinput
python firmware/custom/ae64-xinput/source/verify.py --wasi --zig C:\path\to\zig.exe --stock firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin --image-dir build/ae64-xinput --work build/verification
```

The source builder requires the exact stock SHA-256, links RV32IMAC code at `8003D000`, patches pinned instruction and dispatch sites, reserves 4,100 bytes from the stock heap (4,096 usable), preserves original offsets and flash helpers, and updates container size and CRC. The linker checks the total state against the same 4,096-byte reservation. The build manifest records every patch and symbol and hashes build and test source with normalized newlines. Verification requires matching source and ELF hashes. It covers original byte preservation, the container, ABI, linking, board and storage behavior, and packet exchanges between the browser client and compiled firmware.

`source/` contains the integrated port and builders. `portable-reference/` preserves the original mapper/protocol/XUSB component tests. `component-test-results.json` and the build manifests describe the historical build environment; their original absolute command paths are retained as provenance. `check_xinput.py` is a read-only Windows controller-state diagnostic. The `.elf` is the extension with symbols, not a full keyboard flashing image.

After copying a newly built `.bin` into the repository's `firmware/` directory, run `node scripts/build-firmware-catalog.cjs`. It will appear in the web driver's firmware selector. Keep experimental builds explicitly labeled and retain their build metadata.

`--wasi` runs portable C tests as WebAssembly under Node instead of executing newly compiled native test programs. RV32 firmware compilation is unchanged. Omit it for the original native host-test path when execution is permitted. This run used WASI because Windows Application Control blocked new native executables; no policy or security setting was changed.

# AE64 Pro firmware library

The original five releases came from [the factory driver](https://www.xsyd.top/v2-app) on October 28, 2026. The separately supplied v0.1.3.0 application is dated December 9, 2026.

Device: AE64 Pro; USB VID:PID 1CA6:300A; board ID 0030000A; product C048P010; chip XS117.
At initial extraction, the keyboard ran v0.0.7.0 and only read-only queries were used. The user later flashed the separately named experimental XInput image; Windows controller enumeration and AGP1 responses were subsequently observed.

## Included firmware

| Version | Firmware date | File size (bytes) | Original filename |
| --- | --- | ---: | --- |
| v0.1.3.0 | 2026-12-09 | 126,856 | XS117_C048P010_AE64Pro_App_v0.1.3.0_20261209a.bin |
| v0.1.0.0 | 2026-09-30 | 118,776 | XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin |
| v0.0.8.0 | 2026-09-01 | 118,232 | XS117_C048P010_AE64Pro_App_v0.0.8.0_20260901a.bin |
| v0.0.7.0 | 2026-06-25 | 116,992 | XS117_C048P010_AE64Pro_App_v0.0.7.0_20260625a.bin |
| v0.0.6.0 | 2026-05-19 | 116,608 | XS117_C048P010_AE64Pro_App_v0.0.6.0_20260519a.bin |
| v0.0.5.0 | 2026-03-05 | 116,464 | XS117_C048P010_AE64Pro_App_v0.0.5.0_20260305a.bin |

**Before switching between v0.1.0.0 and v0.1.3.0**, export profiles, record calibration and save a reference for your colors. The firmware versions expect different settings markers. Either direction can restore defaults. [See the reconstructed changelog](../docs/firmware-research/CHANGELOG_RECONSTRUCTED.md#v0100--v0130).

## Scope and verification

The October server response listed v0.1.0.0 as the newest release. The original response and the five entries in `manifest.json` under `firmwares` remain intact. The separate `additional_firmwares` list records v0.1.3.0 with its filename date. All six containers match the AE64 Pro board ID, payload length and CRC-32. [SHA-256 checksums](SHA256SUMS.txt) cover all six.

Source catalog endpoint: https://api.sparklinkplayjoy.com/api/v1/getKeyboardFirmware?board_id=0030000a&vid=1ca6&pid=300a

The application requests that endpoint with board_id, vid, and pid. Its history selector uses the returned firmwares array. Files are downloaded through the same-origin /storage/ paths, matching the driver URL rewriting.

Included metadata: manifest.json, server-response.json, SHA256SUMS.txt.

## Integrated firmware selector

The archived **v0.14.7-Tung-beo** reduces native Hall scanner and keyboard-processing work while preserving held Fn and SOCD behavior. [v0.14.7 build and offline measurements](../docs/firmware-research/releases/V0147_KEYBOARD_EXECUTION.md)

The archived **v0.1.0.0-base-performance** build adds read-only measurements to the factory application. [Source build and verification](../docs/firmware-research/releases/BASE_PERFORMANCE.md)

The archived **v0.15 and v0.15.1** builds optimize keyboard execution, scanner arithmetic and Fn lighting. v0.15.1 also optimizes the 24-bit Main and strip encoder. [v0.15 report](../docs/firmware-research/releases/V015_EXECUTION.md) · [v0.15.1 report](../docs/firmware-research/releases/V0151_RGB_ENCODER.md)

The archived **v0.17.4 Endgame** combines travel math, input concurrency, Endgame USB and Esc + Space Safe Mode. [Build and verification report](../docs/firmware-research/releases/V0174_ENDGAME.md) · [Complete source bundle](custom/ae64-xinput/v0.17-endgame/combined/AE64-Pro-v0.17.4-Endgame-complete-source.txt)

**v0.16.2 Safe Mode** uses Factory USB and requires device-specific recovery setup. The driver retired v0.17.5.2 and v0.17.6-beta after an [offline replay](../docs/firmware-research/incident-v0192/audit17.md) reproduced stranded key presses. [v0.19.4 - SOCDv2](custom/v0194/README.md) addresses the ownership issue and still requires physical verification. [Recovery guide](../docs/firmware-research/releases/RECOVERY_WEB_DRIVER.md) · [Builds and sources](custom/ae64-xinput/candidates/README.md)

The previous v0.16.1.1 and v0.17.5.1 builds are archived. Existing keyboards retain their mouse speed and threshold editors. [Earlier QoL report](../docs/firmware-research/releases/QOL_SAFE_MODE_MOUSE.md)

**v0.13 Reliability** is archived with its XInput transfer recovery, keyboard release retries, and calibration diagnostics.

**v0.12 RGB Memory Optimization** stores Fn1–Fn3 in RGB565 and converts compatible legacy colors on load. The new format is written during the next profile save. Export all profiles with the updated Web Driver before upgrading or rolling back. Main RGB retains full color. See the [memory report and rollback procedure](../docs/firmware-research/fn-rgb/RGB_MEMORY_V012.md).

**v0.11 Stage C** is archived in the repository. [Implementation report](../docs/firmware-research/gamepad/CONTROLLER_V011.md)

**v0.10** remains bundled. It saves each trigger and stick direction’s four-point response in the active onboard profile. Upgrading starts the gamepad slots empty. Export older mappings from the earlier driver before flashing. Main per-key RGB, Fn colors, and Xbox USB visibility retain their existing formats. See the [custom firmware guide](custom/ae64-xinput/README.md) and [physical keyboard testing](../docs/firmware-research/VALIDATION.md#physical-keyboard-testing).

Firmware and Recovery offer 14 images in this checkout.

| Group | Builds |
| --- | --- |
| Custom firmware | v0.16, v0.16.2, v0.19.4 - SOCDv2, v0.20.1 - SOCDv2 |
| Specialized firmware | NozySlay, NzySL-Max |
| Factory firmware | The six releases above |
| Experimental builds | [v0.19.4-non-SOCDv2](custom/v0194-non-socdv2/README.md), v0.20.1 - non-SOCDv2 |

[Both v0.20.1 builds](custom/v0201/README.md) replace the v0.20 listings. Each uses the XS117 factory v0.1.3.0 base and occupies 210,096 bytes. They change USB wake and retry behavior in Factory and Managed USB. Choose SOCDv2 for three-key groups. Both require manual development review, an exact digest match and verified recovery settings. Physical wake and recovery testing are pending.

Run [scanner_replay.py](custom/v0201/scanner_replay.py) to reproduce the [25-frame comparison](custom/v0201/scanner-replay.json) for the two candidates. The older comparison below uses different inputs.

The picker and manual uploads accept only the listed images. Older builds remain available in Git history. Historical source, test reports and build instructions may reference retired binaries.

The **?** button compares factory v0.1.0.0 and v0.1.3.0 with both variants of v0.19.4 and v0.20.1. Only the two v0.20.1 builds include the 250 ms USB wake retry. The [v0.19.4 scanner replay](../docs/firmware-research/tools/bench_picker_013.py) uses 32 matching sensor frames and checks the full key state after each frame. It counts instructions on frames 16 and 17. Run with Unicorn 2.1.4 and compare the output with [scanner-comparison.json](scanner-comparison.json). The [older sensor benchmarks](performance-comparison.json) retain their [v0.1.0.0 baseline](../docs/firmware-research/tools/bench_firmware_picker_rv32.py).

Run `node scripts/build-firmware-catalog.cjs` from the repository root to regenerate the catalog. The script checks the board, payload CRC and pinned SHA-256. GitHub Pages regenerates the catalog and copies the listed binaries into the deployment. The local `stock firmware/` folder is excluded from Git and deployment because device readbacks can contain saved settings.

The diagnostic firmware chain and the v0.13 performance candidates are preserved in the local `research/v0.12-diagnostics` and `research/v0.13-performance` tags. The main Web Driver keeps read-only diagnostic support for keyboards already running a compatible research build. [Project state and archive references](../docs/firmware-research/PROJECT_STATE_V012.md#archived-experiments)

The updater can install the listed custom and factory builds directly from an existing AE64 Pro application or its Recovery interface.

The UI accepts exact local copies of listed images. It validates the header, board ID, payload length, CRC, and SHA-256 before review. Flashing a listed image requires acknowledgment and explicit confirmation.

The updater accepts application containers up to 256 KiB, including the 4 KiB header. Full-bank transfer has been tested offline. [Application-bank limit and bootloader evidence](../docs/firmware-research/protocol/BOOTLOADER_READBACK.md#application-bank-size)

The updater follows the reconstructed `08 01`, `08 02`, `08 03`, `08 04` lifecycle. It sends the full 4096-byte header plus payload, using at most 56 bytes per write packet. A per-chunk response is treated as receipt, not an invented success status. Only the separate validation reply byte 2 equal to 1 permits restart. Transfer failures are not blindly retried and failed validation never triggers an automatic application restart.

Bootloader and application reconnection are automatic, with no fixed startup delays or normal mode-selection prompts. A replaced HID object is matched by its reported serial; an unrelated or ambiguous same-model keyboard is never chosen as a fallback. The reviewed image stays in memory during the handoff. If the new USB mode needs browser access, the progress panel offers Allow recovery keyboard / Allow restarted keyboard; selecting it continues the running update automatically. No refresh or firmware reselection is needed. Browser access cannot be granted silently. If automatic reconnection ultimately fails, the updater stops and offers Reconnect keyboard; this Firmware-panel reconnect retains the selected image for a freshly reviewed full transfer. Background configuration traffic is paused and an exclusive transport lease blocks other requests during flashing.

The normal connection flow accepts both application and recovery collections, then reads identity before any application handshake or settings request. Recovery mode opens Firmware and requires a fresh image choice. Recovery disconnects retain this state; an authorized replug is detected automatically when no other device session is active. The driver will not resume an interrupted partial image automatically: choose the firmware and explicitly start a complete new transfer.

Updater tests simulate USB transitions and failures and check the size, CRC, SHA-256 and complete packet stream of each bundled image. The 256 KiB supported size bound comes from the stock application's inferred active-region backup behavior. The maintainer's physical-keyboard report covers operation of the installed v0.8.1 image.

# AE64 Pro v0.19.3 Endgame

**Experimental local candidate.** Based on v0.19.2 and the XS117 0.1.3.0 application. Esc + Space setup now runs on the same firmware as Managed USB. There is no need to install v0.16.2 to complete these two checks.

[Candidate](AE64-Pro-v0.19.3.candidate) · [Build script](build19.py) · [Manifest](build-manifest.json) · [Patch ledger](PATCHES.md)

SHA-256 `b0a7cc9424bc32decc6b9ddd2a7feef42e012289f3b76f51ffefe82b9f81472d`

## Set up recovery

1. Export your profiles before flashing. In the local Web Driver, open **Firmware → Experimental builds → v0.19.3 Endgame · Esc + Space setup**. Review the image and warnings. Only start an update if you accept the risks of testing unverified firmware.
2. After the update select **Profile 1 → Diagnostics → Esc + Space recovery**. Check calibration first. Valid previously verified records are retained. If both starts are already verified, check your USB preference and active transport.
3. Observe both sensors released and fully pressed. Keep your existing thresholds if they work for both keys. Otherwise save appropriate thresholds with a gap of at least 1,024. Select **Managed USB** if desired. If the driver offers **Restart verification**, use it to re-arm the saved limits after calibration has changed.
4. Unplug and reconnect the keyboard with all keys released. Reconnect the Web Driver and select **Confirm normal boot**. Changing settings or calibration may cancel a pending confirmation.
5. Unplug again. Hold Esc and Space fully down before reconnecting USB. Release them after startup. Reconnect the driver and select **Confirm Esc + Space recovery boot**. This session stays on Factory USB.
6. Reconnect with both keys released. Verify **Active this session** and **Recovery verification**. A verified keyboard using the Factory USB preference stays on Factory USB. To test fallback later, reconnect with both keys held.

The checks use fresh startup sensor observations. The firmware cannot independently prove the USB cable was removed. Live readings and host requests cannot stand in for a startup observation. A stall before the application reaches key detection can still prevent recovery.

## Changes

[Version-specific build transformations](supervised/recovery_port.py) extend the dual-USB firmware without changing earlier build inputs. Profile 1 owns the existing device-bound ACR2 record, stored after verification of adjacent settings. No new storage region, bootloader patch or recovery command is required. GET status byte 1 bit 0 flags an invalidated record requiring a fresh setup. Operation 3 can re-arm it. Only matching, valid startup observations may be confirmed with operations 1 and 2. Neither confirmation changes the USB route mid-session.

A new pending observation requires an intact record, matching calibration, and the saved preference. Corrupt settings and changed calibration cancel stale observations. Temporary invalid live readings block confirmation until readings recover. Normal restart remains blocked during qualification. The v0.16.2 installation reset stays unavailable on Endgame.

The Web Driver recognizes the exact 0.19.3.0 marker on the 0.1.3.0 base. It keeps the existing experimental hash check, device ID checks, manual update flow and direct-upgrade rule for running custom firmware v0.16.2 or later. The physical key snapshot also displays the second threshold as RT first touch. Existing exports retain the legacy field name.

## Evidence and limits

| Metric | Result |
| --- | ---: |
| Application including header | 200,736 bytes, 356 above v0.19.2 |
| Calculated 4 KiB sectors | 50 |
| Static custom RAM | 5,584 / 6,144 bytes |
| Remaining static reservation | 560 bytes |
| Heap reservation | 10,240 bytes |
| Estimated stack, callback-expanded | 2,288 / 2,432 bytes |
| Idle / moving scanner instructions in the picker fixture | 12,741 / 4,551, unchanged |

[Image checks](image-verification.json) · [Stack analysis](stack-audit.json) · [Recovery evidence](recovery-verification.json) · [Firmware tests](test-results.json) · [Driver tests](web-verification.json)

The [setup regression](verify_setup.py) runs the compiled RV32 code with modeled hardware. It exercises 57 startup scenarios, including 25 requests from the real JavaScript recovery protocol via [the driver fixture](setup.cjs). It covers both preferences, incomplete and corrupt records, wrong profiles, repeated confirmations, held/released and mixed keys, interrupted programming and changed calibration. The boot samples and UID are test fixtures.

These are offline results. No physical v0.19.3 startup, update, flash footprint, DMA behavior, USB recovery or key delivery has been validated. The inherited intermittent input and synthetic partial-stroke risks remain open. This candidate is outside the release allowlist.

## Rebuild

Use Windows x64 with a short checkout path and Python 3.14.7, Node 26.7.0 and Zig 0.17.0 on PATH. The builder pins the Zig executable and the original factory image by SHA-256. From this directory run the following commands.

```powershell
python -m pip install -r requirements.txt
python -B build19.py
```

The build generates the ELF and map locally. For full offline verification, first build the v0.19.1 reference ELF and supply the matching private bootloader fixture for emergency replay. Then run `python -B verify_suite.py`. The source pins include line endings from the original Windows checkout. A different checkout can fail a source hash check. Compare the candidate SHA-256 before drawing conclusions.

The generated text and ZIP verification archives contain a board-specific bootloader record and stay local. The Web Driver and its browser tests do not need that record.

For the full website checks run `python -B verify_suite.py --web` in the complete repository with Playwright 1.66.0 and Edge. Run `python -B verify_bundle.py` to reconstruct and test the text and ZIP archives. Toolchains and unrelated website assets are external. The review lock binds this build to its exact inputs.

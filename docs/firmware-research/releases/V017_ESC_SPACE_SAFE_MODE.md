# AE64 Pro v0.17 Esc + Space Safe Mode

This report describes a retired build. [Current v0.17.4 Endgame release](V0174_ENDGAME.md)

Version `0.17.1.50` (r1) is a local test image for the keyboard that supplied the cold-boot captures. It retains native USB and the v0.17 travel arithmetic. The physical Esc + Space chord is independent of onboard profile, OS layout, and keymap.

## Measurements

The revised released and fully pressed captures each contained 66 fresh samples with successful acquisition and valid native calibration. The measured full-press ranges were separated from the revised released ranges and the earlier mid-travel capture.

| Key | Measured released | Earlier mid-travel | First fully pressed capture | Additional capture | r1 full-press band |
| --- | ---: | ---: | ---: | ---: | ---: |
| Esc | 51,892–52,069 | 34,506–34,666 | 25,347–25,494 | 25,118–25,248 | 24,764–25,848 |
| Space | 50,616–50,778 | 43,975–44,183 | 25,198–25,323 | 24,864–25,020 | 24,540–25,647 |

In `0.17.0.50`, Space's measured low of 24,864 missed the configured minimum of 24,874. r1 uses a band covering both full-press observations, padded by twice the largest within-boot spread for each sensor. Safe Mode requires the entire fresh range of each key to fit and both native calibrations to match. Out-of-band, stale and ambiguous data leave the keyboard in its normal USB configuration. Cold-boot repeatability and tolerance after calibration or switch changes remain to be verified on the keyboard.

## Test the chord

Select **Firmware → Development builds → v0.17 Esc + Space Safe Mode r1** at `http://127.0.0.1:4173/`. After the manual update, unplug USB, hold both keys fully down, then reconnect. Select **Connect keyboard** if the Web Driver is offline. Diagnostics displays **Safe USB Mode — Native transport active** when the chord triggers. This uses the keyboard-only native USB persona and keeps vendor tools available. Unplug and reconnect with the keys released to restore the regular USB persona.

## Rebuild and verify

```powershell
python firmware/custom/ae64-xinput/source/build.py --zig ZIG_EXE --stock firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin --out build-esc-space --endgame-features travel-math safe-mode --safe-mode-references firmware/custom/ae64-xinput/v0.17-endgame/esc-space-safe-mode/r1/esc-space-references.json --safe-mode-fixed-pair-only --safe-mode-reference-revision 1
```

The 163,096-byte r1 image has SHA-256 `8cf2a120308df3820d0583b44b6c47079986eeb925fcb757405bbc65b9cdaa41`. It leaves 504 B of the custom static RAM reservation available. The callback-expanded stack estimate is 2,176 B. The startup branch uses an estimated 208 B of custom stack, plus the identified 16 B factory caller.

The exact startup replay checked 48 combinations per image. The additional capture reproduced `indeterminate` on `0.17.0.50` and selected Safe Mode on r1. Tests exercised each key held alone, mid-travel, stale acquisition, changed calibration and pre-existing assignments. The modeled recovery acknowledged 2,913 updater chunks and covered seven interrupted transfer points. r1 enumeration and cold-boot detection still need hardware verification.

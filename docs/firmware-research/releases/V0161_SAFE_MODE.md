# AE64 Pro v0.16.1 Safe Mode

DeviceInfo `0.16.1.0` uses the v0.16 input pipeline and native USB. Its only new Endgame feature is the measured Esc + Space power-on recovery detector. Holding both keys fully down before connecting USB selects the keyboard-only native configuration for that boot. The Web Driver and updater stay available. The saved profiles and Xbox preference are preserved.

## Upgrade sequence

1. Open a localhost copy of the Web Driver. Select **v0.16.1 Safe Mode** and complete the manual update.
2. Disconnect the keyboard. Hold Esc and Space fully down, reconnect USB, and open **Diagnostics**. Confirm **Safe USB Mode — Native transport active**.
3. Keep that keyboard in Safe Mode and select **v0.17 Endgame Managed USB with Safe Mode**. The updater reads identity and the live Safe Mode result under its exclusive connection before entering Recovery. It verifies the serial again in Recovery before writing the new image.

If the chord cannot be confirmed, the v0.17 update is blocked. The distributed images use reference bands measured on the tested keyboard. These are checked against the current physical Hall readings and native calibration. Other keyboards may need their own device-specific captures and candidate images to pass. If v0.17 needs recovery, v0.16.1 remains available from the Recovery page without the v0.17 prerequisite. [Managed USB problem report](V017_EP2_COMPLETION_PROBLEM.txt)

## Reproduction

```powershell
python firmware/custom/ae64-xinput/source/build.py --zig ZIG_EXE --stock firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin --out build-v0161 --endgame-features safe-mode --safe-mode-references firmware/custom/ae64-xinput/v0.17-endgame/managed-safe-mode/esc-space-references-r2.json --safe-mode-fixed-pair-only
```

The 162,312-byte image has SHA-256 `a05853a616a525401bd2553b11b5c8d46a25bbbef80f3307f65184f344d6c9d5`. The build preserves the v0.16 ADC optimization and guarded native consumer. The static reservation uses 3,592 of 4,096 bytes. The linked startup replay passed 48 cases. The recovery replay accepted 2,899 data reports across 40 erased sectors and exercised interruption and fallback. The exact v0.16.1 image needs its own physical boot check. [Build and verification records](../../../firmware/custom/ae64-xinput/v0.16.1)

# AE64 Pro v0.16.1 Safe Mode

DeviceInfo `0.16.1.0` uses the v0.16 input pipeline and native USB. Its only new Endgame feature is the measured Esc + Space power-on recovery detector. Holding both keys fully down before connecting USB selects the keyboard-only native configuration for that boot. The Web Driver and updater stay available. The saved profiles and Xbox preference are preserved.

## Using v0.16.1

Select **v0.16.1 Safe Mode** on the local Web Driver to install the optional native USB build. Reconnect with Esc and Space fully held, then read the boot state in **Diagnostics**. The calibration bands were measured on one keyboard. v0.17.4 Endgame can be installed directly from the Firmware page. [Current installation and Safe Mode](V0174_ENDGAME.md)

## Reproduction

```powershell
python firmware/custom/ae64-xinput/source/build.py --zig ZIG_EXE --stock firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin --out build-v0161 --endgame-features safe-mode --safe-mode-references firmware/custom/ae64-xinput/v0.16.1/esc-space-references.json --safe-mode-fixed-pair-only
```

The 162,312-byte image has SHA-256 `a05853a616a525401bd2553b11b5c8d46a25bbbef80f3307f65184f344d6c9d5`. The build preserves the v0.16 ADC optimization and guarded native consumer. The static reservation uses 3,592 of 4,096 bytes. The linked startup replay passed 48 cases. The recovery replay accepted 2,899 data reports across 40 erased sectors and exercised interruption and fallback. The exact v0.16.1 image needs its own physical boot check. [Build and verification records](../../../firmware/custom/ae64-xinput/v0.16.1)

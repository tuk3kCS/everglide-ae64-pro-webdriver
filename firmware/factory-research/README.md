# AE64 Pro factory firmware analysis

The five Ghidra exports here cover the archived factory application images for board `0030000A`. The filenames track the embedded release versions. Each function begins with its address and its inferred label. Read the C as analysis pseudocode. The original types, source files, build flags, and some indirect call targets are unavailable.

| Factory version | C export | Decoded functions |
| --- | --- | ---: |
| v0.0.5.0 | [v0.0.5.0.c](v0.0.5.0.c) | 369, 1 unavailable |
| v0.0.6.0 | [v0.0.6.0.c](v0.0.6.0.c) | 370 |
| v0.0.7.0 | [v0.0.7.0.c](v0.0.7.0.c) | 374 |
| v0.0.8.0 | [v0.0.8.0.c](v0.0.8.0.c) | 379 |
| v0.1.0.0 | [v0.1.0.0.c](v0.1.0.0.c) | 380 |

The comparison covers each container’s SHA-256 and CRC-32, the shared HID report, the exception string, and corresponding profile, tuning, Shake Optimization, and telemetry handlers. The release notes additionally use the exact native report-builder and startup instruction evidence. Normalize address-only pseudocode differences when reviewing relocated routines. Review the corresponding assembly before interpreting a decompiler difference as a behavioral change. [Comparison data](comparison.json) · [Factory changelog used by the Web Driver](release-notes.json) · [Instruction evidence](../../docs/firmware-research/CHANGELOG_RECONSTRUCTED.md)

The v0.0.5.0 decompiler stopped on the routine at `0x80038d8e`. Other indirect or unrecognized routines may be absent from the exports. All archived inputs are application containers, so separate bootloader and mask ROM code fall outside this analysis.

## Reproduce

The REA adapters rejected these RV32 containers on Windows, including the RV32 ELF wrapper. The scripts use Ghidra's native RV32 analyzer directly. The wrapper validates the pinned input, maps the application at `0x80021000`, and mirrors the copied ILM window at address zero. It seeds the verified WebHID command entries before exporting functions.

```powershell
python firmware/factory-research/decompile.py --ghidra <path-to-analyzeHeadless.bat>
python firmware/factory-research/compare.py
```

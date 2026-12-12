# AE64 Pro v0.17 Endgame Managed USB with Safe Mode

This report describes a retired build. [Current v0.17.4 Endgame release](V0174_ENDGAME.md)

The local `0.17.2.56` candidate combines native travel arithmetic, input concurrency, managed USB DMA and the fixed Esc + Space recovery chord. A normal cold boot selects managed USB. A confirmed Esc + Space boot selects the guarded native transport and a keyboard-only USB configuration for that power cycle. The choice is fixed before application USB initializes. The native vendor and updater interfaces stay available, and the saved Xbox preference remains in storage.

## Physical qualification and the r2 ranges

On the native-only r1 image, the attached keyboard returned `safe: true` and `reason: esc-space` with 66 fresh pre-USB acquisition cycles. Esc read 24,820–24,979 and Space read 25,046–25,188.

On December 11, 2026, the attached keyboard reported the same successful chord on the combined `0.17.2.56` build. Both sensors were inside the r2 range over 66 fresh acquisition cycles with matching calibration. Esc read 24,833–24,966 and Space read 25,181–25,327. The Web Driver received the live startup report in Safe Mode, verifying the native vendor connection for that boot.

| Key | Native bottom | r1 deep range | r2 deep range | Released range |
| --- | ---: | ---: | ---: | ---: |
| Esc | 25,519 | 24,764–25,848 | 24,466–25,848 | 51,538–52,423 |
| Space | 26,449 | 24,540–25,647 | 24,398–25,647 | 50,292–51,102 |

Esc's low end now includes the confirmed r1 minimum with the original 354-count padding. Space's low end adds one measured within-boot span of 142 counts. Both sensors must independently match their deep ranges throughout the fresh sample window, with matching native calibration. Readings that fail to establish the gesture follow normal startup.

## Transport ownership

The factory initialization clears the selector and both transport states before ADC setup. The pending selector routes to native. Once acquisition completes, only selector value 2 enables the managed path. The board lifecycle clears or resets its own USB state while the selected transport persists. The Full Endgame build still uses the input-concurrency claim in each transport.

| Path | Safe USB | Managed USB |
| --- | --- | --- |
| Task and ADC report consumption | Guarded native consumer | Managed consumer |
| Boot, NKRO and auxiliary publication | Factory ring writer and original flag-clear tails | Managed queues and atomic flag claim |
| Four reconnect history writers | Factory ring writer | Return directly to the scheduler continuation |
| USB completion capture | Return the factory completion bitmap untouched to the native handler | Managed ownership accounting with native completion forwarding |
| Lifecycle, watchdog and reconciliation | Native callbacks, protocol state and report reconciliation | Managed queue sessions, watchdog and refresh |

The switch adds 10 RV32 instructions to ordinary bridge entries and 12 to managed auxiliary publication and native history calls. Each bridge restores its 16 B temporary frame before transfer. The candidate uses 3,788 B of the 4,096 B reservation, leaving 308 B. The callback-expanded linked stack estimate is 2,176 B. The early startup path has the same 208 B linked custom estimate as r1, plus the identified 16 B factory caller. These are static and replay measurements. Physical stack high-water, startup delay and latency remain to be measured.

## Build and test

```powershell
python firmware/custom/ae64-xinput/source/build.py --zig ZIG_EXE --stock firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin --out build-managed-safe --endgame-features travel-math input-concurrency native-usb safe-mode --safe-mode-references firmware/custom/ae64-xinput/v0.17-endgame/managed-safe-mode/esc-space-references-r2.json --safe-mode-fixed-pair-only --safe-mode-reference-revision 2
```

The 170,816 B candidate has SHA-256 `497948a57af8fc6a7b211eab19459f859b4abb858a133e314e1062ca81a675f1`. The captured factory recovery accepted 3,051 modeled writes and programmed 668 blocks across 42 calculated 4 KiB sectors. Seven interruption points exercised the application handoff and backup recovery. Independent physical recovery remains to be tested.

- The standard, ASan and UBSan runs passed, including 3,791 board integration checks in the dual build and 39 rejected image mutations. All 28 Web Driver suites passed.
- Linked replay passed 48 startup cases, 290 routing comparisons and 96 bridge register checks. Safe, pending and invalid selector states left managed DMA buffers and private transport state untouched. Forced preemption kept a single native consumer. Managed lifecycle, auxiliary delivery, ownership fences and early completion IRQs passed.
- Linked travel arithmetic passed 2,440,574 comparisons across the arithmetic fixtures and matched 788 scanner frames. The managed arrival model offered 30 reports on both the final and arithmetic control images. The slow-host workload increased queue rejections from 14 to 16 with arithmetic enabled, while the long-stall workload recorded 22 rejections and one flush in each image. Those are synthetic host schedules. Physical saturation and timing remain to be measured.

On a normal boot, **Diagnostics** displays **Normal startup — Managed USB active**. After unplugging and reconnecting while holding Esc + Space, **Safe USB Mode — Native transport active** identifies recovery. An offline Web Driver can reconnect with **Connect keyboard**. The same image is available in both local editions by exact hash and manual review.

## Normal boot on hardware

On December 11, 2026, the Web Driver connected to `0.17.2.56` and reported **Normal startup — Managed USB active**. Across two consecutive live snapshots, shared EP2 submission attempts rose from 214 to 299 and controller acceptances from 210 to 292. Successful completions stayed at zero. Stale completions rose from 214 to 299, and timeouts and recoveries rose from 213 to 298. This verifies that the managed path started and exposes a persistent completion failure on the tested boot. The cause and the effect on individual input reports still need to be established.

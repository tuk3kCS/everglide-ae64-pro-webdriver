# v0.20 timer audit

Applies to XS117 candidate `9e4467b12c23aef6c2898393dd9faa290685ff75f2a6cf937e10c4592ce100a6`. All offsets include the 4 KiB application header. This audit covers the linked application and the common code it builds. The separate recovery loader, proprietary ROM and browser timers are outside this change.

## Mod-Tap

The millisecond counter at 0x8de40 increments through zero after about 49.71 days. Starting at 0xfffffff8 with a 25 ms delay produces deadline 17. The old unsigned comparison treated 17 as already due. Starting at 0xffffffe7 produced a deadline of zero, which the native dispatcher interpreted as idle. The old image reproduced both failures.

The [timer hooks](input/input_asm.S) compare the modular difference with zero. A due time of zero is stored as 0x80000000 in private timer words that reserve zero for idle. When that value appears, doubling the difference modulo 2³² gives the same signed order around either possible epoch. This requires a sample within 2³⁰ ms of expiry, about 12.43 days. Other deadlines require a sample within 2³¹ ms. The programmed delays are at most 65,535 ms. Long suspends and stale records can violate those assumptions. Phase-based END timers can store zero directly.

The 25 replacement calls and two inline changes are enumerated in [PATCHES.md](PATCHES.md). Each replacement is checked against the pinned factory bytes and the linked destination. No new commands, persisted fields or USB descriptor changes are needed.

| Timing path | Sites | Result |
|---|---|---|
| Hold and early release | 5f76, 5f7e, 5fc6 | Hold at equality, Tap on earlier release. A release exactly at equality can finish Hold in one dispatch before the host sees it. Idle zero stays idle. |
| Tap pulse and sibling prepass | 5fd8, 5fe2, 7134, 7254, 72a4, 72aa | Both 10 ms pulses handle zero. The original jump from 5ffa still enters the reload at 5fde. The prepass still skips idle timers. |
| Toggle and END | 6030, 605a, 60e0, 6120 | Preserved the 65,535-tick threshold and both END stages. |
| Long-press special action | 4fb4, 4fca | Cancel on idle or release before checking expiry. Tests exercise the decision routine without executing the reset operation. |
| Macro channels and repeat | 6ad2, 6aec, 6bf6, 6c1e | Inclusive due times, including the exact zero crossing. |
| Deferred writes | da32/da48, da6e/da84, dad2/dae8, db0c/db22 | Advanced, RGB, macro and keymap remain strictly after 500 ticks. [Coalescing](board/runtime/profile_install.h) uses the same test. |
| Elapsed and busy wait | 15a84, 15a92, 15a9e | Removed an extra decrement on wrap. The wait loop uses the signed difference and still depends on a running clock. |
| USB and safe boot | [Scheduler](board/runtime/scheduler.h), [amber indicator](board/power_on_safe_mode.c) | Resample time under the interrupt lock after a possible bus event. Latch startup indication complete so it cannot recur every wrap. |

## Additional comparisons reviewed

The application was inspected with RV32IMC disassembly, source searches and linked emulation. The direct caller list below is for the native application area before the extension. Indirect calls, data-dependent behavior and actual interrupt timing cannot be exhaustively established by this inventory.

| Clock entry | Direct call or tail sites |
|---|---|
| Milliseconds 15a7a | 4f98, 5f4c, 600e, 60b4, 69f4, 6b2e, 6db4, 7d74, 8ca4, c8d6, cca2, cd4a, cd88, cdfc, d9f6, dd54, deac, df8a, dffe, e1a8, e1c6, e1e4, e2bc, e416, e474, e486, fb58, 1165e, 1745a |
| Elapsed 15a84 | fba8, 15a9a |
| Elapsed from now 15a92 | 8452, 8482, 84ae, 84de, 850e, c57c, ccc6, e00e, e218, e24a, e33c, e352, e37a, e3c6, 11636 |
| Wait 15a9e | c8a8, c8c8, ca84, 15a2a, 15a4c |

The USB transfer and flush timeouts, XInput retries, report age, keyboard reconciliation, profile-cycle leases, mouse motion, sensor startup and ADC provisional key lifetimes use bounded elapsed differences. USB wait assembly also has a finite polling limit. Scan instrumentation can skip one sample when its start stamp equals UINT32_MAX. The native calibration and report service paths that call the common elapsed helper receive its correction. Stored start timestamps that double as inactive flags still warrant testing at exactly zero.

### Open findings

- **Scanner** at 7db4, 7dd2 and 7f62 uses absolute thresholds and a startup interval. Per-key comparisons at 8348, 83fc, 8890 and 88be read fields that can hold deadlines, old timestamps or zero. A wrap could affect startup cadence or filtering. These comparisons remain unchanged pending a sensor trace that distinguishes each field lifetime.
- **Factory RGB** at cdb2, cdd0 and cdf4 uses unsigned scheduling. In an isolated replay a last frame at 0xfffffff0 scheduled 0xfffffffa. Resuming at 0x9 skipped transmission through 0x5d. A stale deadline can keep blocking frames until the counter catches up. The separate status indicators at 17570, 175ac, 175e2, 17612, 1764e, 1768c and 176ca also use absolute deadlines with zero sentinels. This build leaves visual scheduling unchanged.
- **Split strip** can stay dormant after a pause longer than half the clock range if milliseconds continue advancing. The main split lighting engine reanchors after missed slots. This is a separate issue from Mod-Tap.

## Evidence

The [offline suite](test-results.json) includes [translated key traces](input/verify_timers.py), [macros and waits](audit/verify_macro_timers.py), [deferred writes](audit/verify_coalescing.py) and [USB preemption and amber](audit/verify_custom_timers.py). The shared clock and device services are simulated. No physical rollover, USB delivery, flash write, or reset was performed.

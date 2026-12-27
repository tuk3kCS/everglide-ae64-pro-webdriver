# v0.20 timer audit

Applies to XS117 candidate `e9bc385d1447895d4f9c112924dc146c2b0f087a86e6d31c654011dbefb5fda9`. The same timing changes apply to the [non-SOCDv2 variant](non-socdv2-manifest.json). All offsets include the 4 KiB application header. This audit covers the linked application and the common code it builds. The separate recovery loader, proprietary ROM and browser timers are outside this change.

## Mod-Tap

The millisecond counter at 0x8de40 increments through zero after about 49.71 days. Starting at 0xfffffff8 with a 25 ms delay produces deadline 17. The old unsigned comparison treated 17 as already due. Starting at 0xffffffe7 produced a deadline of zero, which the native dispatcher interpreted as idle. The old image reproduced both failures.

The [timer hooks](input/input_asm.S) compare the modular difference with zero. A due time of zero is stored as 0x80000000 in private timer words that reserve zero for idle. When that value appears, doubling the difference modulo 2³² gives the same signed order around either possible epoch. This requires a sample within 2³⁰ ms of expiry, about 12.43 days. Other deadlines require a sample within 2³¹ ms. The programmed delays are at most 65,535 ms. Long suspends and stale records can violate those assumptions. Phase-based END timers can store zero directly.

The timer and scanner edits are enumerated in [PATCHES.md](PATCHES.md). Each replacement is checked against the pinned factory bytes and the linked destination. No new commands, persisted fields or USB descriptor changes are needed.

| Timing path | Sites | Result |
|---|---|---|
| Hold and early release | 5f76, 5f7e, 5f96, 5fa4, 5fc6, 72b6 | Hold at equality, Tap on earlier release. If release and the first Hold dispatch coincide, phase 3 retains Hold for a 10 ms pulse. Both normal and forced paths are tested. This preserves a report opportunity without guaranteeing USB delivery. Idle zero stays idle. |
| Tap pulse and sibling prepass | 5fd8, 5fe2, 7134, 7254, 72a4, 72aa | Both 10 ms pulses handle zero. The original jump from 5ffa still enters the reload at 5fde. The prepass still skips idle timers. |
| Toggle and END | 6030, 605a, 60e0, 6120 | Preserved the 65,535-tick threshold and both END stages. |
| Long-press special action | 4fb4, 4fca | Cancel on idle or release before checking expiry. Tests exercise the decision routine without executing the reset operation. |
| Macro channels and repeat | 6ad2, 6aec, 6bf6, 6c1e | Inclusive due times, including the exact zero crossing. |
| Deferred writes | da32/da48, da6e/da84, dad2/dae8, db0c/db22 | Advanced, RGB, macro and keymap remain strictly after 500 ticks. [Coalescing](board/runtime/profile_install.h) uses the same test. |
| Elapsed and busy wait | 15a84, 15a92, 15a9e | Removed an extra decrement on wrap. The wait uses elapsed milliseconds with a secondary nominal 24 MHz timer and a bounded poll count if both clocks stop. Five known callers request 4, 10 or 50 ms. The guard caps its backup budget at 51 ms and assumes readable timer registers. |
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

### Scanner and lighting

The [linked timer hooks](input/timers20.inc) use the maximum remaining interval for each comparison. The [clock checks](audit/verify_clock20.py) run the same boundaries on both variants.

| Path | Application offsets | Timing rule |
|---|---|---|
| Scanner cadence | 7db4, 7dd2, 7f62 | Keep the original strict expiry for the 5 and 1,000 ms periods. |
| Actuation and RT | 8348, 874c, 8810, 8890, 88be, 8962 | Distinguish a past timestamp from a future window of up to 40 ms. Actuation expires at equality. The RT phase survives equality. |
| Per-key override | 7fb6, 7fd0, 83fc, 8400 | Limit future time to 1,000 ms. Expire at equality. A historical timestamp left over after release could produce a phantom press at zero travel when the clock rolled over. The regression writes and reads a 10 µm configuration with OEM packets and compares 90 frames against the native reference. |
| Factory lighting | cdb2, cdd0, cdf4 | Treat a missed deadline as due even after wrap. Effects can wait up to 1,000 ms and frames up to 10 ms. |
| Split lightbar | [LED runtime](led/led_max.c) | Reanchor when the apparent remaining time exceeds the allowed interval. |

The five scanner deadline writers encode a genuine zero as 0x80000000. A zero-initialized field stays inactive. An untouched timestamp can alias after an entire counter cycle, or half a cycle for the marker. The replay covers active windows crossing the clock boundary. It does not establish correctness after every possible length of suspension. Separate status indicators at 17570, 175ac, 175e2, 17612, 1764e, 1768c and 176ca still use absolute deadlines with zero sentinels.

### Standalone lighting

The [lamp gate](board/runtime/standalone.h) uses unsigned elapsed milliseconds for its 1,500 ms startup grace period and 12 ms key qualification. A gap over 32 ms restarts qualification. It sets the factory wake bit once at entry and once per qualifying press. The native clock continues to own the sleep timer. [Clock tests](audit/verify_standalone.py) include disabled sleep, one minute across two wrap positions and the maximum 65,535 minutes on both variants.

## Evidence

The [offline suite](test-results.json) includes [translated key traces](input/verify_timers.py), [macros and waits](audit/verify_macro_timers.py), [deferred writes](audit/verify_coalescing.py) and [USB preemption and amber](audit/verify_custom_timers.py). The shared clock and device services are simulated. No physical rollover, USB delivery, flash write, or reset was performed.

# v0.19.2 SOCDV2 validation and peripheral workload

Development candidate SHA-256 `12f3b1451b128aa7a4503d63a03ff9c036c0948b7cd97175c874c9d06d1b3151`

Reference v0.19.1 SHA-256 `9161ed8bb70e162a0f3c3fad7bb84f3bf26c03a80e7772eb7d865411b30fb41d`

**Offline improvement.** Empty validation fell from 1,313 to 617 RV32 instructions per unsampled scanner invocation. One forced empty dispatch fell from 6,805 to 6,045. Dispatch is conditional. The scanner still inspects every runtime validity and advanced-type slot on an empty profile. No additional SOCD RAM, persistent cache or generation marker was introduced. No change to sensor acquisition or RT thresholds was needed. These results establish neither physical throughput nor the cause of intermittent failures of the I and O keys.

## Linked paths and writer inventory

Offsets include the header and are relative to `0x80020000` on XS117 0.1.3.0. See the [source](input.c), [interior hooks](input_asm.S) and [owner integration](input_runtime.inc).

* The scanner at +7D62 calls `input_rebuild` at +7D6A. In the v0.19.1 listing, the empty inner loop executed two loads, two branches, four cursor/index updates and a loop branch per slot. The new loop uses constant offsets for each of 21 columns in each row. Its empty path skips the owner lookup and validator for each clear runtime slot whose type differs from 10. The 31 aligned word stores and two byte stores still clear exactly 126 owner bytes. Straight-line stores remove the previous store loop overhead. Every early validation failure hands off to +641C in row order.
* The validator asserts BUSY at 0x8DD08 before touching owners. While BUSY, +63D2 returns 1 to the +7C70 helper even for an unowned slot. On success the builder clears BUSY and returns whether any group exists, 0x836CC is enabled and 0x836B5 is zero. On fallback the native builder takes over with BUSY set, clears it itself, and returns its own result. The stable builder timing counter excludes fallback to preserve the tail call and stack headroom. The enclosing scanner timing includes it.
* The native runtime table at 0x806F0 consists of 126 records of 20 bytes. A stable group needs valid type, coordinates, priority, action bounds, three present distinct members, no owner conflicts and exact agreement on the elected anchor's 13 bytes, including delay. A partner can be unconfigured or a valid later mirror of the same set. First valid row-major ownership, per-scan history, eligibility, simultaneous priority and press/release order remain with the existing implementation. The cached output ordinal at +19 and cached action at +4, +6 or +8 drive release through +5B52, even after a live edit.
* A profile-level zero-group cache or mask of occupied rows would require trustworthy invalidation on all writers below, including those before either payload copy hook. No complete guarantee exists for indirect initialization or restoration paths. The conservative implementation retains fresh reads and the full native fallback. A no-work result from configuration validation never suppresses pending member releases. The existing +6E04 layer and +6F28 event hooks still read live row validity. Group activation, physical down, Fn deferral, controller eligibility and rearm decisions remain dynamic.
* The additional +6E92 hook optimizes a separate pass between those hooks. +5666 marks affected members at 0x805F0 and sets the scan event. These marks may outlive the group. The new hook checks all 21 marks at column zero unless it sees a nonzero byte first. Any mark restores the original load for the current position. An empty row advances s6 to 20, s7 by 20, s8 by 1,440, s11 by 920 and a1 by 20 times a4 modulo 256. It returns a5 equal to zero to +6E96. The stock +6EEC tail performs the last increment. The enclosing +6D9C save covers ra. The hook writes no memory. The ordinary +7108 and +71C6 passes still run.

| Source of change | Linked writer or state | How the next pass handles it |
| --- | --- | --- |
| Startup, profile load, profile switch, reset and restore | +D9EA, +DB84 and +D90E reach the hooked +D2AC loader. +D2FE reads 5,796 bytes into 0x85A40. The defaults path at +D31A clears and rebuilds the settings. | Live type and runtime reads cover the whole matrix, including absent slots. A changed or stale anchor delegates to +641C. |
| WebHID create, edit, strategy, partner, action, delay, delete, conflicting advanced actions and profile imports using these commands | The accepted 06 02 writer stores the type at +F816. It clears three trailing bytes for type 10 and uses the 13-byte +F834 or 16-byte +F8CE copy hook. Both reach +F844 and the native builder. | Each command is visible separately. The type changes before either copy. A copy-only invalidation scheme would be late. Delegated two-key lifetimes retain their existing cleanup. |
| Native rebuild and arbitration | +641C resets owners at 0x80670. +658E releases the old winner. +65AA clears obsolete entries and +65D8 sets validity on new ones. +65A6, +65FA and +6E30 call +5666. +6EE8 consumes pending marks. | The scanner revalidates the native table. Neither group validity nor physical release alone authorizes skipping a dirty row. |
| Keyboard reset, profile cleanup and initialization | +6374 clears software ownership and enters +6320 through +6378, resetting group output, activation and history. The profile transition includes +DB62. | No retained row mask needs clearing. Live runtime checks and native layer transitions apply. |
| Calibration, presence and record initialization | Physical record at 0x836D0 plus 72 times the slot, bit zero. +D504 loads calibration separately. | Present bits of all candidate members are checked on each validation. A missing member forces native handling. No calibration or selector generation is assumed. |
| Fn, layer enable, profile cycle, suppression, XInput and rearm | +6E0A defers held transitions. +6F8E checks current eligibility. +70B6 and +5B52 retain physical ownership. | These remain runtime decisions. No controller, suppression, layer or output condition is memoized. |

The observed foreground loop calls the scan/dispatch scheduler at +10608, then +E4A0 at +1060C. +E4AC calls the vendor queue worker at +10558. +10572 enters +104BE after dequeue. Thus ordinary accepted 06 02 settings writes run outside that scanner call. Separate commands can leave partial mirrors, which must remain valid independently. The deferred profile worker follows at +10610. BUSY protects the owner lookup during reconstruction. It is not a transaction lock for arbitrary RAM writers. A hypothetical asynchronous write after a slot was read can still be seen on the next validation. No new interrupt masking or multi-command atomicity is claimed.

## Linked measurements and regression checks

Run `python -B verify_input.py`, `python -B verify_socd.py` and `python -B ../verify_peripherals.py` here with the repository's pinned dependencies and both linked image/ELF pairs. [Differential results](socd-verification.json) include the candidate and reference ELF hashes. The fixture uses synthetic RAM, group setup through the settings dispatcher and modeled flash reads. Instruction counts cover each function entry through its return, including nested calls. Timing registers are modeled. No instruction-to-time conversion is justified.

| Case | Builder v0.19.1 | Builder v0.19.2 | Dispatcher v0.19.1 | Dispatcher v0.19.2 |
| --- | ---: | ---: | ---: | ---: |
| Empty | 1,313 | 617 | 6,805 | 6,045 |
| One mirror set | 1,645 | 946 | 7,419 | 6,659 |
| Four sets | 2,626 | 1,918 | 8,252 | 7,492 |
| 21 sets | 8,185 | 7,426 | 14,346 | 13,586 |
| 21 sets, all pressed | 8,185 | 7,426 | 22,895 | 22,135 |
| 21 sets, Fn transition | 8,185 | 7,426 | 77,812 | 78,017 |
| One set, invalid strategy | 4,563 | 4,366 | 9,658 | 9,091 |
| One set, edit while held | 5,001 | 4,804 | 10,422 | 9,855 |

The table uses adjacent physical keys in groups of three with strategies rotating 0 through 3. Each case forces a call to `board_key_process_hook`, which includes ordinary processing. Stable empty dispatch may be gated off during normal use. In the dense Fn transition the extra dirty checks cost 205 instructions in dispatch. The two calls together saved 554. Sampled empty calls took 652 and 6,076 instructions respectively. The measured builder stack depths for empty, one stable group, invalid strategy and held edit were 48, 80, 208 and 256 bytes on both versions. Dispatch peaked at 320 bytes in these tests. These depths exclude outer callers, interrupts and untested paths.

[The differential replay](verify_socd.py) compared ledger entries, physical records, groups, owners, pending releases, settings, layer flags, suppression, rearm and held actions. It passed 2,240 press/release and tie transitions, 1,152 seeded frames, 532 edit and profile cases, 277 invalid or stale settings cases and 126 pending-member dispatches. It compared continuation registers at the first dirty slot or empty-row exit in 132 cases. Forty synthetic fault injections compared memory access order, BUSY publication, current and next dispatch and final release after changes to type, action, strategy, validity, ADC data or layer gates. Six writer boundaries covered interrupted 13- and 16-byte edits. No persistent generation exists to invalidate. [The existing input suite](input-verification.json) separately checks scanner parity, Fn, XInput, rearming and collision handling.

## Peripheral work

[Peripheral fixture](../verify_peripherals.py) and [measurements](../peripherals-verification.json) compare both linked images. RGB runs include 1,000 task polls at 100 microsecond spacing over 100 ms after a 100 ms warm-up. The fixture asserts the sampling flag every 32 polls. Firmware derives this flag from scanner invocations, so the measured phase need not occur on hardware. Split encoding is timed per encoded half. Timestamps, pins and payloads matched. The native off case continues to send black frames.

| RGB workload | v0.19.1 instructions | v0.19.2 instructions | Main / strip submissions |
| --- | ---: | ---: | ---: |
| Native off | 343,245 | 347,423 | 10 / 10 |
| Native static on | 419,802 | 423,980 | 10 / 10 |
| Split 60 Hz per side | 209,652 | 210,084 | 12 / 6 |
| Split 75 Hz per side | 214,923 | 215,463 | 15 / 7 |
| Split 90 Hz per side | 219,564 | 220,212 | 18 / 6 |
| Split 120 Hz per side | 229,224 | 230,088 | 24 / 6 |

| USB scheduler call | Factory v0.19.1 → v0.19.2 | Managed v0.19.1 → v0.19.2 |
| --- | ---: | ---: |
| Initial XInput | 880 → 883 | 993 → 996 |
| Same tick | 260 → 263 | 375 → 378 |
| XInput in flight | 266 → 269 | 381 → 384 |
| Dirty keyboard ledger | 663 → 702 | 381 → 384 |
| Changed XInput after completion | 873 → 876 | 988 → 991 |

Both modes use a simulated normal boot with configured vendor and XInput endpoints. Managed USB retains the dirty ledger pending initial keyboard synchronization because this fixture supplies no keyboard endpoint completion. Factory USB composes immediately. Model service entry PCs count once. The fixture checks PRIME writes, XInput payloads and keyboard state. Physical DMA, bus success, RGB interrupt load, scan jitter, host receipt and power remain unqualified. Avoid adding an entire RGB window to an individual scanner call.

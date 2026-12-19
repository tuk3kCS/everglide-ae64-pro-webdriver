# Scan and input workload on XS117

Candidate SHA-256 `12f3b1451b128aa7a4503d63a03ff9c036c0948b7cd97175c874c9d06d1b3151`

## What changed

The reported rate changed from roughly 13,000 to 9,000 calls per second. If both were steady, that corresponds to 76.92 and 111.11 µs per invocation, a 34.19 µs difference. The counter includes partial passes. The recordings lack common settings, full traversals, ADC and timing traces. No attribution of a specific number of microseconds is established.

The [offline comparison](performance-verification.json) executes the factory applications, the available v0.17.5.2 Endgame release, the pinned v0.19.1 reference and this candidate. It uses 64 enabled keys on a 6 × 21 matrix, identical synthetic calibration values, 15 warm-up calls then 25 observed calls. Physical I at slot 50 steps from 26,000 to 23,000 and back. The 7 ms synthetic step exercises branch behavior. It is unrelated to the instruction clock or a real scan interval.

| Normal actuation, RGB and controller service excluded | Complete idle scanner | First moving call, scanner | First moving call, dispatcher | Total over 25 calls |
|---|---:|---:|---:|---:|
| Factory 0.1.0.0 | 12,116 | 5,654 | 5,766 | 298,107 |
| v0.17.5.2 | 11,557 | 4,749 | 5,558 | 275,603 |
| Factory 0.1.3.0 | 14,996 | 8,245 | 9,375 | 383,222 |
| v0.19.1 | 13,373 | 6,242 | 7,987 | 329,683 |
| v0.19.2 | 12,677 | 5,546 | 7,219 | 309,211 |

All five complete 21 passes and take four early exits at slot 50, with four dispatches. The count starts at the native scanner and covers linked replacements reached by it. The dispatcher runs separately when the native flags require it. These rows exclude the caller's policy and XInput wrapper. See the wrapper comparison below.

* **Confirmed recurring work.** Factory 013 spends 2,880 additional instructions per empty idle pass compared with 010. It calls the three-key configuration validator at +7D6A on every invocation. The pinned v0.19.1 replacement alone spent 1,313 instructions validating an empty matrix. At 9,000 such invocations per second this is 11,817,000 instructions. In the final ordinary unsampled path this is 617, saving 696 per call. At the same hypothetical invocation rate this difference represents 6,264,000 instructions before sampling costs.
* **Confirmed conditional work.** Normal ordinary events raise the dispatch flag. A valid active triple can force full traversal and recurring dispatch even when the ordinary key is idle. In the fixture, one group increases v0.19.1 from 21 to 25 completions and from 4 to 25 dispatches. One cannot apply the 760-instruction forced-dispatch saving to every idle call when no group is active.
* **Remaining gap.** The v0.19.1 to v0.17.5.2 idle difference is 1,816 instructions in this fixture. Empty validation accounts for a large fraction. The optimized idle difference remains 1,120. The 25-call ordinary reduction is 20,472 instructions (6.2%). Among the mutually exclusive PC ranges in the replay, the reduction is 16,152 in extension code plus 4,320 in the native layer and group region. The remaining native ranges execute identical counts in both builds for this waveform. The PC ranges group addresses only. Called math and owner helpers reside in other ranges.
* **What the model cannot isolate.** Interrupt cadence, flash wait states, actual sensor noise, USB service frequency, RGB deadlines and RTOS preemption can all change elapsed time. Prior rates cannot distinguish these. The data establishes a CPU workload reduction, with physical rate and latency still unknown.

## Work by activity

| Activity | 010 and v0.17 | 013 and v0.19.2 |
|---|---|---|
| Native scan | Normal entry +6ECE, slot test +6FD0, full-pass marker +7CC6 | Entry +7D62, validator +7D6A, running s10 cursor at +7E56, full traversal +8B08. Early exit +8AC6 bypasses that counter. |
| Sensor and actuation | Selector lookup and calibrated travel on enabled slots. Compare legacy RT separately. | Same 64 physical selectors with relocated runtime records. Mode 1 continuous and mode 2 interval have separate history decisions. Arithmetic runs when the scanner reaches the conversion path. No reduced sample precision. |
| Input actions | Legacy processing +65B2. No triple validator in the measured 010 path. | Conditional +8CD4 dispatch, group and Fn work before individual events, then held-action and suppression decisions for affected owners. Pair and triple strategies remain distinct. |
| ADC | Independent IRQ with raw filtering and exceptional callbacks. | Separate IRQ34, early dispatch and publication. Stage totals include callback cost. IRQs can overlap foreground scans. |
| XInput and USB | Endgame controller and transport extensions are custom features. | Policy at the scan boundary, physical mapping evaluation only when active and bound. Dirty or reconciliation work can compose and schedule reports independently. Native wait guards are on specific controller paths. |
| RGB | Uses the original generation's lighting schedule and Endgame overlays. | Native task with Fn overlays or the split scheduler, subject to profile changes, slot deadlines, DMA idle checks and blanking. Native poll work can run even with LEDs dark. |
| Reload and recovery | Boot and profile operations are separate from the steady idle measurement. | Profile reads, writes, owner teardown, recovery proof and controller reset paths are conditional. Validation uses current memory even after writes outside a known configuration hook. |

### Mode and peripheral matrix

Each number below totals the scanner and conditional dispatcher over the same 25 calls. Mode 1 on legacy firmware costs 278,284 for v0.17.5.2 and 300,788 for factory 010. Its semantics predate the 013 mode split.

| Workload | Factory 013 | v0.19.1 | v0.19.2 |
|---|---:|---:|---:|
| Continuous RT | 385,667 | 332,128 | 311,656 |
| Interval RT | 385,216 | 331,677 | 311,205 |
| Continuous with one mirrored group | 641,113 | 527,112 | 490,437 |
| Continuous with four groups | 779,863 | 572,487 | 535,587 |
| Hook including policy, XInput off | — | 334,341 | 315,301 |
| Hook with I as XInput source | — | 352,945 | 334,110 |
| Hook with XInput and four groups | — | 594,279 | 559,215 |

The last three rows were run with both Factory and Managed selection. The scan slice gives the same totals in both. The USB scheduler is outside this slice. The [peripheral replay](peripherals-verification.json) times actual task bodies separately. See the [RGB, USB and dense SOCD tables](input/README.md). Their clocks and call counts differ. A synchronized physical combined workload with RGB, XInput, USB and SOCD remains outstanding.

### Cost of diagnostics and correctness

Running the full hooks with no groups and XInput off saves 19,040 instructions across 25 calls. This includes entry interval tracking. Sampled validator cost rises from 617 to 652. Live ADC processing adds 7 instructions in the unsampled no-event case and 135 when servicing the tested early I press. The latter includes the ownership fix. ADC timing adds 29 instructions on a sample. These paths are separable in the [ordinary tests](ordinary-verification.json). The early-event changes do not run in the fixed ADC publication scanner workload.

The [signal replay](signal-verification.json) covers both 65,536-value ADC ramps with modeled CSRs and exceptional callback boundary. The filter and compare path still reads the two raw samples at different times. In direct positive-domain arithmetic tests the mean factory-to-Endgame instruction costs for division, square root, subtraction and multiplication are 99.71→47, 312.62→47.05, 91.18→33.3 and 107.17→35. These are retained earlier optimizations. The 013 clamp reloads the ceiling from sp+12 and uses s6. Independent integer, rounding and boundary checks supplement the scanner comparison.

## Reading hardware evidence

Use **Diagnostics** on the candidate. Command 0x38 reports cumulative invocations, traversals, ADC publications, helper calls and overlaps. The Web Driver calculates rates from differences between snapshots. USB polling and physical acquisition are separate and unavailable from these counters. The Web Driver shows standard deviation of recent window means, which smooths short jitter. Page 0 of 0x41 gives actual invocation interval extrema, including pauses. Summary command 0x3A returns the first three measured stages.

| 0x41 page | Measurement boundary |
|---|---|
| 0 | Consecutive scan-hook entries, including work between calls |
| 1 | Native scan including validator and sensor processing |
| 2 | Owned composition path |
| 3 | Native scheduling call inside the schedule hook, with the active backend |
| 4 | Whole native key processor including triple, ordinary and related nested work |
| 5 | Successful fast validation including configured groups. Native fallback timing remains in page 1. |
| 6 | Keyboard policy update |
| 7 | Native lighting task calls, including polls |
| 8 | Split main encoding |
| 9 | Physical XInput evaluation when active |
| 10 | ADC helper including exceptional callbacks and IIR, excluding outer IRQ entry and return |

Page 0 measures each interval. Pages 2 and 8 measure each instrumented call. Page 10 samples every 32nd invocation. The other pages use the scan's one-in-32 sampling flag. Calls outside the scan follow the most recent flag and can be biased by periodic activity. Pages contain count, last, minimum, maximum, 64-bit sum and back-to-back timer read cost. The timer at 0xE6000000 is nominally 24 MHz. Short modular tick deltas tolerate a wrap. Individual gaps above roughly 179 s, 32-bit sample count wrap (about 5.5 days at 9,000 observations/s), a gated timer or deep sleep invalidate long-window interpretation. Use short, steady windows following startup. Sampling includes interrupts and probe overhead. The bracket cost excludes counter bookkeeping.

Individual RT, travel, ordinary dispatch, group arbitration and internal USB service lack isolated hardware time brackets. Their native continuations are register-sensitive and some execute up to 64 times per call. Use the linked PC counts for these subpaths. Adding the parent and child intervals would double-count work. No wall time, percentiles, acquisition bandwidth or physical clock speed have been inferred from instruction counts.

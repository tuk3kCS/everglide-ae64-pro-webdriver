# v0.15 native keyboard traversal

The isolated keyboard optimization saves 1,008 executed instructions in the modeled idle native key pass, from 5,336 to 4,328 (18.9%). It removes 126 inactive context calls and 252 redundant record-address multiplications in that fixture. The factory processor still visits all 126 positions in their original order. The same processor handles nonphysical positions when their native pending flags require work. [Native replay tool](../tools/bench_native_key_rv32.py)

## Factory control flow

The pinned AE64 Pro factory image has SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. The keyboard processor begins at `0x800265B2`. Payload offsets subtract `0x80021000` from the corresponding virtual address. Its ordinary and timed work uses a six-row by 21-column native grid with basic record base `0x82BB8`, stride `0x48` and row stride `0x5E8`. Advanced settings use base `0x84F28` and distinct settings and record cursors. [Existing factory ownership trace](V0147_NATIVE_OWNERSHIP.md)

| Native range | Ownership and lifetime |
| --- | --- |
| `0x80026602–0x8002665C` | The preliminary loop finds pending work. `a3` starts at the row base in `a6`, advances by `0x48` at `0x80026646` and can identify the same slot as the old row/column multiplication. `a6` advances by `0x5E8` at `0x80026654`. A record flag `0x80` can transfer control to the timed pass before all 126 positions have been visited. |
| `0x800266A2–0x800268CE` | The ordinary loop places the current record in `s0`, initialized from the row base `s6`. Native tests flags mask `0x82` at `0x800266BC–0x800266C0`. The inactive branch joins `0x80026888`, where `s0` advances by `0x48`. The next row uses the `0x5E8` advance of `s6`. Both `0x80` and `0x02` can enter action processing. |
| `0x8002670C–0x800267B8` | The timed pass obtains the advanced type from `0x11(s9)`. Type 3 checks the lifecycle byte at `0x3C(s11)` and pending deadline at `0x38(s11)`. Factory unsigned deadline comparisons and scheduling survive tick wrap exactly as before. Here `s11` is the timed record and `s0` is a row offset. |

The first loop's halfword and the ordinary loop's word flag load use directly equivalent incremented addresses. Both have the same access width as the factory load. The ordinary patch preserves the native row-offset load into `a3`, copies `s9` to `s2`, then advances `s9` once. Native active processing needs those values. The stock `0x82` mask, type-3 test and branch conditions remain inline. The active ordinary hook uses `s0` to set physical ownership and reproduces the displaced `mul a5,s2,a4`. The active timed hook uses `s11` and reproduces the displaced `lbu a0,0x3c(s11)`. No context is sourced from a previous record. The native wrapper clears its context on entry and exit, every active branch reinstalls it, and separate advanced/SOCD partner scopes remain unchanged.

## Exact native patches

| Payload offset | Factory bytes | Replacement and continuation |
| --- | --- | --- |
| `0x560C` | `3307e5037297269703570700` | `03d706001377070805cb21a0`. Reads the halfword via `a3`, masks bit `0x80`, then branches to `0x80026644` or `0x8002661E`. |
| `0x56AC` | `b387ec0282566689850c` | `82566689850c1c4021a0`. Preserves the native row offset and index updates, loads the word via `s0`, then jumps to the unchanged mask at `0x800266BC`. |
| `0x56C4` | `b307e902` | `jal ra,board_key_context_active_trampoline`. Replays the displaced multiplication and returns at `0x800266C8`. |
| `0x5744` | `03c5cd03` | `jal ra,board_timed_context_active_trampoline`. Replays the displaced lifecycle read and returns at `0x80026748`. |

The bytes of the old context entry sites at `0x56BC` and `0x573A` are restored to their factory inline instructions. The even-offset direct-target search found only `0x564E → 0x560C` inside the first patch span. It found no direct references into `0x56AC–0x56BB`, either new call word, or the skipped old instructions at `0x5618–0x561D`. The factory application contains no absolute pointers into these regions. The earlier action dispatch and independent native advanced hooks keep their established exact continuations. [Pinned native trampoline audit](V0147_TRAMPOLINES.md)

Both active wrappers retain the full 64-byte caller-save frame. The native processor stores its parent return address at SP + `0x7C`, outside both wrapper frames. The relocated JAL sites set RA to their own continuation. The inactive branches leave RA intact. No following native instruction consumes one of these local link values before the next call writes RA or the final native restore reloads the parent address. The action trampoline still uses the v0.14.7 48-byte frame and five proven-dead registers. [Assembly source](../../../firmware/custom/ae64-xinput/source/board/trampolines.S) · [Boundary interpreter](../../../firmware/custom/ae64-xinput/source/check_input_trampolines.py)

## Offline verification and results

The verifier replays all 224 archived v0.14.7 linked trampoline cases and executes 288 cases in the v0.15 candidate. The 64 additional cases vary flags, type and lifecycle byte across relocated calls and inline bypasses. It consumes the exact candidate native instructions and linked assembler, clobbers every caller-saved register inside the helper model, verifies physical context arguments, and guards the complete 128-byte native parent frame. An additional 504 comparisons execute the factory and candidate pointer blocks at the same native joins. They cover all 126 records, both flag outcomes and both loops, checking registers and memory.

The Unicorn replay runs linked native processor code for 116 passes with gamepad mode off in both USB personas. It tests idle, W and Shift, A/D, 24-key rollover, W/Fn1/F1 in both release orders, transparent Fn fallback, SOCD strategies 0–3, a pending nonphysical slot with bit 1 alone, and native hold-macro dispatch. The timed fixture gives a logically released type-3 key an exact, future, zero or maximum deadline, covers tick wrap and already-active lifecycle, and verifies a timed key's distinct physical owner. The isolated comparison checks all modeled RAM below the stack, including custom state. The combined comparison checks native RAM and expected usage ledger. Both compare ordered context C arguments and native loop visits.

| Modeled linked fixture | v0.14.7 instructions | v0.15 instructions | Ordinary calls before → after | Timed calls before → after |
| --- | ---: | ---: | ---: | ---: |
| Idle | 5,336 | 4,328 | 126 → 0 | 0 → 0 |
| W + Shift press | 7,518 | 6,128 | 126 → 2 | 126 → 0 |
| W + Shift release | 6,273 | 5,271 | 126 → 2 | 0 → 0 |
| 24-key rollover press | 19,100 | 17,760 | 126 → 24 | 126 → 0 |
| Transparent Fn1/F1 dispatch | 6,962 | 5,636 | 126 → 1 | 126 → 0 |
| Pending nonphysical slot press | 5,655 | 4,649 | 126 → 1 | 0 → 0 |
| Native hold macro activation | 7,091 | 5,768 | 126 → 1 | 126 → 0 |
| Due type-3 timer and W press | 7,815 | 6,427 | 126 → 2 | 126 → 1 |

Idle savings comprise 378 instructions from the preliminary pointer patch, 252 from the ordinary pointer patch and 378 from the inline inactive context test. In the W + Shift press, removed address multiplications fall from 171 to zero at the two replaced sites. The unchanged active helper paths have the same stack reads and writes. Idle reads and writes stay at 931/574 in modeled RAM and 672/571 in stack RAM. W + Shift remains at 945 stack reads and 706 stack writes. The maximum modeled stack excursion is 720 bytes in the seeded type-3 timer case before and after. W + Shift has zero IRQ-masked instructions in both builds. The longest observed masked streak across the corpus is 108 instructions in both builds. The isolated keyboard candidate is 156,512 bytes, down from 156,528, with the same custom static RAM.

The physical lookup still uses the existing exact range, alignment and normalized owner checks. Context arguments do not cross iterations or timed/SOCD boundaries. The evidence does not justify a 64-position traversal, active-timer list or global identity cache. Further row-index work remains on the cold native active paths. Profile and calibration activation remain governed by the original factory code. Concurrent device interrupts, USB delivery, macro playback IO and elapsed time require hardware measurement.

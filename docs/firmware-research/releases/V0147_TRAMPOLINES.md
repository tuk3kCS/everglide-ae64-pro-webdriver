# v0.14.7 native key trampoline audit

The isolated comparison uses the rebuilt v0.14.6 candidate with SHA-256 `e863b6df190063dff631f8f302eb7398dd86df19ec16b871adb913fe4fa96897` and the same source with the trampoline changes. Both use Zig 0.17.0 and the pinned factory v0.1.0.0 SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. All costs below are executed linked instructions in offline models. Interrupt timing, cycle counts and device input latency remain unmeasured. [Assembly source](../../../firmware/custom/ae64-xinput/source/board/trampolines.S) · [Linked verifier](../../../firmware/custom/ae64-xinput/source/check_input_trampolines.py)

## Continuations and register ownership

Factory payload offsets below use a base of `0x80021000` after the container's 4 KiB header. The native key processor enters at `0x800265B2` via its alternate-link millicode at `0x80024BDE`. That millicode subtracts 64 bytes and stores the caller's RA at frame offset `0x3C`. The native body subtracts another 64 bytes at `0x800265C2`, so the older caller's RA sits at native SP + `0x7C` at the injection sites. Each injection uses its own RA for the current site address plus four. The factory epilogue restores the older RA at `0x80024C38`. No trampoline writes the older frame.

| Offset and stock bytes | Displaced result or control flow | Continuation and live values |
| --- | --- | --- |
| `0x56BC` `93f72708` | `andi a5,a5,0x82` | Native `0x800266C0` tests that result. On the nonzero path `s0` is the physical record and the C context helper receives it. The original full save retains the native loop and all other inputs. |
| `0x573A` `03c51c01` | `lbu a0,0x11(s9)` | Native `0x8002673E` tests the returned type. Only type 3 calls the helper. `s9` is the settings cursor and `s11` is the timed record. This is separate from the ordinary record in `s0`. |
| `0x57F4` `83d90700` | `lhu s3,0(a5)` | Native `0x800267F8` resumes with helper-selected `s3`. The helper receives the current physical record in `s0` and the displaced load in `a1`. `a3` retains the transparent-layer cursor and `a4` the layer at entry. |
| `0x56E2` `631b070e` | Branch to generic dispatch if `a4` is nonzero | Native `0x800267D8` receives the original layer and native loop context on Fn or a cached lock. The Main-layer no-lock continuation is `0x800266E6`. Both helper paths preserve every caller register. |
| `0x59BA` `930a8004` | `addi s5,zero,0x48` for unhandled releases | The original native owner word remains at native SP + `0x10`. The helper receives it and the record in `s0`. The handled path resumes stock post-release cleanup at `0x800269E4`. The unhandled path reproduces the `s5` write and returns at `0x800269BE`. |
| `0x5AA2` `efe07fe9` | Existing custom Fn-release cleanup replaces the three stock cleanup calls | All caller registers are preserved. The established native join remains `0x80026AB0`. The helper receives no arguments. |

The action trampoline saves 11 caller registers in a 48-byte, 16-byte-aligned frame. The five omitted registers are `a0`, `a2`, `a5`, `t0` and `t1`. The first continuation instruction writes `a5`; later control flow reloads or assigns it before each use. The proof traces the other four values through branches, loops and native calls until a definition kills the incoming value. It follows native jump tables at `0x800266FC`, `0x80024E8C`, `0x80025C82`, and the fixed command callback table at `0x800253CE`. Every direct ordinary call contributes both its target and its fallthrough, with incoming values conservatively retained through the fallthrough. The bounded exceptions are pinned alternate-link save millicode and the existing zero-argument Fn cleanup join. The verifier checked 1,631 native control-flow states without an unresolved edge or a read of an omitted value. The stock function exits through its shared register-restore routine with no caller-visible return value. The custom wrapper also declares the native processor as void.

The proof includes the stock action-specific dispatch paths and compiler millicode. Existing extension calls use their explicit ABI arguments. The linked boundary interpreter clobbers every caller-saved register at each C helper call, preserving only the separately modeled return destination, and checks every live output. It checks the proven-clobberable outputs against that same ABI clobber model. It retains the original 192 boundary variants and adds 32 action cases. Tests check the entry and exit SP, stack padding and guard bytes, arguments, spill slots, reload slots, exact continuation, and displaced result. The trampoline calls support the same hardware ABI, and the existing stock ADC wrapper at payload `0x2C6–0x362` saves and restores the omitted registers around its handler. Physical interrupt and context-switch testing remains open.

The five other wrappers retain their full save sets. All six wrappers now use one linked `jal ra` to the C helper in place of the two-instruction PC-relative call expansion. The appended application's existing bank bounds put all targets within JAL reach, and the linker checks the relocation. None of these paths skips action processing based on controller or Fn mode.

## Linked assembly measurements

These counts exclude the C helper body. Stack words are the wrapper's own stores and restores, excluding the release wrapper's existing read of the native owner argument. The action wrapper's linked text shrank from 86 to 62 bytes and the isolated image shrank by 48 bytes, including alignment. Static RAM remained 3,472 bytes.

| Wrapper path | v0.14.6 instructions | Isolated v0.14.7 instructions | Word stores + reloads |
| --- | ---: | ---: | ---: |
| Context no helper / helper | 3 / 40 | 3 / 39 | 0 / 16 + 16 |
| Timed context no helper / helper | 5 / 42 | 5 / 41 | 0 / 16 + 16 |
| Action | 40 | 29 | 16 + 16 → 11 + 11 |
| Generic layer dispatch no helper / helper | 2 / 39 | 2 / 38 | 0 / 16 + 16 |
| Handled / unhandled logical release | 40 / 41 | 39 / 40 | 16 + 16 |
| Fn release cleanup | 37 | 36 | 16 + 16 |

## Native processor replay

The replay boots each linked image in a synthetic model, runs the real factory key processor and linked extensions, and seeds logical events directly in native record RAM. Hall acquisition, USB I/O and real-time IRQs remain outside the model. The comparison covered 88 processor passes across both USB personas with gamepad mode off, including A/D overlap, hold and release under SOCD strategies 0–3. The isolated result matched all 96 KiB of modeled RAM below the stack after every pass, identical trampoline entry counts, and the expected native usage ledger in both releases. W remained in the ledger until its logical release in both Fn/W release orders, including transparent F1 resolution. No host report-transfer claim follows from the ledger observation. [Reproducible Unicorn benchmark](../tools/bench_native_key_rv32.py)

| Native processor fixture | Baseline instructions | Isolated instructions | Action wrapper entries per pass |
| --- | ---: | ---: | ---: |
| Idle | 5,342 | 5,342 | 0 |
| W + Shift press | 7,670 | 7,644 | 2 |
| W + Shift release | 6,397 | 6,369 | 2 |
| Alternating A to D | 7,870 | 7,843 | 2 |
| 24 keys pressed | 21,127 | 20,815 | 24 |
| 24 keys released | 21,247 | 20,911 | 24 |
| F1 resolves through transparent Fn1 | 7,132 | 7,109 | 2 |
| A held at D press, Last Override | 7,868 | 7,853 | 1 |
| A held at D press, native strategies 1 / 2 / 3 | 8,000 / 7,711 / 7,854 | 7,996 / 7,707 / 7,850 | 0 |

The idle model executes 126 context wrappers and no action wrappers. The inactive context wrapper still takes three instructions. A seeded press can run 126 timed context wrappers as well, while the number of action wrappers follows the processed events and transparent fallback. These are invocation counts inside explicit offline test passes. Measuring frequencies in ordinary use, USB report delivery, Rapid Trigger timing, and effects of real IRQ preemption requires the keyboard.

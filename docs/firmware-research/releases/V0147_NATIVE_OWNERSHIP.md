# v0.14.7 native keyboard ownership audit

The trace uses the factory AE64 Pro v0.1.0.0 image, SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. Addresses are factory virtual addresses unless identified as payload offsets. Subtract `0x80021000` for the payload offset. The comparison uses v0.14.6 commit `d4667bbdde40241e9cdee3f6d4262f67e77db986`. It covers pinned instruction traces and controlled RV32 execution. [Factory firmware](../../../firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin) · [v0.14.6 baseline](V0146_EXECUTION.md)

## Fn release and pending records

The stock Fn release sequence at `0x80026AA2–0x80026AAC` calls the full keyboard ledger reset at `0x80025938`, report-state reset at `0x80025584`, and all-record timer clear at `0x80026104`. The latter routine starts at `0x82BB8` and uses 72-byte slots, 21 columns and six rows. It unconditionally clears the word at each slot's `+0x34` and bit 1 of its first halfword. Its other direct call sites include the deferred profile operation at `0x8002C642` and native calls at `0x8002C8F8`, `0x8002C9D0` and `0x8002CA80`. The custom Fn-release handler keeps tracked ordinary and SOCD records and working-ledger owners, clears unrelated special-action timers and retains the native non-keyboard release fields. Genuine reset still has its original full-ledger path. [Factory side-effects audit](V0143_NATIVE_AUDIT.md)

| Factory trace | Relevant state |
| --- | --- |
| `0x80038970–0x80038977` | Action table entry `0xF200 → 0x8002501E`. The compressed call at `0x80025022` reaches the long-hold handler at `0x80024FCC`. |
| `0x80024FD2–0x80025018` | Reads the native millisecond tick and its record's event byte. An event of 1 writes the current tick plus 3,000 at `0x80024FEE` and sets processing bit 1 at `0x80025000`. The expiry path clears the deadline and the flag. The elapsed action can reload factory settings through `0x80025028 → 0x8002C376`. |
| `0x80026602–0x8002665C`, `0x800266A8–0x800268CE` | The main key processor traverses the full 6-by-21 grid. One pass selects by flags and event. Another begins processing each slot when the `0x82` mask is nonzero. Neither selection consults the physical layout descriptor at payload offset `0x1A734`. |
| `0x8002673A–0x8002678E` | The separate type-3 timed-action pass consults deadline `+0x38` and lifecycle byte `+0x3C`, can issue a press at `0x8002675C`, and writes the record's event-work flag plus the shared scan-event bit. These fields have distinct lifetimes from the `+0x34` long-hold timer. |
| `0x80026D7A–0x80026E64` | A separate native advanced entry searches for an enabled record matching a selector, writes event 1 or 11, and calls `0x80026B28`. Its search and event injection use the matrix and record state. |
| `0x8002D79E`, `0x8002D7B4`, `0x8002D8A2`, `0x8002D8AC` | Accepted advanced-setting writes are bounded by row and column and can address layout holes. The write changes type and settings, rather than setting the runtime record's enable or pending flags. |

The 64-position layout does not prove the other 62 records can never contain pending values. Native code decides work from runtime flags in the full grid, and the exact native cleanup clears every slot without testing current enablement. A sparse cleanup would need evidence for all initializers, flag and deadline writers, and recovery/profile/reset paths, including states where enablement changes while work remains pending. A dirty mask would also require keeping both injected and factory paths coherent. Retaining the cold 126-record cleanup gives a deterministic reset of unrelated pending work. DKS and Rappy Snappy state at `+0x38` and `+0x3C`, emitted macro usages, and macro timelines have distinct lifetimes. See the preceding audit for the separate macro reset at `0x800261E4`. [Fn and macro audit](V0143_NATIVE_AUDIT.md#fn-release-effects-and-native-all-release)

In Unicorn 2.1.4, the original routine at `0x80026104` executes 1,305 instructions and writes one word and one halfword to each of the 126 records. The fixture set bit 1 and a different nonzero deadline on every slot, including holes, and checked all 9,072 grid bytes after return. The linked v0.14.6 custom cleanup on the no-held-owner fixture executes 2,078 instructions, 90 with machine interrupt enable clear. It performs the same 252 grid stores and has the same final grid bytes. The keyboard-only and Xbox-present personas gave the same fixture result with gamepad mode off. The custom count includes ledger and report-field cleanup. Scheduled native USB transfers and interrupt delivery are outside this model.

## Physical identity and nested contexts

| Native location | Scope to preserve |
| --- | --- |
| `0x800266BC`, `0x800267F4` | The context hook receives the ordinary loop's current record in `s0`. The action hook sees the same record while the current layer or a transparent fallback chooses its packed action. An action decision belongs to this record's current iteration. |
| `0x80026728–0x8002673A`, `0x800267A0` | Timed work separately initializes and advances its record pointer in `s11`, with the advanced-settings pointer in `s9`. Here `s0` holds a row offset. The ordinary context cannot stand in for this identity. |
| `0x800269B4–0x800269BA` | The ordinary release hook sees native logical event 11. The custom release uses the press-time action only after checking that the record address corresponds to the captured physical key. |
| `0x80026B16`, `0x80025F1E` | Native delegated SOCD can synchronously release the configured partner. Temporary owner scope follows the selected partner and restores the caller's context afterwards. Ordinary rolling context alone would attribute that release to the wrong member. |
| `0x80026E54 → 0x80026B28` | The separate advanced action path has its own record address and can run outside the ordinary key loop. Context is scoped to its native call before restoring the previous value. |

Native owner tokens are `(row + 1) × (column + 1)` and can collide. The record pointer and the pinned row-major owner table preserve exact identity. A context kept across native iterations risks attributing a different physical key to an existing owner. An address-checked local reuse would still need one forward lookup and a safe miss path. The existing check on ordinary release also rejects context-free or mismatched callers.

A bounded Capstone decoder executed the linked v0.14.6 `board_key_context` against the owner table independently extracted from the pinned factory image. It checked 9,078 addresses, comprising all 9,072 byte addresses in the record grid and six out-of-range addresses. All 64 physical keys, including Enter, Space, Fn and wide modifiers, mapped to their exact owners. All misaligned addresses and holes returned the invalid sentinel.

| Input address | Count | Executed instructions per call |
| --- | ---: | ---: |
| Exact physical record start | 64 | 23 |
| Exact empty slot start | 62 | 23 |
| Unaligned address within the grid | 7,938 | 12 |
| Eight-byte-aligned address other than a slot start | 1,008 | 18 |
| Out-of-range address | 6 | 10 |

The fast path uses the existing unsigned exact-range check, the modular inverse of nine and one table load. Data lookup delay and physical timing remain unmeasured. [Factory-pinned lookup and proof](V0146_KEYBOARD.md#exact-physical-ownership-lookup)

## SOCD settings writers and lifetimes

The accepted factory `06 02` writer at `0x8002D790` uses the active table at `0x84F28` with 966-byte rows and 46-byte entries. The table entry at `0x8003A6BC` points to the handler. `0x8002D8A2` stores the accepted type byte, then `0x8002D8AC` copies the 16-byte payload at `+0x1E`. This changes partner coordinates, packed actions and strategy in place, including when the type is cleared. The native copy calls do not reset live keyboard owners. The input pass and vendor service run sequentially from `0x8002E8AC` and `0x8002E8B0`. The deferred reload path calls `0x8002BE5E` at `0x8002C65A` and can replace the full settings table without taking the Fn-active reset branch at `0x8002C638`. The long-hold reload at `0x80025028` can also reach the full loader through `0x8002C3E0`. Whole-profile reload handling and the in-place vendor edit hook therefore remain separate. [Advanced setting and profile trace](V0143_NATIVE_AUDIT.md#live-advanced-settings)

For an accepted in-place edit, a delegated owner can be affected when it is the target or when its press-time partner is the target. Scanning only the set bits of the delegated-owner mask preserves both cases and the order of owner cancellation. Identical `06 02` payloads for a continuing SOCD type leave valid lifetimes intact. The native strategy handler rereads mutable live settings, so each delegated lifetime still needs the existing edit cancellation, physical release and rearm protections. Custom Last Override captures actions and partner IDs for its active lifetimes. A newly configured pair must validate its reciprocal member against live settings at the next edge. Reusing a cached partner from a prior lifetime can miss a live edit. [Native strategy and partner context trace](V0143_NATIVE_AUDIT.md#socd-dispatch-and-ownership)

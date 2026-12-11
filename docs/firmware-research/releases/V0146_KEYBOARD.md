# v0.14.6 keyboard hot-path evidence

The reference image is the archived v0.14.5-Tung-beo candidate. The physical layout comes from the pinned factory v0.1.0.0 image with SHA-256 **3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d**. All observations in this report are static RV32 instruction inspection or host simulation. Physical key timing, CPU cycles and interrupt-disabled duration remain unmeasured. [Factory layout and scanner evidence](V0145_NATIVE_SCAN.md)

## Exact physical ownership lookup

The layout table at factory payload offset `0x1A734` covers six rows of 21 positions. The board records start at `0x82BB8` and use 72-byte slots. The 1,512-byte row stride equals 21 slots. Performance records start at `0x865CC` and use 10-byte slots. Valid positions preserve ascending, row-major physical IDs from the old mapping. A zero in the new 126-byte reverse table denotes a hole. Nonzero entries are the exact physical owner values 1 through 64. Two 128-byte forward tables provide the record and performance offsets for a physical ID. All tables reside in flash.

The address decoder checks the complete native slot range and 8-byte alignment, then uses the modular inverse of nine to recover the slot. For `a = (address − base) / 8`, the decoder forms `slot = (a × 0x38E38E39) mod 2^32`. The identity `9 × 0x38E38E39 ≡ 1 mod 2^32` means a returned slot below 126 proves that the address was exactly divisible by 72. The maximum accepted result multiplied by nine is 1,125, so no wrap can obscure a misaligned record. Wired SOCD partner coordinates and advanced settings retain row/column bounds and index the same owner table directly. The image verifier derives the expected tuples independently from the factory layout and compares each linked table. [Pinned lookup source](../../../firmware/custom/ae64-xinput/source/board/stock_physical_records.h)

## Linked instruction and synthetic work comparison

A bounded decoder followed the v0.14.5 linked `record_key` instruction path and counted the nine-instruction `board_key_context` wrapper. The test then followed the optimized v0.14.6 `-Os` RV32 `board_key_context` body, including its final store. It compared results against the pinned record positions for all 9,072 address bytes in the record span and four out-of-range values. All 9,076 addresses produced the expected owner or invalid result in both builds.

| Linked path | v0.14.5 | v0.14.6 `-Os` audit build |
| --- | ---: | ---: |
| Valid record minimum | 70 instructions | 23 instructions |
| Valid record mean across 64 keys | 119.34 instructions | 23 instructions |
| Valid record maximum | 167 instructions | 23 instructions |
| W, physical key 16 | 94 instructions | 23 instructions |
| A, physical key 29 | 91 instructions | 23 instructions |
| Fn, physical key 60 | 123 instructions | 23 instructions |
| `board_key_context` linked frame | 16 B | 0 B |

The previous compiler already implemented its constant divisions with multiply/shift sequences. The optimized path uses one RV32 multiply and one flash owner load, without a row or column search. Its wrapper becomes a leaf with no saved registers or stack adjustments. These are executed instruction counts from decoded control flow. Memory wait states and actual elapsed cycles lie outside the count.

| Source path | Previous logical work | Optimized logical work |
| --- | --- | --- |
| Reconcile held Fn owners | Checks all 64 array entries while tracking is active | Visits the active owner bits, including one visit for a single held Fn |
| Key-up rearm and suppression-policy removal | Checks 64 position bits whenever the corresponding mask is nonempty | Visits the set bits in ascending physical-key order |
| Suppressed custom SOCD or cancellation of native SOCD owners | Checks 64 slots when there is at least one affected key | Visits the affected owner bits in ascending order |
| Fn release cleanup | Traverses all 126 slots with row/column progression and sparse-row tracking | Traverses all 126 slots with an owner-table read and a 72-byte address increment |

The Fn origin array remains authoritative for the pressed layer. A 64-bit owner mask tracks the occupied entries in the same native input task. Both are cleared on Fn0. The existing pending flag still allows one cleanup pass after Fn0 or the last Fn release, even with an empty owner mask. The eight-byte mask fits the baseline state padding in the linked audit build. It leaves that build at 3,472 of 4,096 reserved bytes. Set-bit loops preserve ascending ownership order and retain the logical latch checks for release and rearm.

Functions already inside IRQ exclusion use their protected policy snapshot and set the reconciliation budget directly under the same lock. The Fn action path uses its first policy snapshot instead of reading it a second time after suppression has already been checked. The release path keeps stock report ownership, held-key ordering and separate report flags. The code leaves keyboard ring data and DMA buffers with their native owners. [Board logic](../../../firmware/custom/ae64-xinput/source/board/board_port.c)

## Regression evidence

The host native-input suite exercises independently derived record addresses, all byte offsets, context-free owners, aliases, Fn0 with simultaneous Fn2/Fn3 ownership, all three momentary layers, and 6,000 spam cycles. The hold/release and Fn continuity suites retain checks for logical Rapid Trigger releases, live SOCD edits, handoffs, every strategy, modifier ownership and USB lifecycle transitions. The targeted runs passed in both WASI UBSan and native Windows ASan.

| Suite | Assertions |
| --- | ---: |
| Native input | 468,896 |
| Fn and SOCD continuity | 415,284 |
| Keyboard release and transfer fences | 180,995 |

Physical comparison should capture boot and NKRO report edges during normal typing, Fn plus movement, Rapid Trigger and SOCD, alongside a trustworthy hardware timing source. This evidence establishes address mapping and behavior in the tested models. [Native input regression](../../../firmware/custom/ae64-xinput/source/board/test_native_input.c)

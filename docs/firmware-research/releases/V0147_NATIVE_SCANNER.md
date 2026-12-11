# v0.14.7 native Hall scanner

The primary factory scanner still visits the six-by-21 matrix in the original order. v0.14.7 reuses the record pointer that the same factory loop already maintains for each candidate. This saves 566 executed RV32 instructions on a complete scan with 64 enabled records and 62 disabled slots. The replacement uses 12 bytes at one exact factory offset and allocates zero RAM. The differential executes the real factory instructions with synthetic sensor inputs. [Reproduction harness](../tools/bench_native_scanner_rv32.py)

## Factory code map

The factory container SHA-256 is `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. The offsets below are relative to its application payload. Add `0x1000` for file offsets or `0x80021000` for the linked firmware addresses. The reproduced v0.14.6 candidate contains the original scanner bytes. [Factory image](../../../firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin) · [Baseline launch and ADC producer trace](V0145_NATIVE_SCAN.md)

| Factory payload location | Observed behavior |
| --- | --- |
| `0x6E00–0x6E20` | The main input task tests bit 0 of `0x8D2C4`. Offset `0x6E08` calls the primary scanner at `0x80026ECE`. The caller reads native flags at `0x8D2D0`, tests mask `0x101`, clears bit 0 and invokes the key processor at `0x800265B2` when needed. `0x6E58` can compose changed keyboard reports. |
| `0x6E68 → 0x5CA2` | The alternate scanner at `0x80026CA2` traverses the same dimensions, checks record enablement, reads the selector-derived sample and stores it at record `+0x0A`. It can set bit 1 at `0x8D2D0` when the sample is below its reference. This path executes a different threshold and flag sequence. |
| `0x5ECE–0x5F80` | Saves native registers, allocates the 64-byte local part of its frame, and initializes the maximum accumulator. The two guards call `0x5B9C`, which returns zero in the pinned image. The hardware-millisecond accessor at `0x12B92` reads `0x8D2F4`. The scanner updates calibration windows and expiry flags. It may consume reset flag `0x400` and call `0x5E74` to reduce enabled records' reference at `+0x20` by 1,600 with a saturating floor. |
| `0x5F82–0x5FE2` | Initializes row pointers for processed records `0x82BB8`, advanced settings `0x84F28`, performance records `0x865CC` and scan selectors `0x8003B638`. The scanner checks bit 0 of a 32-bit processed-record word. Disabled slots branch to `0x6C86`. |
| `0x5FE6–0x6028` | Reads the per-slot maximum at performance `+2` and an immutable 16-bit selector. Selector bank nibble `0xF` branches to the same continuation. Other selectors read a 16-bit sample at `0x8199C + 2 × (((bank × 8) + mux) × 4 + channel)` and store it at record `+0x0A`. |
| `0x602C–0x62B8` | Updates the record's filter accumulators, reference and calibration history. The branch at `0x6038` tests flag `0x800`. The branch at `0x6258` tests flag `0x04`. The path at `0x628A–0x62AA` can set record flag `0x08`, store calibration floor at performance `+6`, and mark its validity at performance `+8`. |
| `0x62BC–0x6470` | Chooses calibrated or fallback scale from the live performance and reference state. The calibrated path calls native IEEE-754 software helpers, uses a bounded unsigned division at `0x634A`, and caps the derived travel to the per-slot maximum. `0x63EE` publishes travel at record `+0x1A` and `0x63F6` can update the local aggregate. A separate calibration-state jump table at `0x17C68` drives threshold transitions and reference changes. |
| `0x6470–0x6BB4` | Reads live actuation mode and thresholds from the advanced-key record. Native paths update the logical byte at record `+8`, expiration fields, and per-key Rapid Trigger and calibration history. The mode gates at `0x647E` and `0x67A4`, flag checks at `0x67A0–0x67C8`, and extrema stores at `0x6AC4–0x6ADC` and `0x6B66–0x6B94` distinguish the logical branches. The event jump table at `0x17C90` resolves the candidate event from these flags. |
| `0x6BB6–0x6C0A` | A change from the existing event byte sets scan bit 0 at `0x8D2D0` and keyboard-ready bit `0x200` at `0x8D2C8`. The call at `0x6BF4` targets the factory `ret` at `0x5B9A`. The path stores the event at record `+9`, sets record bit `0x80`, and returns immediately. Later slots can retain older state. |
| `0x6C86–0x6CD2` | Increments slot, selector, and record addresses by their original strides. The processed record is 72 bytes, the performance record 10, and the advanced record 46. After 21 columns the slot pointers advance by their row strides. After six complete rows the normal tail stores the aggregate at `0x82BA2`. An event exit bypasses that store. |

The complete-scan aggregate has no acquisition generation. The ADC producer processes two banks into the array used here, and the keyboard scanner can consume different sample ages within the same invocation. [Factory ADC publication and timing boundary](V0145_NATIVE_SCAN.md)

## Patch and native liveness

The replaced factory bytes at payload `0x5FD0–0x5FDB` are `130780043387e40292473e97`. The replacement is `03a70d00058be308074a31a0`.

```asm
0x80026FD0  lw      a4, 0(s11)
0x80026FD4  c.andi  a4, 1
0x80026FD6  beqz    a4, 0x80027C86
0x80026FDA  c.j     0x80026FE6
```

The native outer loop initializes `[sp+0x14]` with `0x82BB8` and reloads it into `s11` at `0x5FCA`. `0x6C90` adds `0x48` once per slot, including disabled and invalid-selector slots. `0x6CA2` adds `0x5E8 = 21 × 0x48` to the next row's saved base. At dispatch, `s11 = 0x82BB8 + row × 0x5E8 + col × 0x48`. This is the exact address produced by the displaced multiply/add sequence. Both versions issue one aligned 32-bit read in that ordinary RAM record. The removed `0x5FD8` data access reads a local row-offset stack word. No store is removed. The next enabled and disabled instructions both overwrite the now-unused `a5`, respectively at `0x5FE6` and `0x6C86`. `a4` still carries the masked bit, both jumps preserve the original link register, and `s11` is untouched.

An even-offset decode over the pinned payload found exactly one direct transfer into the dispatch span, `0x6C9A → 0x5FD0`, besides the ordinary fall-through at `0x5FCE`. The 41 entries in the two internal jump tables and a search for absolute pointers across the factory payload contain zero destinations in the displaced or bypassed instruction span. Bytes `0x5FDC–0x5FE5` stay in the image. The replacement transfers around them. Relative branch encodings were independently checked with Capstone 5.0.7. The aligned load and transfer instructions are part of the factory RV32IMAC ISA.

## Sparse traversal and setting ownership

The 126 halfwords at factory `0x1A638` supply the selectors. Their 62 invalid entries are all `0xFFFF`. The remaining 64 are unique and match the occupied positions independently extracted from the layout at `0x1A734`. The primary scanner first checks a runtime enable bit and then the immutable selector. The alternate scanner and some startup and calibration routines have their own enable and selector paths. The patch preserves every original primary check, native instruction body and complete or partial return path. The original alternate scanner remains the factory fallback selected from `0x6E68`. The candidate builder also supports a separate stock-scanner control build.

| Origin | Relevant observed writer or reader |
| --- | --- |
| `0x6CD4–0x6DB0` setup | Reads selector halfwords, skips `0xFFFF`, ORs enable bit 0 at `0x6D30–0x6D34`, can set another record flag from the layout, and initializes the cached per-key scale word at record `+4`. |
| `0x016E` ADC publication and `0x5BA0` initial filter | The producer updates sample RAM from acquisition banks. The initial filter reads runtime enablement and the selector, then populates record filter accumulators and reference fields. Both paths have their own execution boundaries. |
| `0x5CA2` alternate scan and `0x5D7A` selected calibration helper | Read existing enable and selector fields. The alternate scanner uses its own threshold check. The selected helper can update record event state for a matching selector. |
| `0x5ECE` primary scan and `0x55B2` native key processor | Update runtime record flags, latches and events by their existing read/modify/write operations. Timer and pending-event fields may change between passes. |
| `0xB0AE` profile performance load, `0xCBD0–0xCD80` live performance edits, `0xBBD0–0xBC30` calibration mode | Restore or mutate tuning values, Rapid Trigger mode, history, baseline or conversion state. Example writes include a preserved-bit clear at `0xCBA8`, recalculated record `+4` at `0xCD5E`, and reference and flag stores at `0xBC2C–0xBC30`. |
| `0xC31A–0xC378` diagnostic record reads | Expose internal filtered and calibrated fields through a separate path. |

The factory table addresses are flash literals and no in-band RAM selector writer was found along these paths. The bounded writer audit does not establish all indirect helpers, ROM and lifecycle effects that could make omitted slots significant. Sparse traversal and new calibration-parameter caches remain unimplemented. Address reuse gives a reduction without an active-record plan, per-scan sweep, new flash descriptors or invalidation state. The factory already initializes selected scale values from installed tuning and recomputes them on active calibration paths. Caching more of the software math would need an independent invalidation and IEEE-754 rounding audit.

## Linked execution cost and equivalence

The harness runs stock and replacement machine code from the same linked addresses in Unicorn 2.1.4 with the same synthetic filtered sensor, calibration, tick and tuning history. It verifies both release images' scanner regions, then isolates the scanner patch from unrelated hooks for execution comparison. It checks every visited slot in order, ordered data access addresses and widths, store values, the first event position, all architectural integer registers and MSTATUS on return, and the complete 106,496-byte modeled RAM range, including stack. The only excluded memory operation is the displaced ordinary stack read, whose original address and size are separately checked. The factory key processor and report composer also execute on event frames, with boot and NKRO output and ledgers compared in the same RAM model. The native SOCD handler ran 26 times per strategy fixture. The archive contains the measured call distributions. [Runnable benchmark](../tools/bench_native_scanner_rv32.py)

| Fixture | Scanner invocations | Median instructions, stock → v0.14.7 | p95, stock → v0.14.7 | Complete / partial primary calls |
| --- | ---: | ---: | ---: | ---: |
| Idle | 6 | 12,244 → 11,678 | 12,244 → 11,678 | 6 / 0 |
| Enabled hole and disabled physical position | 4 | 12,099 → 11,533 | 12,099 → 11,533 | 4 / 0 |
| Alternate scanner | 4 | 2,776 → 2,776 | 2,776 → 2,776 | — |
| W and Shift, boot and NKRO separately | 39 each | 8,957 → 8,574 | 14,032 → 13,466 | 18 / 21 each |
| Rapid Trigger A/D | 52 | 7,154 → 6,851 | 14,029 → 13,463 | 24 / 28 |
| Alternating A/D, with each native SOCD strategy replayed separately | 16 each | 6,465.5 → 6,170.5 | 12,187 → 11,621 | 1 / 15 each |
| Last physical position | 13 | 12,789 → 12,253 | 14,229 → 13,663 | 9 / 4 |
| Calibration | 13 | 12,998 → 12,432 | 18,344 → 17,778 | 9 / 4 |
| Dense rollover | 26 | 4,942 → 4,738 | 38,543 → 37,977 | 12 / 14 |
| Random histories and tuning edits | 192 | 2,550 → 2,431 | 7,660 → 7,523 | 0 / 192 |

Across 468 matched scanner invocations, the replacement saves five instructions per visited disabled slot and four per visited enabled slot, including enabled slots carrying the invalid selector. Complete scans in the normal 64-enabled layout therefore save 566. The median idle enable-dispatch work drops from 1,008 to 442 instructions, reducing total scanner instructions by 4.62%. The remainder is still native per-key filter, calibration, latch and event work. The dense case can spend much more time in the native body and its software math. Its maximum was 45,970 → 45,404 instructions with the same number of visited positions and native math calls. In the W and Shift workload, the median instruction count of native callees outside the scanner body was 1,067 in both images.

The fixture model observed zero IRQ-masked instructions in either scanner. Maximum depth for the primary scanner and its included callees was 160 stack bytes, versus 128 in idle and 64 through the alternate scanner. Stack depth matched for every paired call. The counts establish instruction-level equivalence across these fixtures. Real time, flash wait states, interrupt scheduling, USB report delivery, concurrent LED or DMA contention, and actual scanner coverage require physical measurements. Both web polling and the hardware-millisecond source retain their prior clock and interval.

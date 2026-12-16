# XS117 v0.18 input and interoperability

The application is built on the XS117 AE64 Pro v0.1.3.0 RV32 image. The XS147 SU66 Max v0.1.5.0 Thumb image provides an independent algorithm and data-layout reference. Both have 46-byte key settings, 72-byte runtime records, modes 0/1/2 and three-member history. See the [input research](../../../docs/firmware-research/input-next/README.md) for the comparison. All addresses below use the XS117 image, with file offsets including its 4 KiB header and runtime base 0x80020000.

## Manufacturer protocol

* Via the stock dispatcher at +104BE, `01 01` now returns 1.3.1.0 at response bytes 2–5. The unmodified factory build replies 1.3.0.0. The change is specific to the protocol reply at +E4C8 for vendor SOCDV2 discovery. Product identity and installed build version are separate. This test does not establish support for unrelated capabilities gated by protocol version.
* `04 02 row col mode` writes a key. Mode 0 is fixed, 1 continuous RT, 2 interval RT. Seven little-endian 16-bit values starting at byte 5 carry fixed AP, the second fixed field, RT AP, press, release, top and bottom in micrometres. The native `04 01` repeats the first fixed value in both fixed fields. Keep the other fields during edits. Accepting 1 µm increments does not establish 1 µm physical sensor accuracy.
* `06 02 row col 0A` configures one SOCDV2 record. Bytes 5–8 are two partner coordinates, 9–14 are three actions in local order, 15–16 the little-endian delay and 17 the local strategy. The stock driver encoder in `keyboard/js/esm-mdYkopS2.js` writes **all three records**. A, B, C are labels for the user's order.

| Global selection | A record | B record | C record |
| --- | --- | --- | --- |
| 0, latest | ABC 0 | BAC 0 | CAB 0 |
| 1, prefer A | ABC 1 | BAC 2 | CAB 2 |
| 2, prefer B | ABC 2 | BAC 1 | CBA 2 |
| 3, single eligible only | ABC 3 | BAC 3 | CAB 3 |

The first valid row-major anchor owns history. Its position can differ from the first selected key. Priority records remap strategies and actions together. A simultaneous tie under latest uses the elected anchor's order. Partial writes and deletes can leave an earlier or later record active. Read all members with `06 01` and clear all three with `06 02 row col 00` when removing a group. The vendor delay is preserved. Its on-device timing is unmeasured.

Each successful input edit sets bit 2 of 0x8DE20. The deferred worker at +D9F2 schedules a deadline 500 ticks ahead, then calls +D3E8 once the current tick strictly exceeds it. In the simulated trace, no write occurred at +500 and the write occurred at +501. The worker erased 8 KiB at 0x800B2000 + slot × 0x4000, programmed 5,796 bytes from 0x85A40 at offset 8, then the 8-byte header (0x20250508, 0x20260625). Reload at +D2AC recovered all three records and independent RT settings across four slots. Avoid immediate power removal after editing. `02 02 02` and `02 02 05` each return FF on this build.

## Fast paths

* `input_patch.py` checks each original word and directs +7D6A to `input_rebuild`. This replaces redundant per-scan reconstruction with validation of the existing native cache. It resets exactly 126 occupancy bytes, verifies type, presence, pairwise distinctness, disjoint ownership and every byte of the elected record. Mirrored members must pass native bounds and describe the same set. A changed winner, invalid group, overlap or stale entry delegates to the original +641C routine. That path preserves the manufacturer's edit, release and history semantics. Ordinary USB settings writes still use the original builder.
* The +6E04 and +6F28 assembly hooks short-circuit rows with no valid SOCD anchors. Occupied rows take the native dispatch loop. Event ordering, suppression, history, actions and Fn policy stay native.
* At +7E56 the scanner uses its existing s10 cursor to test physical presence. It advances by 72 bytes in the native per-slot tail. Seven instructions become three on all 126 positions, saving 504 instructions per complete scan. The original ADC filtering, mode checks, dynamic thresholds, press/release guard logic and RT re-arming remain in place.
* No extra static input RAM. GCC reports 32 bytes for `input_rebuild`, 48 for `unchanged`, zero for `partner` and the two row hooks. The cache hit path adds up to 80 bytes within these functions. This is a compiler estimate and excludes native frames and interrupt nesting.

## Reproduction and limits

Run `python -B input_verify.py` in this directory with Python 3 and Unicorn 2.1.4 after building. The script checks both firmware hashes, payload CRC, original instruction words, resolved hook targets and final linked bytes. It captures replies at +101E8 after native command dispatch. It executes the save/reload worker with the flash primitives modeled in RAM. No physical USB, flash or keyboard operations occur. Results bind to the exact SHA-256 in [input-verification.json](input-verification.json).

| Fixed synthetic case | Factory RV32 instructions | v0.18 RV32 instructions |
| --- | ---: | ---: |
| Empty SOCD builder | 2,439 | 1,521 |
| One manufacturer triple builder | 4,081 | 1,837 |
| One manufacturer triple dispatcher | 8,647 | 7,755 |
| Mode 1 full scan at reversal, frame 119 | 15,795 | 14,373 |
| 64 keys, 21 triples, first full scan | 121,068 | 92,160 |
| Same dense case, dispatcher | 45,700 | 45,856 |

For dense configurations extra row checks can add dispatch cost. Combined scan and dispatch in this stress trace fell from 166,768 to 138,016 instructions. Invalid or unstable settings can run both validation and native rebuild. Counts are dynamic RV32 instructions in synthetic replay. Clock cycles, energy, end-to-end latency, interrupted execution and physical behavior have not been measured.

Tests compare native and linked RAM after 1,024 single-anchor transitions, 1,024 seeded edit and suppression ticks, 2,592 vendor mirrored transitions, 828 scanner frames, 384 additional dense frames and 210 configuration mutations. Mode 1 re-triggered below the 2.0 mm AP on reversal where mode 2 remained up. Real vendor UI discovery, USB framing, flash reliability and sensor behavior still require bench testing.

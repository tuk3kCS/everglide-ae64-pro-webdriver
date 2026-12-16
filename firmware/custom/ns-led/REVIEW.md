# NS-LED independent review

Tested the linked v0.1.0.0-NS-LED image with SHA-256 `468c440d8d72bd1979db9b79a2b5c73250cc882ec7f90b753977546086f7ad42`. Tests ran offline. No device was connected by this review.

## Findings and fixes

1. An interrupted save could leave the keyboard switching power on a protected slot, with no available off switch in the editor. The firmware now uses normal lighting when a slot contains an unrecognized or incomplete record. It retains old valid data and refuses additional writes. The linked regression covers faults during data and seal programming, including a reboot.
2. The original late-frame path reset the side to north. At a simulated call every 2 ms this produced 63 north submissions and zero south in one second. The corrected scheduler stretches late slots, preserves alternation and services the strip even when a call misses its idle interval. At 2 ms it now yields 60 north and 59 south in that first simulated second.

## Checks

- Checked the stock command table. Family 0x11 previously had only a return stub. The stock reply queue copies bytes. The two SPI channel addresses in the linked image agree with the idle tests. The native erase and program wrappers mask addresses to 20 bits, and the proposed range stays inside that boundary. The stock allocator's upper bound was reduced before reserving the new state.
- [Independent replay](NS-LED-review.py) runs the actual Web Driver codec against the RV32 dispatch via the existing Unicorn test fixture. 116 requests covered blank detection, save, readback and reload across all four profiles. Each simulated restart then exercised 72 additional saves and six page erases on one profile. The other three remained identical.
- All 15 simulated schedules alternated correctly. No simultaneous bank enable commands were observed. Recorded edges met a 100 µs dark minimum and 600 µs settling minimum before a send. Payloads agreed with the selected bank. The strip continued transmitting.

| Foreground call spacing | North | South | Strip |
|---|---:|---:|---:|
| 125, 250, 500, 1000, 1500, 1750 or 1900 µs | 60 | 60 | 60 |
| 2000 µs | 60 | 59 | 59 |
| 2500 µs | 50 | 50 | 50 |
| 4000 µs | 42 | 41 | 42 |
| Seeded random 25–3450 µs | 57 | 56 | 57 |

Counts cover the first simulated second with the timer modeled at 24 MHz. The harness advances time between calls. It models the peripheral boundaries and does not simulate physical current, MCU execution time, actual DMA completion or USB host behavior.

## Before relying on the result

Confirm the region is unowned on the specific unit. One archived dump was entirely erased in this range. A blank read alone cannot establish ownership or physical erase geometry. Check both LED supply rails and shared DIN on a scope, including power ramp, unintended supply through DIN and the interval after the last data bit. The observed multimeter voltage cannot establish these timings. Measure visible output and loaded scheduler timing separately. The simulation supports a 60 Hz target per bank, with lower rates when the foreground loop stalls.

# AE64 Pro v0.19.4 Endgame

**Experimental application for XS117 only. No physical validation or release approval.** Based on v0.19.3 with the 0.1.3.0 application. The [Web Driver](https://tuk3kcs.github.io/everglide-ae64-pro-webdriver/#firmware) lists the exact hash under **Firmware > Experimental builds > v0.19.4 Endgame**. Device, version, manual confirmation and recovery checks remain in force. Preserve any live diagnostic session and export profiles before considering an update.

[Application](AE64-Pro-v0.19.4.candidate) | [Build manifest](build-manifest.json) | [Patch ledger](PATCHES.md) | [Offline results](test-results.json) | [Browser checks](web-verification.json)

SHA-256 `ef8cfb5e150ab73ba8679d163cdcc0277b37cdca3c0ee7f877fbbc3572c9c99b`

## What failed

The private guided captures identified v0.19.3. O produced HID usage 18 with physical owner 24. The correct pair appeared and disappeared with the switch. A second pair (18, 30) stayed active even with all switches up. The host therefore had no new O down edge to see. The factory row/column calculation also gives 30 for O. Owner 30 alone cannot identify the source, since it doubles as the custom ID for A.

In a controlled replay an ADC shortcut ran while the USB personality was being installed. Before custom initialization, the native press reached the ledger with the row/column product. After initialization the normal release searched for a physical ID. In 61 of 64 positions these numbers differ. The test forced the timing for each key and measured residual entries, **not** the frequency on a keyboard. Other reset paths can clear the ledger. The captures establish the stuck pair but do not identify which interrupt, transition or sequence originally created it.

## Changes for all 64 positions

- [Initialization](input/input.py) marks ownership unavailable before clearing shared state. [ADC dispatch](input/adc_event192.inc) preserves the pending scanner event and skips early publication until the state is ready.
- [Dispatch](input/ordinary194.inc) derives identity from the physical record at +744c, +753a and +75c8 or the validated 46-byte settings row at +79b8 and +79e2. The press-time action and held bit are recorded together. The release uses the same key and original action, including across Fn transitions.
- [Assembly](input/input_asm.S) passes the record or settings pointer. A private argument carries the ID through the stock keyboard and packed modifier routines. The [ledger hooks](input/owners194.inc) translate it to 1 through 64 before the native byte ledger. A changed ambient key context cannot redirect a tagged action. A release removes only its own pair, so a second key assigned to the same usage remains held.
- An [early keyboard action](input/ordinary194.inc) is provisional until the scanner claims it. A matching foreground press takes over without another output edge. A new action closes the old pair first. An unclaimed action expires after 16 complete scanner traversals, including when a remap to Fn or disabled sets a latch without a keyboard action. This is a scan count, with no wall-clock guarantee during scanner starvation. Profile changes, suppression, Fn cleanup and resets retire pending state. A 64-bit mask limits per-key work to pending keys.
- Existing untagged advanced and special action paths retain their ownership semantics. No global purge, USB disconnect, persistent data migration or bootloader change is part of this fix.

## Offline verification

[Independent regression](../../../docs/firmware-research/incident-v0192/review194.py) uses linked RV32 code, simulated sensor data and controlled interrupt placement with registration and attachment stubbed. It does not write the incorrect owner directly.

| Check | Result |
| --- | --- |
| Early interrupt at USB setup, v0.19.3 then v0.19.4 | 61/64 then 0/64 residual entries |
| Interrupt during state clear, v0.19.4 | 0/64 residual entries |
| Aliased outputs and Fn | 4,608 frames, 640 context cases, up to 128 simultaneous ledger pairs |
| [Ordinary input](ordinary-verification.json) | 12,447 sensor frames, 16,384 typing transitions, 192 layer/edit cases, 128 held profile changes, 32 preemption points |
| [Remaps and early pulses](../../../docs/firmware-research/incident-v0192/remap194.py) | 704 scenarios, 134,336 frames, zero failed checks on 64 positions |
| Provisional cleanup | 64 held aliases and reset, suppression and profile changes |
| [Additional I and O replay](../../../docs/firmware-research/incident-v0192/stress-194.json) | 79,826 frames, 0 wrong settled states out of 2,048 |
| Firmware and web suites | 20 firmware and 38 Node/browser jobs passed |

## Resource comparison

| Measure | v0.19.3 | v0.19.4 |
| --- | ---: | ---: |
| Application bytes | 200,736 | 202,520 |
| Calculated 4 KiB sectors | 50 | 50 |
| Static bytes out of 6,144 | 5,584 | 5,776 |
| Heap reservation in bytes | 10,240 | 10,240 |
| Mode 0 scanner instructions over 25 frames | 282,959 | 282,959 |
| Dispatch instructions over those frames | 26,252 | 26,400 |
| Scanner including the board hook in USB fixture 1, no controller | 288,829 | 288,988 |
| ADC helper without an edge | 1,696 | 1,696 |
| ADC helper with one early I press | 2,943 | 3,086 |

[Stack analysis](stack-audit.json) estimates 656 bytes direct, 2,000 linked and 2,288 callback-expanded against a 2,432-byte budget. The [instruction counts](performance-verification.json) are emulated. Physical stack peaks, scan rate, DMA delivery, update footprint and recovery on this build remain unmeasured.

**Residual risks.** A one-sample ADC pulse followed by a remap exposed a second way to strand an old usage during development. The bounded lifetime now clears these cases. The early edge can still reach the report before the filtered scanner confirms it. A partial reversal can still trigger an early release. Assigning SOCD during a pending press can require another stroke before the new assignment activates. Release keys before editing advanced actions. No test here establishes a field failure rate or guarantees physical key delivery.

## Reproduce locally

Use Python with the pinned dependencies in `requirements.txt`, Node.js and the exact Zig 0.17.0 toolchain from the manifest. Set `ZIG` to its executable. Run from this directory with assertions enabled.

```text
python -m pip install -r requirements.txt
python -B build19.py
python -B verify_suite.py
```

In the full checkout with Chromium and Playwright installed, run `python -B verify_suite.py --web`. The optional incident stress replay uses `INCIDENT_194=1` with `stress.py` in the incident directory. The local `python -B verify_bundle.py` step recreates the archive, extracts into a temporary directory, rebuilds and compares the binary, ELF, map, disassembly and manifest, and repeats the offline suite. Keep the local archive and its research fixtures private.

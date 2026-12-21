# AE64 Pro v0.19.4-non-SOCDv2

This experimental XS117 variant of [v0.19.4](../v0194/README.md) disables three-key SOCDv2. It retains ordinary two-key SOCD, continuous Rapid Trigger and the v0.19.4 physical ownership fixes.

The keyboard identifies itself as custom version **0.19.4.1** on base **0.1.3.0**. Stored three-key groups remain readable. Their keys use the ordinary bindings for the selected layer. Restoring the original v0.19.4 firmware can reactivate those records if they are still present. Clearing or replacing a stored assignment changes that profile. Back up profiles and record calibration before a firmware change.

## Build

Run `python -B build.py` in this directory with Python 3.10 or newer. No new compilation is required. The builder reads only the exact published v0.19.4 application and checks its SHA-256 and payload CRC before applying a fixed set of matched RV32 instruction edits. It writes the candidate and [manifest](build-manifest.json) locally. No device access occurs.

- File `AE64-Pro-v0.19.4-non-SOCDv2.candidate`
- SHA-256 `25d19f99abab5f79773ded97967f2859d22fc02fb1cce99cd28dc4aabf830f4e`
- Application size 202,520 bytes. Static RAM 5,776 of 6,144 bytes.

The builder disables the native and custom group validators and membership check, skips the three dispatch passes and rejects new type 10 writes with the native 0xff response. The normal timed and per-key passes remain active. In the retired group code space, small adapters route existing type 10 records through ordinary dispatch and normalize the three ADC reads. Each adapter changes only the result of the displaced load. The application retains its original addresses, bootloader boundary, RAM layout, update protocol, USB transport and profile format.

## Offline checks

The independent [differential replay](verify_differential.py) runs with `python -B verify_differential.py` after installing the same dependencies. It matched the reference for 6,930 advanced-action frames, 2,772 dormant-row foreground frames and 8,640 mixed ADC frames.

Install the [v0.19.4 test dependencies](../v0194/requirements.txt) and run `python -B verify.py`. The test uses the v0.19.4 symbol addresses and exact candidate bytes under Unicorn. It verifies the identification reply against a simulated ROM serial reader, replays stored groups on all positions, verifies rejection and clearing, compares two-key strategies with v0.19.4, and exercises Fn layers, profiles, suppression, ADC preemption, analog motion and synthetic USB callbacks. [Results](verification.json) include 9,216 stored-group frames, 12,672 dormant-row ADC frames and 12,447 ordinary sensor frames.

In this specific fixture, the warmed idle scan dropped from 12,357 to 11,742 emulated instructions and a forced empty dispatch from 6,045 to 4,818. The counts exclude real bus timing, waiting and interrupts. Physical scan rate, USB behavior, recovery and host delivery have not been validated. The inherited partial-reversal test still reports two early releases, followed by successful complete cycles.

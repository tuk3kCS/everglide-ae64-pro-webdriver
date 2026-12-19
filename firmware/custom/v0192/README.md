# AE64 Pro v0.19.2 Endgame

**Development candidate for diagnosis and qualification.** SHA-256 `12f3b1451b128aa7a4503d63a03ff9c036c0948b7cd97175c874c9d06d1b3151`

[Candidate](AE64-Pro-v0.19.2.candidate) · [Build script](build19.py) · [Manifest](build-manifest.json) · [Patch ledger](PATCHES.md)

The physical I and O incidents remain unexplained. The new build corrects two reproducible paths that can desynchronize ordinary key ownership. Two other synthetic sensor patterns remain open. One keyboard was subsequently tested on Factory USB. Managed USB remains unverified. The Web Driver lists this exact image under **Experimental builds**. Direct upgrades from a running custom v0.16.2 or newer use the same identity checks as v0.19.1 and skip the two recovery proof reads. Verify Esc + Space separately. The release allowlist excludes this candidate.

## Findings

| Classification | Evidence |
|---|---|
| Confirmed defect in the linked v0.19.1 image | The exceptional ADC callback shares the scanner's event byte. Writing an identical press or release before the scanner compares the byte can suppress foreground ownership updates. Remapping during a held stroke followed by another downward excursion can also insert a second usage. |
| Independently checked offline correction | At +7CCC, save the pending byte in the dead a3 register and replay the displaced store. At +7CE8, retain immediate ADC handling and restore the previous scanner byte for direct ordinary usages 4 through 112 or the release of a tracked ordinary action. A mismatched new ordinary press during a held lifetime is ignored. The native USB consumer at +7CEC still runs. Other cases continue through the existing hook. See [source](input/adc_event192.inc), [full trace](input/ORDINARY.md) and [regressions](ordinary-verification.json). |
| Outstanding input risk | A very short pulse can leave an unmatched ledger entry when the foreground never actuates. A sharp partial reversal can issue an early release while normal actuation remains down. Both occur in both linked images. A subsequent full stroke recovers in these tests. There is no capture proving that either explains persistent input loss on the user's keyboard. |
| Offline speed improvement | The steady empty SOCDV2 validator falls from 1,313 to 617 instructions and a forced empty dispatcher from 6,805 to 6,045. A complete idle scan falls from 13,373 to 12,677. A dense Fn transition costs 205 additional dispatch instructions, while the combined validation and dispatch still saves 554. [Measurements and generation comparison](PERFORMANCE.md) · [SOCDV2 writer inventory and contracts](input/README.md) |
| Physical performance | One board on Factory USB completed about 8,305 scans/s at rest and 5,709 scans/s during a sampled eight-key hold with diagnostic polling. These measurements do not establish USB delivery rate or a cross-version comparison. |

### Capture a failure before switching profiles

1. On this candidate, open **Diagnostics → Physical key snapshot**. Choose **I** (#22, matrix 2/8), **O** (#23, matrix 2/9) or any other physical key.
2. Hold the affected key, use the mouse to select **Capture once** and then **Export JSON**. Release the key and repeat. Export each sample before taking another. Capture an unaffected neighbor under the same conditions.
3. If the fault persists, record the application and USB mode, keep a host-side HID trace if available and repeat the pair on another profile, then again after returning to the original profile. Record any changed bindings or thresholds.
4. Compare the raw and filtered samples, travel, latch, event, native lock, active ownership, controller suppression, rearm, ledger and composed target. If a valid ledger and composed target persist with no host input, investigate the endpoint and completion trace. For group bindings compare the owner-matched ledger entries with the selected strategy.

[AGP1 0x40](input/diagnostics192.inc) accepts exactly one index 0–63, yielding a versioned 54-byte body. CPU-owned fields are sampled under a bounded interrupt mask. Raw DMA data may move independently and the scanner, composer and USB can represent different moments. The snapshot does not consume events, poll the key continually, emit HID input, change settings or write flash. It counts all matching owners, returns the first two usages and signals a corrupt count with 255. Unsupported composition is reported separately from absence. The resolved ordinary action can differ from an advanced output. Shared usages can also come from another owner. A composed usage cannot prove USB delivery. No continuous trace is enabled. The supervisor counted about 310 instructions under the mask for an empty ledger, 329 with one match and 1,348 for a contrived full matching ledger. Use single captures sparingly.

[0x38 and the timing pages](PERFORMANCE.md#reading-hardware-evidence) separate native calls, completed passes, ADC publications and helper invocations. Timing is sampled, inclusive of interrupts and subject to timer and counter wrap. Detailed timing uses 0x41 and summary 0x3A. The older firmware fallback keeps available counters visible. Stock firmware has no dependency on these commands.

## Scope and integrity

The [build](build19.py) derives from v0.19.1 SHA-256 `9161ed8bb70e162a0f3c3fad7bb84f3bf26c03a80e7772eb7d865411b30fb41d`. The application input remains factory XS117 0.1.3.0 SHA-256 `f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81`. The bootloader, update protocol, storage locations, static reservation, heap boundary and dual USB selection are unchanged. The loader in the verification archive is a replay fixture only. Never install it as an application.

| Budget or output | v0.19.1 | v0.19.2 |
|---|---:|---:|
| Application including header | 196,076 B | 200,380 B |
| Modeled 4 KiB erase sectors | 48 | 49 |
| Remaining address span in 256 KiB bank | 66,068 B | 61,764 B |
| Custom RAM used including alignment | 5,296 B | 5,584 B |
| Free from 6,144 B reservation | 848 B | 560 B |
| Native allocator span | 10,240 B | 10,240 B |
| Largest direct / linked / callback-expanded stack estimates | 656 / 2,000 / 2,288 B | 656 / 2,000 / 2,288 B |

The linked BSS is 5,580 bytes plus four alignment bytes. The allocator fixture reserves 8,528 bytes for the two threads and accepts an additional 1,624-byte payload. The 2,432-byte expanded stack analysis budget retains 144 bytes. Static analysis excludes unresolved indirect behavior and the worst physical combination of native and nested IRQ frames. The modeled upgrade uses 3,579 chunks, 49 erase sectors and 783 programmed pages. Physical updater acceptance of this exact image remains unverified.

[Independent reconstruction](image-verification.json) checks 74 source hashes, 110 edits, 90 native destinations, 22,987 extension instructions and 501 AUIPC/JALR pairs. The linear native listing includes data and 30 unknown words. [Patch ledger](PATCHES.md) · [30 rejected mutations](negative-verification.json) · [Stack audit](stack-audit.json) · [Clean rebuild](rebuild-verification.json)

## Offline verification

* [Ordinary key tests](input/verify_ordinary.py) cover 12,447 sensor frames, 16,384 randomized transitions, 1,951 balanced press/release pairs, 128 held profile changes, 32 interruption points and 256 modeled NKRO submissions and callbacks. All 64 keys are exercised. [Additional input results](input/input-verification.json) include both RT modes, layer transitions, controller rearm and alias collisions.
* [SOCDV2](input/socd-verification.json) covers 2,240 permutation and tie steps, 1,152 random frames, 532 edits and reloads, 277 invalid or stale cases, 126 dirty positions, 132 register checks, 40 fault injections and six writer boundaries. Live validation avoids trusting a profile cache across incompletely enumerated native writers.
* [Signal replay](signal-verification.json) compares 461,054 arithmetic calls, 18,373 clamp cases and both full ADC ramps with the pinned factory routines. [Key and timer replay](diagnostic-verification.json) checks 192 held and released boot/NKRO snapshots, 447 rejected requests, isolated flags, ledger bounds and timer rollover.
* [USB](usb-verification.json) includes linked wait and forced-preemption models and four host suites using trapping UBSan. The Windows Zig environment has no usable ASan runtime. [Recovery](recovery-verification.json) covers startup, interruption, bank checks and stall injection. A valid-CRC but unresponsive application can still be selected on restart. The Esc + Space chord requires the application to start.
* [RGB](led/verification.json) checks 47,872 pixel comparisons, Fn overlays and all four split rates. [Peripheral workloads](peripherals-verification.json) compare actual linked tasks with modeled timers and endpoints. [Driver integration](driver-verification.json) includes all 64 snapshots and all timing pages.
* [Firmware transcript](test-results.json) includes 17 offline jobs. [Web regression](web-verification.json) includes 38 Node and browser suites. Fixtures model the device. Neither suite contacts a physical keyboard.

## Physical qualification order

1. **Recovery first.** Use a spare unit with a demonstrated recovery route independent of the application. Verify board ID 0030000A, full profile backup, known-good rollback image, recovery proof and clean power. Stop if a valid-CRC stall cannot be recovered independently. The new sector boundary must be verified on the actual updater.
2. **Startup and identity.** Compare normal and Esc + Space cold starts with both USB preferences, exact image identity, calibrated travel and all four profiles. Check heap, task stack, IRQ duration and DMA ownership under load.
3. **Input reliability.** Log actual boot and NKRO reports during repeated slow and fast I/O strokes, partial reversals, rest noise, simultaneous holds, remaps, Fn1–3 and controller suppression. Record pre-switch snapshots. Require every eligible down and corresponding up with no stray usage. Verify zero premature W releases while holding W and pressing Fn + 1.
4. **SOCD and lifecycle.** Test single and mirrored anchors, disjoint and overlapping groups, all strategies, deletion and partner edits while held, profile switching, suspend, recovery and reconnection. Exercise controller-only and mixed modes. Check physical completions against host capture.
5. **Performance.** On the same calibrated board and host, compare the older reference, v0.19.1 and candidate. Use equal warm-up periods and repeated fixed windows. Test idle, typing, both RT modes, one and multiple groups, native RGB, split 60/75/90/120 per side, XInput alone and all combined, on both USB paths where supported. Report scan calls, completed traversals, publications and helper rates, jitter, peak latency and dropped reports separately. Repeat with diagnostics idle to estimate observer cost.

## Reproduction

Use a short Windows x64 path. Preserve line endings. Use Python 3.14.7, Node 26.7.0 and Zig 0.17.0 x86_64-windows. Put Zig on PATH or set ZIG to its absolute executable. The builder requires executable SHA-256 `f54b14f02a4d7d8ac62a94a0663486eb166bba3745d85b466238c1b93e723d46`. Run from firmware/custom/v0192.

```powershell
python -m pip install -r requirements.txt
python -B build19.py
```

The build generates the ELF and map locally. For full offline verification, first build the v0.19.1 reference ELF and supply the matching private bootloader fixture for emergency replay. Then run `python -B verify_suite.py`. The source pins include line endings from the original Windows checkout. A different checkout can fail a source hash check. Compare the candidate SHA-256 before drawing conclusions.

The generated text and ZIP verification archives contain a board-specific bootloader record and stay local. The Web Driver and its browser tests do not need that record.

Use `python -B verify_suite.py --web` in the complete repository with Playwright 1.66.0 and Edge for the website suites. Use `python -B verify_bundle.py` in that checkout to generate and check both archives. Full web tests also need site artwork and the published firmware library. Installed tools and unrelated website media are excluded from the source package. The review lock checks this exact candidate. A changed build needs a fresh review.

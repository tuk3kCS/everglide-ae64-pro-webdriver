# AE64 Pro v0.17.5 Endgame

DeviceInfo `0.17.5.63` is the offline-qualified USB stabilization candidate. Select **v0.17.5 Endgame** under **Development builds** for manual flashing on GitHub Pages or localhost. Both editions accept an exact copy of the downloaded `.candidate` file. v0.17.4 remains under **Custom Firmware**. The firmware manifest records `flash_approved: false` and physical qualification is pending. [Hosted Web Driver](https://tuk3kcs.github.io/everglide-ae64-pro-webdriver/#firmware) · [Candidate (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/custom/ae64-xinput/v0.17-endgame/v0.17.5/AE64-Pro-v0.17.5-Endgame.candidate) · [Complete build source](../../../firmware/custom/ae64-xinput/v0.17-endgame/v0.17.5/AE64-Pro-v0.17.5-Endgame-complete-source.txt)

## USB delivery and recovery

- The submission path validates the starting DMA pointer and immutable descriptor words. Completion takes an ordered sample and validates the owner, phase, generation, terminal pointer, errors and residual independently. Clean attributed retirement accepts the original pointer or the exact full-width advance. The two recorded NKRO writebacks with different secondary buffer words pass on both links.
- An attributable inactive transfer with an error or residual enters fenced recovery immediately. In-allocation writebacks with unverified pointer semantics are classified as terminal anomalies. An out-of-allocation pointer or mismatched immutable word remains an identity failure. The production image counts an attributed error once, keeps the DMA lease through the quiescence fence, regenerates keyboard state and restores auxiliary absolute state. Uncertain relative motion is discarded once.
- Trustworthy early COMPLETE arms a 2 ms engineering deadline tied to the original owner. Another early IRQ leaves the deadline in place. A fresh clean IRQ before the deadline can complete the report. At the deadline the next service visit starts recovery, subject to scheduler cadence. The ordinary 100 ms watchdog still covers submissions without a trusted pending observation. Reset, suspend, protocol changes and descriptor retirement invalidate pending attribution.
- The offline qualification probe `0.17.5.64` exercises deferred success before the deadline with a clean terminal descriptor and quiet controller overlay. Its diagnostic trace records trusted pending, anomalies, pending expiry and deferred success. Deferred success is confined to this separate image. Production and diagnostic keep the same descriptor validation and current-state report retirement logic. The HPM SDK documents COMPLETE as a write-one-to-clear latch. A second event can coalesce between sampling and acknowledgment, and the documentation does not establish delayed backing-writeback attribution or partial-pointer semantics. [HPM5300 USB register definitions](https://hpm-sdk.readthedocs.io/en/v1.13.0/api_doc/HPM5300_2ip_2hpm__usb__regs_8h_source.html#l01841) · [Linked writeback comparison](../../../firmware/custom/ae64-xinput/v0.17-endgame/v0.17.5/replay/linked-writeback.json)

Production retains travel math, input concurrency, Managed USB, Safe Mode, the complete v0.16 input pipeline, Profile Cycle and RGB optimizations. The 412-byte gamepad and RGB upload workspace is present. Esc + Space uses the existing revision 5 references and immutable native fallback. The original bootloader, low flash, application and backup ranges, and read-protection configuration are preserved. The archived native rollback is `0.17.3.52`, SHA-256 `bb68cc7fdd18bc514abd902f034ce1b50c2f1c2718fc918a50b14699fad3ea35`. [Archived rollback image and manifest](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/tree/8de6aeb3138debbd5faa6cad3176f13e21f6a077/firmware/custom/ae64-xinput/v0.17-endgame/ep2-diagnosis/rollback)

## Exact builds and resources

| | v0.17.4 baseline | v0.17.5 candidate | v0.17.5 probe |
| --- | ---: | ---: | ---: |
| Container bytes | 171,032 | 171,776 | 171,408 |
| Linked text bytes | 51,128 | 51,872 | 51,508 |
| Static RAM used of 4,096 bytes | 3,788 | 3,796 | 3,824 |
| Static RAM headroom | 308 | 300 | 272 |
| Largest direct frame | 656 | 656 | 656 |
| Known linked custom stack | 2,000 | 2,000 | 2,000 |
| Callback-expanded stack estimate | 2,176 | 2,176 | 2,000 |

Production retains two 32-byte aligned DMA allocations of 32 bytes each, inside the 4,096-byte reservation and disjoint from native state and the upload workspace. The stack values are linked frame estimates. Native descendants and interrupt nesting beyond the recorded audit remain unmeasured. The bootloader replay accepted 3,068 and 3,061 chunks for the production and diagnostic images, respectively. Both modeled transfers erased 42 sectors. The auditor separately reports a 42-sector lower bound from padded geometry. Independent recovery of a CRC-valid application that cannot enumerate remains physically unverified with read protection enabled. [Exact manifests, ELFs and build tables](../../../firmware/custom/ae64-xinput/v0.17-endgame/v0.17.5) · [Bootloader replay](../../../firmware/custom/ae64-xinput/v0.17-endgame/v0.17.5/replay/bootloader-replay.json)

| Linked NKRO operation | v0.17.4 instructions | v0.17.5 instructions |
| --- | ---: | ---: |
| Idle service | 316 | 322 |
| In-flight service | 211 | 217 |
| Queue publication | 423 | 424 |
| Healthy submission | 1,001 | 990 |
| Immediate successful IRQ | 322 | 320 |
| Partial/error IRQ | 296 | 348 |
| First service after partial/error IRQ | 211 | 297 |

The candidate adds one controller status read to completion attribution. The partial error path spends the extra work classifying the terminal state and initiating recovery. Successful submission uses 243 consecutively masked instructions in the fixture, down from 263. The immediate IRQ uses a 144-byte modeled stack span, down from 160. These figures are linked RV32 instructions and modeled memory accesses. Physical timing, IRQ duration and deadline overshoot need device measurements. [Raw counters and timing](../../../firmware/custom/ae64-xinput/v0.17-endgame/v0.17.5/replay/linked-writeback.json)

## Verification and physical checklist

The original v0.17.4 image and ELF were independently audited before development. Zig 0.17.0 rebuilt the exact v0.17.4 binary. The final v0.17.5 candidate also rebuilt byte for byte from its restored source bundle. The SHA-256 of the candidate is `2da52674061e22796b5a4408f74aa5fb88b5a5e6819c88dc6b5054e8777b05a7`. The probe SHA-256 is `920a28a2d612c9edf62510f2339016a6d55f367f3a93f69cc609066ced413fb6`. The archived ELFs normalize local paths in nonloaded debug sections. Both original and archived ELF hashes are recorded. [Evidence manifest](../../../firmware/custom/ae64-xinput/v0.17-endgame/v0.17.5/evidence-manifest.json)

Standard, ASan and UBSan firmware verification passed, including 139,484 production transport assertions per run, the separate trace and probe model suites, both browser/C integrations, and 40 malformed-image rejection cases. Additional audit cases reject combined builds with a forged version or fallback declaration. Linked replay covered all five report formats, 120 partial/error/identity cases and 16 pending scenarios across the two v0.17.5 links. Startup, native fallback, initial synchronization, forced preemption, auxiliary delivery, queue wrap, lifecycle and bootloader recovery were exercised offline. Both links passed 788 scanner frames and 2,440,574 arithmetic comparisons. The probe's scanner control restores only the original travel calls in the same linked layout. The full Web Driver regression workflow passed. [Raw qualification evidence and hashes](../../../firmware/custom/ae64-xinput/v0.17-endgame/v0.17.5)

1. Record the profile, USB port, persona and polling rate on v0.17.4. Keep these matched when testing v0.17.5.
2. In both versions, check a normal Managed USB cold boot, then hold Esc + Space during reconnect and confirm native Safe Mode. Reconnect released again before the input comparison.
3. Verify ordinary typing, W through Fn1 + F1, Rapid Trigger, SOCD, macros, modifiers, rollover, boot keyboard, media and mouse reports. Save a gamepad mapping and RGB change and check persistence after reconnect.
4. Capture transport counters before and after sustained input at each supported polling rate. Repeat across suspend, resume, reset and USB persona changes. Hardware observations are needed to qualify deferred writeback.

## Reproduce

```text
python firmware/custom/ae64-xinput/source/build.py --zig ZIG_EXE --stock firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin --out build-v0175 --endgame-combined-candidate --endgame-features travel-math input-concurrency native-usb safe-mode --safe-mode-fixed-pair-only --safe-mode-reference-revision 5 --safe-mode-references firmware/custom/ae64-xinput/v0.17-endgame/combined/esc-space-references-r5.json
```

Use a separate output directory with `--usb-writeback-probe` for the qualification image. The baseline command lives in the v0.17.4 source bundle. [Baseline source bundle](../../../firmware/custom/ae64-xinput/v0.17-endgame/combined/AE64-Pro-v0.17.4-Endgame-complete-source.txt)

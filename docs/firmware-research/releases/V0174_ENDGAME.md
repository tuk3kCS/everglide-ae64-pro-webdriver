# AE64 Pro v0.17.4 Endgame

DeviceInfo `0.17.4.63` combines `travel-math input-concurrency native-usb safe-mode` with the v0.16 ADC pipeline, Profile Cycle, optimized scanner and RGB encoder. It includes the corrected USB descriptor retirement predicate and restores the 412-byte workspace for gamepad and RGB configuration uploads. It uses the existing onboard persistence and factory update protocol. The physical transactional storage backend is disabled.

## Cold boot

Esc and Space use the same inclusive ADC thresholds. Each fresh sample range must fit entirely inside the applicable interval and match the physical key's stored calibration identity.

| Valid ADC range | Classification |
| --- | --- |
| 1–27,000 | Pressed |
| 27,001–49,999 | Indeterminate |
| 50,000–65,534 | Released |

Managed USB starts only when both keys are confirmed released. Hold both keys while reconnecting USB to request native Safe Mode. A single held key, an indeterminate reading, an invalid calibration or a failed acquisition also selects native USB. ADC values of zero and 65,535 are invalid. The selection is fixed for the power cycle and preserves the saved Xbox preference. [Esc and Space calibration references](../../../firmware/custom/ae64-xinput/v0.17-endgame/combined/esc-space-references-r5.json)

## Image and resource use

| Item | Result |
| --- | --- |
| Image | 171,032 bytes including the 4,096-byte header |
| Payload CRC32 | `05952629` |
| SHA-256 | `8e7990a66a4731d240de1647899ac0c34f6bf38015d7368ea59be72b8cc6761f` |
| Application container range | `[0x80020000, 0x80049C18)` |
| Modeled bootloader footprint | 3,055 acknowledged chunks, 669 programmed blocks, 42 erased sectors |
| Static RAM reservation | 3,788 of 4,096 bytes used, 308 bytes free |
| Stack estimate | 2,000 bytes along linked custom calls, 2,176 bytes with known callbacks |

## Verification

- Zig 0.17.0 produced the same image in a separate checkout of the source bundle. Standard, AddressSanitizer and UndefinedBehaviorSanitizer firmware runs passed, including 494,245 Fn continuity checks, 24,954 managed USB checks, 13,091 Fn RGB board checks and both browser-to-C protocol integrations. Linked tests covered forced preemption, report ownership, startup, lifecycle, and auxiliary report handling.
- Linked startup replay checked 116 cases. The cold boot captured on the keyboard running 0.17.4.58 with Esc and Space held now reports an explicit key chord. Released captures select Managed USB. Linked USB replay accepted both recorded physical EP2 descriptor writebacks and completed the initial synchronization report and a subsequent ordinary report. Those captures came from earlier firmware. [EP2 replay fixtures](../../../firmware/custom/ae64-xinput/v0.17-endgame/combined/fixtures)
- Linked comparison ran 788 scanner frames and 2,440,574 arithmetic checks. Faster math produced the same 30 offered reports in all paired model runs. With both regular poll schedules, both builds delivered all reports. Under a modeled slow host, the full image rejected 16 offers at queue capacity, compared with 14 in the math-disabled control. During the modeled longer outage, each build recovered after one flush. The runs use instruction counts and modeled host polls.
- The factory bootloader code replay accepted the exact image, rejected a bad CRC and exercised seven interrupted transfers and backup restoration. The Web Driver tests exercise hosted selection, the exact SHA-256, direct installation from factory firmware, and manual review.

## Installation and physical qualification

Select **v0.17.4 Endgame** under **Firmware → Custom Firmware**. The updater verifies the board and image and asks for confirmation before writing. You can install directly from a compatible AE64 Pro application or Recovery. The exact image has been manually flashed. Physical qualification of both cold-boot paths, Windows input and USB delivery, configuration writes, suspend and resume, and sustained polling remains open. [Hosted Web Driver](https://tuk3kcs.github.io/everglide-ae64-pro-webdriver/#firmware) · [Firmware (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/AE64-Pro-v0.17.4-Endgame.bin) · [Source bundle](../../../firmware/custom/ae64-xinput/v0.17-endgame/combined/AE64-Pro-v0.17.4-Endgame-complete-source.txt) · [Source manifest](../../../firmware/custom/ae64-xinput/v0.17-endgame/combined/source-manifest.json)

## Reproduce

```text
python firmware/custom/ae64-xinput/source/build.py --zig ZIG_EXE --stock firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin --out build --endgame-combined-candidate --endgame-features travel-math input-concurrency native-usb safe-mode --safe-mode-fixed-pair-only --safe-mode-reference-revision 5 --safe-mode-references firmware/custom/ae64-xinput/v0.17-endgame/combined/esc-space-references-r5.json
```

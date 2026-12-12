# AE64 Pro v0.17-endgame

This report describes a retired build. [Current v0.17.4 Endgame release](V0174_ENDGAME.md)

v0.17-endgame combines exact native Hall travel arithmetic with input/report concurrency fixes. DeviceInfo is `0.17.0.0`. The default uses the v0.16 keyboard USB transport and its existing 50 ms and 250 ms watchdog refresh policies. Both Web Driver editions retain factory compatibility. The exact candidate is available for manually confirmed localhost review. This is a development build with no physical flash approval.

The combined pre-flash follow-up enables native travel math, input concurrency and corrected managed USB. [Combined build and verification](V017_ENDGAME_MANAGED_USB.md)

## Baseline and builds

The baseline is v0.16 at commit `503cacb0987e894210b67eeffc028e679fbcffc0`. Its source bundle reproduced the original 159,792-byte candidate before changes. An empty `--endgame-features` rebuilt those same application bytes after the changes. The baseline SHA-256 is `6f1e2224f4616eb6e314b4ec18950fbf6e7fc37d6095829606268fb1a1f9b1da`. The original and independently rebuilt ELF have identical allocated sections. Their debug information records different source locations. Build with Zig 0.17.0 for RV32IMAC and board `0030000A`. [Original baseline artifacts](../../../firmware/custom/ae64-xinput/v0.16/) · [Comparison index](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/8de6aeb3138debbd5faa6cad3176f13e21f6a077/firmware/custom/ae64-xinput/v0.17-endgame/comparisons.json)

| Build | Container | Linked text | Read-only data | Reserved RAM used / free |
| --- | ---: | ---: | ---: | ---: |
| v0.16 and empty control | 159,792 B | 40,004 B | 1,000 B | 3,549 / 547 B |
| Travel math | 160,576 B | 40,768 B | 1,024 B | 3,549 / 547 B |
| Input concurrency | 160,256 B | 40,468 B | 1,000 B | 3,549 / 547 B |
| Managed USB + input concurrency | 163,888 B | 44,042 B | 1,060 B | 3,708 / 388 B |
| Default + optional timing | 161,664 B | 41,856 B | 1,024 B | 3,585 / 511 B |
| **v0.17-endgame** | **161,040 B** | **41,232 B** | **1,024 B** | **3,549 / 547 B** |

RAM usage includes the existing 32-byte reservation overhead beyond the custom BSS. The static reservation stays at 4,096 bytes. The native heap stays at 12,284 bytes. The callback-expanded custom stack estimate stays at 2,176 bytes. The largest added identified IRQ34 producer path has 336 bytes of known caller, callee and custom frames. That figure excludes native descendants, unresolved stack selection and asynchronous nesting. [Build manifest](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/8de6aeb3138debbd5faa6cad3176f13e21f6a077/firmware/custom/ae64-xinput/v0.17-endgame/build-manifest.json)

The linked arithmetic runs with zero discrepancies in the verified domain. The W+Shift calibrated median fell from 958 to 327 executed RV32 instructions. The corresponding scanner median fell from 8,548 to 7,910 instructions. The dense-rollover scanner maximum fell from 43,779 to 23,454. The critical sections added for shared input state trade a small common-case cost for deterministic shared ownership. Near-capacity ledger compaction has a longer bounded critical section. [Travel math](V017_NATIVE_TRAVEL_MATH.md) · [Input concurrency](V017_INPUT_CONCURRENCY.md)

The optional managed transport uses original rings with explicit full detection, exclusive EP1/EP2 ownership, separate DMA buffers, descriptor-based acceptance and bounded recovery. The linked healthy boot submission grew from 628 to 782 instructions, hardware recovery ordering remains unverified, and saturated auxiliary rings can lose a report that cannot be reconstructed. Those findings keep this comparison outside the localhost flash allowlist. [Managed transport](V017_USB_TRANSPORT.md) · [DMA ownership](V017_USB_DMA_OWNERSHIP.md)

## Candidate identity

- Container `AE64-Pro-v0.17-endgame.candidate`, 161,040 bytes.
- SHA-256 `8946f819e76846711281d0e9da29cd5bd9df3a6f3265ecb78bfa0fdaabc5cbe8`.
- Program footprint 630 blocks of 256 bytes and 40 sectors of 4 KiB in the modeled recovery writer. The model executes the captured bootloader's code and substitutes NOR erase, program and read services.
- Public flash approval stays off. Local review requires the exact SHA-256 and manual confirmation.

[Candidate and ELF](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/8de6aeb3138debbd5faa6cad3176f13e21f6a077/firmware/custom/ae64-xinput/v0.17-endgame/) · [Verification, model boundaries and physical test procedure](V017_VERIFICATION.md)

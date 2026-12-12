# v0.17 input and report ownership

The v0.16 task and ADC interrupt already shared one consumer gate. The ADC exceptional path at `0x80026E38–0x80026E58` can also mutate the logical keyboard ledger and reach report production through advanced dispatch. The v0.17 change protects the usage-owner transaction and serializes the native composer, scheduler and reconnect history writer. It keeps native key ownership and the v0.16 transport consumer.

## Native boundaries

| Payload offset | Change |
| --- | --- |
| `0x46EE`, `0x484A`, `0x4938` | Existing keyboard press, release and reset hooks. Interrupt exclusion covers the bounded native ledger insert, remove/shift or reset. A reset also invalidates any in-progress composed report. |
| `0x57C0` | First key-processing pass replaces compose, dirty clear and schedule with a shared producer call. |
| `0x5B7E` | Alternate native advanced-context publication uses the same producer. |
| `0x6E58`, `0x6E60` | The regular task composes at the existing scheduler hook while holding producer ownership. |
| `0xB932` | The task-only reconnect report/history writer claims the same ownership. |

The producer claim briefly excludes interrupts. The original composer and scheduler run with their prior interrupt state. A newer change during composition leaves the native ledger dirty; invalidation clears only the speculative keyboard flags, and preserves the newer ledger. The next producer can compose that ledger. A complete already pending keyboard report is given its existing enqueue opportunity first. Native configuration, Fn press-time locks, SOCD strategy dispatch, Advanced, calibration, Profile Cycle, RGB and USB descriptors stay on their existing entry points. [Source and exact patch signatures](../../../firmware/custom/ae64-xinput/source/)

## Linked forced preemption

The exact v0.16 image loses the interrupt's A owner if the interrupt appends after the task has read the shared ledger count. The candidate defers that IRQ across the ledger transaction and retains both W and A. A separate reentrant-composition replay drives the actual advanced-context caller into the task composer. The original can reenter it and invoke both schedulers. The candidate retains pending dirty state and reaches the stable W+A report on the next pass. The separate earlier v0.16 guarded consumer regression still passes against the exact candidate, delivering each of two queued reports once and in order.

| Ledger measurement | v0.16 RV32 instructions | Candidate RV32 instructions | Candidate longest IRQ-disabled span |
| --- | ---: | ---: | ---: |
| Single press | 38 | 53 | 35 |
| Near-capacity search on press | 927 | 942 | 924 |
| Near-capacity search on release | 1,087 | 1,101 | 1,088 |
| Worst tested in-place shift on release | 1,602 | 1,616 | 1,603 |

The forced compose overlap used a longest critical span of 42 instructions. The linked key processor replay compared all native modeled RAM outside the custom reservation across 58 frames per persona. Median processor instructions moved from 5,442.5 to 5,464.5 and the maximum moved from 18,997 to 19,333. Its maximum observed stack span was 720 to 768 B. These are bounded linked fixtures. They exclude bus contention, hardware cycles and scheduling under real interrupt load. [Forced preemption](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/8de6aeb3138debbd5faa6cad3176f13e21f6a077/firmware/custom/ae64-xinput/v0.17-endgame/native-concurrency-final.json) · [Key processing trace](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/8de6aeb3138debbd5faa6cad3176f13e21f6a077/firmware/custom/ae64-xinput/v0.17-endgame/native-key.json)

The separate ADC exceptional replay matched v0.16 across 774 cases. The enabled sensor at the reference limit used a median of 124.5 and a maximum of 125 linked instructions in both images, up to observed advanced-dispatch and consumer boundaries. The replay stops at those boundaries and measures their bodies separately. [ADC exceptional replay](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/8de6aeb3138debbd5faa6cad3176f13e21f6a077/firmware/custom/ae64-xinput/v0.17-endgame/native-adc-exceptional-v016.json)

## Scope

A full scanner lock would add far more interrupt exclusion and was rejected. An interrupt event FIFO would need to prove ordering across Fn, SOCD, macros, release-to-rearm, profile changes and calibration while preserving ownership for events already issued in an IRQ. This release keeps event evaluation at its original site. It guards the demonstrated shared keyboard ledger and derived report conflict and retains the original native behavior for auxiliary staging. System, consumer and mouse state can still share the native report flag byte outside the scoped keyboard ownership change. There is no physical proof of every advanced-action interaction or of worst-case interrupt latency. The normal candidate retains the v0.16 native ring behavior. The separate managed USB comparison addresses additional queue and DMA conflicts. [Managed USB experiment](V017_USB_TRANSPORT.md)

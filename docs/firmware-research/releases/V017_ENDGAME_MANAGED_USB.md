# v0.17 Endgame Managed USB pre-flash verification

This report describes a retired build. [Current v0.17.4 Endgame release](V0174_ENDGAME.md)

The final combined build enables `travel-math input-concurrency native-usb`. It retains the previously verified native travel mathematics. The corrected USB-only image is the matched diagnostic control. The regular v0.17-endgame image using the v0.16 transport still rebuilds to its historical SHA-256. Public update approval stays disabled, and localhost review matches the exact combined candidate with manual confirmation. No keyboard was flashed during this work.

## Exact builds

| Build | DeviceInfo | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| Combined `AE64-Pro-v0.17-endgame-managed-usb.candidate` | `0.17.0.8` | 167,480 | `5fc33a7ca4f5f2444720a945bcba431ba6bd4669757ea198c3c0cc870627aba0` |
| Corrected USB-only diagnostic control | `0.17.0.7` | 166,696 | `663b1af2bda84a2403359407053569e9c235bfad4265700feaee547848ab211c` |
| Reproduced previous managed baseline at `c555c757cdf4e8acb6d60d994fb8f218302cd4b4` | `0.17.0.7` | 165,368 | `50a674adef836842c14f5723234233b8f5b2d6739c75307d9d12d837f61873a9` |

Use the pinned factory application and Zig 0.17.0.

```powershell
python firmware/custom/ae64-xinput/source/build.py --zig ZIG_EXE --stock FACTORY_APP --out build-endgame --endgame-features travel-math input-concurrency native-usb
python firmware/custom/ae64-xinput/source/build.py --zig ZIG_EXE --stock FACTORY_APP --out build-usb-only --endgame-features input-concurrency native-usb
python firmware/custom/ae64-xinput/source/verify.py --zig ZIG_EXE --stock FACTORY_APP --image-dir build-endgame --work host-wasi --wasi
```

[Combined and control builds, manifests and offline reports](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/tree/8de6aeb3138debbd5faa6cad3176f13e21f6a077/firmware/custom/ae64-xinput/v0.17-endgame/managed-final/)

## Ownership and completion corrections

- A terminal dTD associated with a live owner records exactly one error for HALTED, transaction error, data-buffer error or a nonzero residual. The counter applies before and after acceptance, through all recovery phases and after suspend/resume. A duplicate is stale. A failed endpoint cannot gain a successful completion, and ambiguous mouse movement remains excluded from retransmission. A premature COMPLETE with an active token leaves the lease pinned. A later clean token without a conclusive second completion takes the bounded FLUSH path. A proven later failed token records the error.
- Hard detach, bus reset, fresh configuration, and successful persona replacement discard both keyboard rings and auxiliary queues. Pending keyboard and auxiliary staging flags are invalidated, and the NKRO dedup cache is invalidated. Ordinary keyboard traffic resumes after a tagged current-state report in the selected format is regenerated from the current ledger, accepted after the hardware fence, and completes. Failed or interrupted first snapshots are discarded and regenerated. A soft suspend or a cancelled persona-switch attempt preserves established same-session FIFO ownership. A protocol change discards both keyboard formats and preserves auxiliary FIFO and lease ownership. Old keyboard DMA can remain pinned while cancellation progresses, independent of software generation.
- The stock link service calls `0x8002C68C` from `0x8002C932`. Its four native boot/NKRO queue pushes previously replayed history from the old scratch. The managed build replaces those pushes with pinned NOPs, leaving the original history cleanup and all non-managed behavior in place. The actual HID protocol bit is observed via the stock EP0 path and again at the task/transport boundaries. The native emergency keyboard reset at `0x80025938` purges queued pre-reset reports and requests authoritative regeneration. The existing Fn cleanup keeps held owners and continues using its separate hook.
- Direction-specific FLUSH is still bounded to three attempts per recovery. The final quiet check resamples PRIME, FLUSH, STAT and COMPLETE after reading the overlay. A newly observed stale completion defers reuse. Pending reset and suspend status inhibit new PRIME just before submission. The isolated models exercise their respective boundaries and the linked ISR replays exercise actual machine code. The pending status and quiet tests cannot establish physical controller writeback or electrical quiescence. [HPM device USB status](https://github.com/hpmicro/hpm_sdk/blob/v1.13.0/soc/HPM5300/ip/hpm_usb_regs.h#L541-L581)

## Scanner speed and USB workload

The combined and corrected USB-only images were compared with the same managed transport. The linked scanner emitted the same ordered logical event values. The replay used those events and measured instruction counts to offer synthetic absolute reports to the exact linked transports at different modeled polling cadences. It does not simulate the physical duration of arbitrary RV32 instructions or guarantee host polling cadence.

| 94-frame workload | USB-only | Combined |
| --- | ---: | ---: |
| Reports offered in each modeled condition | 30 | 30 |
| Input-paced queue peak, capacity 7 | 2 | 1 |
| Scan-paced queue peak | 3 | 3 |
| Slow host queue rejections | 14 | 16 |
| Long host stall queue rejections / flushes | 22 / 1 | 22 / 1 |
| Host polling points inside scans, scan-paced | 67 | 52 |

The faster scan concentrates report arrivals when scanner completion drives production. Under slow modeled host polling, this can cause two more queue rejections even though the logical event sequence is identical. No additional recovery was required in the modeled long stall. Instructions-based scan availability and overlaps are distinct from physical throughput or measured ISR timing. The linked arithmetic and forced-preemption evidence includes the direct RV32 operation matches, ADC/task composer conflict and managed DMA boundary tests. [Arrival model](../tools/bench_endgame_managed_arrivals.py) · [Travel-math differential](../tools/bench_endgame_travel_math_rv32.py) · [USB ownership replays](../tools/bench_transport_final_rv32.py)

## Production verification and resource bounds

The exact combined binary passed the complete standard/WASI, WASI UBSan, and Windows x64 ASan runs. All 14 applicable board suites used ADC observation, Profile Cycle, input concurrency, `AE64_NATIVE_USB`, and the v0.17 version marker, with the real managed transport linked. Deterministic controller fixtures exercised initialization, event callbacks, selected-format reconciliation, queue admission, descriptor ownership and persona switching. Full standard verification included 229,917 keyboard-release checks, 494,245 Fn-continuity checks with zero premature W releases in the modeled Apex sequence, 4,109 standalone native USB assertions, and 252,176 auxiliary assertions. Both browser/C protocol suites and all 31 Web Driver workflow commands passed.

The linked image uses 47,612 B of text and 1,084 B of read-only data. Its existing 4,096 B static reservation uses 3,744 B including the 32-byte overhead, leaving 352 B. The callback-expanded custom stack estimate is 2,176 B. No target memory partition or installed bootloader is changed. The independent application-byte reconstruction audited exact hooks, container CRC, bank boundaries and rejected 36 malformed images. USB controller timing and deployed stack high-water still need physical measurement. [Standard, sanitizer and static audit files](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/tree/8de6aeb3138debbd5faa6cad3176f13e21f6a077/firmware/custom/ae64-xinput/v0.17-endgame/managed-final/)

## Recovery and release boundary

The isolated bootloader replay ran the captured V1.0.4.0 code for the exact combined image. The full update uses 2,991 packets, 655 modeled program blocks and 41 modeled erase sectors within the active application bank. The replay verifies all four active/backup validity combinations, seven interrupted-transfer cases and the behavior of a valid-CRC unresponsive test application. The simulator supplies its own known backup. Its seeded v0.16 recovery image is not evidence of what any physical keyboard currently stores.

After V1.0.4.0 enumerates, its update and recovery protocol operates independently of the application. There is still no verified way to force this production PCB into that recovery mode from a CRC-valid application that cannot enumerate. The captured stock reset and endpoint-close routines can block on a permanently asserted controller register, even though the managed application's FLUSH retries are bounded. Physical qualification requires a recoverable bench board and the recorded checks in the recovery report. [Recovery procedure, limits and bench checklist](V017_ENDGAME_RECOVERY.md)

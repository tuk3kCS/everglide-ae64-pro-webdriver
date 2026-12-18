# AE64 Pro v0.14.5-Tung-beo

This diagnostic candidate builds from v0.14.4-Tung-beo and reports DeviceInfo `0.14.5.0`. The local Web Driver offers the exact candidate in **Firmware → Development builds** with manual review and confirmation. The public release list, stock image approval, and exact SHA-256 checks remain in force. The physical transactional storage backend remains disabled.

[Candidate (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/custom/ae64-xinput/v0.14.5/AE64-Pro-v0.14.5-Tung-beo-scan-rate.candidate) · [Build manifest](../../../firmware/custom/ae64-xinput/v0.14.5/build-manifest.json) · [Standard verification](../../../firmware/custom/ae64-xinput/v0.14.5/verification.json) · [ASan](../../../firmware/custom/ae64-xinput/v0.14.5/verification-address.json) · [UBSan](../../../firmware/custom/ae64-xinput/v0.14.5/verification-undefined.json)

## Live scan rate

**Diagnostics → Scan Rate** shows the frequency and average interval of calls to the factory scanner at `0x80026ECE`, session minimum and maximum, time-weighted session mean, and the last 30 valid samples. Both editions read only the dedicated AGP1 `0x36` snapshot automatically. Actual requests are at least 2,000 ms apart, with at most one queued or in flight. Polling stops when the page is inactive, the tab is hidden, or the keyboard disconnects. The driver also skips requests during exclusive device operations and rechecks eligibility before a queued HID report sends. Stock and previous custom firmware stay silent on this command.

Firmware increments one 32-bit counter per native invocation, before the native scan and before the custom mode checks. The counter includes partial passes. The read snapshots it with the factory millisecond tick under brief IRQ exclusion. The Web Driver uses consecutive device ticks, handles unsigned wrap, and resets the baseline on reconnect or a detected counter discontinuity. The first reply establishes a baseline. Suspect timing intervals are discarded and older displayed readings are marked stale. The factory timer can lose wall-clock time if reloads coalesce while interrupts are masked. A device reset that exactly resembles a plausible counter wrap within one browser transport is ambiguous. No extra sensor sweep or persistent history is used. [Scanner, ADC, timer and protocol trace](V0145_NATIVE_SCAN.md) · [Two-second polling client](../../../js/app/scan-rate.js)

## Native USB watchdogs and ownership

The factory path clears its timestamp and marks an endpoint ready when more than 100 device ticks have elapsed. The two follow-up calls at `0x8002C7E6` and `0x8002C80E` previously took a jump to a return. The new leaf callbacks count boot and shared EP2 software-watchdog expiries and preserve the elapsed value in `a0`. AGP1 `0x37` returns schema 1 and two little-endian 32-bit counts in a 12-byte read-only reply. Both editions fetch it only when the user requests runtime diagnostics. The existing `0x2F` format and read remain available.

**Ownership-aware cancellation is deferred.** A factory lifecycle path writes both transmit scratch buffers outside the normal consumer and write API. The native ISR saves completion bits before clearing their hardware latch, and can dispatch a previously captured bit later. EP2 multiplexes keyboard, mouse, consumer and system reports, and its callback supplies no descriptor generation. The HPM register definition describes endpoint flush completion, and a packet already in progress can still complete. A hardware-latch read alone cannot fence those native software paths. These findings do not establish safe native quarantine, cancellation, buffer reuse or report-specific acknowledgement. Scheduled reconciliation retains the v0.14.4 50 ms priority and 250 ms periodic policies. EP3 vendor traffic, native DMA behavior, and the existing XInput recovery state machine keep their prior paths. [Pinned native DMA trace and fault matrix](V0145_NATIVE_DMA.md) · [HPM5300 register contract](https://hpm-sdk.readthedocs.io/en/v1.13.0/api_doc/HPM5300_2ip_2hpm__usb__regs_8h_source.html#l01779)

Watchdog counts measure the software watchdog branch. Actual DMA failures, native recovery attempts and outcomes, quarantines, late-completion attribution, maximum transfer duration, and confirmed delivery remain unavailable. Accepted write and full-length completion observations remain separate. A difference between them does not establish a dropped report.

## Build evidence

| Linked measurement | v0.14.4 | v0.14.5 |
| --- | ---: | ---: |
| Firmware container | 153,952 B | 154,168 B |
| `.text` | 34,632 B | 34,820 B |
| `.rodata` | 531 B | 563 B |
| `.bss` | 3,440 B | 3,440 B |
| `.data` | 0 B | 0 B |
| Used of 4,096 B static reservation | 3,472 B | 3,472 B |
| Free within static reservation | 624 B | 624 B |
| Native heap region | 12,284 B | 12,284 B |
| Largest decoded custom frame | 688 B | 688 B |
| Known direct stack chain | 2,000 B | 2,000 B |
| Callback-expanded stack chain | 2,176 B | 2,176 B |
| Partial estimate with verified outer native frames | 2,224 B | 2,224 B |

**RV32 inspection.** The scan hook retains its 48-byte frame. The counter update at `0x8003DEEC–0x8003DEF5` is an aligned load, increment, and store. The compiler moved the existing state address setup ahead of the scanner. The snapshot adds a timer read on request only. Three 32-bit counters fit in the existing aligned state allocation. Each watchdog leaf makes one counter update, touches no MMIO and adds no stack frame. The audit independently compared 25 native spans totaling 4,254 bytes against factory and v0.14.4, outside the two watchdog calls and pre-existing hooks. Cycle cost and physical stack high-water remain unmeasured. [Linked watchdog inspection](V0145_NATIVE_DMA.md)

**Synthetic verification.** Standard WASI, WASI UBSan and native Windows ASan runs passed the full firmware regression suite, including 3,001,257 scan-policy and counter checks, 181,251 keyboard release and transfer-fence checks, and 415,284 Fn and SOCD assertions. Fn and gamepad browser/C integrations passed. All 29 Web Driver workflow commands passed, including the scan-rate timing suite and 42,252 flasher checks. The transfer-fence fixtures exercise the retained custom refresh guard with held keys and modifiers while modeled PRIME, activity, FLUSH or a completion bit remains unresolved. They preserve vendor latches and exercise the software watchdog observations. The physical factory DMA paths and descriptor rejection timing lie outside those fixtures.

**Image verification.** Zig 0.17.0 reproduced the RV32 image and ELF byte-for-byte from a clean copy of the 59 source inputs and pinned factory image with separate compiler caches. The verifier checks factory byte preservation, the new JAL destinations, the preserved watchdog body, 59 source hashes, and the unlinked physical transaction backend. The container round trip used 2,753 wire packets. The offline bootloader model wrote 603 256-byte blocks across 38 sectors, with 200 bytes of zero padding and a 1,280-byte erased tail. It restored an independent stock backup after damage to the modeled active header. These are model results.

Image SHA-256 `abb3b125468ab8f13eeb69c2f5375e9cd7d3ef4664ffd48d10e19ad8efb7e265` and payload CRC-32 `27853BA3`. ELF SHA-256 `7d502e10c50ae97f0f2357c68b4780beecb70ff203ef60249cc1ad403ab32447`.

## Physical validation still required

- Confirm updater acceptance, erase footprint, and independent stock recovery on a recoverable keyboard.
- Compare native scan invocations with a trace across idle, sustained typing, and each controller mode. Check timer behavior through suspend and flash operations. Establish an ADC/DMA acquisition generation before attempting a complete-matrix frequency measurement.
- Trace EP1 and every EP2 report format under normal submission, held PRIME, late completion, stuck FLUSH, and USB reset. Locate and fence all task and ISR buffer writers and distinguish descriptor generations before changing native recovery.
- Capture boot and NKRO at the host for the original hold-W, Fn1, F1, release-Fn1 and release-W sequence. Require zero premature W releases, correct surviving modifiers, and final key-up in both personas. Measure additional timing overhead and verify Rapid Trigger and SOCD behavior on the device.

No hardware was flashed or measured. The local development flow still asks for user confirmation.

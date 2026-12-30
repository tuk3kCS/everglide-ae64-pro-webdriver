# AE64 Pro v0.20.1 USB wake candidates

**Offline development builds.** Both passed the [linked verification suite](verification.json). Physical USB wake, DMA timing and recovery still need testing. The Web Driver recognizes the two identities and keeps the existing per-variant settings restrictions. The manual development flasher lists SOCDv2 under **Custom firmware** and non-SOCDv2 under **Experimental builds**. Both require an exact hash match, a saved USB preference and both confirmed startup checks on profile 1. Neither has general release approval.

| Variant | Identity | SHA-256 |
| --- | --- | --- |
| [SOCDv2](AE64-Pro-v0.20.1.candidate) | 0.20.1.0 | `be40f73b1ab0353d09e481af5adb79dbe8711ac920959226bf3aa78608424875` |
| [Non-SOCDv2](AE64-Pro-v0.20.1-non-SOCDv2.candidate) | 0.20.1.1 | `cff7405ac753d7defc7b4d8f107f2bc7b8c71c143c1e648c2c22e4acff4f502b` |

Both are based on this repository's [v0.20 pair](../v020/README.md) at `167aabe5f8be21f8cdaaca8354d3e3aa9c8d51ed`, using XS117 factory v0.1.3.0. The [SOCDv2 manifest](build-manifest.json) and [non-SOCDv2 manifest](non-socdv2-manifest.json) pin the individual parent images, hook bytes, toolchain, sources, overlay and final outputs. Each 210,096-byte image adds 1,216 bytes, expanding the calculated footprint from 51 to 52 sectors. The application bank stays at 256 KiB. The overlay uses 56 bytes of volatile state at `0x8c23c…0x8c273`. Total custom static RAM is 5,624 of 6,144 bytes, leaving 520. Heap remains 10,240 bytes. The leaf hooks add no stack frames. Stack high-water and electrical performance are unmeasured.

## What changed

The affected Windows 11 system used USB 2.0, Managed USB and standalone lighting. Short sleep worked. Long sleep could leave the keyboard dark and unusable after waking the PC another way. No trace from that PC establishes a single root cause.

[The comparison](verify_compare201.py) reproduced three failure paths in the linked v0.20 applications with synthetic inputs. A stuck Force Port Resume bit reached the terminal wait at fault `0x10b`. A rejected request entered the USB reinitialization path after one second. When the controller cleared the bit without a host resume, the application could mark itself online after five seconds.

[The wake hooks](wake.S) change regular key wake in Factory and Managed USB.

- Use the existing offline movement sample and native suspend grace. Require a configured session, remote wake permission, a suspended device and a valid running controller. Recheck permission and lifecycle after the native cleanup calls. A reset, disconnect, teardown or permission withdrawal cancels the attempt.
- Request resume once without polling or clearing the controller's signalling bit. Mask write-one-to-clear port bits. Another attempt requires a release and a new press after the 250 ms cooldown. A held key cannot continuously retrigger. An already busy port gets no additional request.
- Keep the keyboard offline until a valid resume or configuration event. A port reporting reset, forced signalling or continued suspend cannot confirm resume. An addressed device that resumes before configuration gets another five seconds for enumeration. Clearing wake permission cannot mark the device online.
- Keep the original controller-reset waits, endpoint quarantine, transfer completion, PRIME and FLUSH ownership rules. The separate reset caller still has its original terminal safety guard. A wake timeout never grants permission to reuse a DMA buffer. No new persistent writes or recovery commands were added.

## Evidence and reproduction

Use Windows x64, Python with [the pinned dependencies](../v020/requirements.txt), Zig 0.17.0 specified by the ZIG environment variable, Node, Playwright and Edge. Run in this directory with assertions enabled. Compilation needs both exact v0.20 candidates. The linked tests additionally need the matching parent ELF for symbol layout, the factory images and the private low-flash reference used by the v0.20 recovery replay. Keep that capture private. The generated wake.elf contains just the overlay.

```powershell
python -B build201.py
python -B verify201.py
python -B ../v020/verify_host.py
python -B scanner_replay.py
node check-wake.cjs
```

[verify201.py](verify201.py) rebuilds both images in memory, checks every changed byte and jump, rejects swapped or modified parents and checks the final files again after replay. A successful run writes [verification.json](verification.json). The following totals cover both variants unless indicated.

| Check | Offline result |
| --- | --- |
| [Paired comparison](verify_compare201.py) | 24 parent and 24 candidate cases after an eight-hour tick jump, both USB modes and both lamp settings. All candidate cases remained offline until a clean host resume. 40 diagnostic transactions. |
| [Wake and permissions](verify_wake201.py) | Native EP0 SET and CLEAR, stale permission, held key, delayed clearance, rollover, stale reconnect, 18 negative checks per image and monitored descriptor and register writes. |
| [Preconfiguration](verify_startup201.py) | 24 startup scenarios including address assignment, suspend, reset, rollover, configuration and the 4,999/5,000 ms deadline. |
| [Interrupts and cycles](verify_races201.py) | 72 forced interruptions and 400 cycles using tick jumps from 3 seconds to 24 hours. Each cycle runs 64 released online scans to restore the native rest estimate after resume. |
| [USB and DMA](verify_usb201.py) | Per image, 144 wait cases, 64 endpoint-direction cases, stopped clock, boot and NKRO, shared HID, linked completion preemption, XInput, 45 boot and descriptor scenarios, 12 scheduler races and all 64 offline wake keys. |
| [Recovery](verify_recovery201.py) | Captured loader with modeled flash. 14 completed transfers, 38 interrupted restores, two bad CRC restores and two cases staying in recovery when both copies were invalid. Low flash and staged backup preserved. |

Separate trapping UBSan runs of the unchanged v0.20 native transport models passed 139,484 Managed, 139,715 diagnostics, 139,683 deferred and 252,176 auxiliary assertions. [The browser test](check-wake.cjs) uses mock devices to exercise both versions, timeouts, late open, failed close, multiple devices and the downloaded log.

## Physical validation still needed

Open [AE64-Wake.html](AE64-Wake.html) locally in Edge or Chrome on the affected PC with the Web Driver closed. Capture a baseline on v0.20 if available. Keep the same USB port and repeat short and long sleep, once waking with the PC power button first and once with the AE64 first. Capture the result before unplugging the keyboard. Check typing, lighting, rollover and controller input after resume. Compare Factory and Managed USB with standalone lighting on and off.

On v0.20.1 the read-only AGP1 command `0x42` returns a 44-byte payload with schema 1 and ten little-endian 32-bit counters in the order shown by the page. A signal counts a controller write. It cannot establish that Windows received a wake request. Power loss clears the counters.

Actual host power, wake authorization, controller pulse timing and interrupt delivery remain unverified. A port that stays busy or never supplies a clean resume or reconfiguration can still leave the keyboard offline. The replay advances modeled time and cannot measure real sleep duration, current draw or physical transfer ownership.

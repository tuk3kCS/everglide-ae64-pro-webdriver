# v0.17 Endgame managed USB recovery

This report separates the bootloader decisions established offline from the recovery access still needed on an AE64 Pro. The revised candidate combines `travel-math input-concurrency native-usb`. The USB-only image remains a diagnostic control. The candidate preserves the application container bank at `[0x80020000, 0x80060000)` and the updater backup at `0x80060000`. The low-flash bootloader V1.0.4.0 and its configuration are outside the application update. [Bootloader readback](../protocol/BOOTLOADER_READBACK.md) · [Firmware update protocol](../protocol/FLASH_PROTOCOL.md)

## What the captured bootloader does

The replay uses the captured low-flash image identified by SHA-256 `29dc1a39f1ee6c0cacde9a3f9f0d24e36cd147730ae9821ef90199ef5ac90a86`. It executes the real RV32 transfer handlers, validator, startup dispatcher and handoff instructions. NOR erase, program and read operations are modeled, and the handoff's cache-control helpers are stubbed. An update marker enters recovery and leaves the backup bank intact. The startup dispatcher then follows these decisions on ordinary boot. [Replay implementation](../tools/bench_v017_boot_validation.py)

| Active bank | Backup bank | Observed decision |
| --- | --- | --- |
| Valid | Valid | Launch active without copying the backup |
| Invalid | Valid | Erase and restore the modeled active bank from backup, then validate and launch |
| Valid | Invalid | Launch active |
| Invalid | Invalid | Stay in recovery without restoring either bank |
| Valid CRC with an application entry that loops | Valid | Transfer control to the application on both modeled power cycles |

For the last row, the replay derives a test-only image by replacing the candidate's first instruction with a self-loop and recalculating its CRC. The unmodified candidate separately reaches its application entry. The loop demonstrates that the captured boot dispatcher can transfer control repeatedly to an application that will never initialize USB. The simulator covers the dispatcher and transfer of control. Physical watchdog operation, ROM behavior, board timing, and a host-visible recovery interface need hardware evidence. The replay seeds a known v0.16 backup to exercise the restore path. The content and validity of a particular keyboard's backup must be established separately. [Captured validation and restore logic](../protocol/BOOTLOADER_READBACK.md#startup-and-restore-decisions)

## Native USB waits that remain

The managed three-attempt FLUSH recovery is bounded. It may stop submission and retain ownership when the controller fails to go quiet. The existing native bus-reset and endpoint-close paths can still block if the hardware status they poll never changes. The linked replay checks normal return and stuck-register cases against the exact application image. The instruction budget limits the emulator, while the captured routines have no counters or escape branch in those waits.

| Native path | Observed instructions | Condition that holds execution |
| --- | --- | --- |
| Bus-reset notification and reset helper | IRQ calls event 1 at `0x80030436`, then `0x8002FD08` at `0x80030440`. The lower helper at `0x80034D1C` polls PRIME at `0x80034D52–0x80034D56` and FLUSH at `0x80034D5E–0x80034D62`. | PRIME stays set, or FLUSH fails to clear after the all-endpoint write. Descriptor reinitialization is reached only after the helper returns. |
| Direction-specific endpoint close | `0x80034EA8` requests FLUSH, waits at `0x80034EC6–0x80034ECC`, then reads STAT at `0x80034ECE` and loops back if that direction remains active. | The FLUSH bit never clears, or it clears while STAT stays set and the close repeats. |

The vendor SDK's endpoint-close routine uses the same form of FLUSH and STAT polling. The synthetic fixtures reproduce a blocked reset with EP2 IN PRIME or FLUSH held and a blocked close with EP2 IN FLUSH or STAT held. They do not establish that the peripheral will get stuck on a real board. [Factory ownership boundaries](V017_USB_DMA_OWNERSHIP.md#irq-capture-and-lifecycle) · [HPM USB endpoint close](https://github.com/hpmicro/hpm_sdk/blob/v1.13.0/drivers/src/hpm_usb_drv.c#L253-L275)

## Independent recovery and its entry prerequisite

Once the second-stage USB recovery interface enumerates, transfer can proceed without the keyboard application or its USB stack. Use the Web Driver's **Connect keyboard** flow on the Firmware page and select the intended physical board. Check the recovery run mode `0xFF` and AE64 Pro board ID `0030000A` before selecting firmware. Recovery DeviceInfo supplies a zero-filled serial, so identify the intended device by isolating it from other connected keyboards. Select the pinned factory v0.1.0.0 application image with SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`, then review the identity, size and hash before manually starting the complete transfer. Leave USB connected through validation and restart. Verify factory identity and normal typing after reconnection. [Factory image](../../../firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin) · [Web Driver recovery flow](../../../README.md#firmware-updates-and-recovery)

Entry into that mode remains the missing hardware prerequisite for a failed, CRC-valid application. The Web Driver's normal update entry requires a responsive application to request bootloader entry. The manufacturer's manual documents the web configurator. The HPM5300 evaluation-board guide separately documents access to serial boot and ISP on the evaluation board. Neither supplies a verified cold-entry procedure for the production AE64 Pro PCB. A board-specific service procedure must establish the PCB revision, boot-mode access, electrical interface and supported service tooling on a spare unit before a physical test relies on it. First prove that the independently invoked interface is reachable while the application USB stack is unavailable, then verify a complete restoration to the pinned factory image. Physical independent entry and restore remain unverified in this work. [AE64 Pro manual](https://ae-pic-a1.aliexpress-media.com/kf/S4f4d216f61c8447db0da46cd996c1bc5g.pdf) · [HPM5300 evaluation-board guide](https://hpm-sdk.readthedocs.io/en/v1.11.0/boards/hpm5300evk/README_en.html#dip-switch)

## Physical bench qualification

| Test | Pass condition |
| --- | --- |
| Recovery baseline on an independently recoverable spare board | Record the PCB and chip revision plus factory image and recovery identity. Preserve the board's flash backup and settings before writes. Confirm independent entry and restore with the application USB stack unavailable. |
| Compare USB-only and combined images | Record each SHA-256, host and hub, port speed, polling settings, and active USB persona. Reproduce identical input traces with rapid key transitions, held modifiers and concurrent mouse and media reports. Compare scanner time, report arrival rate, EP1 and EP2 queue depth and high-water marks, and host input loss or duplicates. |
| Late IRQ and hardware DMA ownership | Use an external USB capture and supported controller instrumentation. Interrupt or suspend around PRIME, retain both managed endpoints while unrelated EP0 and EP3 work completes, and test a close and reopen. No buffer reuse before hardware writeback or a verified quiescence boundary. A late completion cannot deliver a stale motion report or advance a reopened queue. |
| Lifecycle and saturation | Verify boot/NKRO transitions, hard unplug, bus reset, configuration, suspend/resume and Xbox persona changes. Old presses, modifiers and media commands never cross an invalidated session. Current keyboard state is reconciled on the new connection. Held-key release and media/mouse button recovery still reach the host under concurrent traffic. |
| NOR update and restoration | On the spare board with proven independent entry, verify actual program limits, power-loss behavior, resume via the documented full update path, and restoration of the known-good factory image. Confirm any backup claims with that board's own captured backup. |

No hardware USB operation or flash command is performed by the replay. Physical DMA writeback, controller timing, actual flash interruption behavior, and independent entry on the AE64 Pro remain separate qualification steps.

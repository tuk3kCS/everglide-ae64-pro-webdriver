# AE64 Pro v0.13.a USB startup fallback

Based on v0.13 reliability. DeviceInfo identifies this build as `0.13.1.0`. The candidate replaces one failed USB startup with a keyboard-only attempt. The application must reach its native USB callbacks and scheduler for this feature to run.

[Candidate image (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/custom/ae64-xinput/v0.13.a/AE64-Pro-v0.13.a-startup.candidate) · [Build manifest](../../../firmware/custom/ae64-xinput/v0.13.a/build-manifest.json) · [Regular verification](../../../firmware/custom/ae64-xinput/v0.13.a/verification.json) · [UndefinedBehaviorSanitizer](../../../firmware/custom/ae64-xinput/v0.13.a/verification-undefined.json) · [AddressSanitizer](../../../firmware/custom/ae64-xinput/v0.13.a/verification-address.json)

## Startup behavior

1. Power-up honors the saved Xbox USB setting. With Xbox enabled, the application waits for a native USB bus reset as evidence of an attached host. VBUS power alone leaves the saved persona active.
2. After that reset, the host has five seconds to configure the device. Additional awake resets share the same deadline. A suspended attempt waits for resume or a new reset, which starts a fresh five-second window. Once normal USB has configured, later suspend, resume, or bus reset events do not start new startup watchdogs.
3. If the deadline expires while the bus is awake, the firmware schedules a single retry. A late configuration can still cancel the retry before the controller detaches. The retry uses v0.13's existing bounded USB disconnect and endpoint-flush sequence. Only after old transfer activity clears does the firmware expose the keyboard-only descriptors. If the flush fails, the original persona is restored and the startup retry is exhausted. If keyboard-only configuration also times out, the firmware stays available in that persona for a later host connection.
4. The startup path keeps the saved Xbox preference, its revision, and profile flash intact. A fresh firmware boot uses the saved preference again. No flash write, application reset, bootloader entry, or backup copy is part of the retry.

The native callback reports reset as event 1 and configuration as event 7. The scheduler uses the same millisecond counter and interrupt ownership rules as v0.13. [Native USB and clock evidence](V013_RELIABILITY.md#native-abi-and-synchronization)

Read-only AGP1 command `0x2C` takes an empty payload and returns `[1, state]`. States are 0 inactive, 1 waiting for a bus reset, 2 waiting for USB configuration, 3 retry in progress, 4 original USB configured, 5 keyboard-only retry configured, and 6 retry timed out or could not drain. Diagnostic state is available once the vendor USB interface can communicate.

## Image-size limits

| Measurement | Bytes |
| --- | ---: |
| v0.13 candidate | 146,856 |
| v0.13.a candidate | 147,248 |
| Project flasher and candidate build limit | 148,480 |
| v0.13.a headroom under the project limit | 1,232 |
| Largest container observed in a previous physical capture | 149,416 |
| Active flash bank, including its 4 KiB container header | 262,144 |

The 148,480-byte limit comes from the project's v0.12 release footprint. Offline disassembly of the captured V1.0.4.0 second-stage bootloader shows a transfer-position check keyed to `0x40000` at `0x800050B4–0x800050BC`. That is also the size of the active bank and the span of the validated backup restore. Those observations establish a bank boundary. They leave the largest safely installable image and interrupted-update behavior unverified. The host remains responsible for enforcing the application bank boundary, including the final 256-byte program block. For v0.13.a the padded write ends at `0x80044000`, below the active bank end at `0x80060000`. [Bootloader trace](../protocol/BOOTLOADER_READBACK.md) · [Physical readback](../hardware/PHYSICAL_FLASH_READBACK.md)

The candidate adds 392 bytes to v0.13. Linked static use stays at 3,152 of 4,096 reserved bytes. The largest decoded custom call chain remains 2,016 bytes. SHA-256 is `c13569057cbce27944ec29daf310ab6d9d1b67c7fdbaaf1219d1a05b35a1c125`. The payload CRC-32 is `8D95B8D7`.

## Verification and hardware scope

The image rebuilt byte-for-byte from the pinned factory binary with Zig 0.17.0. The complete host suite passed normally and under both sanitizers. The USB suite ran 15,471 checks, including charger-only startup, five-second expiry and timer wrap, repeated reset, sleep/resume, late configuration, DMA drain, descriptor change, flush failure, no retry loop, and unchanged profile flash and preference. The Web Driver tests exercise both pinned candidates in the local manual test flow. They verify transfer of the exact image, rejection of altered images, and identification of the matching application after the simulated restart.

The retry can recover from some failures to enumerate after a bus reset. A firmware hang before startup, a failure to reach the scheduler, and a broken physical USB link still require an independent recovery method. Physical startup, suspend, descriptor behavior, and rollback were not validated on hardware. The local Web Driver lists v0.13.a as a manual test. Use **Choose local firmware**, select the original `.candidate` linked above, then review the target and confirm the test. The normal release list contains the bundled current and factory images.

# AE64 Pro v0.19.1 emergency recovery

**Status — partially resolved, with documented limitations.** The captured V1.0.4.0 loader can recover several invalid images without running the installed application. No independent route has been demonstrated for a valid-CRC application that stops responding. This is a development candidate. No hardware recovery or installation was performed during this verification.

## What to do if the keyboard stops responding

1. **If an update is still running, keep power and USB connected.** Capture the displayed stage, byte count and errors. Avoid starting a second writer. If the keyboard no longer responds after the operation ends, disconnect other AE64 Pro keyboards before proceeding.
2. **Try the application Safe Mode once.** With power disconnected, hold Esc and Space fully down and reconnect directly to a known-good USB port. Keep holding both through startup. If detection and subsequent initialization work, the keyboard uses Factory USB and hides the controller for this session. A saved Managed preference survives. A cold boot with both keys released can select it again. A partial press or invalid proof can also select Factory USB. That does not prove that the chord succeeded.
3. **If the application connects**, save diagnostics before making further changes. In the Web Driver, use the firmware page to select the approved AE64 Pro factory application for board `0030000A`. Review the exact version and warnings, then use **Flash factory firmware**. An older base may load defaults. Back up profiles and calibration if possible. Split RGB data may be outside the JSON backup.
4. **If only the factory recovery device connects**, use **Allow recovery keyboard** and select the intended physical unit. A blank bootloader serial prevents a reliable identity match during transfer. Keep all other AE64 Pro units disconnected. Use the approved factory rollback image. The recovery device cannot supply Endgame qualification. After restart, verify the original application identity and basic keyboard operation.
5. **If neither device appears**, stop repeated flash attempts and seek manufacturer service. Esc + Space depends on a running application. A reset alone can keep selecting the same broken image. Do not short pads, alter protection settings, corrupt the active image, force a boot marker, write a flash dump or install a bootloader through the application updater.

Keep the original application serial privately, the firmware version and image hash, USB preference, recovery status and reason, diagnostics export, OS device list, port and cable used, upgrade progress and timestamps. Note whether the device appeared as the application or recovery HID. Record which keys were held. Redact device identity before sharing logs publicly.

## Qualification before an Endgame installation

The experimental v0.19.1 installer allows direct upgrades from running custom v0.16.2 or newer, including v0.18 and v0.19. It skips the recovery record and preference check. This provides no assurance that Safe Mode works. To establish recovery proof from scratch, use v0.16.2. In Diagnostics on the same physical keyboard, set manual Esc and Space thresholds against valid calibration, save the USB preference, then complete both independent cold starts in order. Verify normal startup with both keys released, then verify a cold startup with both fully held. The proof is tied to the device, threshold data and calibration. A backup, an earlier serial or the fact that Factory USB works cannot replace either confirmation.

The driver retains repeated live identity checks and exact image approval. Firmware startup still validates recovery settings before enabling Managed USB. If a record is stale or invalid, requalify through v0.16.2. This guide does not authorize v0.19.1 for flashing.

## Coverage matrix

The USB column describes what is required for the stated intervention. A boot decision or local bank copy runs without a host. Subsequent configuration and reflashing require functioning hardware, host access and the corresponding USB stack. Every row still requires physical verification. Offline checks use the actual instructions with modeled environmental inputs.

| Failure | Expected path | Application required? | USB needed | Factory loader coverage | Offline evidence | Physical check |
| --- | --- | --- | --- | --- | --- | --- |
| Managed USB stops after startup | Cold start holding Esc + Space, then rollback | Yes, on next start | Factory application | No liveness test | Chord and descriptor selection | Required |
| Managed USB stalls in initialization | Same chord may avoid Managed on next start | Yes | Factory application | No | Injected stall and separate forced path | Required |
| Native USB initialization stalls | Both USB personas share native initialization. Seek independent service if neither connects | Yes for Safe Mode | Native controller or external service | No for valid CRC | Both personas stalled at native entry | Required |
| Recovery detection fails | Invalid, timed-out or uncertain samples select keyboard-only. A detector hang has no automatic escape | Yes | Factory application | No | Timer, ADC, DMA, UID and stall cases | Required |
| Calibration load fails | A returning invalid loader can lead to indeterminate selection. A hang precedes detection | Yes | Factory application if available | No | Loader rejection, changed bottom and injected stall | Required |
| Profile load fails | Early native loader must return. Forced mode defers optional profile decoding | Yes | Factory application if available | No | Native loader stall and decode order | Required |
| Optional peripheral stops initialization | A stall in shared RGB startup can still prevent USB. A late profile hang can prevent command servicing | Yes | Application if available | No | Injected early RGB and late profile stalls | Required |
| Hang before detection | No proven keyboard shortcut. Esc + Space is never sampled | Yes for chord, unreachable | External service unknown | No | ADC setup and entry stalls | Required |
| Invalid active CRC | Restore a valid backup, otherwise offer recovery HID | No for decision | None for restoration, recovery HID for replacement | Yes | Pinned RV32 decision | Required |
| Valid CRC but unresponsive application | Try chord only if startup can reach detection and complete. Otherwise manufacturer service | Yes for chord | Independent route unknown | No | Repeated handoffs into synthetic stalls | Required |
| Corrupt active, valid backup | Automatic erase, copy and revalidation of backup | No | None for copy | Yes | 1,024 modeled page writes | Required |
| Both banks invalid | Bootloader chooses recovery branch | No | Recovery HID | Yes, subject to intact loader and USB | Branch reached before physical enumeration | Required |
| Interrupted update or restoration | Next start depends on surviving header and CRC. A valid active image can win even during a partial copy | No for decision | Recovery HID if both invalid | Conditional | Eleven modeled interruption points | Required |
| Corrupt recovery settings | Refuse Managed, use temporary keyboard-only persona, requalify | Yes | Factory application | No | CRC, unconfigured limits, UID and stale proof rejection | Required |

## Why the current bootloader cannot guarantee rescue

The [byte-matched reconstruction](../../bootloader/README.md) and [low-flash readback](../../../docs/firmware-research/protocol/BOOTLOADER_READBACK.md) cover 128 KiB starting at 0x80000000. The reference SHA-256 is `29dc1a39f1ee6c0cacde9a3f9f0d24e36cd147730ae9821ef90199ef5ac90a86`. Its entry at 0x80003000 establishes CPU, memory and interrupt state. The boot main routine initializes the platform before calling the decision function at 0x80004E8A from 0x8000504C.

* The loader requires a valid board configuration magic at 0x8001F000. The application update marker causes a header-sector erase and entry into recovery. This path requires the request to have been made successfully. It is not a manual recovery button.
* Otherwise the selector checks the active header magic, board ID and declared payload CRC. A valid active image goes through 0x80004E42 to 0x80021000. That decision does not require backup validity or host acknowledgement.
* On active validation failure the loader checks the backup at 0x80060000. If valid, it erases the 256 KiB active bank, copies the entire backup in 256-byte writes and rechecks the restored application. Failure to select a valid image leads to 0x8000505E. The normal update simulation changes only the active bank. The backup version and usability on any particular physical unit are unknown.
* In the captured decision flow no key state, consecutive failure counter, reset-cause condition or application-health handshake precedes this handoff. Native endpoint timeout handling is not an independent hardware watchdog. No demonstrated watchdog path chooses a different image on the next reset. A hardware watchdog that merely resets the processor would face the same valid image again.
* No retained flag with verified ownership, reset persistence, integrity checking and one-shot consumption was found. The application clears its startup state. An ordinary RAM flag, a speculative register or a fault-time flash write is unsuitable for selecting a recovery persona. No automatic reboot loop, retained flag, bootloader change or protection change was added.

The MCU's internal ROM is outside the flash capture. The [HPM5301 evaluation board guide, section 2.1.6](https://doc.hpmicro.com/Public/Uploads/uploadfile/files/20240620/HPM5301EVKLiteUGV1.0.pdf#page=10) describes USB and UART ISP. The [HPM SDK board documentation](https://hpm-sdk.readthedocs.io/en/v1.8.0/boards/hpm5301evklite/README_en.html) also describes evaluation-board ISP selection. Neither establishes the exact AE64 Pro board routing, strap accessibility, ROM permissions, reset behavior or safe recovery procedure. No verified manufacturer-specific emergency chord independent of the AE64 application is available here.

## Startup dependencies and changes from v0.19

Offsets below include the application header at 0x80020000. [recovery_port.py](supervised/recovery_port.py) generates the changed C from the original Endgame source.

1. The native loader at +106B6 calls +D9CE, including calibration +D504 and the profile path +D2AC. The custom Fn hook now returns immediately after the original native load when the board is not yet initialized. Previously it decoded both optional RGB extensions before the recovery detector, then decoded both again at USB setup. Runtime profile changes retain the initialized path.
2. +106BA calls +15960 for acquisition setup. Only after this stage are the live ADC rings available. +106BE is kept as the first supported detection point. Moving the decision before calibration and ADC readiness would replace sensor evidence with a guess. UID, record integrity, threshold, progress and sampled-depth checks remain in place. Uncertain readings cannot enable Managed USB.
3. Custom and native RGB setup still follow the decision. The stock path includes shared peripheral configuration. Removing it without evidence of independent operation would introduce a new dependency risk. A full stop here can still prevent enumeration.
4. +106C2 enters the native USB path. On forced keyboard-only boots, the board port sets up descriptors, saved preference metadata, configuration callbacks and required endpoint state first. It postpones gamepad and Fn/Main RGB profile decoding until +1347E returns success. A failed native initializer skips the optional decoders. The normal path, including a saved Factory preference with valid proof, preserves its original order. Vendor requests are serviced by the worker at +105EC, created after this startup path at +106EA. Neither successful PHY initialization nor descriptor setup proves that worker is alive.
5. The selector, proof and saved preference are distinct. Invalid proof can report a normal raw key verdict while still forcing keyboard-only. Use both mode and validated proof. No extra static state, recovery flash format or new native branch site is required for these changes.

## Reproduce and qualify

After the final build run `python -B supervised/verify_recovery.py`, `python -B supervised/verify_emergency.py` and `python -B supervised/verify_platform.py`. The [emergency report](supervised/emergency-results.json) and [platform report](supervised/platform-results.json) record the tested candidate SHA-256. The bootloader input must match the pinned readback exactly.

The pinned decision code runs with host-modeled NOR, cache and diagnostic services. Interruption tests preserve selected prefixes of erase/program operations during an application update and backup restore, then restart with fresh RAM. Real NOR may leave different patterns. A complete CRC-covered payload may be accepted even if the remaining bank tail was not copied. The tests assume a well-formed bounded header or a selected invalid marker. They do not prove safety for every malformed header.

Ten in-memory fault fixtures replace one instruction with a self-loop and repair the payload CRC. Two fresh boot decisions per fixture select that image. Separate application slices execute 128 visits at each stalled instruction. These are controlled fault injections with discrete startup boundaries, not full cold boots through a physical ROM. No damaged artifact is written to disk or hardware. Sensor, ROM identity and USB return values are synthetic.

### Physical qualification priorities

1. Obtain a manufacturer-supported independent recovery route for this exact board and demonstrate it on a spare unit before testing risky images. Confirm a known-good application rollback, identity behavior and an independent way back from an unresponsive active image.
2. Qualify v0.16.2 on that unit, document both cold starts, then repeat ordinary and Esc + Space starts from both saved preferences. Check actual enumeration, vendor commands, XInput absence in Safe Mode and unchanged preferences after power cycling.
3. Measure startup timing and controller behavior under cable changes, rapid power cycles and initialization failures. Confirm profile loading after successful native initialization and no pre-decision optional profile reads.
4. Interruption tests on physical flash require a separate controlled plan, explicit authorization, an independent restoration method and a spare board. Do not perform them on the user's primary keyboard.

A future independently reviewed loader could provide a documented hardware-forced recovery mode or a bounded trial boot requiring a health acknowledgement. Such work requires separate authorization, confirmed storage ownership and rollback qualification. No such mechanism is part of this candidate.

# v0.16 Profile Cycle

Profile Cycle is the assignable ordinary keymap action `0xF204`. It accepts a resolved native logical press, queues it on the keyboard, then rotates the selected onboard slot from 1 through 4 and back to 1. It requires no Web Driver connection, default key or extra flash write.

## Factory action and profile lifecycle

The pinned AE64 Pro factory image uses board `0030000A` and SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. Its special-action dispatcher at `0x80025370` screens calibration and the alternate native lock condition before looking up a code in the 84-entry table at `0x80038970`. The key processor calls it at `0x80026AC2`, with the resolved action and physical record. The dispatcher passes the record to the selected handler.

The `0xF204` entry begins at payload offset `0x17990`. Its pointer at `0x17994` is `A6 4F 02 80`, which targets a two-byte immediate return. The candidate changes only that pointer. Both factory OS-bank four-layer default maps contain zero `0xF204` entries. The other two raw occurrences of the byte pair are unaligned inside executable code. The archived project did not identify a dependent assignment. A private profile explicitly storing the formerly inert code will acquire the new behavior when loaded on the candidate.

| Action | Pinned stock handler |
| --- | --- |
| Profile 1, `0xF205` | `0x80024D70` |
| Profile 2, `0xF206` | `0x80024DA8` |
| Profile 3, `0xF207` | `0x80024DE0` |
| Profile 4, `0xF208` | `0x80024E1A` |

All four handlers read only byte 9 of the supplied record and require event 1. On acceptance, they set `0x82BA8`, request the normal global save and profile load with bits `0x88` in `0x8D2D4`, set the respective indication bit and queue an internal `02 03 01` active-profile read at `0x8002E4B2`.

The candidate interposes on the original deferred call `0x8002E8B4` with exact stock bytes `EF D0 5F C1`. The native input and vendor service have run before this call. A qualifying Cycle request invokes the corresponding factory handler with a local event-1 record. The wrapper then invokes the original `0x8002C4C8` in the same task iteration. At most one queued Cycle request is consumed per iteration. The factory deferred routine still saves through its own paths, clears native Fn and ledgers under its existing conditions, loads the profile's settings and macro records and reaches the existing custom Fn, Main RGB and gamepad loaders through `board_fn_load_hook`. Native direct preset actions retain their original dispatch and timing.

## Logical lifetime and configuration conflicts

Cycle ownership is keyed by the exact 64-source physical record identity. Event 1 with the native logical latch set may consume a press, while event 2, idle and release cannot request a cycle. A request rejected by conflicting work still consumes the current physical press. That prevents a long hold from performing an unexpected delayed switch.

A narrow hook at `0x80027BF4` replaces the factory bytes `EF E0 7F FA`, a call to an immediate return. At this site the native scanner passes the exact record in `a0` and has calculated the logical event in `s3`. The observer takes only event 11, before the native event store at `0x80027BFC`. The key processor skips event and timed dispatch for the consumed source across the reload. It clears the Cycle mask after that release pass. Neither an idle byte nor the native reset's zero latch rearms the source. No fixed press debounce was added.

Held-source mask mutations are protected by the existing short interrupt lock. The nested ADC path may publish an event byte at `0x80026E38` and observe policy via `board_advanced_key_hook`. The native advanced helper's ordinary-action call at `0x80026B7A` goes to `0x80025778`, whose action classes cannot dispatch a special `0xFxxx` code. The task's Cycle suppression prevents the consumed source's ADC advanced dispatch from rearming its record. The observer runs on the scanner path and uses its resolved release. The change introduces no profile-loader call from ADC context.

Physical Cycle rejects conflicts with calibration, USB suspend and persona changes, incomplete custom uploads, a queued native profile or save operation, and native delayed-save deadlines. Legacy native mutation packets establish a five-second hold-off from the last recognized write. Reads do not extend it. This holds the original active slot through a legacy write sequence and lets existing deferred saves finish. Explicit factory preset actions continue to behave as before.

Both driver editions can reserve the active slot while applying configuration. The volatile AGP1 `0x3D` exchange uses protocol version 1, operation at byte 8, payload length 5 at byte 9, expected slot at byte 10 and an independent nonzero little-endian 32-bit token at bytes 11–14. Operation 1 acquires or renews the reservation, and 0 releases it. The response echoes bytes 0–7, returns a status at byte 8 and has zero response payload. A second owner cannot revoke the first. Reservation expiry is five seconds of inactivity, with unsigned clock wrap. This guards the new physical Cycle action. Direct native preset actions are subject to the existing active-slot verification of the Web Driver.

## Replay evidence

The C lifecycle suite ran 19,799 checks under standard WASI, UBSan and native Windows ASan. It models all four rotations, long and rapid holds, logical rearm, alternate destination bindings, Main and Fn1–3, multiple keys, legacy and leased writes, suspend/resume and restart. The linked RV32 replay executes the native special dispatcher, factory selection handlers, deferred service and profile-keymap loader. It covers twelve rotations per USB persona, Fn1–3 native transparent resolution, pending distinct sources, held-source rebinding and all four direct native presets. It models physical scanner event inputs, native lighting and macro I/O, persistence calls and the ROM flash read. Real sensor, flash and USB behavior require a user-confirmed physical trial. [C regression](../../../firmware/custom/ae64-xinput/source/board/test_profile_cycle.c) · [Linked replay](../tools/bench_native_profile_cycle.py)

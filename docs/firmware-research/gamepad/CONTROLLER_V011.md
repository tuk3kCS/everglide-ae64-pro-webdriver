# AE64 Pro v0.11 — Controller & Gamepad Enhancement

This checkpoint covers Stage A and the transport work in Stage C. Stage B's independent digital actuation and relative ranges, Stage D's filtering and per-binding fault reporting, and Stage E's preview and persistence workflow remain open.

The baseline is `c3c600e4b733375177bb4bcd5e5799755c30be55`. Both checkpoints use Zig 0.17.0 and factory `XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin`, SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. The branch is `firmware/v0.11-controller`. Stage A was checkpointed at `187ab35`.

## Implemented behavior

| Area | Behavior | Source |
| --- | --- | --- |
| Persona switching | Retains the previous descriptors and transfer ownership on a failed flush, restores the prior suspend state, and reports the failure. After quiescence, the next persona remains pending until the native USB configuration event. Timeout reporting distinguishes the active descriptor persona from the already saved next-boot preference. A late native configuration event can clear an enumeration timeout. | `board/board_port.c` (`usb_switch_request`, `usb_switch_tick`, `event`) |
| Keyboard rearm | A held physical key leaving controller-only suppression stays blocked through the native release pass. The gate uses existing native press state and exact physical source identity. | `board/board_port.c` (`capture_keyboard_rearm`, `keyboard_suppression`, `board_key_process_hook`) |
| Controller transport | An eight-entry queue holds observed button and D-pad snapshots. The scheduler combines the oldest queued digital state with current analog values. It leaves the head in place until the native IN completion callback and never rewrites the DMA-owned report. If the queue fills or its oldest entry exceeds 40 ms, it drops the backlog and resynchronizes to current state. Fault, profile, mapping, and USB transitions clear the backlog. If an active report was accepted before a fault, the next available submission is neutral. | `board/board_port.c` (`capture_digital_transition`, `discard_digital_queue`, `in_complete`, `board_scan_hook`, `board_schedule_hook`) |
| Cadence | The controller uses 1, 2, or 4 ms submission intervals, corresponding to 1000, 500, and 250 Hz targets. A missed slot does not cause a burst. The native millisecond clock and USB endpoint configuration are retained. A busy endpoint limits throughput. | `board/board_port.c` (`controller_report_tuning`, `board_schedule_hook`) |
| Transactions | The upload engine uses a 26-byte receipt bitmap for its 208-byte staging data. An exact retransmission is accepted. A conflict rejects the entire overlapping chunk before any bytes are edited. | `include/ae64_gamepad_protocol.h`, `src/ae64_gamepad_protocol.c` |
| Web Driver | Capability-gated diagnostics, persona failure feedback, and a session-only report target control. Precision and Progressive use the existing four-point curve format. Aggressive retains the existing Aggro preset's points. Existing custom curves are loaded as stored. | `js/gamepad/{model,protocol,studio,template}.js`, `js/app/gamepad-usb.js` |

Digital actuation still uses the native pressed-state bit. The existing global calibration fail-safe, 50 ms watchdog, calibrated travel input, absolute ranges, curve interpolation, and release-to-rearm rules still apply. The native callback exposes an endpoint and byte count. This build uses the completion notification to retire a transfer and does not infer host consumption or success status from the count. The Web Driver reports sampled callbacks per second separately from the requested submission target.

Persona preference persistence still precedes detachment. After an ACK or flush timeout, the current USB configuration can differ from the next boot. The diagnostics expose both values. The existing profile save erases and reconstructs the shared allocation and is not power-loss atomic. There is no new flash allocation or on-disk format.

## Wire interface

The 64-byte AGP1 wrapper and AGC2 format remain in use. Commands `10:20–27` retain their wire layouts. The DeviceInfo extension reports v0.11. The factory identity and descriptor cache identifiers retain their existing roles.

INFO capability byte bit 6 advertises diagnostics. Bit 7 advertises report tuning. The new commands use the existing version-1 AGP1 wrapper. All offsets below are relative to the reply payload. Multi-byte fields are little-endian.

| Command | Request payload | Successful reply |
| --- | --- | --- |
| `10:28` Diagnostics | Empty | 45 bytes. Byte 0 schema version 1. Bytes 1–8 hold profile, controller mode, active USB visibility, target visibility, saved visibility, phase, outcome, and release-wait flag. Nine u32 words starting at byte 9 hold evaluations, invalid frames, accepted submissions, completion callbacks, busy checks, rejected submissions, unexpected completions, watchdog resets, and USB preference revision. |
| `10:29` Report tuning | Empty to read. One byte of value 1, 2, or 4 to set the interval for the current powered session. Writes during persona transitions return conflict. | 24 bytes. Bytes 0–3 hold schema version 1, interval in ms, queue depth, and high-water mark. Five u32 words starting at byte 4 hold overflow events, discarded queue entries, expiry events, completion callbacks, and the native ms tick. Use two snapshots to estimate callback cadence. |

Diagnostic phase values are 0 idle, 1 wait for ACK, 2 wait for endpoint flush, 3 prepare detach, and 4 wait for native USB configuration. Outcome values are 0 idle, 1 pending, 2 configured, 3 ACK timeout, 4 flush failed, 5 enumeration timeout, and 6 storage failure. The legacy USB status reply maps phases into its existing 0–2 domain.

## Target build and host verification

| Measurement | v0.11-A | v0.11-C |
| --- | ---: | ---: |
| Image bytes | 147,024 | 147,808 |
| Linked executable `.text` | 27,634 | 28,418 |
| Read-only data | 604 | 604 |
| Linked BSS | 4,048 | 3,920 |
| BSS plus alignment from the reserved base | 4,080 | 3,952 |
| Writable initialized data | 0 | 0 |
| Flash packets reconstructed | 2,626 | 2,640 |

Stage A SHA-256 is `3c3e3fdd2aa71b745dadae9c177d4408dff90e641b6aa92b2ce7f6c84b50d38a`. Stage C SHA-256 is `06e6a739c432908335dffad3663a1bcc63bd0aa7bbd6fac5992c3b2c0ce50749`. The accompanying build manifests list each modified factory byte range.

The native heap remains `0x87964–0x8a95f` with 12,284 bytes. The Stage C state leaves 144 bytes after alignment within the existing 4 KiB window. An initial representation using four u16 digital fields and one u16 extremum for each of 14 controls, plus two u16 relative endpoints for each of 10 analog controls, would take 180 bytes before additional flags and configuration staging. Additional work needs a measured, more compact representation within the existing reservation.

RV32 prologue inspection found 656 bytes for the scan hook, 416 bytes for the cached evaluator, 48 bytes for the scheduler hook, 64 bytes for the vendor dispatch hook, and 368 bytes for the gamepad protocol handler in Stage C. The scan hook and evaluator together account for 1,072 bytes of direct frames on that call path, before their callees, the native caller, or interrupts. The scan and evaluator frames match Stage A. These values are static frame sizes. Peak stack occupancy under physical interrupt load remains unmeasured.

The firmware verifier checked stock signatures, patched ranges, ELF section contents, ABI, trampolines, container CRC, bootloader packet reconstruction, original RGB engine bytes, and linked memory boundaries. Host tests exercised the real compiled controller protocol, Main and Fn RGB persistence, USB ACK and flush failures, held-key ownership, all three target intervals, busy endpoints, queue ordering, overflow, expiry, and the 50 ms watchdog. The cached evaluator also passed 163,958 differential frames. The Web Driver regression suite covers stock, custom, and simulated reconnect paths.

## Remaining acceptance

Both images are target-compiled and host-tested. Hardware acceptance is pending. It includes recovery and cold boot, enumeration and persona changes through hubs, USB speed and actual host polling, completion behavior during real suspend/resume, physical keyboard responsiveness at each target, all lighting paths, and persistence after power removal. Controller input options, controller-only filtering, extended configuration persistence, and physical timing evidence are required before the full v0.11 brief can be marked complete.

The rollback archive is a repository snapshot at the exact v0.10 revision. It contains the factory input, the v0.10 binary, source, Web Driver, and release evidence. The v0.10 binary SHA-256 is `ec90108b7f9eb6c6933c185d08083c2b54eebacd901d3e8df8ece139252444da`. To roll back after a manually installed checkpoint, export the active profiles, then select the v0.10 image from the archive in the Firmware tab and use the normal reviewed flash sequence. For source rollback, use the archived baseline or its Git revision.

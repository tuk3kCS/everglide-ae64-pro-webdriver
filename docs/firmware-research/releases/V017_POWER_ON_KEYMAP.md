# v0.17 Power-on Safe Mode keymap audit

The audit uses the pinned factory application with SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. The application payload is linked at `0x80021000` and starts 4,096 bytes into the updater container.

## Action identity

The factory key processor calls its special-action dispatcher at `0x80026AC2`. The dispatcher at `0x80025370` searches 84 entries at `0x80038970`, with eight bytes per entry. The little-endian `0xF20B` representation occurs once in the factory payload, in table entry `0x800389C8`. Its pointer `0x80024FA8` leads directly to `c.jr ra` (bytes `82 80`). Alternate dispatch modes gated by native flag bits 2 and 7 bypass `0xF20B` entirely. This action has no native handler that presses a usage, updates configuration, or requests a reset. `0xF204` continues to identify Profile Cycle.

The Web Driver can therefore persist `0xF20B` using the native Main keymap record. The startup code searches the active profile's selected Windows or macOS Main map, so each profile and OS bank can retain a separate choice. Duplicate assignments in the selected map produce no configurable trigger. Assignments on other layers or matrix holes have no effect on the detector.

## Startup ordering and physical mapping

| Address | Evidence |
| --- | --- |
| `0x8002E95A` | Startup calls `0x8002C4A4` before entering ADC initialization at the instruction at `0x8002E95E`. |
| `0x8002C4AC` | Calls `0x8002C022`, which loads the global settings log at `0x800A0000`. The settings descriptor table at `0x8003ADBC` maps ID `0` to active profile byte `0x82BA8` and ID `2` to OS bank byte `0x82BA9`. The native defaults for both IDs are zero. |
| `0x8002C4C0` | Calls the keymap loader at `0x8002BE5E`. The custom build's existing Fn hook runs the original loader before applying custom lighting data. |
| `0x8002BE6A`–`0x8002BEB0` | Uses the saved profile to select the third address from that profile's row at `0x8003A58C`. It checks `0x20250508` and `0x20260929`, then copies 5,796 bytes from the record at `+8` into `0x84F28`. |
| `0x8002BECC`–`0x8002BF86` | A missing signature takes the factory-default path. In its 46-byte per-slot RAM layout, the Windows and macOS Main entries are at byte offsets `+0` and `+8`. Neither factory default contains `0xF20B`. |
| `0x8002E962` | The early RGB-call wrapper runs after the full saved keymap is present. The USB and key-record calls follow at `0x8002E966` and `0x8002E96A`. |

The keymap helper reads that existing RAM layout and the pinned `0x8003B638` selector table. The table's 64 entries other than `0xFFFF` match the separate physical layout mask at `0x8003B734`, and every valid sensor selector is unique. Escape is native row 1 column 0, slot 21, selector `0x0503`. Space is row 5 column 6, slot 111, selector `0x0701`. The Windows and macOS factory Main arrays both put usages `0x29` and `0x2C` at those positions. The fixed fallback uses these physical slots even when both keys are remapped in the current profile.

## Verification limits

`bench_power_on_keymap.py` replays the native global log decoder, profile keymap loader and linked selector with synthetic persisted settings. It models the factory ROM flash-read copy, sets aside unrelated settings loaders, and checks the results at the next startup instruction. The tests cover all 64 keys across four profiles and two OS banks, signature failures, duplicates, holes, other layers, action removal and native runtime key events with the keyboard and Xbox personas. The sensor distribution, acquisition timing and hardware enumeration require separate evidence.

The helper is read-only and validates the profile and bank indices before searching. The factory startup already dereferences the saved profile before the RGB boundary. A malformed native global record that causes the factory loader itself to fail remains outside this hook's recovery scope. The native profile format checks two signatures and has no independent integrity check for these per-key contents.

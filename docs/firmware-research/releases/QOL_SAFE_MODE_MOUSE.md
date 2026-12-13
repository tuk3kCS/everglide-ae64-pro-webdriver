# AE64 Pro v0.16.1.1 and v0.17.5.1

**v0.16.1.1 Safe Mode** keeps the v0.16.1 input pipeline and uses factory USB. **v0.17.5.1 Endgame** builds on v0.17.5 with the optimized travel calculations, input concurrency, and Endgame USB transport. Both builds share adjustable startup thresholds and onboard mouse speed.

## Safe Mode thresholds

Diagnostics displays the full-width native Hall readings for Esc and Space while the page is open. The vendor query reads the two halfwords already published by the scanner. The factory query reads the same fields and shifts them by four bits. [Pinned factory query `04 03`](../protocol/native-handler-excerpts/0.1.0.0-family04-cmd03.txt)

Defaults are **pressed at 27,000 or lower** and **released at 50,000 or higher**. Startup requires a fresh, valid, calibrated capture. Esc + Space qualifies when the maximum sample for each key is at or below the pressed limit. Endgame USB starts when the minimum sample for each key is at or above the released limit. A missing, invalid, or partly pressed capture selects the factory USB fallback on Endgame. The base build already uses factory USB and indicates when the chord qualified.

In Diagnostics, check both fully held and released values. Set the pressed limit with room above both held values, and the released limit with room below both resting values. Save the thresholds and confirm a cold boot in both states. Firmware and Recovery display the same advisory if the current application fails to identify as v0.16.1.1 before an Endgame update. The advisory offers choosing v0.16.1.1 or acknowledging the risk and proceeding.

## Mouse movement speed and storage

Remap offers **50–3,000 counts/s**, with a default of **500 counts/s**. The firmware scales the signed X and Y movement when the factory scheduler publishes a mouse report. It accumulates fractional counts against the native millisecond clock. Each new direction starts with one count and quiet intervals reset the accumulation. The existing mouse button and wheel bytes travel through the same report. Host pointer acceleration and USB delivery affect on-screen movement.

Both versions read the newest valid settings from four profile-tail records. Each 16-byte record occupies `+0x1D10–+0x1D1F` in the existing 8 KiB keymap erase allocation, between the gamepad USB preference and Main RGB. It contains the revision, three parameters, format identifier, profile index, and CRC-32. Saves use the existing native keymap erase and preserve the other custom trailers. Reads, slider movement, and saving an unchanged value use zero flash writes. The native erase cycle can lose its current copy if power is removed while saving. A rollback that rewrites the same profile can remove this newer record. [Known profile layout](../hardware/PHYSICAL_FLASH_READBACK.md)

## Exact build measurements

| Firmware | Container bytes | Calculated 4 KiB erase sectors | Static RAM used / headroom | Callback-expanded stack estimate |
| --- | ---: | ---: | ---: | ---: |
| v0.16.1.1 | 163,848 | 41 | 3,608 / 488 bytes | 2,224 bytes |
| v0.17.5.1 | 173,440 | 43 | 3,812 / 284 bytes | 2,208 bytes |

Both builds use the pinned Zig 0.17.0 toolchain. Exact SHA-256 values are below.

- **v0.16.1.1** `235a57a123c6ee8349a901fac72f37312080c354acd76ddbbf141d44a60cff0f`
- **v0.17.5.1** `5fbd97f83b84ec0c2ed1986768b2486cdb22acd9b07e6cc79badb1ef248969ea`

The application containers pass the independent original-byte, linker layout, flash boundary, CRC, and image-identity audit. Erase counts are calculated from the image lengths. The linked stack figures are static estimates. Hardware validation remains pending for these exact images, including updater acceptance and persistence across power cycles.

## Verification

Linked RV32 replay used recorded Esc and Space captures with modeled peripheral, flash and USB state. It verified both startup routes, saved thresholds from a different profile, inclusive limits, CRC rejection, tick-based mouse movement, and preservation of button and wheel bytes. The Endgame replay also exercised 60 completion/writeback cases and eight pending-retirement cases. The threshold and mouse settings protocol and the browser’s exact-hash selection and confirmation paths have separate regression coverage. [Replay source](../tools/bench_qol_controls_rv32.py)

Both exact builds passed 30 reported checks or suites under each of AddressSanitizer and UndefinedBehaviorSanitizer, including the standalone QoL codec and mouse scaler tests and the C/WebHID protocol integrations. The v0.16.1.1 image audit rejected 37 malformed cases and the v0.17.5.1 audit rejected 41. The complete Web Driver Pages regression workflow passed all 31 commands. A Chromium run additionally exercised the comparison and upgrade dialogs, both firmware routes, the live thresholds form, and the keyboard-operated Remap slider using a simulated WebHID connection. [v0.16.1.1 evidence](../../../firmware/custom/ae64-xinput/v0.16.1.1) · [v0.17.5.1 evidence](../../../firmware/custom/ae64-xinput/v0.17-endgame/v0.17.5.1)

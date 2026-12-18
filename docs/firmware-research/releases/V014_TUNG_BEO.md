# AE64 Pro v0.14-Tung-beo

v0.14-Tung-beo is a debugging build based on v0.13.b. DeviceInfo reports custom version `0.14.0.0`. An ordinary keyboard key keeps the action it resolved on its logical press across Fn1, Fn2 and Fn3 changes. A new logical press resolves against the native layer selection. A native logical release ends the saved action, including a Rapid Trigger release above the bottom of the key travel.

[Firmware image (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/AE64-Pro-v0.14-Tung-beo.bin) · [Build manifest](../../../firmware/custom/ae64-xinput/v0.14/build-manifest.json) · [Offline verification](../../../firmware/custom/ae64-xinput/v0.14/verification.json) · [UBSan](../../../firmware/custom/ae64-xinput/v0.14/verification-undefined.json) · [ASan](../../../firmware/custom/ae64-xinput/v0.14/verification-address.json)

## Root cause and patch sites

The factory application has SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. The native key processor starts at `0x800265B2`. On Fn release, it updates the Fn-layer state, calls three cleanup routines, then clears the Fn-active flag. The first call (`0x80026AA2 → 0x80025938`) clears the working keyboard ledger and its previous-state comparison ledger. The second (`0x80026AA8 → 0x80025584`) invalidates the NKRO cache, clears report scratch and requests report updates. The third (`0x80026AAC → 0x80026104`) clears the timer at record offset `0x34` and processing bit 1 across all 126 native key records. This discards unrelated held states such as W in the Apex reproduction. Another branch (`0x80026A0C–0x80026A54`) reads layer mappings again during release and can act on a different assignment than the one used at press time.

| Patched address | Factory bytes | New behavior |
| --- | --- | --- |
| `0x800266E2` | `631b070e` | A locked ordinary key stays on the generic dispatcher, including after returning to an advanced mapping on Main. The native Fn branch and unrelated advanced dispatch remain available. |
| `0x800268DC` | `efe0dfe9` | Capture the actual ordinary action at the native press call after transparent resolution and the native press gate. The original dispatcher still emits the usage and any modifiers. |
| `0x800269BA` | `930a8004` | After native logical event 11, release a locked action through the native dispatcher once. Resume native bookkeeping at `0x800269E4`. An untracked action replays the displaced instruction and resumes at `0x800269BE`. |
| `0x80026AA2` | `efe07fe9` | Apply selective Fn cleanup, then jump to `0x80026AB0`. The two later cleanup calls and their bytes stay in the image for reference. |
| `0x80025938` | `eff26fad` | Invalidate the action cache when the native full ledger reset runs. Replay the stock frame setup and continue at `0x8002593C`. |

The existing action hook at `0x800267F4` keeps the locked action visible even if the new layer is transparent or unassigned. A 64-bit validity mask and a 64-entry array keep independent physical sources, so releasing one owner of a shared usage leaves the other pressed. The lock covers ordinary keyboard usages, standalone modifiers and factory packed modifier combinations. Timed and advanced actions still use their own native dispatchers.

Ordinary Fn release compacts the working ledger in place. It retains locked keyboard owners and leaves the comparison ledger, NKRO cache and queued keyboard report buffers intact. This leaves the stock composer with the original held W throughout the transition. Cleanup still cancels pending untracked special-action state and resets mouse, media and system report fields as the stock Fn-release path did. Native profile changes and genuine ledger resets invalidate the affected ownership. Suspend/resume retain the live held state when the native ledger itself survives. The controller-only filter and release-to-rearm rules still apply before keyboard output. The patch does not add flash writes, dynamic allocation, travel reads or a separate actuation threshold.

## Build and verification

| Measurement | v0.13.b | v0.14-Tung-beo |
| --- | ---: | ---: |
| Full image including 4,096-byte header | 147,456 B | 149,048 B |
| Linked extension `.text` | 28,162 B | 29,756 B |
| Linked extension `.rodata` | 506 B | 507 B |
| Linked extension `.data` | 0 B | 0 B |
| Linked extension `.bss` | 3,120 B | 3,248 B |
| Custom RAM used within the 4,096-byte reservation | 3,152 B | 3,280 B |
| Remaining custom RAM | 944 B | 816 B |
| Largest decoded custom frame | 672 B | 688 B |
| Fixed-edge custom stack estimate | 2,016 B | 2,016 B |
| Callback-expanded custom stack estimate | 2,416 B | 2,416 B |
| Deepest estimate with verified native caller frames | 2,464 B | 2,464 B |

The additional fixed RAM is 128 bytes after existing alignment. The cache fields themselves occupy 136 bytes. The appended image is 1,592 bytes larger and its programmed range, including the final 256-byte block, ends at `0x80044700`. The application-bank boundary remains `0x80060000`. The added trampoline work occurs on native key dispatch and Fn release, so idle scan code has no new hooks or per-key poll. These are static memory estimates. Physical latency and stack high-water depend on native and interrupt activity.

Zig 0.17.0 reproducibly built the firmware. The independent audit checked the factory bytes, linked ELF and bounded program range, rejected 18 malformed-image cases, and reassembled 2,662 update packets. The linked RV32 interpreter passed 192 cases verifying register preservation and native continuations. The Fn regression passed 96,390 checks in each host run. It reproduced the factory cleanup bug and found zero premature W releases or synthetic W presses in the patched boot and NKRO report sequences. The Web Driver passed 42,180 simulated flasher checks, including the four published versions. See the linked verification evidence for standard, UBSan and ASan results.

SHA-256 `532e45b8fbdc4f5dda603eda27bf223ead4817b3ae2815ba2b0bbe70126f685b`. Payload CRC-32 `BB8B8541`.

## Hardware validation

1. In the Web Driver firmware selector, choose **v0.14-Tung-beo**, review the flash and check DeviceInfo for `0.14.0.0` when the board reconnects.
2. In Apex or a USB report capture, hold W, hold Fn1, press and release physical 1 mapped to F1, then release Fn1 while holding W. W should remain present through every keyboard report until its logical release. Repeat with W+A+Shift and with Fn1 released before physical 1.
3. Repeat with Fn2 and Fn3, a key remapped between Main and Fn, and Rapid Trigger enabled. Confirm W releases at its normal Rapid Trigger point and the next press uses the newly selected layer. Check keyboard-only and Xbox-enabled modes, and confirm the absence of stale modifiers or stuck keys.

The Apex reproduction and physical USB reports remain to be verified on a keyboard. No physical flash was performed during development.

## v0.14.1 SOCD hotfix

v0.14.1-Tung-beo reports `0.14.1.0` and replaces v0.14 in the Web Driver. For a reciprocal Last Override keyboard pair, holding A and then pressing D switches the output to D. If A is still logically held when D releases, that same processing pass removes D and restores A. Releasing the earlier key first leaves the current winner active.

The factory mode-6 handler at `0x80025EBA` could reassert the earlier key only when its separate held-key pass saw the partner's release event. Its cross-key release also passed through the v0.14 owner hook with the current key as context. The hotfix replaces the mode-6 call at `0x80026B16` (payload `0x5B16`, bytes `eff04fba`). It uses each participating key's actual physical owner and the existing native logical latch. A/B Priority, Neutral and non-keyboard actions continue through the factory handler. The Web Driver sends the same reciprocal SOCD records.

Boot and NKRO regressions cover the A/D sequence in both orders, releasing the losing key first, stale partner events, logical Rapid Trigger release, duplicate output owners, controller suppression and reset. The full firmware and sanitizer suites passed. Physical testing remains pending.

The image is 149,912 bytes and uses 3,280 bytes of the existing custom RAM reservation. SHA-256 is `22f9e38ba76e3b1c57019fe3a1dc1c07c00f4a73e8dac9512e135442cac45ee7`. [Hotfix image (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/AE64-Pro-v0.14.1-Tung-beo.bin) · [Verification](../../../firmware/custom/ae64-xinput/v0.14.1/verification.json)

## v0.14.2 SOCD continuity across Fn

v0.14.1 tracked the keys participating in Last Override SOCD, but its Fn-release cleanup cleared those participants and dropped their entries from the working keyboard ledger. This reproduced the reported loss of W when W/S was configured as a SOCD pair and the user tapped Fn.

v0.14.2 retains active Last Override SOCD owners alongside ordinary keyboard owners during Fn cleanup. The native Main-layer SOCD path is unchanged. If Fn selects the generic key path while an existing SOCD key is still down, that path keeps the original action alive and routes its native logical release to the Last Override handler. Thus, releasing the winning direction while Fn is held can still restore the other direction if its logical latch is down. New presses continue to use the native layer selection. No new firmware patch site was needed.

The combined boot and NKRO tests reproduce the v0.14.1 failure and verify W/S throughout Fn transitions, including the original Fn1/F1 chord and releasing a SOCD direction while Fn remains held. The image is 150,104 bytes. Custom RAM use is 3,280 bytes. SHA-256 is `2f44570b2c09ad5dd573708ac962d4b8587bca6776fedd2b5b54102b6c7b3964`. Physical validation remains pending. [Hotfix image (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/AE64-Pro-v0.14.2-Tung-beo.bin) · [Verification](../../../firmware/custom/ae64-xinput/v0.14.2/verification.json)

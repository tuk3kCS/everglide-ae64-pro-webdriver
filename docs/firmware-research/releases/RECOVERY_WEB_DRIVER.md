# AE64 Pro recovery and USB controls

These are development candidates. No physical keyboard is qualified by the Web Driver tests. The existing factory bootloader is separate from Esc + Space emergency startup. Esc + Space starts the keyboard application on Factory USB. It does not start a firmware update.

## Upgrade availability

The [firmware list](../../../firmware/README.md#integrated-firmware-selector) includes v0.19.4 and v0.20.1 in two variants each. Select **Custom firmware** for SOCDv2 or **Experimental builds** for two-key SOCD only. Back up all profiles before changing firmware.

- **Both v0.20.1 targets** require a running keyboard, a readable device ID, saved thresholds, a USB preference and both confirmed power-on tests. The driver reads the recovery settings twice before entering the updater. Missing or inconsistent results block the update. If your current firmware lacks setup controls, install v0.16.2 first.
- **Both v0.19.4 targets** allow direct upgrades from a recognized custom version at or above v0.16.2. That version check alone cannot verify your recovery keys. Complete the setup before enabling Managed USB.

The [captured bootloader V1.0.4.0](../protocol/BOOTLOADER_READBACK.md) reports an empty serial. The driver accepts it after the application passes recovery verification. Keep only your intended AE64 Pro connected. If the browser shows a new recovery device, click **Allow recovery keyboard** and select it. The driver continues with the same image and checks the original application serial and new version when the keyboard restarts. A different readable bootloader serial blocks writing. Factory images and v0.16.2 are available for recovery without proof.

Every completed v0.16.2 Web Driver install, including a same-version reinstall, resets both stored thresholds to 65,535 and clears both recovery proofs. Leave USB connected and the page open until verification finishes. Diagnostics shows **Unconfigured**. You must enter your limits and repeat the two power-on tests. The driver temporarily selects profile 1 when necessary, restores the previous profile and checks the result. Mouse speed and a valid USB preference carry over.

The factory bootloader provides no reliable same-image installation flag. After the application returns, the driver sends the v0.16.2 installation command under the update lock. Closing the page or disconnecting before this step can leave earlier settings intact. Repeat the installation if the driver cannot confirm the reset. Third-party flashers that omit this command cannot guarantee the reset. Ordinary reconnects never issue it.

Use **?** beside **Choose firmware** to compare features and offline scanner results. The 32-frame and 25-frame replays use different inputs. Compare builds within one table. Both pages show the same results.

## Compatibility

| Keyboard identity | Recovery settings | USB transport |
|---|---|---|
| Factory v0.0.5.0 through v0.1.3.0 and stock-style NozySlay | No custom setup commands | Factory USB |
| Prior custom builds | Existing feature gates. v0.16.1.1 and v0.17.5.1 keep their original shared threshold and mouse editor. | Existing startup behavior |
| v0.16.2 | Set thresholds, save a preference, confirm both cold boots | Factory USB only. Managed USB can be selected for a later upgrade. |
| v0.19.4, v0.20 and v0.20.1, both variants | Set thresholds and verify both startup tests on profile 1 | Factory USB or Managed USB. Esc + Space selects Factory USB for that boot. |
| Archived v0.17.5.2 Endgame and v0.17.6-beta | Read verification, edit settings, clear verification. Return to v0.16.2 if requalification is needed. | Factory USB or Managed USB after verification and a normal startup |

The new controls require an AE64 application identity, the custom marker and a supported version, then a valid version 2 settings reply. Recovery status comes from the device. The browser saves no qualification flag. Reconnecting to factory firmware removes the custom controls. Standard settings, performance, lighting, profile and travel reads use the original protocol.

## Set up recovery

1. Select profile 1 on a supported setup build such as v0.16.2, v0.19.4, v0.20 or v0.20.1. The settings apply to every slot. Editing recovery or transport settings uses the first slot to protect neighboring data.
2. Follow **Recovery setup required** at the top of the workspace or open **Diagnostics → Esc + Space recovery**. A missing configuration displays empty fields. Stored settings from previous versions require physical verification.
3. Leave both keys untouched for several seconds. Watch the live raw values and their observed ranges. Reset the observed ranges and hold both keys fully down. Sensor or calibration faults show unavailable readings.
4. Enter one shared pair of thresholds. Values at or below the pressed maximum count as pressed. Values at or above the released minimum count as released. Readings between are indeterminate. Enter values from 1 to 65,534, at least 1,024 apart. The driver does not calculate thresholds.
5. Test both keys repeatedly and save thresholds. Save either Factory USB or Managed USB as your preference. Both controls read back the saved values. Edits in progress never write to the device.
6. Unplug and reconnect with all keys released. After reconnecting the driver, confirm the normal boot in Diagnostics. Only a successful new startup measurement makes this button available.
7. Unplug again, hold Esc and Space fully down, reconnect and release after startup. Confirm the recovery boot in Diagnostics. A page reload, USB interface reconnect or live button test cannot substitute for a new startup measurement.
8. Check **Device Settings → USB transport**. The active transport, saved preference, expected normal startup, reason, restart requirement and recovery progress are separate. The active transport stays fixed for that boot.

If either confirmation is missing, check profile 1, calibration, both sensor readings and the captured startup ranges. A settings change may require repeating a cold boot. A successful proof remains device-wide until invalidated. Changing thresholds or clearing verification requires the v0.16.2 preparation again. Restoring the Typing preset replaces profile data only and preserves independent device settings. Export profiles before rollback. Older or factory firmware can erase custom records when saving. Recheck recovery status after any firmware change.

## Restart and recovery

**Restart keyboard** first verifies current settings. Before recovery is verified it guides a manual power cycle. After verification it offers a normal reset with an explicit confirmation. The driver refuses pending edits or active operations, acquires the exclusive transport, checks identity, re-reads settings, issues at most one reset request and waits for a USB disconnect. A timeout alone does not count as success. The same device must return, report the expected settings revision and confirm its actual route. Use **Connect keyboard** if browser permissions prevent reconnecting.

For a single recovery startup, hold Esc + Space while reconnecting USB. The saved USB preference stays unchanged. Safe Mode hides Xbox for that session. Normal Factory USB can still provide Xbox on compatible custom firmware. Managed USB adds transfer ownership, completion and recovery diagnostics. No universal hardware, latency or polling improvement is assumed.

## Lighting

Both Web Driver layouts keep the L1–L20 names, the five light-strip presets, palette, brightness and supported motion controls. The short descriptions reflect factory renderer analysis and software replay. Main L1 and L17 omit speed. Only L2–L7, L9–L12 and L15 expose direction. On the strip, L2–L5 expose speed and L2, L4 and L5 expose direction. L21–L23 are still marked experimental. Their behavior is unconfirmed.

Browser-generated animations have been removed. Apply changes to see effects on the keyboard. The optional Live hardware RGB monitor is off initially. It reads the actual effect buffer, which can differ from the physical Fn overlay. Per-key and strip colors remain editable. Verify physical output for each preset, including rapid presses on Main L19 and L20, before considering a release.

## Verification scope

Run `node smoke-test.cjs`, `node tests/lighting/effect-preview-tests.cjs` and `node tests/firmware/recovery-controls-tests.cjs`. For the browser test install Playwright with Edge available and run `node tests/firmware/recovery-browser-tests.cjs`. It serves local files in memory, substitutes WebHID before the application loads and rejects any firmware transfer request.

The protocol test covers invalid schemas, unsupported identities, empty settings, stale revisions, conflicting changes, unchanged settings, profile restrictions, malformed readings, both proofs and save readback. The headless Edge test covers three candidate identities, the guided form, manual reconnection, explicit reset rejection, disconnect, confirmed route readback, returning to factory firmware and all 25 preset selections. These are simulations. Real sensor calibration, cold starts, power loss, physical LED output, browser permission retention and hardware reset remain to be tested.

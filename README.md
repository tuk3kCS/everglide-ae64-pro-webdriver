# AE64 Pro Control


<p align="center">
  <img src="assets/showcase/showcase1.png" alt="" width="48%" />
  <img src="assets/showcase/showcase2.png" alt="" width="48%" />
</p>
<p align="center">
<img src="assets/showcase/showcase3.png" alt="" width="96%" />
</p>


An unofficial WebHID driver for the **Everglide AE64 Pro** magnetic keyboard. Configure keymaps, Hall-effect performance, RGB, advanced key behavior, firmware updates, and custom gamepad output from one browser interface.

The driver is a static website. It communicates directly with the keyboard and does not require an account or the manufacturer’s cloud service.

[Open the web driver](https://tuk3kcs.github.io/everglide-ae64-pro-webdriver/) · [Firmware library](firmware/README.md) · [Firmware research](docs/firmware-research/README.md)

## Unleashing AE64 Pro's full potential using custom firmware

### Controller emulation mode

This project's experimental firmware adds native Xbox/XInput to the AE64 Pro. The bundled factory releases lack that interface. The four-point analog editor requires this project's v0.10 or later firmware. See the [firmware library](firmware/README.md) and [curve implementation report](docs/firmware-research/gamepad/ANALOG_CURVES_V010.md).

<img src="assets/showcase/gamepad.gif" alt="" width="96%" />
</p>

### Per-key FN layer RGB effect (from Wooting)

<img src="assets/showcase/fn_rgb1.png" alt="" height="80%" />
</p>
<img src="assets/showcase/fn_rgb2.gif" alt="" width="96%" />
</p>

### Independent per-key led effect for each profile


<img src="assets/showcase/profile_rgb.gif" alt="" width="96%" />
</p>

## Getting started

Use desktop Chrome or Edge with WebHID support. Connect the keyboard over USB and open the hosted driver, or serve this checkout locally:

~~~powershell
git clone https://github.com/tuk3kCS/everglide-ae64-pro-webdriver.git
cd everglide-ae64-pro-webdriver
python -m http.server 4173 --bind 127.0.0.1
~~~

Open [localhost:4173](http://localhost:4173), then choose **Initialize a device**. Serve the files over HTTPS or localhost. Running the driver needs no bundler or npm installation. Node.js is used for maintenance scripts and offline tests.

GitHub Pages loads a unique URL for each deployment. Both driver editions include their scripts and styles in the same HTML response so a cached file cannot mix interface versions. Fonts, images, translations and firmware use the same release directory. Open tabs check for updates when they become visible and once a minute while visible. A tab with unapplied edits or an active keyboard operation waits to reload. Hosted drafts last for the current page, so export any draft you want to keep. Saved **Inactive profiles**, the eight recently applied RGB colors and the custom firmware showcase preference are kept in browser storage across releases. Clearing site data can erase those profiles. If the interface looks outdated, finish any active operation and save your edits, then use Ctrl+F5 in Chrome or Edge. The showcase appears on the first successful connection for each release unless you choose **Understand and do not show again**.

The supported AE64 Pro identifies as USB **1CA6:300A**, board **0030000A**. Firmware files and commands for other keyboards are not interchangeable.

### Firmware downloads and experimental builds

- [NzySL-Max source and offline Windows builder](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/raw/refs/heads/main/firmware/custom/AE64-Pro-v0.1.0.0-NzySL-Max-source.zip) includes the prebuilt lighting firmware and the complete custom source chain. Extract the ZIP and open **BUILD.cmd** to reproduce the binary. [Instructions and checksums](firmware/custom/nzysl-max/README.md#offline-windows-build-kit).
- [v0.18](firmware/custom/v018/README.md) adds continuous Rapid Trigger, three-key SOCD and split RGB on the 0.1.3.0 base. It has no XInput.
- [v0.19.1 Endgame](firmware/custom/v0191/README.md) includes XInput, Managed USB, custom Fn lighting, held-key ownership and bounded USB waits. Per LED RGB supports 60, 75, 90 and 120 Hz per side. Running custom firmware v0.16.2 or newer can upgrade directly. Verify Esc + Space in Diagnostics before relying on Safe Mode.

The [Web Driver](https://tuk3kcs.github.io/everglide-ae64-pro-webdriver/#firmware) lists v0.18 and v0.19.1 under **Experimental builds**. Both have offline verification only. Physical USB behavior, LED storage and recovery are unverified. Back up profiles and calibration before changing bases. Settings can reset and profile JSON does not include split LED colors.

### Stock and custom firmware

| Feature | Bundled stock firmware (v0.0.5.0 through v0.1.0.0) | XInput firmware (v0.16, v0.16.2, v0.17.5.2, v0.17.6-beta) |
| --- | --- | --- |
| Keymaps, Hall performance and live travel, advanced actions, macros, standard RGB | Native AE64 configuration interface | Same native configuration interface |
| Gamepad workspace | Read switch travel and edit or export local drafts | Read and apply onboard mappings with verified four-point curve support |
| Xbox controller device switch | Unavailable | Available when AGP1 advertises USB switching |
| Custom Fn1–Fn3 colors | Unavailable | Available when FNR1 is verified |
| Main per-key RGB | Shared across the four onboard profiles | Independent maps when per-profile storage is verified |
| Firmware update and recovery | Board-matched application and recovery workflow | Same board-matched workflow |
| Configurable Esc + Space Safe Mode and onboard mouse speed | Unavailable | v0.16.2, v0.17.5.2 and v0.17.6-beta |

The driver identifies custom builds by their build marker when available. Factory images display their native application version. The driver verifies each extension before enabling onboard Gamepad, custom Fn RGB, or per-profile Main RGB writes.

After connecting, the driver shows the custom firmware showcase if due, then recommends updating recognized custom builds older than v0.16. **Choose firmware** opens the picker for review. Next, the recalibration prompt appears if any readable key reports no saved calibration. **Open calibration** takes you to the calibration controls. Builds that report the same identity as factory firmware, including v0.1.0.0-NozySlay, cannot be identified for the update prompt.

### Editing workflow

1. Connect and let the driver read the keyboard’s settings.
2. Select the active onboard profile in the sidebar. Each of the four profiles has Main, Fn1, Fn2, and Fn3 keymap layers.
3. Make changes, review the staged edits, then use **Apply changes** to write and verify them. **Revert** discards ordinary staged keyboard edits.

**Apply changes** and **Revert** cover keyboard settings, Gamepad mappings, and custom Fn colors. **Auto apply** saves completed edits as soon as the keyboard is ready. Firmware flashing and the Xbox USB device toggle use their own controls.

### My Profiles

Use **Save active profile** to keep an inactive copy in this browser, or **Add JSON** to add a backup made with the new export format. Drag an inactive card onto an onboard slot or choose a slot and click **Swap**. The driver saves the outgoing profile before writing the replacement. Inactive profiles show their firmware version and can be downloaded or deleted. To edit one, swap it into an onboard slot first.

An export from compatible custom firmware combines native profile settings, all three custom Fn RGB layers, per-profile Main RGB, and gamepad mappings and curves in one JSON. Inactive swaps require compatible firmware and the same Windows or macOS layout bank. Use the regular **Import** action to transfer compatible settings between firmware families. That path skips custom-only data on factory firmware and stages the supported settings for **Apply changes**. Calibration, USB polling, and Xbox device visibility remain device-wide.

Older single-layer Fn RGB JSON files can also be imported from **My Profiles**. The file's Fn layer is staged in the active onboard profile.

In **Device Settings**, **Settings refresh interval** defaults to 30 seconds and can be turned off. The driver reads the active onboard profile and device settings only while the browser tab is focused and idle. It pauses during editing, pending changes, calibration, writes, and firmware operations. This setting controls configuration readback independently of USB polling and the live RGB and travel previews.

## Implemented features

| Area | Available controls |
| --- | --- |
| Overview | Select any virtual key to inspect its mapping, performance and controller assignment, including local-draft versus keyboard-confirmed status. |
| Key mapping | Four layers per profile. Search across Keyboard, Media, Mouse, Firmware, and Lighting from any catalog tab. Create key combinations in Advanced. |
| Quick Settings | Actuation Point, Rapid Trigger, and Deadzones in one page. Tune selected keys, copy settings to every key, or view live press distance. |
| Switches and calibration | A local switch catalog, per-key switch assignments, multi-key editing, Hall calibration, and live travel/ADC inspection. |
| Advanced Keys | Compact feature rows with Configure and Help buttons. The assignment list shows each action’s keys and whether it is onboard or staged. |
| Macros | A 16-slot editor and keyboard-event recorder; manual Down/Up events, delays, drag reordering, click/hold playback modes, repeat settings, and verified write-back. |
| Lighting | Keyboard effects and palettes, per-key static overrides, north/south LED controls, and independent effects, palettes, and colors for the 38 perimeter LEDs. |
| Device settings | Profile switching/renaming, Windows/macOS mode, firmware-supported polling rates, RGB sleep timer, and shake optimization. |
| Gamepad mode | Native-controller configuration with compatible custom firmware, plus a link to a separate software-mapper solution. |
| Firmware | Bundled or local binary selection, integrity checks, explicit review/start, automatic mode reconnection, and recovery-mode connections. |
| Workspace | Separate JSON import/export controls, English/Vietnamese languages, Mint/Dark/Light themes, diagnostics, and an editable About page. |

The live-distance gauge in **Quick Settings** tracks the furthest pressed key across the keyboard by default. Enable **Track selected keys only** to restrict it to the current selection. Stock and custom firmware use the same native travel-reading command.

### Advanced Keys

Choose **Configure** next to Dynamic Keystroke, Multi-Point Trigger, Mod-Tap, Toggle Key, End Key, SOCD, Rappy Snappy, Macros, or Key Combination. Each **?** opens the matching guide and local tutorial video where available. The keyboard map marks assigned features, and the **Assignments** list shows saved actions and staged edits. Use **Remove** to stage a removal, **Undo removal** to restore it before saving, and **Apply changes** to write edits to the keyboard. The list sits beside the feature catalog on wide screens and below it on narrow screens.

## Lighting

RGB Settings shows a static layout, with short descriptions and effect-specific controls for all 20 keyboard and five light-strip presets. Apply changes to see motion on the keyboard. The optional Live hardware RGB monitor reads actual device colors. Per-key overrides remain visible. Its standard sections are **Keyboard**, **Per-key**, and **Light strip**. Drag a rectangle to select keys or strip LEDs in the corresponding editor; Ctrl/⌘ toggles selection. Selecting Space colors its five physical LEDs together.

On v0.9, select the onboard slot in the sidebar, edit **Per-key** colors and click **Apply changes** to save that slot’s Main overrides. Each slot starts with the previous shared colors until you save its own map. The editor shows which slot will receive the changes. Factory and older custom firmware continue to share Main per-key colors across the onboard slots. Light-strip overrides remain shared on all builds.

### Custom Fn colors

The experimental **XInput + Fn RGB** firmware adds independent static per-key colors for **four onboard profiles × three Fn layers**. The driver shows **Fn 1**, **Fn 2**, and **Fn 3** buttons beside the standard lighting buttons after the keyboard confirms support for the FNR1 extension. Factory firmware retains the standard interface.

- Keyboard and light-strip settings, per-key colors, and all three supported Fn color profiles are read automatically on connection and profile changes. A Refresh lighting button retries failed reads without replacing staged colors.
- Choose the active profile in the sidebar, then select a Fn lighting button. There is no additional profile or layer dropdown inside the editor.
- The shared keyboard switches to that Fn layer’s color draft. Drag on it to select keys, then choose a color; black turns a selected key off.
- Enable the layer’s custom colors and use **Apply changes** in the top bar to save them, or enable **Auto apply**.
- Holding a key mapped to that Fn layer displays the saved static colors on the keyboard. Releasing Fn restores the normal effect. Disabling custom colors restores the factory Fn action-group colors.

Fn colors persist in the keyboard’s profile storage. They use the factory Fn intensity convention rather than the normal effect’s brightness slider. During editing, the preview shows the selected color draft, not a live reading of the physical Fn overlay. The perimeter strip keeps its normal settings and is not selectable in the Fn editor.

See the [Fn RGB guide](docs/firmware-research/fn-rgb/README.md) for firmware evidence, storage accounting, and hardware-validation limits.

## Gamepad mode

Open **Gamepad** from the keyboard workspace sidebar.

### Hardware Solution

Compatible custom firmware exposes native Xbox/XInput controller output on Windows while retaining keyboard configuration. After verifying support, the driver reads the active onboard gamepad profile and the travel limits for all 64 keys. Unsaved edits stay in the local draft.

In the Reloaded workspace, Gamepad has three tabs.

- **Setup & mapping** shows the physical keyboard, the selected assignment, and labeled groups for triggers, thumbsticks, buttons, and D-pad. Select a key and choose an action, or drag an action onto the key. Use **Remove assignment** to clear the selected key.
- **Analog tuning** keeps the keyboard visible so you can select another assigned key without returning to Setup. Tune the travel window, curve, and stick response here. Each analog assignment has its own curve. Drag its four points, use the arrow keys, or enter a point’s travel in millimeters and output from 0 to 255. Digital buttons use the key’s normal actuation and Rapid Trigger settings.
- **Tester** shows the axes and button values reported by the browser when you press a controller button.

The shared top-bar **Apply changes** saves to the active onboard profile. **Auto apply** saves after you release a curve point. The **Xbox controller device** switch is on the right of the connection bar. Supported builds expose controller diagnostics and the session report rate under **Profile settings** in Reloaded.

**Upgrading to v0.10** starts each onboard gamepad slot with no assignments. Export older mappings using the earlier driver before flashing and load the JSON through **My Profiles → Import**. Main RGB, Fn colors, and the Xbox USB preference keep their existing formats. See the [curve investigation and firmware format](docs/firmware-research/gamepad/ANALOG_CURVES_V010.md).

Controller icons appear in the assignment picker, mapped keys, and Overview. Overview identifies local drafts and keyboard-confirmed assignments. Gamepad off dims preserved mappings.

#### Output modes

| Mode | Assigned physical keys | Unassigned keys |
| --- | --- | --- |
| Controller assignment only | Send controller input and suppress their normal keyboard input. | Work as keyboard keys. |
| Keyboard + Controller | Send both inputs, each according to its own travel/actuation settings. | Work as keyboard keys. |
| Gamepad off | Send normal keyboard input; controller output is neutral and mappings are preserved. | Work as keyboard keys. |

Use the top-bar **Apply changes** after changing modes or mappings, or enable **Auto apply**. Gamepad off mutes controller output. The Xbox USB device switch controls whether Windows sees the controller.

From **v0.3** onward, the separate **Xbox controller device** switch removes or restores the controller interface through a brief USB reconnect. The driver verifies the same keyboard and requested state before reporting success. In v0.8.1 and newer, this choice is saved across power loss and applies across onboard profiles. After upgrading from v0.8, turn it off once to save the disabled preference. Earlier builds keep the choice until power loss. A keyboard without a saved preference starts enabled. Windows may retain historical hidden device entries. v0.2 keeps the switch disabled. See the [USB persistence report](docs/firmware-research/gamepad/USB_PERSISTENCE_V081.md).

#### Switch-aware travel defaults

Defaults use each physical key’s selected switch profile and catalog range, capped by its known keyboard-reported limit. Mixed-switch keyboards are supported. For **UR Ice Magnetic**, the default switch travel and full-output point are **3.31 mm**, with a **0.50 mm** start.

New assignments and restored examples use those per-key limits. Legacy 4.00 mm defaults, including factory-default gamepad ranges read from the keyboard, are adapted in the local draft. Custom windows such as 1–3 mm, explicit maximum overrides, and imported profiles are preserved where applicable. Automatically managed windows are shortened when needed to fit a smaller range.

The driver reads the onboard gamepad profile and switch travel on connection. Later reads follow **Device Settings → Settings refresh interval** and preserve local drafts. Apply checks the keyboard’s actual travel limits before uploading. Use **My Profiles** for JSON backups.

**v0.4 and newer save applied gamepad mappings in the active onboard profile.** Apply once after upgrading, then the saved assignments, output mode, ranges and stick settings are restored after power loss. A profile without a valid saved mapping starts empty. v0.2/v0.3 remain session-only. Browser drafts are kept separately and automatic connection reads no longer overwrite them; Apply activates/saves the draft, while an explicit Read replaces it with the keyboard’s settings. See the [v0.4 reconnect fix](docs/firmware-research/gamepad/RECONNECT_FIX_V04.md). **v0.5 fixes simultaneous controller keys and release updates** by preserving the native scanner’s event history around keyboard suppression; see the [rollover investigation](docs/firmware-research/gamepad/ROLLOVER_FIX_V05.md). **v0.6 adds explicit normal-key releases** and keeps suppression active through sensor faults and pending USB changes; see the [keyboard-release fix](docs/firmware-research/gamepad/KEYBOARD_RELEASE_FIX_V06.md). **v0.7 adds exact physical keyboard-output gates, momentary Fn press ownership and a real millisecond clock.** It also stages Transparent above Fn triggers and requests a prompt LED frame on layer changes. See the [input/Fn/timing report](docs/firmware-research/gamepad/INPUT_FN_TIMING_FIX_V07.md). **v0.8 removes repeated scan/release processing, caches controller calculations and corrects the sparse physical matrix.** See the [optimization report](docs/firmware-research/gamepad/SCAN_FN_OPTIMIZATION_V08.md); physical LED latency remains to be measured.

### Software Solution

The Software Solution opens the separate [Hall Analog Mapper project](https://github.com/z750sasr/he-kb-analog-mapper) for users who prefer a software solution with factory firmware. That application is maintained separately and is not installed or run by this website.

The controls are integrated into the main driver; there is no standalone /gamepad page. Keyboard-workspace, gamepad, and Fn-color backups use their respective import/export controls.

## Firmware updates and recovery

The Custom firmware list includes [three recovery builds](firmware/custom/ae64-xinput/candidates/README.md) with separate source bundles, audit reports and a manual Esc + Space workflow. Physical qualification is pending. The factory bootloader may report a blank serial. Keep only the intended AE64 Pro connected and use **Allow recovery keyboard** if prompted. Endgame checks the running application’s serial before and after the update. See the [verification and physical qualification checklist](docs/firmware-research/releases/RECOVERY_V2_VERIFICATION.md).

Firmware and Recovery share the same three release groups. **Custom firmware** offers **v0.16 Input Pipeline**, **v0.16.2 Safe Mode**, **v0.17.5.2 Endgame** and **v0.17.6-beta**. **Specialized firmware** contains **v0.1.0.0-NozySlay**. **Factory firmware** offers the five original images for rollback. The **?** beside the picker compares factory and XInput features, explains the differences among the four XInput builds, and shows offline instruction counts and image sizes against factory v0.1.0.0. [Firmware library](firmware/README.md)

[v0.1.0.0-NozySlay](firmware/custom/nozyslay/README.md) is an experimental lighting-only variant for [issue #49](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/issues/49). Main L20 can play up to 12 ripples at once. The keyboard still reports factory 0.1.0.0 and has factory features only. The build has been tested in emulation. Export your profiles before flashing.

To revert, select one of the five original images under **Factory firmware**. The review shows the changelog for the selected image. [Factory firmware archive](firmware/README.md) · [Factory changelogs](firmware/factory-research/release-notes.json)

1. Export settings and gamepad/Fn-color backups you want to retain.
2. Connect the intended keyboard, open **Firmware**, and choose an image.
3. Review its identity, size, and hash, then choose **Start firmware update**.
4. Keep USB connected while the driver writes, validates, restarts, and reconnects the keyboard.

The driver checks the container header, board ID, payload length, CRC-32, and catalog size/SHA-256 where available. It sends the complete image, requires the keyboard’s validation response before restarting, and excludes ordinary configuration traffic during the update.

Bootloader and application transitions reconnect automatically when the browser already permits access to those USB modes. The reviewed firmware stays selected through the handoff. If a mode needs browser permission, use **Allow recovery keyboard** or **Allow restarted keyboard** on the progress panel; the same update continues after selection without refreshing or reselecting its image. Automatic matching retains identity checks, and an explicit selection is still checked for board and run mode. Unresolved reconnection failures stop the update and offer **Reconnect keyboard**.

The normal **Connect keyboard** flow also accepts recovery mode. A recovery keyboard opens Firmware, clears the previous image selection, and requires a fresh firmware choice and explicit Start. Ordinary configuration pages remain unavailable in recovery mode. An authorized recovery replug is detected when no other keyboard session is active. Reconnecting through the Firmware panel after a failed update retains the selected image for review and a complete fresh transfer. Interrupted partial transfers are not silently resumed.

The catalog generator verifies the listed binaries and matches the comparison data to the measured image hashes. GitHub Pages packages both groups. The local `firmware/stock firmware/` folder is reserved for private readbacks.

~~~powershell
node scripts/build-firmware-catalog.cjs
~~~

GitHub Pages regenerates the catalog and packages the actual binaries during deployment. Flashing/recovery on physical hardware is not guaranteed by file checks or simulated tests.

On **v0.16.2**, select profile 1, open Diagnostics and set your Esc and Space thresholds manually. Every completed v0.16.2 Web Driver flash resets both stored limits to 65,535 and clears both boot checks. Keep the keyboard connected until the reset is verified. Diagnostics shows **Unconfigured**. Mouse speed and the USB preference are retained. Ordinary restarts preserve your setup. Save a USB preference and verify two separate power-ons, first with the keys released and then with both fully held. **v0.17.5.2** and **v0.17.6-beta** require this verification before updating. Both support Factory USB and Managed USB. The beta also changes L19 and L20 lighting. See the [recovery workflow](docs/firmware-research/releases/RECOVERY_WEB_DRIVER.md).

Those two builds also provide an onboard **Mouse movement speed** slider on Remap. Choose a value from **50 to 3,000 counts/s** and use **Save speed**. [Safe Mode and mouse controls](docs/firmware-research/releases/QOL_SAFE_MODE_MOUSE.md)

## Validation and limitations

- The driver’s packet codecs, editors, read-back workflows, image streams, reconnect/recovery logic, and UI behavior have offline regression coverage. Recent browser UI checks use simulated devices.
- The earlier experimental XInput v0.1 image was flashed separately by the user. Follow-up read-only checks observed Windows Xbox 360 controller enumeration, custom protocol replies, and a connected XInput device. This does not validate every analog behavior or later firmware changes.
- On November 9, 2026, the maintainer reported completing physical-keyboard testing of v0.8.1 with no issues observed in that round. The v0.8.1.1 version marker passed linked-image and browser tests. See [physical keyboard testing](docs/firmware-research/VALIDATION.md#physical-keyboard-testing).
- Gamepad mappings persist in v0.4 and newer; v0.2/v0.3 mappings remain volatile. Fn colors are designed to persist; factory resets or later factory keymap saves can erase them. Export backups before changing firmware. Native flash saving inherits an erase/rewrite power-loss risk.
- **Device Settings → Recovery → Restore defaults** uses the exported **Typing** preset. Choose the current profile or all four slots in the current OS layout. The restore uses settings supported by the connected firmware and preserves calibration, switch assignments, and shared LED overrides. Additional catalog-only lighting effects and extended right-side modifier combinations remain experimental.

## Development and checks

The app uses ordered classic scripts rather than a bundler; preserve the load order in index.html. Main UI modules are under js/app/, gamepad controls under js/gamepad/, firmware transfer/reconnect logic under js/firmware/, and the custom Fn protocol client under js/lighting/. Local assets include switch data/images, controller icons, and tutorial videos.

Run `node scripts/sync-switch-catalog.cjs --check` to check the factory driver for new magnetic switches. Run it without `--check` to add them to the local database. See the [catalog comparison and editing guide](docs/SWITCH_CATALOG_OVERRIDES.md).

Run the same offline checks used by GitHub Pages:

~~~powershell
node scripts/build-firmware-catalog.cjs
node smoke-test.cjs
node tests/device-serial-tests.cjs
node tests/performance/live-gauge-tests.cjs
node tests/firmware/flasher-tests.cjs
node tests/firmware/ui-tests.cjs
node tests/firmware/reconnect-tests.cjs
node tests/firmware/recovery-tests.cjs
node tests/firmware/recovery-controls-tests.cjs
node tests/firmware/recovery-linked-tests.cjs
node tests/firmware/recovery-controls-tests.cjs
node tests/firmware/handoff-tests.cjs
node tests/gamepad/tests.cjs
node tests/gamepad/protocol-tests.cjs
node tests/gamepad/travel-limits-tests.cjs
node tests/gamepad/switch-defaults-tests.cjs
node tests/gamepad/icons-overview-tests.cjs
node tests/gamepad/auto-load-tests.cjs
node tests/gamepad/automatic-sync-tests.cjs
node tests/gamepad/overview-selection-tests.cjs
node tests/gamepad/usb-switch-tests.cjs
node tests/gamepad/usb-reconnect-tests.cjs
node tests/lighting/fn-ui-tests.cjs
node tests/lighting/automatic-read-tests.cjs
node tests/lighting/fn-selection-tests.cjs
node tests/lighting/fn-mapping-tests.cjs
node tests/lighting/fn-protocol-tests.cjs
node tests/lighting/effect-preview-tests.cjs
~~~

These checks use simulated transports and do not open a real keyboard. Optional compiled-C harnesses provide additional protocol verification. Firmware build requirements, commands, symbols, and image audits are documented in the [custom firmware guide](firmware/custom/ae64-xinput/README.md).

Further documentation:

- [AE64 protocol](docs/AE64_PROTOCOL.md)
- [Switch catalog names, grouping, and images](docs/SWITCH_CATALOG_OVERRIDES.md)
- [Key combinations and onboard limits](docs/KEY_COMBINATIONS_AND_MEMORY.md)
- [Firmware reverse engineering and reconstructed version changes](docs/firmware-research/README.md)
- [Custom Fn lighting](docs/firmware-research/fn-rgb/README.md)

## Contributing

The project is evolving quickly. Help by testing the driver and [reporting reproducible issues](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/issues). Include the firmware version, browser/OS, active profile, steps to reproduce, and expected versus actual behavior. State whether the issue involves factory or custom firmware, and remove private information from attached logs or captures.

Please coordinate significant changes with the maintainers before starting. Editorial switch names and images belong in the catalog overrides rather than changes to the captured firmware values.

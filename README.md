# AE64 Pro Control

<p align="center">
  <img src="assets/showcase/showcase1.png" alt="Hall switch selection and actuation settings" width="46%" />
  <img src="assets/showcase/showcase2.png" alt="Key remapping in the Web Driver" width="46%" />
</p>
<p align="center">
  <img src="assets/showcase/showcase3.png" alt="Per-key lighting editor with a rainbow layout" width="560" />
</p>

An unofficial WebHID driver for the **Everglide AE64 Pro** magnetic keyboard. Configure keymaps, Hall-effect performance, RGB, advanced key behavior, firmware updates, and custom gamepad output from one browser interface.

The driver is a static website. It communicates directly with the keyboard and does not require an account or the manufacturer’s cloud service.

[Open the web driver](https://ae64pro.pages.dev/) · [Firmware library](firmware/README.md) · [Firmware research](docs/firmware-research/README.md)

## Unleashing AE64 Pro's full potential using custom firmware

**The current stable release is v0.16.** The v0.16.1 release is archived.

Support varies by firmware family. Both [v0.20.1 builds](firmware/custom/v0201/README.md) include the features below. The driver only shows controls supported by the connected keyboard.

### Per LED RGB settings

| Feature | First supported firmware | Current Endgame build |
| --- | --- | --- |
| Per LED RGB | [v0.1.0.0-NS-LED](firmware/custom/ns-led/README.md) | [v0.19.1](firmware/custom/v0191/README.md) |
| Animated Per LED RGB | [v0.1.0.0-NzySL-Max](firmware/custom/nzysl-max/README.md) | [v0.19.1](firmware/custom/v0191/README.md) |

Give the north and south LEDs on each key different colors. In the example below, Esc lights up green above red, and Tab lights up blue above yellow.

<p align="center">
  <img src="assets/showcase/per-led-rgb.svg" alt="The Web Driver preview beside the exposed Esc and Tab switches, showing the same two colors on each key" width="820" />
</p>

If you notice flicker on **v0.19.1 or later**, try raising **Refresh per side** from 60 Hz to 75 or 90 Hz. The highest setting is 120 Hz per side.

Special thanks to [@NozySlay](https://github.com/NozySlay/) for suggesting this features.

### Controller emulation mode

**First available in v0.1 XInput** · [Four-point analog curves](docs/firmware-research/gamepad/ANALOG_CURVES_V010.md) arrived in **v0.10**.

Map keys to Xbox controller buttons, sticks and triggers. Use the four-point editor to adjust how far a stick moves or how hard a trigger pulls as you press a key.

<p align="center">
  <img src="assets/showcase/gamepad.gif" alt="Assigning keyboard keys to controller inputs in the Gamepad editor" width="600" />
</p>

### Per-key RGB for Fn layers

**First available in [v0.2 XInput + Fn RGB](docs/firmware-research/fn-rgb/README.md)**

Give Fn1, Fn2 and Fn3 their own colors to highlight shortcuts while you hold the corresponding Fn key. This feature was inspired by Wooting.

<p align="center">
  <img src="assets/showcase/fn_rgb1.png" alt="Fn layer shortcuts highlighted in the lighting editor" width="430" />
  <img src="assets/showcase/fn_rgb2.gif" alt="The keyboard lighting changes while Fn is held" width="332" />
</p>

### Per-key RGB for each profile

**First available in [v0.9](firmware/custom/ae64-xinput/README.md)**

Factory firmware **v0.1.0.0** and **v0.1.3.0** share one custom per-key color layout across all four onboard profiles. Each key can have its own color, but changing a key’s color in one profile changes it in all four.

On supported custom firmware, save a different layout for each profile. For example, WASD can be green in your gaming profile and white in your typing profile. Switching profiles restores that profile’s colors.

<p align="center">
  <img src="assets/showcase/profile_rgb.gif" alt="Switching profiles changes the lighting on the keyboard and in the preview" width="520" />
</p>

### Adjustable mouse speed

**First available in [v0.16.1.1 Safe Mode and v0.17.5.1 Endgame](docs/firmware-research/releases/QOL_SAFE_MODE_MOUSE.md)**

Factory firmware lets you move the cursor with keyboard keys at a fixed speed. On supported custom firmware, open **Remap**, adjust **Mouse movement speed** from 50 to 3,000 counts/s, then select **Save speed** to store your setting on the keyboard.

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
- [v0.20.1 - SOCDv2](firmware/custom/v0201/README.md) appears under **Custom firmware**. Choose it for three-key SOCD. It handles up to 21 groups and updates affected groups when inputs, settings or deadlines change.
- [v0.20.1 - non-SOCDv2](firmware/custom/v0201/README.md) appears under **Experimental builds**. It retains two-key SOCD and skips three-key processing. Back up your profiles and remove three-key groups before switching. Use the SOCDv2 build to restore those groups.
- Both builds update USB wake after sleep. They wait for the host to resume and allow a fresh keypress to retry after 250 ms. They retain the [two lighting options](#lighting), held-key and Mod-Tap fixes and profile save checks. Both use the factory v0.1.3.0 base and require manual review. Keep the keyboard powered through every save.
- [v0.19.4 - SOCDv2](firmware/custom/v0194/README.md) is available under **Custom firmware** in the [Web Driver](https://ae64pro.pages.dev/#firmware). It keeps each ordinary key’s identity consistent from press to release and clears unconfirmed sensor presses. It includes continuous Rapid Trigger, three-key SOCD, XInput, Managed USB, custom Fn lighting and per-LED refresh rates of 60, 75, 90 and 120 Hz per side.
- [v0.19.4-non-SOCDv2](firmware/custom/v0194-non-socdv2/README.md) is available under **Experimental builds**. It keeps two-key SOCD and skips three-key grouping. Previously saved three-key groups are inactive. Their keys use ordinary layer assignments. Clear the group before reassigning those keys, or switch back to the SOCDv2 build to use a saved group again.

**Before flashing**, click **?** beside **Choose firmware** in the [Web Driver](https://ae64pro.pages.dev/#firmware) to compare features, performance and compatibility. Export your profiles and record your calibration settings. Switching firmware bases can reset both. For either v0.20.1 build, save a USB preference and verify both Esc + Space startup tests in **Diagnostics** on profile 1 before flashing. If your current firmware lacks recovery setup, install v0.16.2 first. The direct upgrade from v0.16.2 or newer applies to the two v0.19.4 targets. The v0.19.4 and v0.20.1 builds have passed offline tests. Physical USB behavior and recovery still need verification.

**Factory v0.1.3.0 caution** — In [offline tests](docs/firmware-research/incident-v0192/audit18.md), editing a held key could leave its old action active. Two keys assigned to the same action could also release each other early. Release all keys before remapping and test shared assignments afterward.

### Stock and custom firmware

| Feature | Factory v0.1.0.0 | Factory v0.1.3.0 | v0.19.4 - SOCDv2 | v0.19.4-non-SOCDv2 | v0.20.1 - SOCDv2 | v0.20.1 - non-SOCDv2 |
| --- | --- | --- | --- | --- | --- | --- |
| Continuous Rapid Trigger | Yes | Yes | Yes | Yes | Yes | Yes |
| Three-key SOCD | No | Four rules | Four rules | No | Up to 21 groups | No |
| Hold W through Fn + F1 | W can drop | W stays down | W stays down | W stays down | W stays down | W stays down |
| Native Xbox / XInput | No | No | Yes | Yes | Yes | Yes |
| USB transport | Factory | Factory | Factory or Managed | Factory or Managed | Factory or Managed | Factory or Managed |
| USB wake retry after 250 ms | No | No | No | No | Yes | Yes |
| Custom Fn lighting | No | No | Fn1–Fn3 | Fn1–Fn3 | Fn1–Fn3 | Fn1–Fn3 |
| Main per-key RGB layout | Shared across profiles | Shared across profiles | One per profile | One per profile | One per profile | One per profile |
| Per LED RGB | No | No | 60, 75, 90 or 120 Hz per side | 60, 75, 90 or 120 Hz per side | 60, 75, 90 or 120 Hz per side | 60, 75, 90 or 120 Hz per side |
| Onboard mouse speed | Fixed | Fixed | Adjustable | Adjustable | Adjustable | Adjustable |
| Keep effect on Fn | No | No | No | No | Yes | Yes |
| Keep lights on when PC is off | No | No | No | No | Powered USB port | Powered USB port |
| Firmware size | 116.0 KiB | 123.9 KiB | 197.8 KiB | 197.8 KiB | 205.2 KiB | 205.2 KiB |

If a keypress fails to wake the PC on **v0.20.1**, release the key, wait at least 250 ms, then press it again. Both Factory and Managed USB support this retry when the PC supplies power and permits USB wake. Long-sleep recovery still needs testing on hardware.

In the [25-frame scanner replay](firmware/custom/v0201/scanner-replay.json), one idle pass took 12,677 instructions on v0.19.4 SOCDv2, 10,903 on v0.20.1 SOCDv2 and 10,306 on v0.20.1 non-SOCDv2. These counts describe simulated work. Physical scan rate, USB polling and input latency require separate measurements.

The W + Fn comparison covers ordinary held keys in offline replay. Factory v0.1.3.0 can still leave a remapped two-key SOCD output active when you release it on an Fn layer.

All six factory versions support the standard keyboard editors. The v0.16 and v0.17 custom builds add XInput, independent Main lighting for each profile and custom Fn colors. Starting with v0.16.2, these builds also support adjustable mouse speed and Esc + Space recovery setup. The Web Driver checks each extension before enabling writes.

The driver identifies custom builds by their build marker when available. Factory images display their native application version. The driver verifies each extension before enabling onboard Gamepad, custom Fn RGB, or per-profile Main RGB writes.

After connecting, the driver shows the custom firmware showcase if due, then recommends updating recognized custom builds older than v0.16. **Choose firmware** opens the picker for review. Next, the recalibration prompt appears if any readable key reports no saved calibration. **Open calibration** takes you to the calibration controls. Builds that report the same identity as factory firmware, including v0.1.0.0-NozySlay, cannot be identified for the update prompt.

### Editing workflow

1. Connect and let the driver read the keyboard’s settings.
2. Select the active onboard profile in the sidebar. Each of the four profiles has Main, Fn1, Fn2, and Fn3 keymap layers.
3. Select **Review changes** to see edits across tabs. Use **×** to exclude a change and **Undo removal** to put it back. Removing a new Rapid Trigger activation also removes its linked sensitivities for that key. **Apply changes** writes the remaining edits to the keyboard.

**Cancel** or **Esc** keeps the whole draft, including excluded changes, and pauses Auto Apply until you apply or discard the draft. Editing an imported gamepad profile still requires manual review.

**Discard edits** clears unsaved changes. **Undo discard** restores the draft for review until you edit again or change the keyboard, profile or session. Settings already verified on the keyboard stay in place.

**Auto Apply** waits 750 ms after a routine edit, including actuation, ordinary remaps, gamepad tuning and lighting. The status bar separates automatic edits from those awaiting review. Imports, Per LED RGB, USB polling rate, advanced assignments, macros and OS changes require review. Enabling Auto Apply with a pending draft holds that draft for review. Firmware flashing and the Xbox USB device toggle use their own controls.

Keep the tab open while editing offline. On reconnect, the driver compares the draft with the matching keyboard, profile and OS before you review it. After a partial save, use **Review & retry** for remaining edits or **Check keyboard** if a write could not be confirmed. An interrupted full profile import must be imported again.

### Remap several keys at once

Choose a layer in **Remap**. Drag a rectangle across the keyboard, or hold **Ctrl** (⌘ on Mac) and click keys to add or remove them. Click a catalog assignment or drag it onto a selected key to map the group. Dropping it on a key outside the selection changes only that key. **Restore physical defaults** resets each selected key to its own default.

Choose **Unassigned** to clear the regular key output on the selected layer. Separate gamepad and advanced assignments remain in place. On Fn layers, choose **Transparent Key** to use the mapping from the layer below.

### Where to save spare profiles

In **My Profiles**, drag an onboard profile to the storage location you want. Copying another onboard slot temporarily activates it, then restores the slot you were using. Apply or discard pending edits first.

| Destination | Where the copy lives | How to use it |
| --- | --- | --- |
| **Inactive profiles** | This browser on this device | Drop onto the panel to keep a local copy. Export JSON before clearing site data or changing browsers. |
| **Cloud Configs** | Online, linked to the keyboard serial | Drop onto a cloud slot to use the profile in other browsers with the same keyboard. |

### Cloud Configs

On [ae64pro.pages.dev](https://ae64pro.pages.dev/), open **My Profiles** to see four onboard slots and eight cloud slots. A normal connection sends the keyboard’s 12-byte serial to the cloud service to open its collection. The service records the latest connection time in UTC for that serial, including automatic reconnects. Refreshing or editing cloud profiles leaves that time unchanged. The service also saves the distinct country codes Cloudflare detects from connection IPs. It does not save IP addresses in the database. A VPN or proxy can change the detected country. Profile contents are uploaded only when you save to cloud.

**Anyone who knows your serial can read, replace or delete your cloud profiles, including macros.** The same collection follows a keyboard to its next owner. Avoid saving sensitive macros and keep an independent JSON export.

- Apply or discard pending edits, then drag an onboard card into a cloud slot or use **Save to Cloud**. Reading an inactive profile temporarily activates it.
- **Edit** changes a cloud draft. Rename the profile, change brightness and colors, or edit individual settings as JSON. **Delete** removes only the cloud copy.
- Drag a cloud card onto an onboard slot or use **Load to Keyboard**. Review firmware compatibility and shared changes before confirming. The outgoing profile is backed up in **Inactive profiles** in this browser. Download its JSON to retain the original shared settings.
- If the service is unavailable, you can still use onboard profiles. Use **Retry** to reconnect. The [API and testing guide](cloud-worker/README.md) covers storage and deployment.

Backups from v0.20 and v0.20.1 include the two profile lighting switches when supported. Restoring to firmware without these switches skips them. Restoring an older backup leaves the current switch settings unchanged. Cloud Configs and browser storage remain separate. Keep a downloaded backup before updating firmware.

### Back up and convert profiles before a firmware update

Switching from the v0.1.0.0 base to v0.1.3.0, including **v0.19.4, v0.20 and v0.20.1 Endgame**, can reset profiles and calibration. The Web Driver converts saved settings locally using the connected keyboard’s controls. It never copies raw flash pages.

1. Connect in normal mode, apply or discard pending edits, then open **Firmware → Back up four profiles**. Leave the keyboard connected while the driver visits each slot and returns to the starting profile. Check that the JSON file downloaded before flashing. If you use both Windows and macOS layouts, repeat in the other layout and keep both files.
2. Review and install the firmware separately. The backup button closes the flash review without starting an update. Recovery mode cannot read profiles.
3. Reconnect in the same OS layout. Open **Firmware → Convert and restore** and select your backup. A four-profile backup replaces the corresponding slots. A single version 2 profile export targets the active slot.
4. Review the destination, skipped settings and device-wide values. Confirm only if you trust the file. Keep the keyboard connected and avoid switching profiles. If verification fails, check the completed slots and the last attempted slot before retrying.

The backup includes profile names, four keymap layers, actuation and Rapid Trigger settings, switch assignments, advanced keys, macros, keyboard and strip colors, and supported Fn, gamepad and Per LED RGB settings. Only recognized switch settings are restored. A shared factory color layout can populate each Endgame profile. Separate per-profile Main colors are skipped on a shared-only destination.

**After restoring**, check calibration and recalibrate as needed. Review polling rate, lighting sleep, shake optimization, Xbox visibility, mouse speed and USB preference separately. Available values are included for reference. Recovery thresholds, boot checks and calibration data are never imported. The converter also supports transfers within either base. Use **My Profiles → Import** for compatible settings when downgrading.

### My Profiles

Connect the keyboard, apply or discard pending edits, then choose **My Profiles → Export**. Both options download one JSON file.

| Export option | What it saves | What Import does |
| --- | --- | --- |
| **Active profile** | The selected slot, including its name, four layers, actuation, Rapid Trigger, advanced keys, macros and lighting | Stages compatible settings in the active slot. Use **Apply changes** for Per LED RGB. |
| **Full keyboard** | All four slots in the current Windows or macOS layout, switch assignments and device-wide settings for reference | Shows a review before replacing the four slots. Export each OS layout separately. |

Both include keyboard and strip effects, palettes and static overrides. On compatible custom firmware, they also include gamepad mode, bindings and curves, Fn1–Fn3 colors, per-profile Main colors, and Per LED RGB. The latter saves all 136 colors, effect, brightness, speed, color mode and the per-side refresh rate where available. Gamepad mode controls how keys behave. Xbox USB visibility is a separate device-wide setting.

**Importing on factory firmware** skips custom settings and unsupported assignments. Standard settings still load. A change of firmware base can also exclude advanced keys and macros. Use **Firmware → Convert and restore** for the v0.1.0.0 to v0.1.3.0 upgrade. Older files without Per LED RGB leave the current split lighting unchanged.

Use **Save active profile** to keep an inactive copy in this browser, or **Add JSON** to add a backup made with the new export format. Drag an inactive card onto an onboard slot or choose a slot and click **Swap**. The driver saves the outgoing profile before writing the replacement. Inactive profiles show their firmware version and can be downloaded or deleted. To edit one, swap it into an onboard slot first.

Inactive swaps require compatible firmware and the same Windows or macOS layout bank. Use **Import** to transfer a profile between firmware families or open a full backup.

Older single-layer Fn RGB JSON files can also be imported from **My Profiles**. The file's Fn layer is staged in the active onboard profile.

In **Device Settings**, **Settings refresh interval** defaults to 30 seconds and can be turned off. The driver reads the active onboard profile and device settings only while the browser tab is focused and idle. It pauses during editing, pending changes, calibration, writes, and firmware operations. This setting controls configuration readback independently of USB polling and the live RGB and travel previews.

## Implemented features

| Area | Available controls |
| --- | --- |
| Overview | Select any virtual key to inspect its mapping, performance and controller assignment, including local-draft versus keyboard-confirmed status. |
| Key mapping | Remap one key or a group on Main or Fn1–Fn3. Choose **Unassigned** to clear a mapping or **Transparent Key** to inherit it. Search across Keyboard, Media, Mouse, Firmware, and Lighting from any catalog tab. Create key combinations in Advanced. |
| Quick Settings | Actuation Point, Rapid Trigger, and Deadzones in one page. Tune selected keys, copy settings to every key, or view live press distance. |
| Switches and calibration | A local switch catalog, per-key switch assignments, multi-key editing, Hall calibration, and live travel/ADC inspection. |
| Advanced Keys | Compact feature rows with Configure and Help buttons. The assignment list shows each action’s keys and whether it is onboard or staged. |
| Macros | A 16-slot editor and keyboard-event recorder; manual Down/Up events, delays, drag reordering, click/hold playback modes, repeat settings, and verified write-back. |
| Lighting | Keyboard effects and palettes, per-key static overrides, north/south LED controls, and independent effects, palettes, and colors for the 38 perimeter LEDs. |
| Device settings | Profile switching/renaming, Windows/macOS mode, firmware-supported polling rates, RGB sleep timer, and shake optimization. |
| Gamepad mode | Native-controller configuration with compatible custom firmware, plus a link to a separate software-mapper solution. |
| Firmware | Bundled or local binary selection, integrity checks, explicit review/start, automatic mode reconnection, and recovery-mode connections. |
| Workspace | Separate JSON import/export controls, English/Vietnamese languages, Mint/Dark/Light themes, and diagnostics. |
| Help | Open either [contact window](#help-and-contacts) from the desktop or Start menu. In the legacy layout, open **About us**. |

The live-distance gauge in **Quick Settings** tracks the furthest pressed key across the keyboard by default. Enable **Track selected keys only** to restrict it to the current selection. Stock and custom firmware use the same native travel-reading command.

### Advanced Keys

Choose **Configure** next to Dynamic Keystroke, Multi-Point Trigger, Mod-Tap, Toggle Key, End Key, SOCD, Rappy Snappy, Macros, or Key Combination. Each **?** opens the matching guide and local tutorial video where available. The keyboard map marks assigned features, and the **Assignments** list shows saved actions and staged edits. Use **Remove** to stage a removal, **Undo removal** to restore it before saving, and **Apply changes** to write edits to the keyboard. The list sits beside the feature catalog on wide screens and below it on narrow screens.

## Lighting

In **RGB Settings**, hover over a switch or focus it with the keyboard to read its description. The main bar shows power, **Live hardware RGB** and, on compatible builds, **Per LED RGB**. Open **More settings** on **Main effects** to control the north and south LEDs. The light strip has its own power switch.

The 5 × 5 grid includes 20 standard effects and three unlisted slots (L21–L23). The dashed tiles are experimental and may have no visible effect. The driver checks what the keyboard reads back. The strip normally offers five presets. Select a tile to see its description and supported adjustments. **Apply changes** saves the effect. **Live hardware RGB** starts enabled and reads colors from the connected keyboard while you view RGB Settings. You can turn it off to use the local preview.

**Main effects** previews L1–L20 before you apply changes. Select a preset or turn off **Live hardware RGB** to see the local preview. Click virtual keys to try L17–L20. You can pause the animation, and reduced-motion settings start it paused. The five Space LEDs show the effect at five separate positions. Per-key overrides stay in place.

The preview uses the lighting routines from a bundled firmware image in an isolated browser worker. No firmware is sent to the keyboard. A disconnected preview uses factory v0.1.3.0. Stock v0.1.0.0 and NozySlay report the same identity, so select **NozySlay** on L20 to preview overlapping ripples. Actual LED brightness, hardware timing, Fn overlays and random patterns can differ from the preview. L21–L23 have no local animation.

In **Per-key RGB** and **Light strip**, drag to select a group or use Ctrl/⌘ to toggle individual selections. The standard per-key editor groups the five Space LEDs together.

Both v0.20.1 builds retain the two v0.20 switches under **More settings**. Each starts off and is saved to the active profile with **Apply changes**.

- **Keep effect on Fn** leaves the Main lighting running while Fn1–Fn3 are held. Fn key actions still work and saved Fn colors remain available when you disable this option.
- **Keep lights on when PC is off** starts the profile lighting after about 1.5 seconds without host activity. The USB port must keep supplying power. USB suspend keeps the keyboard dark. The RGB sleep timer in **Settings** still applies. This option does not fix startup or USB detection issues.

On v0.9, select the onboard slot in the sidebar, edit **Per-key** colors and click **Apply changes** to save that slot’s Main overrides. Each slot starts with the previous shared colors until you save its own map. The editor shows which slot will receive the changes. Factory and older custom firmware continue to share Main per-key colors across the onboard slots. Light-strip overrides remain shared on all builds.

### Custom Fn colors

The experimental **XInput + Fn RGB** firmware adds independent static per-key colors for **four onboard profiles × three Fn layers**. The driver shows **Fn 1**, **Fn 2**, and **Fn 3** buttons beside the standard lighting buttons after the keyboard confirms support for the FNR1 extension. Factory firmware retains the standard interface.

- Keyboard and light-strip settings, per-key colors, and all three supported Fn color profiles are read automatically on connection and profile changes. A Refresh lighting button retries failed reads without replacing staged colors.
- Choose the active profile in the sidebar, then select a Fn lighting button. There is no additional profile or layer dropdown inside the editor.
- The shared keyboard switches to that Fn layer’s color draft. Drag on it to select keys, then choose a color; black turns a selected key off.
- Enable the layer’s custom colors and use **Review changes** → **Apply changes** to save them, or enable **Auto Apply**.
- Holding a key mapped to that Fn layer displays the saved static colors on the keyboard. Releasing Fn restores the normal effect. Disabling custom colors restores the factory Fn action-group colors.

Fn colors persist in the keyboard’s profile storage. They use the factory Fn intensity convention rather than the normal effect’s brightness slider. During editing, the preview shows the selected color draft, not a live reading of the physical Fn overlay. The perimeter strip keeps its normal settings and is not selectable in the Fn editor.

See the [Fn RGB guide](docs/firmware-research/fn-rgb/README.md) for firmware evidence, storage accounting, and hardware-validation limits.

## Gamepad mode

Open **Gamepad** from the keyboard workspace sidebar. Offline or on factory firmware, **Gamepad demo** lets you try assignments and analog curves. Demo edits stay on this page, never enter Review changes or Auto Apply, and disappear when you leave or connect a keyboard. **Reset demo** clears the board. The demo sends no controller input to games. **Tester** shows real controllers detected by the browser.

### Hardware Solution

Compatible custom firmware exposes native Xbox/XInput controller output on Windows while retaining keyboard configuration. After verifying support, the driver reads the active onboard gamepad profile and the travel limits for all 64 keys. Editing becomes available after the profile loads. Unsaved edits use the shared review and save controls for the connected keyboard and profile.

Gamepad has three views in both Reloaded and Legacy.

- **Mapping** shows all 64 keys and 24 controller actions. Select a key and choose an action, or drag an action onto the key. To clear a mapping, right-click the key or select **Remove assignment**.
- **Analog tuning** keeps the keyboard visible so you can select another assigned key without returning to Mapping. Tune the travel window, curve, and stick response here. Each analog assignment has its own curve. Drag its four points, use the arrow keys, or enter a point’s travel in millimeters and output from 0 to 255. Digital buttons use the key’s normal actuation and Rapid Trigger settings.
- **Tester** shows the axes and button values reported by the browser when you press a controller button.

**Review changes** → **Apply changes** saves to the active onboard profile. **Auto Apply** saves after you release a curve point. The **Xbox controller device** switch sits beside **Output mode**. Supported builds expose controller diagnostics and the session report rate under **Profile settings** → **Controller tools**.

**Upgrading to v0.10** starts each onboard gamepad slot with no assignments. Export older mappings using the earlier driver before flashing and load the JSON through **My Profiles → Import**. Main RGB, Fn colors, and the Xbox USB preference keep their existing formats. See the [curve investigation and firmware format](docs/firmware-research/gamepad/ANALOG_CURVES_V010.md).

Controller icons appear in the assignment picker, mapped keys and Keyboard Inspector. The inspector distinguishes pending edits from keyboard-confirmed assignments. Gamepad off dims preserved mappings.

#### Output modes

| Mode | Assigned physical keys | Unassigned keys |
| --- | --- | --- |
| Controller assignment only | Send controller input and suppress their normal keyboard input. | Work as keyboard keys. |
| Keyboard + Controller | Send both inputs, each according to its own travel/actuation settings. | Work as keyboard keys. |
| Gamepad off | Send normal keyboard input; controller output is neutral and mappings are preserved. | Work as keyboard keys. |

Use **Review changes** → **Apply changes** after changing modes or mappings, or enable **Auto Apply**. Gamepad off mutes controller output. The Xbox USB device switch controls whether Windows sees the controller.

From **v0.3** onward, the separate **Xbox controller device** switch removes or restores the controller interface through a brief USB reconnect. The driver verifies the same keyboard and requested state before reporting success. In v0.8.1 and newer, this choice is saved across power loss and applies across onboard profiles. After upgrading from v0.8, turn it off once to save the disabled preference. Earlier builds keep the choice until power loss. A keyboard without a saved preference starts enabled. Windows may retain historical hidden device entries. v0.2 keeps the switch disabled. See the [USB persistence report](docs/firmware-research/gamepad/USB_PERSISTENCE_V081.md).

#### Switch-aware travel defaults

Defaults use each physical key’s selected switch profile and catalog range, capped by its known keyboard-reported limit. Mixed-switch keyboards are supported. For **UR Ice Magnetic**, the default switch travel and full-output point are **3.31 mm**, with a **0.50 mm** start.

New assignments and restored examples use those per-key limits. Legacy 4.00 mm defaults, including factory-default gamepad ranges read from the keyboard, are adapted in the editor. Custom windows such as 1–3 mm, explicit maximum overrides, and imported profiles are preserved where applicable. Automatically managed windows are shortened when needed to fit a smaller range.

The driver reads the onboard gamepad profile and switch travel on connection. Later reads follow **Device Settings → Settings refresh interval** and preserve pending edits for the same keyboard and profile. Apply checks the keyboard’s actual travel limits before uploading. Use **My Profiles** for JSON backups.

**v0.4 and newer save applied gamepad mappings in the active onboard profile.** Apply once after upgrading, then the saved assignments, output mode, ranges and stick settings are restored after power loss. A profile without a valid saved mapping starts empty. v0.2/v0.3 remain session-only. The editor starts from the connected keyboard. It ignores older browser drafts from previous sessions. Apply pending edits before exporting or closing the tab. See the [v0.4 reconnect fix](docs/firmware-research/gamepad/RECONNECT_FIX_V04.md). **v0.5 fixes simultaneous controller keys and release updates** by preserving the native scanner’s event history around keyboard suppression; see the [rollover investigation](docs/firmware-research/gamepad/ROLLOVER_FIX_V05.md). **v0.6 adds explicit normal-key releases** and keeps suppression active through sensor faults and pending USB changes; see the [keyboard-release fix](docs/firmware-research/gamepad/KEYBOARD_RELEASE_FIX_V06.md). **v0.7 adds exact physical keyboard-output gates, momentary Fn press ownership and a real millisecond clock.** It also stages Transparent above Fn triggers and requests a prompt LED frame on layer changes. See the [input/Fn/timing report](docs/firmware-research/gamepad/INPUT_FN_TIMING_FIX_V07.md). **v0.8 removes repeated scan/release processing, caches controller calculations and corrects the sparse physical matrix.** See the [optimization report](docs/firmware-research/gamepad/SCAN_FN_OPTIMIZATION_V08.md); physical LED latency remains to be measured.

### Software Solution

The Software Solution opens the separate [Hall Analog Mapper project](https://github.com/z750sasr/he-kb-analog-mapper) for users who prefer a software solution with factory firmware. That application is maintained separately and is not installed or run by this website.

**My Profiles** includes supported gamepad and Fn settings in both export options. You can also import an older standalone gamepad or Fn backup on a compatible keyboard.

## Firmware updates and recovery

The [recovery guide](docs/firmware-research/releases/RECOVERY_WEB_DRIVER.md) explains the manual Esc + Space workflow. Verify the thresholds for your own keyboard before selecting Managed USB. Physical qualification is pending. The factory bootloader may report a blank serial. Keep only the intended AE64 Pro connected and use **Allow recovery keyboard** if prompted. Endgame checks the running application’s serial before and after the update. See the [verification and physical qualification checklist](docs/firmware-research/releases/RECOVERY_V2_VERIFICATION.md).

Firmware and Recovery share four groups. **Factory firmware** lists six versions from v0.1.3.0 back to v0.0.5.0. **Custom firmware** lists v0.16, v0.16.2, v0.19.4 - SOCDv2 and v0.20.1 - SOCDv2. **Specialized firmware** lists NozySlay and NzySL-Max. **Experimental builds** lists the non-SOCDv2 variants of v0.19.4 and v0.20.1. Select **?** to compare features, image sizes and offline instruction counts. [Firmware library](firmware/README.md)

[v0.1.0.0-NozySlay](firmware/custom/nozyslay/README.md) is an experimental lighting-only variant for [issue #49](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/issues/49). Main L20 can play up to 12 ripples at once. The keyboard still reports factory 0.1.0.0 and has factory features only. The build has been tested in emulation. Export your profiles before flashing.

To revert, choose a version under **Factory firmware**. Read its changelog before flashing. **Switching between the v0.1.0.0 and v0.1.3.0 bases can reset profiles, calibration and lighting in either direction.** Export profiles and record calibration and colors before switching. [Factory firmware archive](firmware/README.md) · [Factory changelogs](firmware/factory-research/release-notes.json)

1. Export settings and gamepad/Fn-color backups you want to retain.
2. Connect the intended keyboard, open **Firmware**, and choose an image.
3. Review its identity, size, and hash, then choose **Start firmware update**.
4. Keep USB connected while the driver writes, validates, restarts, and reconnects the keyboard.

The driver checks the container header, board ID, payload length, CRC-32, and catalog size/SHA-256 where available. It sends the complete image, requires the keyboard’s validation response before restarting, and excludes ordinary configuration traffic during the update.

Bootloader and application transitions reconnect automatically when the browser already permits access to those USB modes. The reviewed firmware stays selected through the handoff. If a mode needs browser permission, use **Allow recovery keyboard** or **Allow restarted keyboard** on the progress panel; the same update continues after selection without refreshing or reselecting its image. Automatic matching retains identity checks, and an explicit selection is still checked for board and run mode. Unresolved reconnection failures stop the update and offer **Reconnect keyboard**.

The normal **Connect keyboard** flow also accepts recovery mode. A recovery keyboard opens Firmware, clears the previous image selection, and requires a fresh firmware choice and explicit Start. Ordinary configuration pages remain unavailable in recovery mode. An authorized recovery replug is detected when no other keyboard session is active. Reconnecting through the Firmware panel after a failed update retains the selected image for review and a complete fresh transfer. Interrupted partial transfers are not silently resumed.

The catalog generator verifies the listed binaries and matches the comparison data to the measured image hashes. GitHub Pages and both Cloudflare Pages sites package all four groups. The local `firmware/stock firmware/` folder is reserved for private readbacks.

~~~powershell
node scripts/build-firmware-catalog.cjs
~~~

GitHub Pages regenerates the catalog and packages the actual binaries during deployment. Flashing/recovery on physical hardware is not guaranteed by file checks or simulated tests.

On **v0.16.2**, select profile 1, open Diagnostics and set your Esc and Space thresholds manually. Every completed v0.16.2 Web Driver flash resets both stored limits to 65,535 and clears both boot checks. Keep the keyboard connected until the reset is verified. Diagnostics shows **Unconfigured**. Mouse speed and the USB preference are retained. Ordinary restarts preserve your setup. Save a USB preference and verify two separate power-ons, first with the keys released and then with both fully held. The driver no longer offers v0.17.5.2 or v0.17.6-beta because an [offline replay](docs/firmware-research/incident-v0192/audit17.md) reproduced stuck keys during USB initialization. See the [recovery workflow](docs/firmware-research/releases/RECOVERY_WEB_DRIVER.md).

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
node tests/firmware/v020-compatibility-tests.cjs
node tests/profiles/v020-cloud-tests.cjs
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
node tests/gamepad/workspace-browser-tests.cjs
node tests/lighting/fn-ui-tests.cjs
node tests/lighting/automatic-read-tests.cjs
node tests/lighting/fn-selection-tests.cjs
node tests/lighting/fn-mapping-tests.cjs
node tests/lighting/fn-protocol-tests.cjs
node tests/lighting/effect-preview-tests.cjs
node tests/lighting/main-replay-tests.cjs
~~~

These checks use simulated transports and do not open a real keyboard. Optional compiled-C harnesses provide additional protocol verification. Firmware build requirements, commands, symbols, and image audits are documented in the [custom firmware guide](firmware/custom/ae64-xinput/README.md).

Further documentation:

- [AE64 protocol](docs/AE64_PROTOCOL.md)
- [Switch catalog names, grouping, and images](docs/SWITCH_CATALOG_OVERRIDES.md)
- [Key combinations and onboard limits](docs/KEY_COMBINATIONS_AND_MEMORY.md)
- [Firmware reverse engineering and reconstructed version changes](docs/firmware-research/README.md)
- [Custom Fn lighting](docs/firmware-research/fn-rgb/README.md)

## Help and contacts

Open [Help](https://ae64pro.pages.dev/about) and select a window to copy a Discord username or visit a profile.

| Window | Steam | Discord | GitHub |
| --- | --- | --- | --- |
| My contacts | [Steam profile](https://steamcommunity.com/profiles/76561198317725930/) | `hmtchokeking` | [z750sasr](https://github.com/z750sasr) |
| Tier 1.5 Negev Operator | [tuk3k](https://steamcommunity.com/id/tuk3k/) | `tuktuktuktuktuk_` | [tuk3kCS](https://github.com/tuk3kCS/) |

## Contributing

The project is evolving quickly. Help by testing the driver and [reporting reproducible issues](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/issues). Include the firmware version, browser/OS, active profile, steps to reproduce, and expected versus actual behavior. State whether the issue involves factory or custom firmware, and remove private information from attached logs or captures.

Please coordinate significant changes with the maintainers before starting. Editorial switch names and images belong in the catalog overrides rather than changes to the captured firmware values.

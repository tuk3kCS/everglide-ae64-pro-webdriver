# Graph Report - everglide-ae64-pro-webdriver  (2026-12-10)

## Scan scope and integrity

- Repository revision: `ed69bd3cc6b2e383525dc44d10689962def85466`.
- Included repository code, tests and text documentation. Excluded generated disassembly excerpts, standalone media, and inputs excluded by the repository ignore rules.
- Syntax extraction did not report an exception. Graphify marked 43 inputs as skipped for structural extraction, mostly JSON data and non-code inputs.
- Pre-build diagnostics found 227 candidate edges targeting undeclared endpoints and 171 same-endpoint edge variants that the undirected graph can collapse. The HTML graph may synthesize some code-reference nodes. See `health.json` for counts and examples.
- Structural extraction used no model calls. Semantic extraction ran in the chat using subagents. Exact provider token usage was not available from the agent tool.

## Corpus Check
- 273 files · ~252,438 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 40 file(s) not represented in the graph (top: .zip 10, .bin 8, .elf 4)

## Summary
- 2494 nodes · 5341 edges · 130 communities (114 shown, 16 thin omitted)
- Extraction: 86% EXTRACTED · 14% INFERRED · 0% AMBIGUOUS · INFERRED: 731 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ed69bd3c`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- WebHID Packet Transport
- Portable Controller Logic
- Firmware Gamepad Evaluation
- Page Binding and Polling
- Web Driver Page Rendering
- Gamepad Vendor Commands
- Profile Defaults and Colors
- Controller Studio
- Board Scan and Scheduling
- Device and Profile Updates
- Fn Lighting Storage
- Magnetic Switch Catalog
- Firmware Flasher Tests
- Macro Editor
- Profile Import and Export
- Gamepad Travel Limit Tests
- Dynamic Keystroke Editor
- Combination Key Mapping
- Native Input Regression Tests
- Fn Lighting Editor
- Gamepad Overview
- Reloaded Lighting Panels
- Synthetic Board Interface
- Multipoint Key Editor
- Scanner and Report Timing
- Gamepad Mapping Storage
- Pages Release Versioning
- Fn Key Mapping Tests
- Tap Hold and Toggle
- Flash Diagnostics UI
- Fn Selection Tests
- GitHub Pages Deployment
- Gamepad Model Tests
- Factory Update Protocol
- Portable Protocol Validation
- Firmware Selection and Review
- Overview Selection Tests
- Python Firmware Tools
- Xbox USB Transport
- Keyboard Release Regression
- Browser Fn RGB Protocol
- Firmware Runtime Helpers
- Repository Smoke Tests
- Flash Inventory Tests
- Application Container Parser
- Portable AGP1 Codec
- Firmware Fn RGB Protocol
- RISC-V Trampoline Verification
- Profile Bundle Tests
- Reloaded About Desktop
- Portable Xbox Descriptor Code
- Firmware Gamepad Protocol
- Firmware Transfer and Validation
- Recovery Connection Tests
- Portable Xbox Test Cases
- USB Persona Regression Tests
- Firmware Review Tests
- RGB Effect Preview Tests
- Project UI Analysis
- Gamepad Reconnect History
- Project Guide
- Profile Refresh
- Switch Catalog Decisions
- v0.12 Project State
- Bootloader Reference Model
- Research Evidence Verification
- Candidate Verification
- Native Integer Types
- Firmware Build and Patch
- Firmware Compatibility Manifest
- Firmware Library and Testing
- USB Reconnect Tests
- Settings Refresh Tests
- Reloaded Remap Catalog
- Repository Design Documentation
- Web Driver Interface
- Web Driver Tests
- Repository Design Documentation 2
- Controller Development History
- Controller Development History 2
- MCU and Memory Research
- Web Driver Interface 2
- Web Driver Tests 2
- Web Driver Tests 3
- Controller Development History 3
- Controller Development History 4
- MCU and Memory Research 2
- Web Driver Interface 3
- Reloaded Interface
- Lighting Firmware Research
- Firmware Library
- Board Scan and USB
- Web Driver Tests 4
- Web Driver Tests 5
- Repository Design Documentation 3
- Lighting Firmware Research 2
- Controller Development History 5
- Board Regression Tests
- Board Regression Tests 2
- Firmware Library 2
- Lighting Firmware Research 3
- Repository Design Documentation 4
- Web Driver Tests 6
- Lighting Firmware Research 4
- Lighting Firmware Research 5
- Controller Development History 6
- Controller Development History 7
- Board Regression Tests 3
- Web Driver Interface 4
- Controller Development History 8
- Web Driver Interface 5
- Controller Development History 9
- External Symbols
- Project Documentation
- Factory Protocol Research
- Factory Protocol Research 2
- Reloaded Interface 2
- Reloaded Interface 3
- Lighting Firmware Research 6
- Lighting Firmware Research 7
- Lighting Firmware Research 8
- Lighting Firmware Research 9
- Factory Protocol Research 3
- Factory Protocol Research 4
- Repository Design Documentation 5
- External Symbols 2

## God Nodes (most connected - your core abstractions)
1. `AE64HidTransport` - 86 edges
2. `memcpy()` - 63 edges
3. `memset()` - 44 edges
4. `clampByte()` - 38 edges
5. `board_scan_hook()` - 30 edges
6. `mount()` - 29 edges
7. `bindPage()` - 26 edges
8. `board_schedule_hook()` - 24 edges
9. `rec()` - 24 edges
10. `board_dispatch_hook()` - 21 edges

## Surprising Connections (you probably didn't know these)
- `Exact-physical-source keyboard output gate` --conceptually_related_to--> `board_key_process_hook()`  [INFERRED]
  docs/firmware-research/gamepad/INPUT_FN_TIMING_FIX_V07.md → firmware/custom/ae64-xinput/source/board/board_port.c
- `Generation-checked scan publication` --references--> `board_scan_hook()`  [EXTRACTED]
  docs/firmware-research/gamepad/PERFORMANCE_V013.md → firmware/custom/ae64-xinput/source/board/board_port.c
- `Session controller cadence targets` --references--> `board_schedule_hook()`  [EXTRACTED]
  docs/firmware-research/gamepad/CONTROLLER_V011.md → firmware/custom/ae64-xinput/source/board/board_port.c
- `Mapped-flash record readback` --conceptually_related_to--> `fn_storage_decode()`  [INFERRED]
  docs/firmware-research/fn-rgb/fn-storage/FINDINGS.md → firmware/custom/ae64-xinput/source/board/fn_storage.c
- `Coexisting compact and legacy Fn records` --references--> `fn_storage_decode()`  [EXTRACTED]
  docs/firmware-research/hardware/PHYSICAL_FLASH_READBACK.md → firmware/custom/ae64-xinput/source/board/fn_storage.c

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Manufacturer WebHID update evidence** — docs_firmware_research_protocol_flash_protocol_ae64_pro_container_and_flashing_protocol, docs_firmware_research_protocol_evidence_p01_js_p01_manufacturer_command_family_evidence, docs_firmware_research_protocol_evidence_p02_js_p02_manufacturer_firmware_subcommand_evidence, docs_firmware_research_protocol_evidence_p03_js_p03_manufacturer_packet_utility_evidence, docs_firmware_research_protocol_evidence_p04_js_p04_manufacturer_firmware_packet_builder_evidence, docs_firmware_research_protocol_evidence_p05_js_p05_manufacturer_hid_report_manager_evidence, docs_firmware_research_protocol_evidence_p06_js_p06_manufacturer_upgrade_coordinator_evidence, docs_firmware_research_protocol_evidence_p07_js_p07_manufacturer_hid_device_manager_evidence, docs_firmware_research_protocol_evidence_p08_js_p08_manufacturer_hid_command_queue_evidence [EXTRACTED 1.00]

## Communities (130 total, 16 thin omitted)

### Community 0 - "WebHID Packet Transport"
Cohesion: 0.06
Nodes (13): AE64HidTransport, clampByte(), decodeAdvanced(), decodeColors(), decodeCustomFirmware(), decodeSerial(), encodeColors(), le16() (+5 more)

### Community 1 - "Portable Controller Logic"
Cohesion: 0.07
Nodes (79): analog(), analog_valid(), axis_value(), curve_valid(), depth(), digital(), digital_valid(), gp_bound_keys() (+71 more)

### Community 2 - "Firmware Gamepad Evaluation"
Cohesion: 0.07
Nodes (76): analog(), analog_valid(), axis_value(), curve_valid(), depth(), digital(), digital_valid(), gp_bound_keys() (+68 more)

### Community 3 - "Page Binding and Polling"
Cohesion: 0.06
Nodes (63): rgbToHex(), assignSwitchProfile(), beginKeySelection(), beginLightingSelection(), bindKeySelection(), bindLightingSelection(), bindMappingKeySelection(), bindNumberPair() (+55 more)

### Community 4 - "Web Driver Page Rendering"
Cohesion: 0.07
Nodes (63): aboutPage(), activeActuationDistance(), ADVANCED_FEATURE_INFO, ADVANCED_FEATURES, advancedAssignmentEntries(), advancedAssignmentsPanel(), advancedKeyMeta(), advancedPage() (+55 more)

### Community 5 - "Gamepad Vendor Commands"
Cohesion: 0.06
Nodes (55): Active profile selector, Advanced keyboard dialogs, Firmware recovery entry, Offline workspace and device initialization, Ordered classic script bootstrap, Reloaded application entry, Reloaded search metadata, Reloaded workspace shell (+47 more)

### Community 6 - "Profile Defaults and Colors"
Cohesion: 0.05
Nodes (57): AE64 Pro stock gamepad capability, Calibrated Hall travel query path, Registered stock USB collections, Stock feature advertisement, Stock Handle family stub, Stock update and recovery boundaries, AGP1 USB state and visibility control, Append-only custom firmware extension (+49 more)

### Community 7 - "Controller Studio"
Cohesion: 0.05
Nodes (44): DECORATIVE_LAYOUT, defaultKeycode(), defaultPalette(), defaultPerformance(), defaultProfile(), FALLBACK_TRANSLATIONS, isAe64Device(), KEYCODE_GROUPS (+36 more)

### Community 8 - "Board Scan and Scheduling"
Cohesion: 0.12
Nodes (54): board_advanced_key_hook(), board_dispatch_hook(), board_fn_load_hook(), board_fn_render_hook(), board_fn_save_hook(), board_key_action(), board_key_context(), board_key_process_hook() (+46 more)

### Community 9 - "Device and Profile Updates"
Cohesion: 0.07
Nodes (42): keyboardInputAllowed(), suppressPageKeyboardInput(), toolRoute, watchPagesRelease(), clearDirty(), connectKeyboard(), detectKnownKeyboard(), hideProgress() (+34 more)

### Community 10 - "Fn Lighting Storage"
Cohesion: 0.09
Nodes (41): Fn RGB storage findings for stock v0.1.0.0, Mapped-flash record readback, Native keymap save and trailer replay, Native profile keymap allocation, Per-profile FNR1 trailer, Native keymap load and save excerpts, Native profile address table, Native profile reset path (+33 more)

### Community 11 - "Magnetic Switch Catalog"
Cohesion: 0.06
Nodes (42): loadSwitchCatalog(), SWITCH_CATALOG_DEVICE, switchCatalogEntries(), switchColor(), switchImagePath(), switchUInt16(), validateSwitchCatalog(), api (+34 more)

### Community 13 - "Firmware Flasher Tests"
Cohesion: 0.06
Nodes (27): fs, { WASI }, eligible(), Reconnector, crypto, directory, fs, generate() (+19 more)

### Community 14 - "Macro Editor"
Cohesion: 0.15
Nodes (39): applyMacroDraft(), bindMacroConfiguration(), bindMacroDragAndDrop(), collectMacroDraftFromForm(), defaultMacroDraft(), loadMacroWorkspace(), MACRO_PLAYBACK_MODES, macroActionLimit() (+31 more)

### Community 15 - "Profile Import and Export"
Cohesion: 0.13
Nodes (37): adoptTransferMainRgb(), applyProfileNativeRecords(), assertProfileTransferTarget(), exportOnboardProfile(), importGamepadBackup(), importProfileBundle(), parseProfileBundle(), profileAdvancedFromKeyboard() (+29 more)

### Community 16 - "Gamepad Travel Limit Tests"
Cohesion: 0.07
Nodes (31): assert, caps, fs, limits(), main(), path, profile, vm (+23 more)

### Community 17 - "Dynamic Keystroke Editor"
Cohesion: 0.13
Nodes (36): applyDynamicKeystrokeDraft(), bindDksConfiguration(), bindDksKeyPicker(), defaultDksDraft(), DKS_ACTION_COLORS, DKS_CAPTURED_HOST_CODES, DKS_CAPTURED_LEGACY_EXTENDED_CODES, DKS_CAPTURED_MOUSE_CODES (+28 more)

### Community 18 - "Combination Key Mapping"
Cohesion: 0.13
Nodes (35): applyMappingPickerKeycode(), bindCombinationConfiguration(), bindMappingPicker(), COMBINATION_LAYER_NAMES, COMBINATION_MODIFIERS, COMBINATION_TRIGGER_KEYS, combinationAssignmentEntries(), combinationBaseToken() (+27 more)

### Community 19 - "Native Input Regression Tests"
Cohesion: 0.16
Nodes (32): key(), p16(), rec(), advanced_emit(), aliases_and_context(), any_usage(), board_advanced_key_hook(), board_key_action() (+24 more)

### Community 20 - "Fn Lighting Editor"
Cohesion: 0.16
Nodes (35): acceptFnLightingSave(), applyFnLighting(), bindFnLightingPage(), canonicalFnColors(), commitFnLightingSelection(), expectsProfileMainRgb(), fnLayerFromKeycode(), fnLightingAvailable() (+27 more)

### Community 21 - "Gamepad Overview"
Cohesion: 0.12
Nodes (28): applyGamepadChange(), bindGamepadDraftTarget(), bindGamepadOverview(), canApplyGamepadChange(), gamepadConfigurationEqual(), gamepadDraft(), gamepadDraftCanBeEdited(), gamepadDraftHasChanges() (+20 more)

### Community 22 - "Reloaded Lighting Panels"
Cohesion: 0.12
Nodes (27): applyReloadedLivePressSize(), bindLivePressArrows(), bindLivePressPointer(), bindReloadedColorPlane(), preview(), updatePointer(), livePressArrows, paintReloadedFnColors() (+19 more)

### Community 23 - "Synthetic Board Interface"
Cohesion: 0.08
Nodes (24): board_device_info(), board_keyboard_release_hook(), board_usb_initialize(), usb_start(), protocol(), stock_add_endpoint(), stock_add_interface(), stock_advanced_key_original() (+16 more)

### Community 24 - "Multipoint Key Editor"
Cohesion: 0.18
Nodes (26): advancedDraftFeatureCode(), advancedDraftKeyIds(), applyMultipointDraft(), bindMultipointConfiguration(), defaultMultipointDraft(), MPT_ALLOWED_CODES, MPT_CAPTURED_BASIC_CODES, MPT_CAPTURED_EXTENDED_CODES (+18 more)

### Community 25 - "Scanner and Report Timing"
Cohesion: 0.17
Nodes (23): board_scan_hook(), board_schedule_hook(), board_test_report(), analog(), board_test_evaluation_hook(), complete(), digital(), fixture() (+15 more)

### Community 26 - "Gamepad Mapping Storage"
Cohesion: 0.18
Nodes (23): checksum(), copy(), gp_storage_address(), gp_storage_append(), gp_storage_read(), gp_usb_storage_address(), gp_usb_storage_append(), gp_usb_storage_read() (+15 more)

### Community 27 - "Pages Release Versioning"
Cohesion: 0.09
Nodes (22): concurrency, cancel-in-progress, group, name, on, push, workflow_dispatch, permissions (+14 more)

### Community 28 - "Fn Key Mapping Tests"
Cohesion: 0.10
Nodes (17): assert, factory, fs, path, assert, cp, equal(), main() (+9 more)

### Community 29 - "Tap Hold and Toggle"
Cohesion: 0.25
Nodes (23): applySimpleAdvancedDraft(), bindSimpleAdvancedConfiguration(), normalizeSimpleAdvancedDraft(), openSimpleAdvancedConfiguration(), openSimpleAdvancedOutputPicker(), renderSimpleAdvancedConfiguration(), selectSimpleAdvancedHost(), SIMPLE_ADVANCED_FEATURES (+15 more)

### Community 30 - "Flash Diagnostics UI"
Cohesion: 0.20
Nodes (21): bindFlashInventory(), exportableFlashReport(), exportFlashBinary(), flashAddress(), flashHex(), flashInventoryAvailable(), flashInventoryBuild(), flashInventoryNames (+13 more)

### Community 31 - "Fn Selection Tests"
Cohesion: 0.11
Nodes (22): appliedColors, assert, c, down(), fnNodes, fs, keys, listeners (+14 more)

### Community 32 - "GitHub Pages Deployment"
Cohesion: 0.10
Nodes (22): name, runs-on, steps, timeout-minutes, environment, name, needs, runs-on (+14 more)

### Community 33 - "Gamepad Model Tests"
Cohesion: 0.09
Nodes (19): actual, assert, c, custom, d, digital, empty, f (+11 more)

### Community 34 - "Factory Update Protocol"
Cohesion: 0.10
Nodes (21): DeviceInfo enum entry, FirmwareUpgrade and Handle command-family enums, P01 manufacturer command-family evidence, Firmware upgrade subcommand enum, P02 manufacturer firmware subcommand evidence, Fixed-width report packing helpers, P03 manufacturer packet utility evidence, Manufacturer upgrade packet builder (+13 more)

### Community 35 - "Portable Protocol Validation"
Cohesion: 0.35
Nodes (20): gp_crc32(), begin(), call(), commit(), init(), main(), p16(), p32() (+12 more)

### Community 36 - "Firmware Selection and Review"
Cohesion: 0.23
Nodes (20): authorizeFirmwareHandoff(), bindFirmwarePage(), connectFirmwareDevice(), detectFirmwareRecovery(), enterFirmwareRecovery(), FIRMWARE_FILTERS, firmwareFileUrl(), firmwareHasPendingChanges() (+12 more)

### Community 37 - "Overview Selection Tests"
Cohesion: 0.12
Nodes (15): defaults(), defaultTravel(), emptyProfile(), evaluate(), level(), validate(), validateCurve(), assert (+7 more)

### Community 38 - "Python Firmware Tools"
Cohesion: 0.21
Nodes (7): add(), simulate(), val(), hid_descriptor(), inspect(), main(), main()

### Community 39 - "Xbox USB Transport"
Cohesion: 0.19
Nodes (19): arm_out(), in_complete(), out_complete(), xbox_active(), stock_read(), ae64_xusb_config_valid(), ae64_xusb_configured(), ae64_xusb_control() (+11 more)

### Community 40 - "Keyboard Release Regression"
Cohesion: 0.29
Nodes (19): board_test_install(), backspace_is_not_key_up(), calibration_guards(), clear_keyboard(), existing_hold(), keyboard_process(), keyboard_send(), ledger_append() (+11 more)

### Community 41 - "Browser Fn RGB Protocol"
Cohesion: 0.21
Nodes (13): Client, crc32(), decode(), decodeFn565(), decodeMain(), encode(), encodeFn565(), pack565() (+5 more)

### Community 42 - "Firmware Runtime Helpers"
Cohesion: 0.23
Nodes (17): install(), memcpy(), harness_install(), begin(), command(), install(), main(), p32() (+9 more)

### Community 43 - "Repository Smoke Tests"
Cohesion: 0.13
Nodes (8): APP_FILES, equal(), FakeDevice, fs, main(), path, read(), vm

### Community 44 - "Flash Inventory Tests"
Cohesion: 0.12
Nodes (15): assert, context, downloads, fs, lowReadbackBytes, main(), node(), nodes (+7 more)

### Community 45 - "Application Container Parser"
Cohesion: 0.20
Nodes (8): flash_packets(), inspect(), main(), packet_plan(), repackage(), write_new(), Offline container and packet verification, ContainerTests

### Community 46 - "Portable AGP1 Codec"
Cohesion: 0.26
Nodes (15): analog_slot(), clear(), copy(), gp_vendor_handle(), gp_vendor_init(), gp_wire_decode(), magic(), p16() (+7 more)

### Community 47 - "Firmware Fn RGB Protocol"
Cohesion: 0.21
Nodes (12): main(), copy(), fn_rgb_handle(), fn_rgb_init(), get_metadata(), payload_crc(), process(), put32() (+4 more)

### Community 48 - "RISC-V Trampoline Verification"
Cohesion: 0.26
Nodes (5): check_trampolines(), Elf32, Machine, require(), signed()

### Community 49 - "Profile Bundle Tests"
Cohesion: 0.12
Nodes (13): assert, fixture(), fs, main(), path, vm, assert, browser (+5 more)

### Community 50 - "Reloaded About Desktop"
Cohesion: 0.20
Nodes (13): Author-owned About page, Desktop start menu, Reloaded About desktop, Window taskbar, end(), focusWindow(), hideWindow(), maximizeWindow() (+5 more)

### Community 51 - "Portable Xbox Descriptor Code"
Cohesion: 0.35
Nodes (15): ae64_xusb_config_valid(), ae64_xusb_configured(), ae64_xusb_control(), ae64_xusb_device_descriptor(), ae64_xusb_encode_input(), ae64_xusb_in_complete(), ae64_xusb_init(), ae64_xusb_interface_descriptor() (+7 more)

### Community 52 - "Firmware Gamepad Protocol"
Cohesion: 0.28
Nodes (14): analog_slot(), clear(), copy(), gp_vendor_handle(), gp_vendor_init(), gp_wire_decode(), magic(), p16() (+6 more)

### Community 53 - "Firmware Transfer and Validation"
Cohesion: 0.29
Nodes (14): bytesOf(), checkIdentity(), command(), crc32(), decodeInfo(), digest(), hasDevelopmentMarker(), identity() (+6 more)

### Community 54 - "Recovery Connection Tests"
Cohesion: 0.14
Nodes (8): assert, Device, fixture(), fs, main(), path, root, vm

### Community 56 - "USB Persona Regression Tests"
Cohesion: 0.34
Nodes (14): board_configuration(), board_device_descriptor(), board_ep0_hook(), board_other_speed(), make_configuration(), descriptors(), finish(), main() (+6 more)

### Community 57 - "Firmware Review Tests"
Cohesion: 0.14
Nodes (14): assert, catalog, context, fakeTransport, fetches, fs, main(), node() (+6 more)

### Community 58 - "RGB Effect Preview Tests"
Cohesion: 0.13
Nodes (14): assert, context, fingerprints, fs, labels, nodes, painted, path (+6 more)

### Community 59 - "Project UI Analysis"
Cohesion: 0.15
Nodes (13): AE64 Pro Control architecture, Classic script runtime order, Shared native transport for firmware AGP1 and FNR1, Verified staged write pipeline, Vendor boot and update sequence, Browser and offline UI regression coverage, Browser UI module responsibilities, Lighting power panel controls (+5 more)

### Community 60 - "Gamepad Reconnect History"
Cohesion: 0.15
Nodes (14): USB visibility status and revision, AE64 Pro v0.11 controller and gamepad enhancement, Capability-gated report tuning and diagnostics, Held physical-key rearming, Session controller cadence targets, USB persona ownership and timeout reporting, Canonical digital pressed state, Physical distance and existing-key-event adapter (+6 more)

### Community 61 - "Project Guide"
Cohesion: 0.14
Nodes (14): AE64 modifier mask and trigger usage, Combination timing versus macro delays, Key combinations and onboard limits, Onboard AE64 resource limits, AE64 Pro Control, Board matched compatibility, Device Settings refresh interval, Firmware update and recovery flow (+6 more)

### Community 62 - "Profile Refresh"
Cohesion: 0.24
Nodes (12): adoptRefreshedLighting(), applySettingsRefresh(), maybeRefreshOnboardSettings(), noteSettingsInteraction(), pausedSettingsRefresh, resetSettingsRefreshClock(), setSettingsRefreshInterval(), settingsReadPacket() (+4 more)

### Community 63 - "Switch Catalog Decisions"
Cohesion: 0.15
Nodes (13): Hall-effect switch assets, Local switch catalog, Switch artwork provenance, Board-aware local catalog, Catalog migration retention, Factory catalog synchronization, Local display metadata separate from firmware values, Magnetic switch catalog and updater (+5 more)

### Community 64 - "v0.12 Project State"
Cohesion: 0.15
Nodes (13): Embedded gamepad transport ownership, Main driver integration validation, Offline checks versus hardware evidence, Reproducible firmware build and range regression, Simulated firmware transfer matrix, AE64 Pro project state v0.12, Archived diagnostic experiments, Custom SRAM budget (+5 more)

### Community 65 - "Bootloader Reference Model"
Cohesion: 0.28
Nodes (9): ae64_reference_choose_boot(), ae64_reference_receive_chunk(), ae64_reference_validate_download(), copy_buffered_block(), payload_crc32(), read_board_id(), read_le32(), valid_image() (+1 more)

### Community 67 - "Candidate Verification"
Cohesion: 0.24
Nodes (4): main(), check(), main(), decode_jal()

### Community 69 - "Firmware Build and Patch"
Cohesion: 0.29
Nodes (8): direct_stack_frames(), elf_read(), jal(), lui_addi(), main(), hook(), patch(), sha()

### Community 70 - "Firmware Compatibility Manifest"
Cohesion: 0.15
Nodes (12): catalog_endpoint, device, board_id, installed_version, microchip_id, name, pid, product_id (+4 more)

### Community 71 - "Firmware Library and Testing"
Cohesion: 0.15
Nodes (13): AE64 Pro firmware library, Board specific factory archive, Bootloader validation and restart, Factory image integrity checks, Firmware catalog packaging and private capture exclusion, Four-point curves v0.10 rollback, Manual v0.13 test path, Recovery mode connection and fresh transfer (+5 more)

### Community 72 - "USB Reconnect Tests"
Cohesion: 0.22
Nodes (10): assert, cleaned(), device(), draftsRetained(), fixture(), fs, main(), path (+2 more)

### Community 73 - "Settings Refresh Tests"
Cohesion: 0.15
Nodes (9): assert, context, fs, listeners, logs, path, preferences, sent (+1 more)

### Community 74 - "Reloaded Remap Catalog"
Cohesion: 0.18
Nodes (8): paintReloadedRemapCatalog(), search(), updateCatalog(), reloadedRemapCodes, reloadedRemapExpanded, reloadedRemapGlyphs, reloadedRemapGroups, reloadedRemapIcon()

### Community 75 - "Repository Design Documentation"
Cohesion: 0.17
Nodes (12): AE64 Pro vendor HID report protocol, Color override and framebuffer fields, DeviceInfo custom version marker, Exclusive lease for firmware update, Fn layer transparent mappings, Hall conversion and native calibration record, Paged macro records, Per-profile Main RGB record (+4 more)

### Community 76 - "Web Driver Interface"
Cohesion: 0.33
Nodes (10): bindRappySnappyConfiguration(), defaultRappySnappyDraft(), openRappySnappyConfiguration(), prepareRappySnappyDraft(), rappyDraftFromRecord(), rappySnappyEditor(), rappySnappyPickerKeyboardHtml(), renderRappySnappyConfiguration() (+2 more)

### Community 77 - "Web Driver Tests"
Cohesion: 0.17
Nodes (10): assert, caps, context, fs, keys, path, source, state (+2 more)

### Community 78 - "Repository Design Documentation 2"
Cohesion: 0.18
Nodes (11): Binary-derived changes versus manufacturer release notes, Factory application version lineage, Native prior report cache, NKRO report layout change, Reconstructed stock firmware changes, Switch selection clears calibration state, AE64 Pro firmware research index, Headroom charts (+3 more)

### Community 79 - "Controller Development History"
Cohesion: 0.18
Nodes (11): AGC2 gamepad mapping format, Four-point analog curves in AE64 Pro v0.10, GPR2 profile storage record, Independent four-point analog curves, Wootility curve preset reference, AGC1 gamepad mapping format, AGP1 gamepad configuration contract, Board and capability handshake (+3 more)

### Community 80 - "Controller Development History 2"
Cohesion: 0.24
Nodes (11): Controller digital transition queue, Native Windows XInput integration plan, Native XUSB interface and transfer backend, Persistent asynchronous XUSB buffering, Post-scan calibrated travel sampling, Descriptor relocation and XUSB binding, Native fixed-size keyboard report ring, Portable XUSB reference backend (+3 more)

### Community 81 - "MCU and Memory Research"
Cohesion: 0.18
Nodes (10): board, device, excluded_samples, feature, on-board-flash, openocd-probe, openocd-soc, soc (+2 more)

### Community 82 - "Web Driver Interface 2"
Cohesion: 0.40
Nodes (10): observeRenderedTranslations(), populateLanguageSelectors(), renderedTranslationPatterns, setLanguage(), translateElementAttributes(), translatePatternValue(), translateRenderedContent(), translateStaticPage() (+2 more)

### Community 83 - "Web Driver Tests 2"
Cohesion: 0.22
Nodes (7): assert, fs, main(), mounted(), path, transport(), vm

### Community 84 - "Web Driver Tests 3"
Cohesion: 0.20
Nodes (10): assert, c, fs, main(), path, root, run(), saved (+2 more)

### Community 85 - "Controller Development History 3"
Cohesion: 0.20
Nodes (10): Fn release instruction trace, Held Fn layer reconciliation, Normal action resolution instruction trace, Transparent action fallback, Exact-physical-source keyboard output gate, Momentary Fn action origin, v0.7 physical keyboard-output gates, momentary Fn and hardware timing, Verified GPTMR millisecond clock (+2 more)

### Community 86 - "Controller Development History 4"
Cohesion: 0.20
Nodes (10): Reserved custom SRAM, AE64 Pro v0.13 development performance report, APF1 firmware measurement sessions, Generation-checked scan publication, Independent candidate flash audit, Sparse mapped-key scan optimization, Firmware SRAM and flash budgets, Gamepad polling and MCU headroom in AE64 Pro v0.10 (+2 more)

### Community 87 - "MCU and Memory Research 2"
Cohesion: 0.20
Nodes (10): AE64 Pro processor and toolchain research, Factory application memory reconstruction, Inferred HPM5300 family, Physical recovery prerequisite, RV32 compressed instructions, Sparklink browser SDK boundary, Factory image initialization regions, Factory startup memory maps (+2 more)

### Community 88 - "Web Driver Interface 3"
Cohesion: 0.40
Nodes (8): hsv(), lightingEffectKeyPreview(), lightingEffectPreviewLabel(), lightingEffectPreviewSource(), refreshLightingEffectPreview(), sample(), style(), syncLightingEffectPreviewStatus()

### Community 89 - "Reloaded Interface"
Cohesion: 0.53
Nodes (9): addInactiveProfile(), importInactiveProfile(), inactiveProfileCanSwap(), inactiveProfiles(), paintInactiveProfiles(), removeInactiveProfile(), saveInactiveProfile(), swapInactiveProfile() (+1 more)

### Community 90 - "Lighting Firmware Research"
Cohesion: 0.22
Nodes (9): Fn action low byte and hold state write, Native Fn press instruction excerpt, Factory compositor and custom overlay boundary, Native Fn brightness convention, Native Fn hold and release processing, Native Fn RGB trace, Physical LED matrix geometry, Pre-overlay live framebuffer (+1 more)

### Community 91 - "Firmware Library"
Cohesion: 0.22
Nodes (9): Calibrated travel and native press latch, Current v0.12 custom firmware, Experimental native XInput firmware guide, Four-point controller capability gate, Linked extension and reserved memory, Per-profile Main RGB persistence, Pinned factory base and build evidence, Python and Zig build toolchain (+1 more)

### Community 92 - "Board Scan and USB"
Cohesion: 0.22
Nodes (8): ae64_usb_setup, gp_report, stock_endpoint, address, stock_interface, hid_descriptor, hid_length, number

### Community 93 - "Web Driver Tests 4"
Cohesion: 0.25
Nodes (6): assert, fixture(), fs, main(), path, vm

### Community 94 - "Web Driver Tests 5"
Cohesion: 0.28
Nodes (7): assert, fixture(), fs, image(), main(), path, vm

### Community 95 - "Repository Design Documentation 3"
Cohesion: 0.25
Nodes (8): Application linker and startup copy semantics, Byte-exact offline container round trip, Custom firmware development pipeline, ELF and flash map checks, Independent physical recovery requirement, Independent SDK board port route, Native vendor patch route, Validation prior to live deployment

### Community 96 - "Lighting Firmware Research 2"
Cohesion: 0.25
Nodes (8): Fn cache and upload RAM reduction, Fn renderer workload measurement, FNR2 flash record layout, Lazy migration from legacy Fn records, Pre-migration export and rollback, RGB565 Fn and RGB888 Main formats, Shared AGP1 and FNR1 upload workspace, v0.12 RGB memory optimization

### Community 97 - "Controller Development History 5"
Cohesion: 0.25
Nodes (8): Controller scanner-history preservation, Native keyboard-state resend, v0.6 release normal keyboard input from controller-mapped keys, Lifecycle neutralization and release to rearm, Atomic configuration installation boundary, Independent AGP1 protocol review, Independent C and browser codec testing, Transaction ownership correction

### Community 98 - "Board Regression Tests"
Cohesion: 0.50
Nodes (6): keyboard_policy_compact(), aliases(), boundaries(), generated(), main(), random_word()

### Community 99 - "Board Regression Tests 2"
Cohesion: 0.64
Nodes (7): cold_boot(), command(), main(), put32(), read_wire(), revision(), upload()

### Community 100 - "Firmware Library 2"
Cohesion: 0.43
Nodes (3): Gamepad, main(), State

### Community 101 - "Lighting Firmware Research 3"
Cohesion: 0.29
Nodes (7): Capability gate for Fn editor, Factory raw action overlay, Fn RGB extension, FNR1 revisions and transaction staging, Legacy Fn trailer allocation, Native profile erase persistence boundary, Per-profile Fn lighting maps

### Community 102 - "Repository Design Documentation 4"
Cohesion: 0.29
Nodes (7): December flash readback validation, Firmware validation record, Isolated RV32 toolchain validation, Maintainer v0.8.1 physical report, Portable fixed threshold hysteresis tests, Static descriptor and native evidence, Stock image and packet integrity

### Community 104 - "Lighting Firmware Research 4"
Cohesion: 0.33
Nodes (6): Frame merge and output instruction trace, Native RGB merge and output staging, Fn layer record traversal, Native Fn renderer instruction trace, Native RGB status indicators, Native Fn lighting frame deadline

### Community 105 - "Lighting Firmware Research 5"
Cohesion: 0.33
Nodes (6): Draft previews protected from live repaint, Factory renderer byte identity checks, Native heap reservation boundary, Normal RGB investigation v0.2, Preserved factory RGB dispatcher, Twenty illustrative browser RGB effects

### Community 106 - "Controller Development History 6"
Cohesion: 0.33
Nodes (6): Calibration and stale-frame guards, HID versus XInput state serialization, Host-testable controller core, Independent controller-core tests, Independent gamepad logic review, Native keyboard-event adapter boundary

### Community 107 - "Controller Development History 7"
Cohesion: 0.33
Nodes (6): Cached physical adapter, Exact-source keyboard suppression, Scan workload comparison, Snapshot and generation check, Sparse factory matrix lookup, v0.8 scan workload and Fn lighting optimization

### Community 108 - "Board Regression Tests 3"
Cohesion: 0.73
Nodes (5): command(), main(), put32(), select_profile(), upload()

### Community 109 - "Web Driver Interface 4"
Cohesion: 0.60
Nodes (5): advancedKeyPickerEntries(), advancedKeyPickerGroups(), bindAdvancedKeyPicker(), openAdvancedKeyPicker(), renderAdvancedKeyPicker()

### Community 110 - "Controller Development History 8"
Cohesion: 0.40
Nodes (5): Calibrated travel mapping, Controller mode acceptance tests, Native Windows XInput target, Windows PC gamepad target and requirements, Wooting and Keychron comparison

### Community 111 - "Web Driver Interface 5"
Cohesion: 0.60
Nodes (4): applyTheme(), normalizeTheme(), setTheme(), THEME_OPTIONS

### Community 112 - "Controller Development History 9"
Cohesion: 0.50
Nodes (4): Native scan history preservation, Order-dependent scan starvation, Simultaneous key regression model, v0.5 simultaneous controller keys

### Community 113 - "External Symbols"
Cohesion: 0.67
Nodes (3): Downstream port attribution, Factory and experimental firmware boundary, Repository analysis and attribution

### Community 114 - "Project Documentation"
Cohesion: 0.67
Nodes (3): Advanced key help videos, Manufacturer tutorial videos, Stable local tutorial filenames

### Community 115 - "Factory Protocol Research"
Cohesion: 0.67
Nodes (3): Board-specific firmware catalog lookup, Factory firmware catalog client capture, Firmware download state

### Community 116 - "Factory Protocol Research 2"
Cohesion: 0.67
Nodes (3): Board and application identity decode, Device feature bitmap decode, Factory DeviceInfo decoder capture

### Community 117 - "Reloaded Interface 2"
Cohesion: 0.67
Nodes (3): About desktop credits, Desktop layout and bundled asset attribution, Leetify rating source

### Community 118 - "Reloaded Interface 3"
Cohesion: 0.67
Nodes (3): Bundled typography license, Nunito Sans font ownership, SIL Open Font License terms

## Knowledge Gaps
- **243 isolated node(s):** `hid_descriptor`, `hid_length`, `number`, `address`, `Downstream port attribution` (+238 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 787 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **16 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Fixed-width update reconnect identity` connect `Profile Defaults and Colors` to `Project UI Analysis`, `Firmware Flasher Tests`?**
  _High betweenness centrality (0.260) - this node is a cross-community bridge._
- **Are the 62 inferred relationships involving `memcpy()` (e.g. with `ae64_reference_receive_chunk()` and `copy_buffered_block()`) actually correct?**
  _`memcpy()` has 62 INFERRED edges - model-reasoned connections that need verification._
- **What connects `hid_descriptor`, `hid_length`, `number` to the rest of the system?**
  _243 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `WebHID Packet Transport` be split into smaller, more focused modules?**
  _Cohesion score 0.061748195669607056 - nodes in this community are weakly interconnected._
- **Why does `Updater` connect `Project UI Analysis` to `Firmware Transfer and Validation`, `Profile Defaults and Colors`, `Firmware Library and Testing`?**
  _High betweenness centrality (0.235) - this node is a cross-community bridge._
- **Are the 43 inferred relationships involving `memset()` (e.g. with `ae64_reference_choose_boot()` and `copy_buffered_block()`) actually correct?**
  _`memset()` has 43 INFERRED edges - model-reasoned connections that need verification._
- **Should `Portable Controller Logic` be split into smaller, more focused modules?**
  _Cohesion score 0.07317073170731707 - nodes in this community are weakly interconnected._
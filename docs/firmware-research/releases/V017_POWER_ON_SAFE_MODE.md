# AE64 Pro v0.17 Power-on Safe Mode

This report describes a retired build. [Current v0.17.4 Endgame release](V0174_ENDGAME.md)

This build qualifies the power-on Hall detector with the v0.16 native USB transport and v0.17 native travel arithmetic. Its feature flags are `--endgame-features travel-math safe-mode`. Existing v0.16 ADC, Profile Cycle and guarded native reporting features stay enabled. Managed USB DMA, the v0.17 input-concurrency changes and the timing variant are deferred until the physical detector is qualified.

The measured [Esc + Space test image](V017_ESC_SPACE_SAFE_MODE.md) uses the revised cold-boot captures from one keyboard.

## Record a startup capture

1. Open the local Web Driver and select **Firmware → Development builds → v0.17 Power-on Safe Mode**. Recheck the image identity before the manual update. The local review accepts only the exact SHA-256 for board `0030000A`.
2. After reconnecting, use **Keymap → Main → Firmware → Power-on Safe Mode** and apply the assignment. Choose one physical key in the active profile and Windows or macOS layout. Leave Esc and Space available for an independent comparison.
3. Disconnect and reconnect USB with all keys released. Open **Diagnostics → Export startup capture** and save the JSON as a released sample.
4. Repeat with the assigned key fully down before connecting USB, and with it partly down. Repeat the released, full and partial positions over several cold boots. For the fixed fallback, collect the same conditions for Esc and Space together. Keep the exports labeled by condition and use the same switches, keyboard and native calibration.
5. A complete startup capture reports a fresh ADC range per detected sensor. An **indeterminate** status is expected on this first image because it carries zero measured reference bands. Its observed byte ranges can be compared directly across the labeled conditions.

The same flow is available in the legacy Web Driver. An ordinary press of the assigned action has no HID usage. The fixed physical Esc + Space combination ignores the saved action, profile and OS layout. The [keymap audit](V017_POWER_ON_KEYMAP.md) describes the factory action and the exact native persistence replay.

## Startup behavior

One pinned JAL at `0x8002E962` now goes through the startup wrapper. Persistent configuration and ADC setup already ran. It calls the detector, restores caller-saved registers and tail-jumps to the original RGB initializer. The USB and native startup reference calls follow at the original sites. The wrapper does not modify interrupt-enable state or write flash.

The detector samples only the factory ADC16 DMA rings. It checks the configured ring addresses, DMA cursor advances and sequence, channel and cycle tags. It requires at least eight fresh samples across a 48,000-machine-timer-count observation window, independently for the fixed pair and the assigned key. The nominal observation interval is 2 ms and the timeout is 10 ms at the factory timebase. A 32,768-iteration cap also bounds a stalled timer. These bounds have not been timed on physical hardware. A range with a fault, stale acquisition, missing calibration or ambiguous press depth cannot trigger Safe Mode. [HPM5300 ADC16 register definitions](https://hpm-sdk.readthedocs.io/en/v1.13.0/api_doc/HPM5300_2ip_2hpm__adc16__regs_8h_source.html)

The common calibration page stores a learned bottom, but a trustworthy released endpoint is unavailable before native key reference initialization. Using a key held at boot as its own rest reference would make that comparison invalid. The qualification image therefore records the ranges and retains the normal native persona. The separate synthetic test asserts the complete Safe Mode path using fixture bands.

When measured bands do qualify a gesture, the immutable boot decision selects the stock keyboard-only USB descriptors before enumeration. Native keyboard, auxiliary HID and vendor interfaces remain available, and the factory updater continues through its existing dispatch. AGP1 USB preference writes are rejected in Safe Mode, and the saved Xbox preference returns on an ordinary cold start. The existing composed LED frame can show three short amber pulses. The mode is independent of the indicator.

`--safe-mode-references <file.json>` is the build input for the next lab candidate. Each array entry uses integers `slot`, `status` (1), `bottom`, `pressed_min`, `pressed_max`, `rest_min`, and `rest_max`. Use repeated cold-boot measurements of the same device under released, partially pressed and fully pressed conditions. Qualify a slot only when observed full-down readings are repeatable and clearly separated from released and partially depressed readings. The classifier accepts only an entire fresh range contained by one of the bands, and requires the exact slot and native calibration bottom/status match. A candidate carrying bands has its own hash and needs independent review before being offered in the browser.

## Build and verification

The exact local candidate is 163,400 bytes, version `0.17.0.18`, SHA-256 `dc06e4b257bba0bf4ef4afd1fcaaab730dc9b1f02ca7ee85bb3d666781c31fd5`. The build uses Zig 0.17.0 and the pinned factory v0.1.0.0 container. The candidate and machine-readable evidence are in `firmware/custom/ae64-xinput/v0.17-endgame/power-on-safe-mode/`.

| Resource | v0.16 native baseline | v0.17 qualification |
| --- | ---: | ---: |
| Application container | 159,792 B | 163,400 B |
| Logical application payload | 155,696 B | 159,304 B |
| Calculated 4 KiB updater sectors | 40 | 40 |
| Custom static RAM reservation used | 3,549 B | 3,592 B |
| Static RAM headroom in the 4,096 B reservation | 547 B | 504 B |
| Callback-expanded linked stack estimate | 2,176 B | 2,176 B |

The added cold-start branch has a 208 B linked custom stack estimate and a 224 B estimate including the identified 16 B factory caller. Those estimates exclude interrupt nesting and unknown native frames. Replaying the standalone sensor routine observed 128 B of stack stores. The linked ELF hash is `d737421974963206179c5b0d4e36fe15fd25c5fefee4a85c6764b769e5b882cb`. The archived copy replaces only local debug path text in a nonloaded section and has SHA-256 `8037e604558b63075a07ea24e2f5d9fefe87c149b6929c38cc935ca6bd961d8f`.

- Native C regressions passed in the regular, ASan and UBSan runs. The startup model checked released, partial, fully depressed, stale and invalid states, native USB lifecycle and unmodified saved Xbox preference. The synthetic fixture ELF also exercised a confirmed assigned-key boot.
- The linked keymap replay verified 512 persisted profile, bank and position cases. It tested 384 runtime recovery-action events without a keyboard usage. Linked ADC replay covered all 64 physical selectors and seven edge cases including a stalled clock.
- Linked arithmetic matched 2,440,574 comparisons and 788 full or partial scanner frames. Browser tests passed all 28 suites, including factory/custom gating, update handoff and exact localhost approval.
- Factory recovery replay acknowledged all 2,918 image chunks and programmed 639 modeled blocks. It preserved or restored a valid image at seven interruption points and rejected CRC corruption. The independent image policy rejected 35 malformed candidates.

The address policy preserves the factory bootloader, its configuration, the application-bank bounds and the backup. Replaying the captured factory recovery logic exercises the exact application bytes using modeled flash. Updater acceptance, LED output, enumeration on the physical device and analog release/depth separation still require hardware validation. The sample-only candidate has neither automated flashing nor public release approval.

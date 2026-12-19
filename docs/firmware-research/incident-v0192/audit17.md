# AE64 Pro v0.17 input ownership audit

**All 42 distinct available v0.17 images retained an extra O or I entry under one simulated timing.** A press during USB initialization after the board state clear reached the native ledger with the factory matrix owner. The next scan added the custom physical owner. Releasing the key removed only that second entry. The result matches the O pair in the field captures. I remains a simulation prediction.

| Press timing | Key | Immediately after ADC | Held after 24 frames | Released after 46 more frames |
|---|---|---|---|---|
| At entry to usb_persona, initialized 0 | O | (18,30) | (18,30), (18,24) | (18,30) |
| Same | I | (12,27) | (12,27), (12,23) | (12,27) |
| Earlier during clear, initialized still 1, or after initialization | O | (18,24) | (18,24) | empty |
| Same | I | (12,23) | (12,23) | empty |

The earlier control interrupts the clear at the write to key_context. Each build was tested at all three placements for each key, giving 252 runs. The matrix calculation uses (row + 1) × (column + 1). The custom press and release hooks use physical ID + 1 when the board is initialized and context is valid. See the [v0.17.6 source](../../../firmware/custom/ae64-xinput/candidates/v0.17.6-beta/AE64-Pro-v0.17.6-beta-complete-source.txt) at lines 3975–3997 and 4687–4724. The tests execute each linked image individually.

## Scope and reproduction

The [offline replay](audit17.py) uses the earlier factory layout with ADC helper 0x124, dispatcher slice 0x80027E08–0x80027E24 and native ledger at 0x80608. It warms a synthetic calibrated keyboard with 56 scans, invokes board_usb_initialize with interrupts enabled, runs the linked ADC helper on a separate stack, then resumes initialization or the control sequence. The simulation uses blank profile storage, an expired ADC countdown and selector 2 where a safe USB selector exists. USB registration and attachment return success from stubs. No ledger pairs or context faults are injected during the stroke.

**Limits.** This tests the effect of an interrupt at a chosen instant. It does not establish whether that timing occurs on hardware, whether a particular reset or reconnect calls this initializer with ADC active, or what a host received. The replay covers the two named keys and one route where selectable. It does not establish error rates or exclude additional causes.

Run Python with `-B audit17.py <archive-root>` from this directory with ripgrep, Unicorn 2.1.4, Capstone 5.0.7 and pyelftools 0.33. The local archive is needed for historical builds. A second argument selects a SHA-256 prefix. [Results](audit17.json) include the full image and ELF hashes, all discovered filenames and the ledger samples in table order for each sequence. Image container CRC, manifest SHA-256, embedded version and allocated ELF program sections were checked. The inventory deduplicates AE64-Pro-v0.17 candidate and bin files under firmware and the local build archives by SHA-256. A separate search for the AE64 v0.17 identity in candidate and bin files between 110 and 270 kB found no additional image. The early temporary math prototype identifies as v0.16.0.0 and is outside this set. Repository reference for the replay tools is everglide-ae64-pro-webdriver at f71a6690a75000b34ee4b7d67c7ac544cd3e9a43.

## Results by image

Build names are abbreviated from the filenames. Distinct hashes can share a version and filename. The two controls cleared for both keys on every row.

| Device version | Build | SHA-256 prefix | After release for a press at usb_persona |
|---|---|---|---|
| 0.17.0.0 | endgame | 8946f819e768 | O (18,30), I (12,27) |
| 0.17.0.2 | endgame-travel-math | 1af5c56a8e22 | O (18,30), I (12,27) |
| 0.17.0.3 | endgame-input-concurrency | 224e432af5d7 | O (18,30), I (12,27) |
| 0.17.0.7 | endgame-input-concurrency-native-usb | 330226f3a199 | O (18,30), I (12,27) |
| 0.17.0.7 | endgame-input-concurrency-native-usb | 3b563c4cf6fd | O (18,30), I (12,27) |
| 0.17.0.7 | endgame-input-concurrency-native-usb | 46d33538e9e1 | O (18,30), I (12,27) |
| 0.17.0.7 | endgame-input-concurrency-native-usb / managed-usb | 50a674adef83 | O (18,30), I (12,27) |
| 0.17.0.7 | endgame-input-concurrency-native-usb | 663b1af2bda8 | O (18,30), I (12,27) |
| 0.17.0.7 | endgame-input-concurrency-native-usb | edab5528625d | O (18,30), I (12,27) |
| 0.17.0.7 | endgame-input-concurrency-native-usb | ee3312780913 | O (18,30), I (12,27) |
| 0.17.0.7 | endgame-input-concurrency-native-usb | f3b3afbd3d16 | O (18,30), I (12,27) |
| 0.17.0.8 | endgame-managed-usb | 528b882f66cb | O (18,30), I (12,27) |
| 0.17.0.8 | endgame-managed-usb | 5fc33a7ca4f5 | O (18,30), I (12,27) |
| 0.17.0.8 | endgame-travel-math-input-concurrency-native-usb | bd04a67aff64 | O (18,30), I (12,27) |
| 0.17.0.12 | endgame-travel-math-input-concurrency-timing | 2893a04c1f29 | O (18,30), I (12,27) |
| 0.17.0.17 | endgame-safe-mode | a65910229bb4 | O (18,30), I (12,27) |
| 0.17.0.18 | power-on-safe-mode-measured | 968b7e72521c | O (18,30), I (12,27) |
| 0.17.0.18 | power-on-safe-mode | dc06e4b257bb | O (18,30), I (12,27) |
| 0.17.0.50 | esc-space-safe-mode | 599ca767a484 | O (18,30), I (12,27) |
| 0.17.1.50 | esc-space-safe-mode-r1 | 8cf2a120308d | O (18,30), I (12,27) |
| 0.17.2.50 | esc-space-safe-mode-r2 | 597ee0ba5986 | O (18,30), I (12,27) |
| 0.17.2.55 | endgame-managed-usb-safe-mode-math-control | a6e910899784 | O (18,30), I (12,27) |
| 0.17.2.56 | endgame-managed-usb-safe-mode | 497948a57af8 | O (18,30), I (12,27) |
| 0.17.3.51 | native-usb-rollback-math-control | 6b3a53891435 | O (18,30), I (12,27) |
| 0.17.3.52 | native-usb-rollback | bb68cc7fdd18 | O (18,30), I (12,27) |
| 0.17.3.55 | ep2-custom-math-control | f9bc41f2561a | O (18,30), I (12,27) |
| 0.17.3.56 | ep2-custom | b36653f5170f | O (18,30), I (12,27) |
| 0.17.3.57 | ep2-factory | ca822961ddb8 | O (18,30), I (12,27) |
| 0.17.3.57 | ep2-factory | e925b69f7ce8 | O (18,30), I (12,27) |
| 0.17.3.59 | ep2-factory-math-control | 1ef0b7d239e3 | O (18,30), I (12,27) |
| 0.17.4.55 | ep2-custom-math-control | 9d585f990340 | O (18,30), I (12,27) |
| 0.17.4.56 | ep2-custom | c5ff34f37089 | O (18,30), I (12,27) |
| 0.17.4.56 | ep2-custom | ccbae567949b | O (18,30), I (12,27) |
| 0.17.4.58 | ep2-custom-r4 | 0b224e7cf36a | O (18,30), I (12,27) |
| 0.17.4.63 | Endgame | 8e7990a66a47 | O (18,30), I (12,27) |
| 0.17.5.1 | Endgame | 5fbd97f83b84 | O (18,30), I (12,27) |
| 0.17.5.2 | Endgame | 57775eb0a775 | O (18,30), I (12,27) |
| 0.17.5.55 | endgame-managed-usb-safe-mode-math-control | 1c71ad5c745e | O (18,30), I (12,27) |
| 0.17.5.55 | endgame-managed-usb-safe-mode-math-control | 43c902cb81dd | O (18,30), I (12,27) |
| 0.17.5.63 | Endgame | 2da52674061e | O (18,30), I (12,27) |
| 0.17.5.64 | Endgame-USB-writeback-probe | 920a28a2d612 | O (18,30), I (12,27) |
| 0.17.6.0 | beta | 349b46965be7 | O (18,30), I (12,27) |

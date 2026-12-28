# AE64 Pro Hall-effect switches

- [catalog.json](catalog.json) is the webdriver database. It contains the firmware values used for switch assignment, vendor metadata, optional display edits, and resolved local image paths.
- [raw-api-response.json](raw-api-response.json) and [source-metadata.json](source-metadata.json) retain the August 2026 factory-driver capture as historical evidence.

The imported English names and WebP photos come from [NovaSeele/ae64-driver at `f37c2bd`](https://github.com/NovaSeele/ae64-driver/tree/f37c2bdc68ae08eac567d49db75bcd0722033dd7/src). The import matched the AE64 Pro detail axis ID, travel limit, and coefficient. Previous names remain searchable as aliases. The photos and [upstream MIT notice](../images/he_switch_images/NOVASEELE-LICENSE.txt) are in `assets/images/he_switch_images`. Where an existing WebP already used the numeric filename, the imported copy ends in `-extracted.webp` and is selected by the catalog’s `display.image` field.

Read the [catalog comparison and updater instructions](../../docs/SWITCH_CATALOG_OVERRIDES.md) for live synchronization, offline HAR import, and local artwork.

## Switches by keyboard

Open **Magnetic Switches** in Reloaded or **Performance → Magnetic Switch Selector** in Legacy. Expand **Switches by keyboard · XSYD** to search for a switch, keyboard, board ID, USB ID or exact profile number such as #4112. Expand a model list to see every keyboard XSYD lists for that profile. Names beginning with ≈ are possible USB matches from Let Me Drive. Each record includes the source URL when this secondary name is used.

[compatibility.json](compatibility.json) is a read-only snapshot. It is loaded on demand. Only the AE64 Pro catalog above supplies values for a keyboard write. A listing describes the manufacturer's configuration options. It cannot confirm fit, magnetic polarity, travel accuracy or electrical compatibility. Original switch names are retained for searching. A matching AE64 profile also uses the local display name and artwork.

The 2026-12-28 UTC snapshot covers 529 of 587 online USB pairs. The other 58 lacked usable board IDs. Of the 529 checked, 359 had nonempty lists, 32 returned empty lists and 138 returned a non-success code. Of the 359 products, XSYD named 96, secondary listings suggested 31 more and 232 remain USB-only. These 6,324 product/profile associations cover 394 vendor switch IDs and 422 detail profiles. The reference adds 312 vendor switch IDs and 340 detail profiles beyond the 82 AE64 Pro records.

[XSYD](https://xsyd.top/) redirects to [the same hub](https://hub.xsyd.top/). The [connection page](https://hub.xsyd.top/connect) supplies the current USB registry. For standard 1CA6 products we derived candidate board IDs by expanding the two PID bytes into two 16-bit fields, as in the [SDK example](https://sparklinkplayjoy.github.io/keyboard-docs/keyboardv2/api/performance.html). The [keyboard driver](https://hub.xsyd.top/keyboard) lists switch profiles via getAxisListV3. A primary name requires matching board metadata from getKeyboardFirmware. Rows without that confirmation use a USB identifier. Derived IDs without independent metadata carry more uncertainty. No hardware reads were used for this snapshot.

The AE64 Pro still lists 76 of 82 historical profiles. IDs 12336, 12352, 14240, 14256, 14656 and 14672 remain available to existing configurations. The AE64-MAX also lists 76, with 75 in common. The Pro lists #13184 and the MAX lists #18560. Even switches sold under the same name can have multiple distinct calibrations.

### Refreshing the reference

Use the offline importer with local public response captures. It expects a results.ndjson file with one object per product containing vid, pid and board as lowercase hexadecimal strings, status as the application response code, n as the switch count and utc as an ISO timestamp. For each successful nonempty response include getAxisListV3-VID-PID-BOARD.json and, when available, getKeyboardFirmware-VID-PID-BOARD.json. Optional usb-secondary-models.csv supplies usb, secondary_name, source_url and scope ("USB alias only"). Do not include credentials, firmware binaries or private device data.

    python scripts/import-switch-compatibility.py path/to/captures
    python scripts/import-switch-compatibility.py path/to/captures --write
    node tests/switch-compatibility-tests.cjs

Review counts and any conflicts before writing. The importer uses each detail's own travel limit and verifies the vendor ID, original name, flux and calibration values before linking AE64 artwork. It deduplicates repeated categories, preserves distinct detail IDs and stores shared keyboard lists once. The support field indexes groups starting at zero. Recheck the local AE64 profile updater separately after manufacturer changes.

### Artwork and remaining gaps

The reference includes ten XSYD image references with source URLs in the artwork array. XSYD supplies identical image bytes for #15584 and #15920 under different URLs. Treat this shared picture as illustrative only. These and the retail image below are separate from the NovaSeele import. No open redistribution license was confirmed for these images. Review rights before publishing beyond the local experiment.

| AE64 profile | Factory name | Travel | Image or identification |
| --- | --- | --- | --- |
| 4240 | 磁玉Pom | 3.300 mm | Magnetic Jade POM. Low-profile Jade Pro photos remain unconfirmed. |
| 4336 | 封底雪刀轴 | 3.430 mm | Closed-bottom Snow Blade. No exact photo verified. |
| 4480 | 磁黑轴 | 3.400 mm | Magnetic Black. Black Lotus photos do not match the travel specification. |
| 12336 | 八宝轴α | 3.500 mm | WS Babao Alpha. [Seller artwork](https://img.alicdn.com/bao/uploaded/i4/2222299237723/O1CN010uKtlGJdsIE1chua_!!2222299237723.jpg) cross-checked against [JD](https://item.jd.com/10163835783758.html). |
| 12352 | 八宝轴L | 3.500 mm | [WS Babao L](https://github.com/NovaSeele/ae64-driver/blob/dcc0e13ffe454dfce106bebf7e845710fcc16388/src/data/switch-display.json#L198-L205). Pink Lotus is #14240. No exact L photo verified. |

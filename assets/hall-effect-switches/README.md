# AE64 Pro Hall-effect switches

- [catalog.json](catalog.json) holds the 82 original AE64 Pro profiles. It contains the firmware values used for switch assignment, vendor metadata, optional display edits, and resolved local image paths.
- [raw-api-response.json](raw-api-response.json) and [source-metadata.json](source-metadata.json) retain the August 2026 factory-driver capture as historical evidence.

The imported English names and WebP photos come from [NovaSeele/ae64-driver at `f37c2bd`](https://github.com/NovaSeele/ae64-driver/tree/f37c2bdc68ae08eac567d49db75bcd0722033dd7/src). The import matched the AE64 Pro detail axis ID, travel limit, and coefficient. Previous names remain searchable as aliases. The photos and [upstream MIT notice](../images/he_switch_images/NOVASEELE-LICENSE.txt) are in `assets/images/he_switch_images`. Where an existing WebP already used the numeric filename, the imported copy ends in `-extracted.webp` and is selected by the catalog’s `display.image` field.

Read the [catalog comparison and updater instructions](../../docs/SWITCH_CATALOG_OVERRIDES.md) for live synchronization, offline HAR import, and local artwork.

## Switches by keyboard

Open **Magnetic Switches** in Reloaded or **Performance → Magnetic Switch Selector** in Legacy. Expand **Switches by keyboard · XSYD** to search for a switch, keyboard, board ID, USB ID or exact profile number such as #4112. Expand a model list to see every keyboard XSYD lists for that profile. Names beginning with ≈ are possible USB matches from Let Me Drive. Each record includes the source URL when this secondary name is used.

[compatibility.json](compatibility.json) is a read-only snapshot. It is loaded on demand. The selector reads assignments from the local catalog and the reviewed extension below. A listing describes the manufacturer's configuration options. It cannot confirm fit, magnetic polarity, travel accuracy or electrical compatibility. Original switch names are retained for searching. A matching AE64 profile also uses the local display name and artwork.

The 2026-12-28 UTC snapshot covers 529 of 587 online USB pairs. The other 58 lacked usable board IDs. Of the 529 checked, 359 had nonempty lists, 32 returned empty lists and 138 returned a non-success code. Of the 359 products, XSYD named 96, secondary listings suggested 31 more and 232 remain USB-only. These 6,324 product/profile associations cover 394 vendor switch IDs and 422 detail profiles. The reference adds 312 vendor switch IDs and 340 detail profiles beyond the 82 AE64 Pro records.

[XSYD](https://xsyd.top/) redirects to [the same hub](https://hub.xsyd.top/). The [connection page](https://hub.xsyd.top/connect) supplies the current USB registry. For standard 1CA6 products we derived candidate board IDs by expanding the two PID bytes into two 16-bit fields, as in the [SDK example](https://sparklinkplayjoy.github.io/keyboard-docs/keyboardv2/api/performance.html). The [keyboard driver](https://hub.xsyd.top/keyboard) lists switch profiles via getAxisListV3. A primary name requires matching board metadata from getKeyboardFirmware. Rows without that confirmation use a USB identifier. Derived IDs without independent metadata carry more uncertainty. No hardware reads were used for this snapshot.

The AE64 Pro still lists 76 of 82 historical profiles. IDs 12336, 12352, 14240, 14256, 14656 and 14672 remain available to existing configurations. The AE64-MAX also lists 76, with 75 in common. The Pro lists #13184 and the MAX lists #18560. Even switches sold under the same name can have multiple distinct calibrations.

### Experimental switch assignments

Choose **All** to include every source and clear the search and brand filters. Clear **Hide potential duplicates** to show all 422 records. Toggle **AE64 Pro** (82 originals), **Imported** (191 profiles), **Converted** (120 estimates) and **Unsupported** (29 read-only records) independently. By default the first two groups are active. Turning off all four leaves the grid empty until you select a group.

Hover or focus a source button to read its description. **Hide potential duplicates** starts checked, showing 266 of the 273 default profiles. It keeps one result per exact original XSYD brand and name among the current matches. Priority runs from AE64 Pro to Imported, Converted, then Unsupported. Ties use the lowest profile ID. With all sources and no other filters, this leaves 380 of 422 cards. Source buttons show the unfiltered totals. Search for an exact ID or clear the checkbox to see another calibration. The filter never changes assigned settings or the reference list.

The **UR Studio**, **Huano**, **Outemu** and **OKT** filters group profiles by their name prefixes, including alternate calibrations. **UR** maps to **UR Studio**. Searching for **Otemu** or **高特** also finds Outemu switches. TTC Zero35 HE appears under **TTC**. Polar Crystal Blade, Polar Peach and Polar Lunar Rock appear under **Unionwell / Greetech**. Original names remain searchable.

**Haimu** includes two imported and two converted profiles. **Hejin** includes three imported profiles. [Raesha RX-0183](https://rx-raesha.com/essay/143) (#15456) uses the manufacturer’s product photo, appears under **Other** and remains searchable as RX-0183 Magnetic.

Brands with one or two selectable switches usually appear under **Other**. **UGAMING** has a dedicated filter for Mount Tai HE (#12304) and Mount Tai GT (#13504). The original display brand stays visible on the card and searchable. Counts for grouping use the full selectable catalog, so changing source filters cannot move a brand between tabs. The four UFO entries labeled ZLXQ (重力星球) are grouped under [GravaStar](https://www.gravastar.com/products/gravastar-ufo-magnetic-switch-hall-effect-gaming-switches), with ZLXQ retained as a search alias.

Open an **Unsupported** card to inspect the travel, coefficient, magnetic flux and source keyboards. This group contains 28 alternate calibrations and one KTC profile with no shared switch data. Inspection cannot assign a switch.

A yellow triangle marks unchanged imports. A red diamond marks experimental estimates. Hover over the icon or focus a card to see the source keyboard and how many switches matched. Imported profiles come from keyboards with identical settings for every shared switch. Some share just one switch with the AE64 Pro. Physical compatibility is unverified.

The source keyboard menu affects converted profiles only. Choose a source to see its correction or leave the default to use the keyboard with the most shared switches for each profile. The estimated settings can equal the original values. See the [model, validation and limits](../../docs/firmware-research/SWITCH_PROFILE_COMPATIBILITY.md#selectable-profiles).

Back up your settings first. Try a single key, apply the change and recalibrate. Check that the key releases reliably and that measured travel makes sense. A switch selection may affect multiple onboard profiles.

[extensions.json](extensions.json) is generated offline. [switch-labels.json](switch-labels.json) contains English display labels, including translations, and artwork sources. Of 311 additions, 116 have images, some illustrating a product family. Other cards use placeholders. No redistribution rights are assumed for third-party images. Review licensing before public distribution.

### Brand and model review

The December 28, 2026 *AE64 Pro – Switch Research & Images* review matched 129 records by profile ID, original name, vendor ID, travel, coefficient and flux. The 33 High and 38 Medium matches updated six AE64 Pro labels and 65 imported labels. The 58 Low matches kept their existing labels. Previous display names remain searchable.

Confidence applies to the brand and English name only. A Medium match can be a translation or a possible variant. For example, #13232 retains “Planet” alongside GravaStar UFO. The listed travel for Unionwell #14560, #14576 and #14592 differs from the driver’s 3.40 mm. All profiles keep their original calibration. For #14720, TTC makes the switch and AUSDOM identifies the keyboard.

<details>
<summary>Reviewed profile IDs by confidence</summary>

**High** — 12400, 12448, 12512, 12560, 13296, 13312, 13328, 13344, 13360, 13376, 13488, 13600, 13616, 13648, 13776, 13840, 14096, 14224, 14480, 14720, 14880, 14928, 15040, 15264, 15456, 15472, 15584, 15600, 15632, 15952, 18560, 21904, 22816

**Medium** — 12368, 12416, 13200, 13232, 13280, 13392, 13424, 13456, 13536, 13872, 13968, 14032, 14048, 14064, 14112, 14416, 14448, 14512, 14560, 14576, 14592, 14640, 14848, 14896, 14976, 15248, 15312, 15376, 15504, 15728, 15824, 15856, 16032, 16432, 17008, 20256, 21568, 22832

</details>

Five High matches gained product photos (#13616, #13648, #14928, #15632 and #18560). Each source is recorded in [switch-labels.json](switch-labels.json). Charts, candidate variants and family images from this review were excluded.

The Wooting group includes Tikken 40, Tikken 60 and the separate Lekker Tikken profile. The [Light](https://wooting.io/product/wooting-lekker-tikken-light-switch) and [Medium](https://wooting.io/product/wooting-lekker-tikken-medium-switch) photos illustrate 40 and 60 respectively. Wooting does not document that numeric mapping. The XSYD names and calibration records remain unchanged.

After updating the reference, review the [curve fixture](../../docs/firmware-research/tools/xsyd-switch-curves.csv) and labels together. Run the following from the repository root, then review changed source counts, model errors and test expectations.

    python scripts/build-switch-profiles.py --write
    python scripts/build-switch-profiles.py
    node tests/switch-extension-tests.cjs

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

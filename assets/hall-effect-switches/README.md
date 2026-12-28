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

Choose **All** to include every source and clear the search and brand filters. Clear **Hide potential duplicates** to show all 422 records. The first three groups start enabled. Counts below use the default source selection.

| Group | Profiles | How to interpret the label |
| --- | ---: | --- |
| Native | 82 | Original AE64 Pro settings, including six retained historical profiles |
| Imported | 191 | Unchanged settings from a keyboard where every shared switch matches. Some sources share only one switch. |
| Imported · High confidence | 117 | Unchanged settings from a keyboard where at least 95% of 30 or more shared switches match. This measures catalog agreement only. |
| Estimated | 1 | The source adjustment changes travel or coefficient. Confirmation is required. |
| Unverified | 31 | Inspect only. Includes alternate calibrations, insufficient evidence and uncertain identities. |

Hover or focus a source button to read its description. **Hide potential duplicates** starts checked and shows 355 of the 390 default profiles. With **All** enabled, it shows 383 of 422 profiles. Source buttons show the unfiltered totals. Search for an exact ID such as `#16832` or clear the checkbox to see another entry. Neither action changes assigned settings or the reference list.

### How the duplicate filter works

Cards show travel in millimeters and the coefficient **C**. The selector groups profiles only when both values agree for the chosen source and their models match. It uses the original XSYD brand and name plus [reviewed aliases](../../scripts/build-switch-profiles.py) for translations and abbreviations. The currently selected calibration stays visible when it matches the filters. Otherwise, native profiles take priority, followed by direct imports, modeled profiles and read-only entries. Within a priority level the lowest ID wins.

Across all 422 profiles, 238 share travel and coefficient with at least one other entry. Those values alone cannot identify a switch. For example, Ice Shine and Snow Shine share 3.200 mm and C 25728 but remain separate. Conversely, Huano Starry Pupil #16400 and #18560 have the same name and 3.600 mm travel but different coefficients (20480 and 20224). Both stay visible. The read-only #16401 has C 18688.

The previous name-only filter hid some distinct calibrations. The revised filter shows 21 fewer cards in the default view and three more under **All**, where read-only variants with different curves are visible.

<details>
<summary>All 30 groups with matching travel and coefficient (39 redundant cards)</summary>

The table uses **All** with the default source, no search and no selected profile. These are display groups. Each ID retains its own magnetic flux metadata, source keyboards and assignment permissions. The generic GravaStar UFO #5072 is a possible match to the purple version based on its family, purple product photo and identical curve. The separately calibrated Planet listing #13232 stays visible.

| Model | Preferred ID | Other IDs | Travel (mm) | C |
| --- | ---: | --- | ---: | ---: |
| Everglide Cullinan | 19504 | 20640 | 3.600 | 19456 |
| Gateron Jade Delta Dark | 4640 | 20608 | 3.450 | 19456 |
| Gateron Jade Delta Light | 4656 | 20624 | 3.330 | 20608 |
| Gateron KS-20 White | 16464 | 20672 | 3.430 | 22800 |
| Gateron Magnetic Jade | 4112 | 16624, 16848 | 3.430 | 22800 |
| Gateron Magnetic Jade Gaming | 4144 | 16480 | 3.400 | 19000 |
| Gateron Magnetic Jade Max | 4224 | 4912, 16640 | 3.410 | 19500 |
| Gateron Magnetic Jade Pro | 4128 | 16448, 16816 | 3.390 | 20000 |
| Gateron Magnetic Jade Pro | 4896 | 4129 | 3.300 | 20000 |
| Gateron Magnetic Jade Ultra | 5616 | 16976, 4673 | 3.200 | 26624 |
| GEONWORKS Raw HE | 4848 | 16944 | 3.500 | 20480 |
| GravaStar UFO Purple and generic UFO | 20064 | 5072, 16784 | 3.450 | 17152 |
| GravaStar UFO Silver | 20080 | 16800 | 3.550 | 20480 |
| Huano Latte | 15584 | 20592 | 3.600 | 20480 |
| Kailh Aurora | 15200 | 20208 | 3.500 | 22944 |
| KTEK Aquarius | 14640 | 16912 | 3.600 | 17664 |
| Outemu Chixiao | 20224 | 4880 | 3.470 | 20480 |
| Outemu Silent Peach | 4800 | 16928 | 3.440 | 19456 |
| Owlab Ti HE | 12400 | 5024, 16832 | 3.340 | 20200 |
| TTC Horse | 8576 | 5552 | 3.500 | 22608 |
| TTC King (KOM) | 8208 | 16656, 16896 | 3.420 | 20500 |
| TTC King (KOM) | 4928 | 8209 | 3.300 | 20500 |
| TTC RGB King | 8224 | 16672 | 3.390 | 20100 |
| TTC Uranus Esports | 4944 | 8369 | 3.300 | 20100 |
| UR Studio Ice Extreme | 12432 | 5040, 16960 | 3.310 | 20500 |
| White Star | 17056 | 17040 | 3.550 | 18600 |
| Wuque Studio Babao L | 12352 | 16704 | 3.500 | 20200 |
| Wuque Studio Cullinan | 14672 | 16720, 20656 | 3.534 | 24576 |
| Wuque Studio Heart of the Ocean | 14656 | 16752 | 3.555 | 24576 |
| Wuque Studio Poseidon | 14752 | 16736 | 3.500 | 24576 |

</details>

The **UR Studio**, **Huano**, **Outemu** and **OKT** filters group profiles by their name prefixes, including alternate calibrations. **UR** maps to **UR Studio**. Searching for **Otemu** or **高特** also finds Outemu switches. TTC Zero35 HE appears under **TTC**. Polar Crystal Blade, Polar Peach and Polar Lunar Rock appear under **Unionwell / Greetech**. Original names remain searchable.

**Haimu** includes two exact and two high-confidence imports. **Hejin** includes three imported profiles. [Raesha RX-0183](https://rx-raesha.com/essay/143) (#15456) uses the manufacturer’s product photo, appears under **Other** and remains searchable as RX-0183 Magnetic.

Brands with one or two selectable switches usually appear under **Other**. **UGAMING** has a dedicated filter for Mount Tai HE (#12304) and Mount Tai GT (#13504). The original display brand stays visible on the card and searchable. Counts for grouping use the full selectable catalog, so changing source filters cannot move a brand between tabs. The four UFO entries labeled ZLXQ (重力星球) are grouped under [GravaStar](https://www.gravastar.com/products/gravastar-ufo-magnetic-switch-hall-effect-gaming-switches), with ZLXQ retained as a search alias.

Open an **Unverified** card to inspect travel, coefficient, magnetic flux and source keyboards. At the default source, this group contains 28 alternate calibrations, one KTC profile without shared switches, and two ambiguous 3.42 mm listings (#22752 and #22768). Existing settings stay readable. Use the native 3.20 mm Ice Shine (#13665) and Snow Shine (#13681) profiles for AE64 Pro. Both retain coefficient 25,728.

A yellow triangle marks exact imports, ≈ marks high-confidence imports and a red diamond marks estimates. Hover over the icon or focus a card to see the source keyboard and how many switches matched. Physical compatibility remains unverified.

The source keyboard menu compares alternative settings for profiles with a source model. A different source can move a card between high-confidence, estimated and unverified. The driver checks the actual rounded travel and coefficient for each source. Unchanged values from a mixed source below the confidence threshold are view-only. Changing filters leaves existing assignments intact. See the [model, validation and limits](../../docs/firmware-research/SWITCH_PROFILE_COMPATIBILITY.md#selectable-profiles).

Back up your settings first. Try a single key, apply the change and recalibrate. Check that the key releases reliably and that measured travel makes sense. A switch selection may affect multiple onboard profiles.

[extensions.json](extensions.json) is generated offline. [switch-labels.json](switch-labels.json) contains English display labels, including translations, and artwork sources. Of 311 additions, 129 have images, some illustrating a product family. No redistribution rights are assumed for third-party images. Review licensing before public distribution.

When a photo is missing or fails to load, the driver shows the [switch illustration](images/placeholder_switch.svg). The stem uses the entry’s color or the illustration’s original cyan if no color is listed.

### Brand and model review

The December 28, 2026 *AE64 Pro – Switch Research & Images* review matched 129 records by profile ID, original name, vendor ID, travel, coefficient and flux. The 33 High and 38 Medium matches updated six AE64 Pro labels and 65 imported labels. The 58 Low matches kept their existing labels. Previous display names remain searchable.

Confidence applies to the brand and English name only. A Medium match can be a translation or a possible variant. For example, #13232 retains “Planet” alongside GravaStar UFO. The listed travel for Unionwell #14560, #14576 and #14592 differs from the driver’s 3.40 mm. All profiles keep their original calibration. For #14720, TTC makes the switch and AUSDOM identifies the keyboard.

<details>
<summary>Reviewed profile IDs by confidence</summary>

**High** — 12400, 12448, 12512, 12560, 13296, 13312, 13328, 13344, 13360, 13376, 13488, 13600, 13616, 13648, 13776, 13840, 14096, 14224, 14480, 14720, 14880, 14928, 15040, 15264, 15456, 15472, 15584, 15600, 15632, 15952, 18560, 21904, 22816

**Medium** — 12368, 12416, 13200, 13232, 13280, 13392, 13424, 13456, 13536, 13872, 13968, 14032, 14048, 14064, 14112, 14416, 14448, 14512, 14560, 14576, 14592, 14640, 14848, 14896, 14976, 15248, 15312, 15376, 15504, 15728, 15824, 15856, 16032, 16432, 17008, 20256, 21568, 22832

</details>

Five High matches gained product photos (#13616, #13648, #14928, #15632 and #18560). Each source is recorded in [switch-labels.json](switch-labels.json). Charts, candidate variants and family images from this review were excluded.

### Follow-up review of 71 profiles

The next 71 records added 28 High and 19 Medium brand and English name matches. All 47 are imported profiles. The other 24 retain their previous labels and artwork, including the unresolved 3.42 mm Ice Shine and Snow Shine listings. Search accepts earlier labels and original XSYD names.

Each updated entry has a `review` record in [switch-labels.json](switch-labels.json). Its confidence describes product identification. The selector separately rates calibration agreement between keyboards. The review leaves the firmware values and assignment rules unchanged.

Of the 47 matches, 13 gained artwork, four received replacements and 24 reuse local images. Six keep placeholders. Photos may represent a related variant. The selector frames the upper Pro switch in the Purple Glass chart (#20096) and the right-hand Silent switch in the POLARIS2 chart (#20512). The source files retain the full charts for comparison.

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

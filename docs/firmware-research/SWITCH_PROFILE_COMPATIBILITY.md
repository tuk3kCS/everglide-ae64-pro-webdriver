# AE64 Pro switch profile compatibility

**All 340 additional XSYD records pass the native parameter checks in the tested images. Physical compatibility is unverified.** The selector defaults to 82 native profiles, 191 exact imports and 117 high-confidence imports. The other groups contain one estimate and 31 view-only records at the default source. The reference retains all calibration variants. No USB transactions, device calibration or flash writes were performed.

## What the keyboard uses

The [driver](../../js/app/interactions.js#L183) stages three fields for each selected key. The [protocol encoder](../../protocol.js#L531) sends them in performance command `04 02` as unsigned little-endian values. The switch occupies a ten-byte record per matrix position. The native store and scan use the following fields.

| Packet offset | Record offset | Meaning | Accepted by the tested handlers |
| --- | --- | --- | --- |
| 21–22 | 0 | Detailed switch ID | 4096–65535 |
| 23–24 | 2 | Full travel in µm | 1000–5000 |
| 25–26 | 4 | Shape coefficient | 4096–65535 |
| Learned by keyboard | 6 | Bottom ADC reading | Retained when switching |
| Managed by keyboard | 8 | Calibration status | Cleared on ID change |

The firmware compares the ID with the previous selection. It accepts values by range. No lookup of the 82 AE64 names or an XSYD product allowlist occurs in the tested block. A coefficient change rebuilds the runtime scale. Updating travel or coefficient under the **same ID** leaves calibration status alone. Invalid triples skip this block after earlier tuning writes, so a successful packet exchange alone cannot confirm the switch assignment.

The [existing calibration analysis](../AE64_PROTOCOL.md#hall-travel-conversion-and-switch-storage) traces the 0.1.0.0 common per-key storage across profiles. The same hardware switch can therefore affect several profiles with different trigger settings. The scanner measures displacement relative to the released and learned bottom readings. For an interior sample it computes approximately

    q = floor(65536 × (released − sample) / (released − bottom))
    F(x) = 1 − sqrt(C / (C + x))
    travel = min(M, truncate(M × F(q) / F(65535)))

Here M is full travel and C is the coefficient. Native floating-point rounding and the cached scale matter. The ID and the XSYD marketing name do not enter this calculation. A wrong M or C can produce plausible but inaccurate actuation distances even after recalibration. Calibration learns sensor endpoints and does not measure the actual mechanical travel curve.

## Results

[Download the comparison CSV](tools/xsyd-switch-curves.csv). The first 340 rows are other-board records, followed by the 82 local records. Each row is a distinct detail ID. The offline fixture was assembled from the same captured XSYD getAxisListV3 detail records used by the [reference importer](../../scripts/import-switch-compatibility.py). The UI index intentionally omits the coefficient. This research fixture is outside the Web Driver assets.

| Other-board records | Count | Interpretation |
| --- | ---: | --- |
| Identical M and C to at least one local record | 50 | Same mathematical mapping for identical input and calibration. A different ID can still invalidate calibration. |
| Different pair, both values within local extrema | 282 | No equivalent local pair. The limits alone do not establish an accurate curve. |
| One or both values beyond local extrema | 8 | Test separately. These still pass the native bounds. |

The 340 records contain 198 distinct pairs. Five IDs exceed 32767 and require unsigned handling. The eight outside the local envelope are 5568, 13632, 14224, 14848, 15520, 16048, 16432 and 20480. The existing catalog spans 3130–4015 µm and coefficients 13300–26800. Additional records span 2700–4050 µm and coefficients 8192–28672. The AE64-MAX-only entry relative to the current AE64 Pro list, #18560, uses 3600 µm and 20224. It has no exact match in the local catalog.

### Reproducible emulation

Run `python -B docs/firmware-research/tools/check_switch_curves.py` with Unicorn 2.1.4. The [harness](tools/check_switch_curves.py) pins each complete image by SHA-256. It runs the actual RV32 instructions, starting at the switch sub-block after the general tuning stores. The second test enters the calibrated scanner with synthetic readings, a supplied travel maximum and an initially invalid scale. The first interior sample forces a rebuild. Subsequent samples reuse the cached scale.

| Image | Switch block, start inclusive and stop exclusive | Scan block, same convention | Writer cases | Travel samples |
| --- | --- | --- | ---: | ---: |
| Factory 0.1.0.0 | 0x8002DC4A–0x8002DD62 | 0x800272AE–0x800273D8 | 856 | 54,860 |
| Factory 0.1.3.0 | 0x8002F502–0x8002F61A | 0x80028144–0x80028278 | 856 | 54,860 |
| v0.20 SOCDv2 | same as 0.1.3.0 | same as 0.1.3.0 | 856 | 54,860 |
| v0.20 non-SOCDv2 | same as 0.1.3.0 | same as 0.1.3.0 | 856 | 54,860 |

All 3,424 switch-block cases passed, including same-ID, changed-ID and six boundary/control triples per ID scenario. All 219,440 synthetic travel samples were monotonic, within the configured maximum, and identical between images. Each was within 1 µm of the independent formula. The harness uses one synthetic sensor span, 130 positions per record and a valid calibration flag. It does not emulate USB dispatch, persistent writes, power cycles, sensor noise, uncalibrated scanning, or the mechanical switch.

## Selectable profiles

The [offline generator](../../scripts/build-switch-profiles.py) pairs keyboards by the manufacturer's outer switch ID. The inner detail ID identifies the calibration variant. Only the 76 switches currently listed for USB `1ca6:300a` can establish a match. Six historical AE64 Pro profiles remain selectable. Imports never become evidence for further imports.

- **Direct imports.** Across 189 keyboards, every shared switch had the same detail ID and parameters. These boards contribute 191 new switch identities. Six have only a single shared switch as evidence.
- **Sources with different calibrations.** Another 50 keyboards had one or more mismatches. Fifteen contribute the 120 additional switch identities. The selector favors direct matches, then the most shared identities. It keeps existing AE64 Pro assignments when other boards have different variants. Settings from a keyboard without overlap stay in the reference.
- **Model.** For paired switches, compute the median AE64 minus source travel and the exponential of the median log coefficient ratio. Add that offset to source travel and multiply the source coefficient by that factor. Round to integer firmware units. These robust estimates limit the impact of isolated variants. They cannot identify sensor geometry, polarity or magnet differences.
- **Validation.** Hold out all samples with the same source curve, refit, and compare predicted travel with the known AE64 curve at 32 normalized positions. The two leading sources match 74 of 76 switches. Their median corrections are zero, so 119 default estimates retain their input values. The shared-switch error is 11.09 µm RMS and 101.57 µm worst case. These are errors against catalog curves, not measured switch accuracy. Profile #17280 has one shared switch, adding 120 µm to 3600 µm with no independent validation.

**Classification after source selection.** The [selector](../../js/app/switches.js) compares the rounded triple with that source’s original parameters. A nonzero change to travel or coefficient is an estimate. An unchanged mixed-source profile needs at least 30 shared identities and 95% exact agreement to qualify as a high-confidence import. Weaker unchanged alternatives are view-only. The existing native settings take priority over other calibration variants. Source selection affects the candidate card. Stored values are identified by the complete triple, which carries no donor ID.

The AGX61Ultra and CLT60 lists agree on all 392 profiles. Their 74/76 matches against the AE64 Pro differ only on Ice Shine and Snow Shine. Both boards list #13664 and #13680 at 3.20 mm with coefficient 20,480. AE64 Pro retains #13665 and #13681 at 3.20 mm with coefficient 25,728. The other two similarly named records #22752 and #22768 are separate switch identities at 3.42 mm and 20,500. Their physical identity is unresolved. They stay view-only even though the default source meets the confidence threshold. That leaves 117 of the 119 unchanged modeled profiles in the high-confidence group.

Four additional assignable triples result from alternate sources. Run `python -B docs/firmware-research/tools/check_switch_curves.py --assignments` with Node.js and Unicorn to replay all 395 distinct selectable triples. The four images above produced identical travel results across 205,400 simulated samples and passed 3,208 writer cases. These figures are separate from the 422-record raw snapshot run.

## Before using an imported profile

The driver checks imported ID, travel and coefficient before writes and on readback. Estimated profiles require confirmation. Automatic migration accepts only exact triples from native and imported profiles, including high-confidence imports. It skips estimates and unverified records. A matching readback cannot establish physical compatibility.

1. Back up switch and tuning settings. Check thresholds, dead zones and controller travel limits across profiles. Try one nonessential key first.
2. Check physical fit and magnet polarity. Recalibrate even if only the source keyboard changed. A same-ID update can retain calibration status.
3. Check rest, intermediate and bottom readings, then test presses, releases and Rapid Trigger. Repeat after switching profiles and reconnecting. Restore the prior configuration and recalibrate if checks fail.

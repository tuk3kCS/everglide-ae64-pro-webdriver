# AE64 Pro switch profile compatibility

**All 340 additional XSYD records pass the native parameter checks in the tested images. Physical compatibility is unverified.** The Web Driver continues to offer 82 local switch assignments. The 340 additional records are available for reference. No USB transactions, device calibration or flash writes were performed.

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

## Recommended route to selectable profiles

1. Start with a separate experimental list. Show the source keyboard, travel, coefficient and exact local equivalents. A label or color match is insufficient. Keep numeric triples versioned and validate the complete triple before any tuning writes.
2. Back up the current switch and tuning. Check all profiles for thresholds, dead zones and analog gamepad endpoints outside the proposed travel. Use one nonessential key for initial testing. Keep a recovery path through an unaffected input.
3. Require exact readback of ID, travel and coefficient. [Current verification](../../js/app/device.js#L540) treats range and coefficient changes as normalization when the ID matches. That is insufficient for approving new records.
4. Check physical fit and magnet polarity. Calibrate, verify rest and bottom readings, compare intermediate readings with known physical depths, and test repeated presses, releases, Rapid Trigger and controller behavior. Verify after profile changes and reconnect. Restore the prior configuration and recalibrate if checks fail.
5. Promote only the exact switch and board combinations supported by physical evidence. Firmware acceptance alone does not guarantee accurate travel or reliable input.

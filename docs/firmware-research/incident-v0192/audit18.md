# v0.18 ordinary I/O reliability check

**The specific conversion between raw and physical owners does not apply to this image.** Native presses and releases use owner 30 for O and 27 for I. A pair (18,30) is expected while O is down on this version. If stranded on its own, it can suppress the next press edge until a full O release. A different source can keep O asserted across multiple strokes under the conditions below.

## Verified on the linked images

[Replay](audit18.py) and [observations](audit18.json) cover 38 cases per image. The logged calls and checkpoints agreed between the custom and factory images. No test wrote ledger entries directly.

| Image | SHA-256 |
|---|---|
| AE64 Pro v0.18 | 13c9716519ddfbd7d7a614c4a00e6ddd3f42bce888256015738ca3db911a6f11 |
| XS117 factory 0.1.3.0 | f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81 |

| Cases per image | Conditions | Observation |
|---|---|---|
| 24 | Two complete strokes per run on I or O, fixed and both RT modes, 0 or 200 µm dead zones, with and without early ADC | Each press and release used the same raw matrix token. The ledger and composed NKRO bits cleared after every release. |
| 2 | One 22500 sample, then 96 samples at rest (26000) with early ADC | The original pair and bit remained while the latch and event were idle. A subsequent complete stroke cleared them. |
| 4 | 17600 for 20 frames, then a partial return to 22200 for 30 frames | With early ADC the ledger and bit cleared while the foreground latch remained down with event 2. Foreground alone retained the entry. Full release cleared both paths. |
| 4 | Change a held key to usage 90 through the emulated native layout command | Release targeted 90. The original usage survived release and a full stroke on the new mapping. |
| 2 | Assign O to I, hold I, restore I's normal assignment while held, then release I | Release targeted (12,27), leaving (18,27). Two O strokes added and removed (18,30) independently. The O report bit stayed set throughout. |
| 2 | Assign O to V, hold O and V, release V first | Slots 51 and 89 both use token 30. Both presses shared one pair. V's release cleared it while O was still latched. This causes early release. |

All cases after the complete-stroke controls used fixed 2 mm actuation and zero dead zones. The remaps are constructed tests. The layout change used command 03/04 in the emulated dispatcher. No evidence establishes such settings or changes in the incident.

## Static checks and scope

The [manifest](../../../firmware/custom/v018/build-manifest.json) and [input patch source](../../../firmware/custom/v018/input_patch.py) show custom changes to group validation, empty-row dispatch and the scan cursor. The [NS-LED initializer](../../../firmware/custom/v018/nsled.c) sets a lighting state flag after stock initialization. No keyboard owner conversion depends on it. The replay also checks byte identity to the factory image in the RAM helper source, press/release routines, early ADC action path and scanner dispatch slice. The custom initialization sequence itself was not emulated.

Run `python -B audit18.py` here using Unicorn 2.1.4 and the repository images. The script imports the [v0.18 board model](../../../firmware/custom/v018/input_verify.py). It uses synthetic calibration, the first factory layout bank, 56 warmup scanner steps and a simulated post-warmup ADC helper at RAM +124 where indicated. It runs the linked scanner and event gate at +8CBC through +8CD8 and observes +58F4, +5A5A and +5DEE. The log collapses consecutive identical calls. NKRO values track the latest completed composition, excluding scratch cleared on an equal-cache return. Offsets in flash include the header relative to 0x80020000.

No USB transport, device timing, asynchronous interrupt races, power-up, physical sensor behavior or flash persistence was tested. These runs establish reachable outcomes under synthetic conditions. They cannot identify the historical cause, estimate frequency or certify a rollback.

# v0.15 native lighting execution

The selected optimization converts two adjacent RGB565 pixels at a time and writes their exact native ARGB words to the existing Fn overlay. It reduces the isolated custom wrapper from 2,203 to 1,402 RV32 instructions and changes 180 byte reads of its input to 45 aligned word reads. The firmware still runs the factory renderer once on each native compositor pass. [Linked comparison harness](../tools/bench_native_rgb_rv32.py)

## Rendering stages and ownership

The following addresses refer to the factory v0.1.0.0 payload. The audit used SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d` and the v0.14.7 baseline image at SHA-256 `72f8d6310c7a720faec6b1905b002f68d96e4ad794ce8a65d594071e8c3c691d`. [Factory image](../../../firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin) · [Prior renderer and brightness trace](../fn-rgb/fn-rgb/REPORT.md)

| Stage | Evidence |
| --- | --- |
| Native task and deadlines | The main firmware loop calls `0x8002B9C0` at `0x8002E9D0`. Main and strip effect deadlines sit at `0x8D264/0x8D268`. The effect dispatcher at `0x8002B258` branches through each family's table when due. The compositor at `0x8002B536` is called when the separate deadline at `0x8D260` expires, then `0x8002BA2E` stores the new native tick plus 10. This is a scheduling rule in device ticks. The real render cadence depends on task execution and device state. |
| Main application color inputs | Descriptor `0x8003C020` gives normal override state at `0x8CF1C`, temporary status colors at `0x8CDB4`, and live effect data at `0x8CC4C`. Profile loading and committed Main updates replace override data. Normal effect rendering and the composition branches can update the effect data. Native WebHID live RGB reads report the effect data before Fn overlay. |
| Main frame composition | Descriptor `+4` points to the 90-word composed frame at `0x8D084`. The compositor writes those cells before the hook, via `0x8002B584 → 0x8002B400` or the alternate composition writes at `0x8002B6FA/0x8002B708/0x8002B718`. Repeated equal inputs can yield identical output colors, but the composer still overwrites the destination. |
| Native Fn and status | The hook at `0x8002B594` replaces the call to `0x8003556A`. The factory renderer tests `0x8D2D0 & 0x20`, reads the current layer at `0x82B9D), traverses raw layout actions and writes color groups through the bounds-checked `0x8002B3B8` cell writer. Later code handles lock and device indications. For example, `0x80035660–0x80035676` clears an event flag and updates a status deadline and counter. The C overlay replaces the 90 composed colors only when the native held flag, current layer, loaded profile and layer-enabled mask permit it. |
| Calibration and channel conversion | The compositor tests calibration bit `4` after the Fn hook, and later calls the encoder at `0x8002B456` with composed colors. The encoder honors the per-pixel alpha or the normal brightness source, applies channel gains, and writes the serial LED representation. Fn alpha remains `0xFF`. |
| Output submission | Main and strip encoder output bases are `0x8C388` and `0x8BFF4`. At `0x8002B6B8/0x8002B6D2`, the native sender receives those addresses and lengths `0x661/0x391`. These observed handoff addresses are distinct from every Fn work buffer. The optimization leaves encoder, send ordering, native timer and GPIO/DMA setup intact. |

The RGB main task and input task can interleave. The latter's entry at `0x8002E890` is passed to thread creation at `0x8002E98E`; it collects input and serializes vendor/profile work separately from the compositor. A snapshot taken before the native Fn renderer cannot guarantee that the post-render eligibility check will make the same decision. Consequently this release retains native layout and status rendering even if most of its composed pixels will be overwritten by the custom layer. It also retains native calibration precedence.

## Conversion and inactive cases

Each 180-byte RGB565 layer starts on a four-byte boundary in `fn_storage.data`. Two pixels are copied from that byte array into a `uint32_t` using a constant-size builtin copy and explicit alignment. The target is little-endian, and static assertions pin the array alignment and layer stride. Zig emits a single aligned `lw` per pair. The two five-bit red and blue values occupy separate byte lanes. Six-bit green values occupy separate halves. Masks discard any neighboring-lane bits before assembly into the two ARGB words. The source remains RGB565 in storage and in the WebHID protocol. The destination receives the same 90 ordered, volatile word stores as before.

The evaluated halfword path already improved over baseline. Pair expansion reduces memory accesses further and the selected three-pair loop unroll keeps the arithmetic flash-data-free. The two-byte lookup-table paths introduced 180 data reads from flash per frame. Their modeled instruction savings do not measure the cost of flash wait states. A five-pair arithmetic unroll saved only 18 additional instructions and increased image size by another 184 bytes. The selected isolated image grew 248 bytes compared with v0.14.7. Static RAM remained 3,472 bytes used with 624 bytes of headroom.

| Isolated custom overlay | Executed instructions | RGB565 source loads | Additional flash data reads |
| --- | ---: | ---: | ---: |
| v0.14.7 byte loads | 2,203 | 180 | 0 |
| Aligned halfwords, original channel arithmetic | 2,021 | 90 | 0 |
| Aligned halfwords, packed red/blue, three-pixel unroll | 1,487 | 90 | 0 |
| Two aligned halfword lookup tables, five-pixel unroll | 1,269 | 90 | 180 |
| Aligned word pairs, single-pair loop | 1,493 | 45 | 0 |
| **Aligned word pairs, three-pair unroll** | **1,402** | **45** | **0** |

Event-driven reuse of the composed buffer is unsafe because native composition rewrites it before every hook. A three-layer expanded cache would require 1,080 bytes, exceeding baseline headroom. A single 360-byte expanded cache still requires a per-frame copy, and its ownership and validation would need to span profile changes, Fn0–3 transitions, enable and color writes, failed commits, and power transitions. This build retains 90 expanded colors per frame in 45 paired operations with zero added state. Layer changes and completed commits keep requesting the normal early compositor pass. Native animations and brightness still use factory processing.

## Differential evidence

Zig 0.17.0 builds were compared with Unicorn 2.1.4 using the linked baseline, lighting-only build and combined candidate. The harness checks the original scalar result against every channel pattern in both 16-bit lanes and executes the actual factory renderer, compositor and encoder in a separate model. The sender and delay routines are boundaries in that model. It compares the would-be submitted encoded Main and strip bytes and native RAM after normalizing only the verified relocated boot/NKRO callback addresses. The custom reservation and runtime stack remain outside that native RAM comparison.

| Workload | v0.14.7 instructions | v0.15 instructions | Modeled RAM reads |
| --- | ---: | ---: | ---: |
| Custom wrapper with stock call modeled | 2,203 | 1,402 | 189 → 54 |
| Native Fn renderer and custom wrapper | 7,377 | 6,576 | 630 → 495 |
| Full compositor with a custom static Fn layer | 38,223 | 37,422 | 1,576 → 1,441 |
| Full compositor without a held Fn layer | 31,271 | 31,271 | 1,060 → 1,060 |
| Full compositor with calibrated status rendering | 41,833 | 41,032 | 1,956 → 1,821 |

The isolated custom wrapper uses 36.36% fewer executed instructions. The full static compositor uses 2.10% fewer, with the same 270 Main frame writes across native composition, native Fn rendering and the custom overlay. It reaches the two same send boundaries and uses the same 272 modeled stack bytes. IRQ masking was zero in the selected renderer fixtures. The inactive Fn case executes the same instruction and memory counts.

Each linked comparison independently exercised all 65,536 RGB565 codes in each pair lane plus 36 complete native compositor comparisons across four profiles, Fn1–3, three sequential opportunities, differently seeded effect/strip colors and brightness inputs, and a deliberately disabled Fn3 setting. Main and strip encode bytes, calibration override and native renderer outputs matched. Standard WASI, WASI UBSan and native ASan also passed the exhaustive RGB565 codec, 10,900 Fn board checks, and 3,808 Main board checks. The lighting C suites include repeated stock overwrites, disabled layers, invalid profiles, profile changes, failed writes, native fallback, legacy migration and adjacent memory guards.

Real flash/cache timing, physical LED transfer cadence, simultaneous USB and RGB traffic, power/suspend timing, and input jitter under static or animated lighting require on-device measurements. The report's instruction counts are offline results in identical modeled inputs. [Linked RGB replay](../tools/bench_native_rgb_rv32.py) · [Native ownership reference](../fn-rgb/fn-rgb/REPORT.md)

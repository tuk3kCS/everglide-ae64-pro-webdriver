# v0.15.1 native RGB encoder replay

Unicorn 2.1.4 executed the linked RV32 instructions from the v0.15 baseline and v0.15.1 candidate. Their SHA-256 values are `959f5d70cdb07357a10df2b768f279c25e29171f373042fa5a57fe59b367ae8f` and `ce0da1ecf5e32da4e7d0161e8d43f8340e79acdb48019c2f0b9f56152a5dcbb7`, respectively. The comparison used the native brightness, color and output descriptors. The guard read a modeled HDMA register. The complete compositor ran through its native send and delay call sites, where the model recorded each submission and advanced execution without a physical transfer. [Encoder and DMA ownership audit](V0151_ENCODER_OWNERSHIP.md)

## Exact output and state

- The direct replay passed 1,791 encoder comparisons. It checked every native Main and strip output position, all 256 intensities per isolated color channel, every explicit alpha with a separate zero-alpha/default-brightness case, low-brightness cutoffs, asymmetric gain thresholds, and gains up to 255 where native packed lanes can overlap. Independently computed packed colors and 24 encoded bytes matched the stock and optimized implementations. All 32 architectural registers and MSTATUS matched at return. The encoder made no stack accesses or interrupt-mask changes. [Direct replay data](../../../firmware/custom/ae64-xinput/v0.15.1/linked-native-encoder.json)
- The guard cases covered a misaligned destination, a pixel crossing the end of either output buffer, the prefix before either buffer, arbitrary aligned RAM, nonstandard start bits, active LED HDMA channels 0 and 1, and an unrelated active channel 2. Every fallback preserved the original ascending byte writes, neighbor bytes and registers. The eligible path used six sequential word writes, six table loads and one read of the channel-enable register. The linked table matched all 16 nibble encodings. [Direct replay tool](../tools/bench_native_rgb_encoder.py)
- The full replay matched 36 combinations of profile, Fn layer, overlay enable state and effect inputs. Separate Main, calibration and busy HDMA runs also passed. Every paired run matched the native packed pixel values, caller and destination order, modeled RAM, submitted payload content and zero terminators. It also matched every RGB565 value in each Fn overlay decode lane. A complete compositor pass encoded 68 Main and 38 strip pixels, submitted 1,633 bytes on channel 0, waited four native ticks and submitted 913 bytes on channel 1. [Compositor replay data](../../../firmware/custom/ae64-xinput/v0.15.1/native-compositor.json)
- The linked native effect dispatcher matched across all 20 factory modes at two simulated times, with alternating Main/Fn state and native record latch and with a synthetic user palette. Factory modes 0, 1 and 10 also matched four times each with the representative baseline settings. The comparison included effect frame content, native render instruction counts, output submissions and modeled RAM. [All effects data](../../../firmware/custom/ae64-xinput/v0.15.1/native-effects-all.json), [representative effects data](../../../firmware/custom/ae64-xinput/v0.15.1/native-effects.json)

## Modeled instruction counts

| Workload | v0.15 | v0.15.1 | Change |
| --- | ---: | ---: | ---: |
| Median bit-emission stage per pixel over both native buffers | 205 | 55 | −73.2% |
| Median complete encoder per pixel over both native buffers | 245 | 95 | −61.2% |
| Main encoders, no Fn | 16,864 | 7,480 | −55.6% |
| Strip encoders, no Fn | 9,424 | 4,066 | −56.9% |
| Complete compositor, no Fn | 31,271 | 16,529 | −47.1% |
| Complete compositor, static Fn | 37,422 | 21,903 | −41.5% |
| Complete compositor, calibration | 41,032 | 25,746 | −37.3% |
| Complete compositor, simulated LED HDMA busy | 31,271 | 32,959 | +5.4% |

The eligible compositor passes used 636 aligned LED-buffer stores in place of 2,544 byte stores. The busy fixture used all 2,544 stock-width stores and reproduced both submitted buffers. The standalone Fn overlay stayed at 1,402 instructions. Measured stack depth stayed at 272 bytes in the modeled compositor. Instruction counts omit peripheral wait time and cannot establish wall-clock speed, LED waveform timing or keyboard latency on the hardware.

Run the fixtures from the repository root with Python and Unicorn 2.1.4 installed. Set `BASELINE` and `CANDIDATE` to directories containing each image and its `build-manifest.json`.

```sh
python docs/firmware-research/tools/bench_native_rgb_encoder.py BASELINE CANDIDATE linked-native-encoder.json
python docs/firmware-research/tools/bench_native_rgb_rv32.py BASELINE CANDIDATE --exhaustive --report native-compositor.json
python docs/firmware-research/tools/bench_native_rgb_effects.py BASELINE CANDIDATE native-effects-all.json --all-modes
```

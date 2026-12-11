# v0.16 native ADC filter execution

The optimized loops execute from the same instruction RAM as the factory helper. The startup copy at `0x800353B8–0x800353D2` copies `0xED8` bytes beginning at flash `0x8002104A` to runtime address zero. The IRQ 34 vector at flash `0x800210D2` points to runtime `0x27C`. The wrapper calls the helper at runtime `0x124` and the helper's existing long call at runtime `0x21C` still reaches exceptional processing at `0x80026D7A`. The factory wrapper, startup copy and callback transfer stay in place. [Pinned application image](../../../firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin)

| Patch window | Payload offsets | Runtime addresses | Bytes |
| --- | --- | --- | ---: |
| Filter-only loop | `0x1C0–0x227` | `0x176–0x1DD` | 104 |
| Normal comparison | `0x238–0x255` | `0x1EE–0x20B` | 30 |
| Normal accumulator and publication update | `0x270–0x2A1` | `0x226–0x257` | 50 |

The countdown branch still targets payload `0x21C`, which now jumps to the new linear loop. The normal path's setup through `0x1BE` survives because its bank-selection back edge returns to `0x1B8`. The replacement checks all 64 sensors with incrementing pointers. It retains the original countdown decrement and the readiness word written before filtering. The normal branch also uses incrementing pointers. Its unsigned comparison, direction selection, callback arguments, stack spill around the call and second raw read remain at their original boundaries. All replacement windows are assembled independently and checked against the exact factory bytes before insertion without changing the image layout. [Assembly](../../../firmware/custom/ae64-xinput/source/board/adc_filter.S)

## Ownership and arithmetic

The accumulator range is `0x86AB8–0x86BB7`. The other exact factory address construction at `0x8002C0B2` is the end sentinel for a separate copy of 126 performance records ending just before the accumulators. The two ADC banks are configured to publish raw words in `0x86BB8–0x86CB7`. The HDMA chain traced alongside the ADC setup writes GPIO output or toggle registers. The ADC helper is the sole writer found for the accumulator array. Interrupt nesting remains enabled while the wrapper's IRQ 34 claim is active. The wrapper acknowledges that source after the helper returns. A higher-priority interrupt could execute during the helper, and the traced handlers and DMA destinations supply no second accumulator writer. This is a static ownership result for the pinned firmware. Physical interrupt nesting and DMA timing are still unmeasured.

Each iteration reads the previous accumulator once, subtracts its unsigned right-shifted value from the updated sum and stores the result. The ordinary RAM accumulator store remains before the filtered sample store. The final halfword store performs the original truncation. Both branches extract the low 16 bits of each complete 32-bit raw read. In the normal branch the second raw word is sampled again after the optional native callback because DMA can update the raw buffer in between. The filtered output remains 128 bytes and keeps the native sensor ordering.

## Relocated machine-code replay

| Fixture | v0.15.1 | v0.16 filter-only build | Fewer instructions |
| --- | ---: | ---: | ---: |
| IRQ with countdown path | 1,575 | 960 | 39.0% |
| IRQ with ordinary path and no exceptional calls | 2,377 | 1,737 | 26.9% |
| IRQ with 24 modeled exceptional calls | 2,569 | 1,929 | 24.9% |
| IRQ with 64 modeled exceptional calls | 2,889 | 2,249 | 22.2% |

The helper alone uses 1,511 → 896 instructions on the countdown path and 2,313 → 1,673 on the normal stable path. The filter-only loop uses 13 instructions per sensor. In both branches accumulator reads fall from 192 to 64 per 64-sample publication. The countdown path makes 64 raw reads and the normal path makes 128 in both images. Wrapper and helper stack use stays at 176 bytes before any exceptional callback work. The longest masked instruction sequence is identical in the two images.

The replay executes the vector, helper, stock register-save stubs, acknowledgement and RISC-V `mret` in Unicorn. It supplies a model for the two vendor-specific CSRs, the interrupt controller's acknowledgement register, and the exceptional callback endpoint. Comparisons cover all 65,536 raw sample values on both paths, 32 sequential filter frames, both callback directions for all sensor identities, upper raw-word metadata, accumulator boundary values, threshold edges and modeled DMA changes between raw reads. The harness compares all 32 returned registers, return PC, interrupt status and privilege, ordered native writes, stack contents, adjacent guards and observation points during publication. This replay verifies the filter and wrapper boundaries. Native exceptional lookup behavior is covered by its separate replay. [ADC filter replay harness](../tools/bench_native_adc_filter.py)

With the build manifest supplied, the harness validates the two linked ADC observation hook targets using their relocated PCs. It checks that the invocation counter increments before the native readiness store and that the completion counter increments after the final filtered store and any countdown update, before IRQ acknowledgement. The two hooks add 16 executed instructions per invocation. They use no extra stack in this path.

These are executed instruction counts under modeled conditions. Actual interrupt duration, acquisition cadence, flash arbitration and latency from sensor movement through a USB report require physical measurement.

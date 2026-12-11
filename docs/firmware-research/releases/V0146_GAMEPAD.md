# v0.14.6 gamepad execution evidence

This part of the optimization covers stick arithmetic and the calibrated physical evaluator. The baseline is the linked v0.14.5 image at SHA-256 `abb3b125468ab8f13eeb69c2f5375e9cd7d3ef4664ffd48d10e19ad8efb7e265`. The measurements below describe synthetic execution of the linked RV32IMAC code. No keyboard or USB hardware was accessed.

## Exact arithmetic

The old circular path computed `r = ceil(sqrt(x² + y²))`. A vector is inside the deadzone exactly when `x² + y² <= deadzone²`, so the new path can return neutral before calculating the root. With zero deadzone and squared radius at or below `10000²`, the original radius, gain and projection cancel exactly. A single-axis vector has an integer radius equal to the magnitude of that axis. The original projection therefore applies the sign to the scaled radius, with no second division. The shared output conversion still uses 32,767 positive and 32,768 negative endpoint scale.

The general path retains the ceiling integer root and the two signed projections. At radius 10,000 or above, the original physical clamp made the normalized gain exactly 10,000, including with a nonzero deadzone. All products remain within the original bounded integer domain. Square mode retains the original signed-axis conversion.

## Calibrated evaluation and cache

The cache stores separate analog and digital masks in the same 264-byte RV32 context. Their union remains the coverage requirement for validity, calibration maxima and sensor faults. The evaluator normalizes each analog-bound key once, independently of repeated analog bindings or aliases with digital controls. Digital-only keys retain raw travel/maximum validation and the stock logical pressed-state requirement. The inexpensive idle check can skip mapping buttons and the D-pad when no bound digital key is pressed. Fault neutralization and release-to-rearm remain unchanged.

The warm evaluator keeps the existing normalized start/end cache. The cold rebuild validates the physical mapping, curves and maxima and derives exact normalized endpoints. It runs when configuration identity, revision, mode or a bound calibration maximum changes, or when the context is reset. The physical API is also tested against an independently rebuilt reference cache. Further curve reciprocal tables and change-driven report caching remain separate. Every intermediate normalization and segment division still rounds at the original step.

With 10 analog keys and 14 disjoint digital keys, a valid warm frame goes from 24 to 10 normalization divisions. A digital-only 14-key frame goes from 14 to zero. The evaluator still checks all 24 or 14 raw distances respectively. A 4-key analog-only frame still performs four normalizations.

## Isolated linked instruction counts

Zig 0.17.0 compiled the unchanged v0.14.5 board and each math variant into complete RV32IMAC ELFs. Unicorn 2.1.4 executed the functions from their linked application addresses in the packaged images. Registers supplied the arguments and a synthetic stack and buffers supplied ordinary RAM. Each physical fixture takes a neutral frame to populate the cache and arm output, then counts the next valid frame. Counts include called routines and exclude the emulator, board task, native scanning, interrupts, and device timing. The encoded XInput state fields matched the baseline for every fixture.

| Warm cached evaluator | v0.14.5 `-Os` | Updated `-Os` | Updated `-O2` or `-O3` | Physical `-O2`, stick `-Os` |
| --- | ---: | ---: | ---: | ---: |
| Empty mapping | 1,001 | 619 | 420 | 406 |
| WASD idle | 1,505 | 1,124 | 865 | 823 |
| WASD movement | 1,698 | 1,221 | 958 | 920 |
| 14 digital keys, idle | 2,535 | 2,095 | 1,628 | 1,614 |
| 14 digital keys, input | 2,543 | 2,390 | 1,879 | 1,865 |
| 24 mapped inputs, idle | 3,799 | 3,364 | 2,735 | 2,651 |
| 24 mapped inputs, mixed input | 4,177 | 3,829 | 3,143 | 3,072 |

The isolated `-O2` and `-O3` images were byte-identical. Mixed optimization gave the lowest whole-evaluator counts in this workload and preserves size optimization in the shared stick arithmetic. In the mixed build, the direct warm evaluator frame decreased from 416 to 176 bytes. The separated cache rebuild has its own 400-byte cold frame. The cached analog helper decreased from 96 to 48 bytes. Both builds of the stick helper at `-Os` are leaf functions with no stack frame. Mixed-build flash grew by 2,752 bytes in this isolated comparison, with the board, storage, recovery and other objects held at their baseline flags.

| Stick vector, circular unless noted | v0.14.5 | Updated `-Os` |
| --- | ---: | ---: |
| Center | 66 | 8 |
| Axial, zero deadzone | 192 | 25 |
| Axial, nonzero deadzone | 192 | 38 |
| Diagonal, inside circle, zero deadzone | 186 | 32 |
| Diagonal, inside nonzero deadzone | 137 | 16 |
| Diagonal, above circle, zero deadzone | 194 | 198 |
| Diagonal, outside nonzero deadzone with projection | 186 | 193 |
| Square mode | 21 | 20 |

The last two circular projection cases pay several additional branch instructions on the general path. The common fast paths avoid the integer square-root loop. The representative full controller workload still improves at the linked instruction level. These results establish neither a whole-device latency improvement in milliseconds nor a change in physical scan cadence.

## Differential verification

The physical-cache test passes 4,812,370 checks over 163,969 synthetic frames and 928,786 stick vectors in standard WASI, WASI UBSan, and native Windows ASan runs. It uses the frozen v0.14.5 ceiling-radius implementation as the stick oracle. Coverage includes every axial input and sign at representative deadzones, adjacency checks for all 10,000 supported deadzone values, both sides of the permitted-circle boundary, extremes, square mode, randomized vectors, and exact trigger quantization. The physical fixtures also check duplicate analog/digital keys, invalid digital-only travel and calibration, the logical release guard, cache invalidation and watchdog wraparound. [Differential fixture](../../../firmware/custom/ae64-xinput/source/tests/test_physical_cached.c)

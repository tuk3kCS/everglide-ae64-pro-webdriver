# v0.15 native calibrated travel audit

v0.15 skips three software floating-point comparisons when the native multiply already produced a strictly positive finite binary32 travel value. The scanner computes the same travel and still runs the native clamp, state transitions, and output conversion. The new guard takes seven executed instructions on that path, compared with a median of 75 for the three stock comparisons and their surrounding instructions.

## Reconstructed calculation

The scanner uses the factory application with SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d` and the v0.14.7 pointer optimization at payload `0x5FD0`. The primary scanner starts at `0x80026ECE`. The alternate scanner starts at `0x80026CA2` and executes the original factory instructions. Factory payload addresses below subtract `0x80021000` from their linked addresses.

| Input | Pinned source | Lifetime observed |
| --- | --- | --- |
| `r`, upper reference | Processed record `+0x20` loaded at `0x800272AE`, moved to `s5` at `0x800272C0` | Live record field. Calibration and automatic reference updates can change it. |
| `f`, filtered position | Native filter and current record state produce `s3` before `0x800272C2` | Sample- and history-dependent. |
| `l`, calibrated floor | Performance halfword `+6` loaded at `0x800272BC` | Live performance field. The scanner can write it at `0x800272A6` and set the validity byte at `+8` in `0x800272AA`. |
| `c`, shape coefficient | Performance halfword `+4` loaded at `0x800272EE` and again at `0x80027332` | Stored tuning field. The guard leaves both reads and the separate scale-recovery branch intact. |
| `k`, existing scale | Processed record word `+4` loaded at `0x800272CA` | Binary32. Setup and live tuning initialize it. The scanner can recompute and write it at `0x80027324`. |
| `m`, travel limit | Performance halfword `+2` loaded at `0x80026FE8` | Unsigned per-key limit. Its original signed and unsigned conversion calls remain. |

The calibrated branch uses the ordered case `l < f < r`. It derives an unsigned ratio `q = floor(((r - f) << 16) / (r - l))`. The original narrowing keeps the low 16 bits before adding the coefficient. For ordered unsigned 16-bit references the denominator is positive, the shifted numerator fits in 32 bits, and the quotient is below `65536`. The separate low, high, invalid-calibration and rebuild cases keep their native branches.

The core below describes the original staged binary32 operations. Each native helper keeps its own rounding and exceptional-input handling.

```text
q = u16(divu((r - f) << 16, r - l))
a = stock_sqrt(stock_divide(u32_to_binary32(c), u32_to_binary32(c + q)))
b = stock_divide(stock_subtract(binary32(1.0), a), k)
z = stock_multiply(b, i32_to_binary32(m))
classify z
travel = m if u32_to_binary32(m) <= z else u16(stock_binary32_to_u32(z))
```

The calculation is local to the calibrated block. Table state, scaling-recovery branches, the low-travel cutoff, aggregate storage, sensor reference corrections and Rapid Trigger use the same native paths around it. Live performance and Rapid Trigger edits run through payload `0xCBD0–0xCD80`, including the scale write at `0xCD5E`. Profile loading at `0xB0AE` and calibration mode changes at `0xBBD0–0xBC30` provide additional update paths. Cross-sample reuse would require a complete cache invalidation contract across these and indirect writers. [Scanner and writer audit](V0147_NATIVE_SCANNER.md)

| Native entry | Operation and representation |
| --- | --- |
| `0x80024998`, `0x800248E2` | Unsigned and signed 32-bit integers to binary32 bits in `a0`. The paths use the normalization helper at `0x80024C3E` and preserve ties-to-even in the packed rounding paths. The stock halfword inputs and their sums are exactly representable in binary32. |
| `0x80023F10` | Binary32 division of operand bit patterns in `a0` and `a1`, returning the rounded binary32 result in `a0`. It handles unpacking, special values, normalization and fraction rounding in software. |
| `0x80035B1A`, `0x800366E0` | Native square-root wrapper and software kernel. The kernel derives exponent and significand, runs the iterative root, rounds, and returns binary32. The wrapper preserves special floating-point and error-state paths. |
| `0x800244D6` | Binary32 subtraction, with software align, normalization and rounding. |
| `0x8002429C` | Binary32 multiplication, with software unpacking, integer products, normalization and rounding. It returns raw bits in `a0` at the patch boundary. |
| `0x800247F8`, `0x800241B0`, `0x80024226` | Unordered predicate and ordered comparisons encoded as integer results. On unordered input, the comparisons return `−2` or `+2`, respectively. |
| `0x80024888` | Binary32 to unsigned integer, truncated for the accepted interval. The negative, overflow and small-value cases follow the stock routine. |
| `0x8002734A` | RV32IMAC unsigned hardware division of the shifted integer numerator by `r - l`. Remains in native code. |

Fusing the expression and converting only at the end would change input semantics. The benchmark runs a concrete case with `c = 10015`, `q = 34350`, `k = 0x3F29CE97` as binary32, and `m = 5726`. The actual stock machine code returns 4531 before the low-travel cutoff, as does the v0.15 machine code. Evaluating the fused expression in binary64 and truncating yields 4530. A fixed-point replacement would need to preserve each intermediate binary32 rounding step. The existing `divu` uses a denominator derived from two live references, so reciprocal reuse would need a new lifetime, correction and access-cost proof.

## Exact native patch

At payload `0x638A` (address `0x8002738A`), the expected stock bytes `37d70380` encode `lui a4,0x8003d`. The builder replaces only these four bytes with a non-linking JAL to `scanner_math_positive_guard`. The independently checked flash policy fixes the patch location, exact original bytes, destination symbol and link register.

Stock treats the result as invalid if the absolute value is unordered, exceeds `FLT_MAX` from immutable flash word `0x8003C810`, or the signed value compares at or below zero. For binary32, exactly the unsigned words 1 through `0x7F7FFFFF` encode strictly positive finite values, including every positive subnormal. These values necessarily pass the stock tests, so the guard copies the float bits into the native `s5` and `s8` and jumps to `0x800273C6`, the original clamp input conversion. NaNs of either sign, infinities, negative results, and both zero signs recreate `lui a4,0x8003d` and join the original instructions at `0x8002738E` with the original register values.

The guard uses registers only. The 99-state liveness walk follows the accepted continuation through the real unsigned conversion, its CLZ helper, and the comparison. It verifies that `ra` and `a0–a6`, the only values that may differ after skipping the helpers, are redefined before use. The direct guard test checks the full fallback register state and all other register values at the common continuation. Its candidate and factory code execute in Unicorn using the packaged RV32IMAC bytes. The compiler is Zig 0.17.0. The guard occupies 26 bytes. Linked executable text grows by 28 bytes after alignment and the isolated container grows from 156,528 to 156,560 bytes. The isolated build has 624 bytes of static RAM headroom. Comparing builds with `--stock-scanner` retains both original native scanner sites to provide a control.

## Differential results and CPU work

The verifier checks 19,968 direct binary32 patterns, including every sign and exponent with mantissa boundaries and 16,384 seeded raw bit vectors. The complete scanner differential runs 788 linked native invocations, including 448 random sensor and settings history frames, coefficient boundaries, calibration, varied Hall samples, Rapid Trigger, dense rollover, compatible report modes, native key processing and report composition. Paired runs match read widths and order, writes, visited slots, first changed event, all 32 GPRs and MSTATUS on scanner return, and the full modeled RAM image. Each accepted fast path omits only its two redundant immutable `FLT_MAX` reads from the memory-access comparison. The checker also verifies the original v0.14.7 scanner pointer patch and the unaffected alternate scanner, calibration fields and selector layout against the packaged image.

The scanner comparison isolates the math patch and runs the original linked factory key processor and report composer. The separate v0.15 key-processor replay covers the relocated context hooks. No device, USB, cycle counter, or physical interrupts are simulated by this benchmark.

| Fixture | Median executed RV32 instructions, v0.14.7 → optimized | p95, v0.14.7 → optimized |
| --- | ---: | ---: |
| Direct positive-finite guard | 75 → 7 | 75 → 7 |
| Direct stock fallback, all other result encodings | 74 → 78 | 74 → 78 |
| Idle scanner | 11,678 → 11,678 | 11,678 → 11,678 |
| W + Shift, NKRO or boot scan | 8,574 → 8,506 | 13,466 → 13,330 |
| Rapid Trigger A/D scan | 6,851 → 6,783 | 13,463 → 13,327 |
| Dense 24-key rollover scan | 4,738 → 4,636 | 37,977 → 36,345 |
| Random sensor and settings histories | 2,483 → 2,415 | 7,612 → 7,312 |

The 788 scanner invocations had 1,330 positive-finite hits, eliminating 3,990 native helper calls. In the W + Shift NKRO fixture both the divide and square root ran their original instructions and executed the same number of calls. The unordered helper decreases from 88 to 45 calls and the shared compare helper from 131 to 45 calls. Median instructions within all mapped software arithmetic helpers decrease from 952 to 894. The directly exercised exceptional fallback adds four instructions for encodings classified by the unsigned branch and five for positive zero. The scanner histories exercised positive-finite results and the direct tests cover exceptional encodings. Physical execution time, timer jitter, simultaneous lighting and USB effects require on-device measurement.

Reproduce the test from the checkout with Capstone 5.0.7, Unicorn 2.1.4, the factory binary, the exact v0.14.7 candidate, and the v0.15 candidate.

```powershell
python docs/firmware-research/tools/bench_native_math_rv32.py <factory> <v0.14.7> <v0.15> --report native-math-rv32.json
```

[Reproduction tool](../tools/bench_native_math_rv32.py) · [Guard assembly](../../../firmware/custom/ae64-xinput/source/board/scanner_math.S) · [Combined candidate evidence](../../../firmware/custom/ae64-xinput/v0.15/native-math-rv32.json)

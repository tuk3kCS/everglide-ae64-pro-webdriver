# v0.17-endgame native Hall travel mathematics

The `travel-math` feature replaces 14 scanner-local calls with bounded RV32IMAC routines. It keeps each native binary32 rounding boundary, the v0.16 positive-finite guard, and the original fallback helpers. The normal calibrated path costs 327 instructions at the median in the W and Shift fixture, down from 958 in v0.16. The isolated feature uses 24 bytes of new read-only data, zero bytes of new static RAM, and register-only fast paths.

## Native flow and mutable inputs

The oracle is the exact rebuilt v0.16 candidate from commit `503cacb0987e894210b67eeffc028e679fbcffc0`. The primary scanner starts at `0x80026ECE`. The alternate scanner at `0x80026CA2` visits the native six-by-21 matrix, loads raw filtered samples, updates record `+0x0A` and the alternative comparison state, and does not enter the calibrated software arithmetic. Its linked bytes through `0x80026D7A` match v0.16 in the isolated build.

| Value | Native source and lifetime |
| --- | --- |
| `r`, upper reference | Runtime record `+0x20`, loaded at `0x800272AE`. Updated by the native sensor and calibration flow. |
| `f`, filtered position | `s3` entering `0x800272C2`. A current value derived from filtered ADC input and native history. |
| `l`, lower reference | Performance halfword `+6`, loaded at `0x800272BC`. Calibration writes it at `0x800272A6`. |
| Calibration validity | Performance byte `+8`, loaded at `0x800272B2` and set by calibration at `0x800272AA`. |
| `c`, shape coefficient | Performance halfword `+4`, loaded separately for scale recovery (`0x800272EE`) and ordinary travel (`0x80027332`). |
| `k`, scale | Runtime record `+4`, read at `0x800272CA`. The scanner writes a rebuilt value at `0x80027324`. |
| `m`, maximum travel | Performance halfword `+2`, loaded with `lhu` at `0x80026FE8` and passed through `s7`. |

An invalid calibration takes `0x80027414`, derives `r = max(reference, 801) − 800` and `l = max(r, 9600) − 9600`, then reenters the native range checks. If `f >= r`, the scanner clears or rejects travel. Otherwise `f <= l` goes straight to maximum travel. These branches perform no calibrated calculation.

Inside the calibrated interval, the native comparisons accept an existing scale in the ordered interval from binary32 `0x3E95F5AE` through `1.0`. An invalid scale rebuilds as `1.0 − sqrt(float(c) / float(c + 65535))`. The scanner writes the rebuilt result at `0x80027324` before testing it against the lower bound again. Factory threshold loads, comparisons, writes and rejection order remain in place.

```text
q = uint16(divu((r - f) << 16, r - l))
a = sqrt(binary32(c) / binary32(c + q))
b = (1.0f - a) / k
z = b * binary32(m)
if native_positive_finite(z):
    travel = min(truncate_to_unsigned(z), m)
else:
    run native rejection path
```

The hardware Q16 `divu` at `0x8002734A` remains in place. When `l < f < r` the 16-bit differences imply a positive denominator and a 32-bit numerator, and the narrowed quotient is at most 65,535. `c + q` and the scale-rebuild denominator are therefore at most 131,070. The original `travel <= 100` cutoff starts at `0x800273D8`. The original publication at `0x800273EE`, maximum aggregation at `0x800273F6`, and native actuation and Rapid Trigger transitions follow this cutoff. The established guard at `0x8002738A` still handles positive subnormals and routes both signed zeros, negatives, infinities and NaNs through the original classification logic. [Original guard and extended writer audit](V015_NATIVE_MATH.md)

The arithmetic reads every operand on the same scan as v0.16. Live configuration edits at payload `0xCBD0–0xCD80`, including the scale write at `0xCD5E`, profile load at `0xB0AE`, calibration control at `0xBBD0–0xBC30`, startup initialization and native reference updates can change these operands. A persistent cache would add a RAM allocation and need an invalidation contract across all direct and indirect writers. The feature uses stateless substitutions. [Native scanner audit](V0147_NATIVE_SCANNER.md)

## Replacement domains and rounding

- **Integer conversion.** The shared packer normalizes positive integers using a byte bit-length table stored at factory flash `0x80038858`. All values through 131,071 are exactly representable with binary32's 24-bit significand. The unsigned entry accepts all 17-bit values. The entry replacing the signed helper accepts the unsigned halfword passed by `lhu`, including 65,535. Zero returns as positive zero and all other arguments tail-jump to their corresponding generic converters. The pinned 256-byte table is independently checked against each index's bit length.
- **Division.** Two positive normal binary32 operands give 24-bit significands `A` and `B`. Normalize `A/B` to `[1, 2)` by shifting `A` once exactly when it starts smaller than `B`. The residual after removing the leading one is less than `B`. Three quotient digits of widths 8, 8 and 7 recover all 23 fraction bits. Each shifted residual fits in 32 bits, and hardware `divu`, multiply and subtract recover the exact residual for the next digit. Comparing twice the final residual with `B` selects the nearest value, with the low bit selecting ties-to-even. Addition of the rounded significand handles any carry into the exponent. Positive operands use this path only when the normalized result has a pre-round biased exponent of 1 through 253. All other operands or output exponent ranges go through the original division.
- **Square root.** With `1 <= c <= 65535` and `0 <= q <= 65535`, the rounded ratio lies in `[2^-16, 1]`. For input significand `M` and unbiased exponent parity `p`, construct `N = M << (7 + p)`. The exact integer radicand for the output significand is `N << 16`. `N` is at least `2^30` and at most `0xFFFFFF00`. A twelve-halfword seed table stores `floor(sqrt((bucket + 1)*2^28 − 1))` for buckets 4 through 15. The seed is never below `floor(sqrt(N))` and exceeds the real root by less than 3,868. The exact Newton error identity `e_next = e^2 / (2*x)` bounds the first positive error below 229 and the second below one. Integer rounding never goes below the floor root. The maximum `N` also prevents an iterate of 65,536, so the square fit test is a 32-bit calculation. Two integer Newton steps and at most one decrement give `h = floor(sqrt(N))`.
- **Square-root remainder.** Write `R = N − h*h`. The root of `N << 16` has high part `h << 8`. The remaining 8 bits start with `z = floor((R << 8)/(2*h))`. This estimate can exceed the required value by at most one because `z <= 256` and the omitted quadratic term `z*z` is smaller than `2*h << 8`. Subtract that term from the exact linear residual and correct once if negative. The result is the exact floor root and exact remainder of the 48-bit radicand. Round up if the remainder is larger than the floor root. An integer radicand cannot equal the square of a half-integer, so the rounding boundary has no tie. The original square-root wrapper, kernel and observable exceptional behavior apply outside the accepted interval, including coefficient zero.
- **Subtraction.** For a bitwise first operand of `1.0` and `a` from `0.5` through `1.0`, `1.0 − a` is exactly representable and computed on a `2^-24` grid. For `2^-8 <= a < 0.5`, the output lies in `[0.5, 1.0)` and the subtrahend is rounded on that same grid. The integer encoding of the `1.0` base on the grid is even, so rounding the subtrahend ties-to-even gives the same final rounding. Positive zero returns `1.0`. All other encodings and first operands use the original subtraction.
- **Multiplication.** Positive normal factors yield an exact 48-bit significand product via RV32 `mul` and `mulhu`. Product bit 47 selects normalization by 23 or 24 bits. The left-aligned discarded bits select nearest-even rounding before packing. The pre-round result exponent guard matches the interval used by division. Zero, signed operands, subnormals, exceptional values and other output exponent ranges retain the stock helper.
- **Final clamp.** The validated positive magnitude can be truncated before clamping because the travel maximum is an exactly representable integer. Exponents below zero yield zero, exponents at least 16 exceed any 16-bit maximum, and the intervening exponents use a right shift to extract the integer. The routine sets `s5` and jumps to `0x800273D8`, the original cutoff. Outside the validated input domain it tail-jumps to the original limit conversion and returns at `0x800273CC` to the untouched native compare and conversion. The fast path leaves the native `s8` value and callee-preserved state intact.

An uncorrected reciprocal, a fused fixed-point formula and a square-root estimate without an exact remainder were rejected. A paired native case with `c = 10015`, `q = 34350`, `k = 0x3F29CE97` and `m = 5726` publishes 4,531 in both linked images. Fusing the operations before truncation returns 4,530. The native scale-validation comparisons, hardware Q16 divide, filter/publication, alternate scan and timing remain unchanged. A global soft-float replacement would require identifying callers and side effects outside this path.

## Linked patch boundaries

Each new site is a four-byte `JAL ra`. The builder and replay verify the factory signatures, original call destinations, and new destinations. The math-only replay checks every other byte in `0x800272BC–0x80027470` except the separately verified inherited guard destination, which relocates when the payload is relinked.

| New target | Linked sites and original bytes | Fallback or join |
| --- | --- | --- |
| `endgame_u17_to_binary32` | `0x800272F6 efd02fea`, `0x80027304 efd04fe9`, `0x8002733A efd0efe5`, `0x80027356 efd02fe4` | `0x80024998` |
| `endgame_i16_to_binary32` | `0x8002737E efd04fd6` | `0x800248E2` |
| `endgame_binary32_divide` | `0x8002730C efc05fc0`, `0x8002735E efc03fbb`, `0x80027376 efc0bfb9` | `0x80023F10` |
| `endgame_binary32_sqrt` | `0x80027310 efe0b000`, `0x80027362 efe0807b` | `0x80035B1A`, kernel at `0x800366E0` |
| `endgame_one_minus` | `0x8002731E efd08f9b`, `0x80027370 efd06f96` | `0x800244D6` |
| `endgame_binary32_multiply` | `0x80027386 efc07ff1` | `0x8002429C` |
| `endgame_travel_clamp` | `0x800273C8 efd00fdd` | Native cutoff `0x800273D8`, or `0x80024998` and original continuation |

## Isolated linked replay

The packaged candidate and the exact v0.16 application ran in Unicorn. The replay compares intermediate binary32 input and return bits, final integer travel, scanner branch counts, sampled slots, event order, callee-saved registers, MSTATUS, native calibration state, ordered durable RAM accesses and durable RAM contents. It executes native boot and NKRO report composition after logical key events. The arithmetic shortcuts may clobber different ABI scratch registers and omit stack traffic and immutable flash reads. It compares these as execution costs.

- **788 scanner frames** across idle, the alternate control, disabled and invalid slots, two W and Shift report modes, Rapid Trigger, each native SOCD strategy, last enabled slot, calibration, 24-key dense rollover, four coefficient boundaries, and 448 seeded sensor and settings frames.
- **2,440,574 direct arithmetic comparisons** including every unsigned 17-bit and every nonnegative 16-bit conversion, sign/exponent/mantissa boundaries, 400,000 seeded five-stage combinations, independently computed exact roots, directed square-root rounding boundaries, and division remainder boundaries including values on either side of half an ULP. Exceptional square-root fixtures also compare the native error word.
- **19,968 inherited classification fixtures** preserve positive-finite and exceptional branches. **18,520 direct clamp comparisons** independently check integer truncation and the halfword limit, with positive subnormals, finite exponents and neighboring encodings at key cutoff values. The 4,531-versus-4,530 counterexample matches the native 4,531.

The four numbers in each cell are median, p95, p99 and maximum executed RV32 instructions. Scanner-frame counts reflect the native early return after a logical event as well as full scans. The calibrated interval starts at `0x80027332`, after any scale rebuild, and ends at the native cutoff or rejection.

| Fixture | v0.16 | Math-only v0.17 |
| --- | ---: | ---: |
| W and Shift calibrated math | 958 / 974 / 975 / 975 | 327 / 338 / 341 / 341 |
| Scale rebuild in W and Shift and calibration fixtures | 632 / 632 / 632 / 632 | 205 / 205 / 205 / 205 |
| Q16 numerator, denominator, divide and narrowing | 8 / 8 / 8 / 8 | 8 / 8 / 8 / 8 |
| W and Shift scanner, boot or NKRO | 8,548 / 13,337 / 14,052 / 14,052 | 7,910 / 12,225 / 12,357 / 12,357 |
| Rapid Trigger A/D scanner | 6,825 / 13,334 / 14,145 / 14,145 | 6,187 / 12,070 / 12,450 / 12,450 |
| Calibration scanner | 12,439 / 17,581 / 17,581 / 17,581 | 12,439 / 14,574 / 14,574 / 14,574 |
| Dense rollover scanner | 4,678 / 36,352 / 43,779 / 43,779 | 3,721.5 / 21,120 / 23,454 / 23,454 |
| Random settings and sensor history scanner | 2,435.5 / 7,314 / 10,112 / 11,789 | 1,729 / 4,284 / 5,783 / 8,140 |
| Idle scanner | 11,685 / 11,685 / 11,685 / 11,685 | 11,685 / 11,685 / 11,685 / 11,685 |
| Alternate scanner | 2,776 / 2,776 / 2,776 / 2,776 | 2,776 / 2,776 / 2,776 / 2,776 |

Individual stage totals include both ordinary travel and any scale rebuild. Instructions include the selector at each call boundary, nested work and stock fallback. Direct medians are separate callable test fixtures.

| Operation | Scanner calls | Total linked instructions, baseline → math-only | Direct median, baseline → math-only |
| --- | ---: | ---: | ---: |
| Bounded unsigned → binary32 | 2,802 | 106,514 → 65,997 | 37 → 20 |
| Halfword at signed conversion entry | 1,330 | 61,180 → 31,920 | 45 → 23 |
| Division | 2,731 | 274,005 → 131,640 | 99 → 47 |
| Square root | 1,401 | 433,274 → 67,900 | 313 → 47 |
| `1.0 − a` | 1,401 | 130,451 → 37,630 | 90 → 35 |
| Multiplication | 1,330 | 146,087 → 47,887 | 109 → 35 |
| Positive-finite guard | 1,330 | 7,980 → 7,980 | 7 → 7 |
| Clamp and truncation | 1,330 | 120,068 → 26,600 | 66 → 13 |

The scanner histories include 24 native divide fallback calls and 24 native square-root fallback calls after specialization. In directed exceptional fixtures, entering the fallback adds a short domain check. Median total instructions are 73 → 79.5 for fallback division and 235 → 239.5 for fallback square root. The unsigned conversion fallback itself adds three instructions. Other fallback statistics and each scanner stage distribution are recorded in the replay JSON.

| Resource | v0.16 | Math-only v0.17 |
| --- | ---: | ---: |
| Application container | 159,792 B | 160,576 B |
| Linked `.text` | 40,004 B | 40,768 B |
| Linked `.rodata` | 1,000 B | 1,024 B |
| Linked `.bss` | 3,517 B | 3,517 B |
| Used custom static RAM including alignment | 3,549 B | 3,549 B |
| Remaining custom static RAM | 547 B | 547 B |
| Native heap region | 12,284 B | 12,284 B |
| Maximum SP excursion in scanner replay | 192 B | 192 B |
| Aggregate scanner stack accesses | 304,715 | 198,711 |
| Aggregate scanner non-stack RAM accesses | 696,736 | 696,736 |
| Aggregate scanner flash data accesses | 27,354 | 26,266 |
| Scan accesses to factory bit-length table | 6,815 | 4,350 |
| Scan accesses to new square-root seed table | 0 | 1,377 |

All seven specialized routines and the shared packer allocate zero bytes on the stack and do not mask interrupts. The scanner fixtures recorded zero consecutive interrupt-disabled instructions with MSTATUS initially enabled. This fixture measures SP in a synchronous linked call, without interrupt nesting. The lower total flash data access count includes the new seed-table loads and fewer factory table and clamp reads.

The operation counts are linked emulation evidence. The hardware cost of `divu`, flash fetches, contention and interrupt preemption still needs physical measurement. Instrumented hardware runs should bracket the calibrated region and the end-to-end pipeline separately, subtract the measured timer-bracket overhead, and compare the same sensor histories, polling settings and USB persona. Keep the instrumentation build separate from the timing candidate. No keyboard was flashed for this comparison.

## Reproduction

- Factory image SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`
- Rebuilt v0.16 candidate SHA-256 `6f1e2224f4616eb6e314b4ec18950fbf6e7fc37d6095829606268fb1a1f9b1da`, ELF `75ea65dfc9757b77b62b92ff607dcaa2bec670253f10efe37b5d9ef0d6f30db2`
- Isolated math candidate SHA-256 `1af5c56a8e22c1ba4d63e690a8a946a1d2ce06ae5eb3defcee8118ab7261fa0b`, ELF `fe25e9403c3d960436512c62c1164ca7b7db17124d6d74e584b1f9afc596980e`

Use Capstone 5.0.7 and Unicorn 2.1.4. Pass the two build manifests from the pinned Zig 0.17.0 builds so the replay can independently resolve the linked patch targets.

```powershell
python docs/firmware-research/tools/bench_endgame_travel_math_rv32.py `
  firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin `
  <baseline>/AE64-Pro-v0.16-input-pipeline.candidate `
  <math-only>/AE64-Pro-v0.17-endgame-travel-math.candidate `
  --baseline-manifest <baseline>/build-manifest.json `
  --manifest <math-only>/build-manifest.json `
  --output endgame-travel-math.json
```

The final combined candidate (`8946f819e76846711281d0e9da29cd5bd9df3a6f3265ecb78bfa0fdaabc5cbe8`) passed all of the same fixtures. Aggregate and per-case scanner measurements exactly match the isolated replay. For this comparison, additionally supply `--control` and `--control-manifest` for the concurrency-only image (`224e432af5d7603a76e16c7bd65bb7b599c2a6054d4363e417377a963af3736e`). This matches the scanner's surrounding hooks, including the separately verified critical sections during report processing. The direct arithmetic oracle is still the pinned v0.16 image.

[Scanner-local RV32 source](../../../firmware/custom/ae64-xinput/source/board/endgame_travel_math.S) · [Linked differential runner](../tools/bench_endgame_travel_math_rv32.py)

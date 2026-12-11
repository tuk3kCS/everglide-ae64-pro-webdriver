# v0.14.6 RV32 RAM copy and fill audit

The v0.14.5 extension ELF places `memcpy` at `0x80045538` and `memset` at `0x80045554`. Its copy loop executes six instructions per byte. Its fill loop executes four instructions per byte. The baseline ELF had no linked `memmove` symbol. [Baseline ELF](../../../firmware/custom/ae64-xinput/v0.14.5/ae64-xinput-experimental.elf)

The replacement uses four aligned 32-bit words per bulk iteration for ordinary RAM. Equal source and destination alignment offsets allow a byte prefix to align both pointers. Mismatched offsets use a four-byte unrolled byte loop. The remaining bytes are handled individually. The word type carries Clang's `may_alias` attribute. `memmove` reverses direction when the destination begins inside the higher part of the source range. The direction comparison uses integer addresses, including for calls with separate objects. The reverse path writes highest addresses first. MMIO accessors and DMA ownership rules stay with their existing callers. [Memory primitives](../../../firmware/custom/ae64-xinput/source/board/runtime.c)

## Instruction-level comparison

Each count is the number of instructions executed by a synthetic RV32 interpreter over the relevant linked ELF. The comparison starts at the function entry and includes the internal tail jump, loop branches, prefixes, tails, and return. It excludes the caller and models neither pipeline stalls nor RAM contention. The trial ELFs used Zig 0.17.0, RV32IMAC, the production freestanding compile options, and separate `-Os`, `-O2`, and `-O3` flags. Alignment offsets are modulo four.

| Operation | Size | Destination / source offset | v0.14.5 | v0.14.6 `-Os` | v0.14.6 `-O2` / `-O3` |
| --- | ---: | --- | ---: | ---: | ---: |
| Copy configuration | 268 B | 0 / 0 | 1,612 | 232 | 246 |
| Copy physical context | 264 B | 0 / 0 | 1,588 | 226 | 240 |
| Copy physical context | 264 B | 1 / 1 | 1,588 | 251 | 264 |
| Copy physical context | 264 B | 1 / 2 | 1,588 | 807 | 821 |
| Copy report | 14 B | 0 / 0 | 88 | 43 | 57 |
| Copy report | 14 B | 2 / 0 | 88 | 55 | 69 |
| Fill physical context | 264 B | 0 | 1,060 | 140 | 147 |
| Fill physical context | 264 B | 1 | 1,060 | 159 | 166 |
| Copy short tail | 3 B | 0 / 0 | 22 | 19 | 33 |
| Fill short tail | 3 B | 0 | 16 | 14 | 21 |
| Move overlapping backwards | 64 B | +4 from source | — | 82 | 81 |
| Move overlapping backwards | 64 B | +1 from source | — | 224 | 222 |
| Move overlapping forwards | 64 B | −4 from source | — | 84 | 91 |

For the baseline mix of four aligned copies (268, 264, 264, and 14 bytes), the modeled primitive work falls from 4,876 to 727 instructions before any change to snapshot ownership. Zero-byte and one-byte copy calls rise from 2 and 10 instructions to 10 and 15. The corresponding fill calls rise from 2 and 8 to 9 and 12. This excludes the independently measured reduction in bytes copied by the new scan path.

With `-Os` the copy block takes 12 instructions per 16 bytes and the fill block takes seven. The four-byte unaligned copy block uses eight byte memory operations and four loop instructions. The disassembled forward copy and fill are frameless at `-Os`. The standalone move uses a 16-byte frame. The compiler's `-O2` and `-O3` alternatives emitted the same compared instruction sequences and added 16-byte frames to the forward copy stages and fill. The release retains `-Os` for these primitives.

The `-Os` `memcpy` entry tail-transfers to `copy_forward`. No decoded copy or fill path calls itself or uses an unaligned word load/store. The repeated fill byte is formed with `mul` on the existing M extension. The decoded paths use the pinned RV32IMAC instruction set.

## Regression evidence

Standard WASI, WASI UBSan, and native Windows ASan each passed 48,042 cases. The tests exercise every pair of modulo-four alignments for copies up through 272 bytes, original source preservation, guard bytes and exact allocation ends, fill value truncation, independent object moves, and forward/reverse overlapping ranges. A linked-code smoke model executes another 1,920 cases per compiler mode and checks data, store bounds, aligned word accesses, and restored stack pointer. The simulator and C fixtures do not measure physical CPU time, DMA activity or interrupt duration. [Host memory regression](../../../firmware/custom/ae64-xinput/source/board/test_runtime_memory.c)

# AE64 Pro v0.14.6-Tung-beo execution efficiency

This development build uses v0.14.5-Tung-beo as its baseline. It removes 796 bytes of aggregate copying from every successful board evaluation. The final publisher still writes the 14-byte controller report. The firmware preserves the native keyboard and USB ABI, profile storage, controller resolution, and diagnostic protocols. [Candidate (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/custom/ae64-xinput/v0.14.6/AE64-Pro-v0.14.6-Tung-beo-execution.candidate) · [Linked ELF](../../../firmware/custom/ae64-xinput/v0.14.6/ae64-xinput-experimental.elf) · [Build manifest](../../../firmware/custom/ae64-xinput/v0.14.6/build-manifest.json)

## Scan ownership and input changes

- The v0.14.5 linked scan evaluator copied a 268-byte mapping and a 264-byte working context, then wrote back the 264-byte context and 14-byte report. The pinned factory task at `0x8002E890` runs input and scheduling from `0x8002E8AC`, services vendor requests from `0x8002E8B0`, and processes deferred factory work from `0x8002E8B4`. The scan hook is at `0x80027E08`. Vendor service runs through `0x8002CABE` and the polled handler at `0x8002E804`. Initialization also loads the profile before creating the task. The traced profile reload path at `0x8002BE5E` and vendor mapping installation are serialized with scan evaluation. The pinned USB lifecycle path at `0x8002F888` can interrupt this task. No mapping writer was identified in the reachable USB lifecycle or completion paths. [Native scanner and task trace](V0145_NATIVE_SCAN.md) · [Native USB trace](V0145_NATIVE_DMA.md)
- The input task reads the installed mapping as const for the lifetime of a scan and is the only writer of the evaluator context. Reset paths increment the generation, publish neutral, invalidate the committed frame, and request a task-owned reset. The task clears the working context outside interrupt exclusion and commits a calculated report and timing fields only when its generation still matches. The scheduler watchdog uses the committed frame timestamp. A watchdog expiry invalidates the evaluator cache and rebuilds it on the first subsequent valid scan. The release-to-rearm check, fault validation and ordered digital queue still apply.
- An off, hidden or empty mapping skips the evaluation frame. Active mappings use a factory-image-pinned address lookup. Fn, physical rearm and SOCD cleanup visit the active key bits in physical order. The empty keyboard-rearm path avoids an IRQ exclusion round trip. A nonempty rearm mask still couples native release observation with any keyboard reconciliation request. Full Fn cleanup still visits all 126 native slots, including layout holes. [Keyboard ownership and linked lookup evidence](V0146_KEYBOARD.md)
- The vendor dispatch refreshes the 64 calibration maxima for a correctly shaped AGP1 mapping commit. Other native requests, gamepad information, Fn operations and malformed commit headers do zero maximum-record reads through this path. The commit handler retains native calibration and window validation, staging checks and read-back.
- The new RAM copy/fill routines use aligned RV32 words, byte prefixes and tails, and overlap-safe move direction. MMIO accessors and native DMA-owned buffers keep their existing paths. In an isolated linked test, an aligned 268-byte copy fell from 1,612 to 232 instructions. The old four-copy mix would fall from 4,876 to 727 instructions with the new primitive alone. Zero- and one-byte calls cost a few additional instructions. [RAM primitive audit](V0146_MEMORY.md)
- The joystick uses squared deadzone checks, an exact single-axis magnitude and the zero-deadzone fast path inside the circle. Rare vectors that still require full projection can take four to seven additional instructions. The original signed scaling, saturation and rounding remain bit-exact. The physical evaluator checks all mapped travel and calibrations and normalizes only analog-bound keys. A 24-key profile with 10 analog keys and 14 separate digital keys goes from 24 normalization divisions to 10. A 14-key digital-only profile goes from 14 to zero. The existing two-stage integer quantization and cached normalized window bounds remain in use. [Arithmetic proof, isolated instruction counts and differential coverage](V0146_GAMEPAD.md)

## Linked execution benchmark

Unicorn 2.1.4 executed each linked RV32IMAC image at its installed addresses using the same warm fixtures and simulated RAM. The scanner, native key processor, native scheduler and USB hardware calls are stubbed. Custom work inside the hooks executes from the linked image. The masked column counts the longest contiguous series of executed instructions while the simulated MSTATUS.MIE bit is clear.

| Warm fixture | v0.14.5 scan instructions | v0.14.6 evaluator `-Os` | v0.14.6 evaluator `-O2` | Longest masked sequence, v0.14.5 → selected |
| --- | ---: | ---: | ---: | ---: |
| Empty assignment | 137 | 87 | 87 | 28 → 9 |
| Keyboard-only mode | 131 | 83 | 83 | 22 → 9 |
| WASD idle | 6,942 | 1,551 | 1,316 | 3,244 → 89 |
| WASD active | 7,146 | 1,821 | 1,586 | 3,244 → 89 |
| Digital-only active | 8,746 | 3,374 | 2,909 | 3,244 → 106 |
| Full 24-input mapping idle | 10,710 | 4,831 | 4,184 | 3,244 → 89 |
| Full mapping and Fn active | 11,211 | 5,750 | 5,053 | 3,244 → 106 |

For active WASD, the scan hook executes 77.8% fewer instructions and its longest simulated masked run is 97.3% shorter by instruction count. The custom keyboard hook uses 47 → 41 instructions and zero masked instructions with no rearm pending. Its Fn-active fixture uses 51 → 45. The custom scheduler hook for active WASD uses 449 → 431 instructions and 347 → 329 masked instructions. The corresponding full-mapping and Fn figures are 470 → 452 and 366 → 348. The fixture models the Fn state and resulting custom bookkeeping. Simultaneous physical RGB traffic, native typing, Rapid Trigger, SOCD timing, bus contention, cycle counts, elapsed time and jitter require measurements on hardware. The native-input suites cover typing, Rapid Trigger and SOCD behavior in host fixtures. [Executable benchmark](../tools/bench_execution_rv32.py) · [All linked measurements](../../../firmware/custom/ae64-xinput/v0.14.6/execution-rv32.json)

Only `ae64_gamepad_physical.c` uses `-O2`. The rest of the firmware retains `-Os`. The alternate build with that file at `-Os` produces a 154,384-byte container, 34,728 bytes of linked text and a 208-byte warm physical evaluator frame. The selected build has 37,116 bytes of text and a 176-byte warm frame. The candidate and ELF from the corresponding `-O3` build match the selected `-O2` output byte for byte. The build retains the pinned RV32IMAC target and the existing ABI and trampoline map.

With Unicorn 2.1.4 available, run the two archived builds from the repository root. To compare the other compiler modes, rebuild with `--evaluator-opt Os` or `--evaluator-opt O3` and pass the relevant output directories to the same script.

```powershell
python docs/firmware-research/tools/bench_execution_rv32.py firmware/custom/ae64-xinput/v0.14.5 firmware/custom/ae64-xinput/v0.14.6
```

## Hardware timing and the next pipeline revision

The pinned factory scheduler at `0x8002E8B8–0x8002E8D0` reads the MCHTMR counter at `0xE6000000` and writes a compare 720 counts ahead. The HPM5300 register contract establishes the split 64-bit timer. A follow-up instrumentation build can sample its high/low/high words to bracket the native scanner, native keyboard processing, gamepad evaluator, scheduler and selected IRQ lock boundaries. Clock calibration, USB suspend behavior, worst-case instrumentation overhead and GPIO correlation need physical checks. The documented machine cycle counter is a second option once enable, inhibit and clock behavior are confirmed on this keyboard. This candidate adds no cycle-counter reads to the default scan path. Compare the same typing, Rapid Trigger, SOCD, WASD, full controller and simultaneous RGB workloads with external HID or logic-analyzer captures. Use distributions for scan latency, the maximum time with interrupts disabled and the time from release to host report. [HPM5300 machine timer registers](https://hpm-sdk.readthedocs.io/en/v1.13.0/api_doc/HPM5300_2ip_2hpm__mchtmr__regs_8h_source.html) · [HPM5300 machine CSRs](https://www.hpmicro.com/Public/Uploads/uploadfile/files/20241231/HPM5300UMV09.pdf#page=56)

An exact change-driven cache can key each stick and trigger result on calibrated micrometres, maximum, curve and mapping revision. Its cache decision belongs after fault validation, logical press or release handling, rearm checks and watchdog bookkeeping. A later XInput scheduling change can combine exact report changes and a bounded reliability refresh while preserving ordered digital edges, priority release and neutral packets, and DMA ownership. Before treating a sample as fresh, identify the ADC producer boundary that guarantees both banks cover the same acquisition. Current ready flags can precede stores and the native scanner can exit early. These pipeline changes remain separate from this release. [ADC and native scan evidence](V0145_NATIVE_SCAN.md)

The Web Driver still queries scan-rate diagnostics every two seconds on the active diagnostics view. Other diagnostics remain manually requested. The native scan metric counts invocations of the hooked routine. The complete physical matrix cadence is unavailable. Factory firmware keeps its existing behavior and receives no automatic custom diagnostic request. The native keyboard watchdog counters, XInput DMA fences, vendor and keyboard endpoint lifecycle paths retain the v0.14.5 behavior. Physical transactional storage remains disabled.

## Build resources and verification

| Metric | v0.14.5 | v0.14.6 |
| --- | ---: | ---: |
| Firmware container | 154,168 B | 156,776 B |
| Linked `.text` | 34,820 B | 37,116 B |
| Linked `.rodata` | 563 B | 872 B |
| Linked `.bss` | 3,440 B | 3,440 B |
| Static RAM used / reserved | 3,472 / 4,096 B | 3,472 / 4,096 B |
| Static RAM headroom | 624 B | 624 B |
| Factory heap remaining after reservation | 12,284 B | 12,284 B |
| Largest direct custom stack frame | 688 B | 656 B |
| Scan evaluator frame | 688 B | 128 B |
| Warm physical evaluator frame | 416 B | 176 B |
| Largest direct custom stack estimate | 2,000 B | 2,000 B |
| Largest callback-expanded estimate | 2,176 B | 2,176 B |
| Largest estimate with traced native caller frames | 2,224 B | 2,224 B |

The separate cold physical cache rebuild has a 400-byte direct frame. The deep stack is still on the profile/storage path. The stack figures come from linked function frames and audited call paths. Physical stack high-water, full native and nested IRQ usage remain unknown.

- The pinned Zig 0.17.0 target rebuild checked 61 normalized source hashes and reproduced the entire candidate byte for byte in a separate source tree with fresh compiler caches. Both ELFs match in entry point, ISA flags and every loadable section's address, size and contents. The ELF file hashes differ across checkout paths because the debug sections and symbol table encoding differ.
- Standard WASI, WASI UBSan and native Windows ASan passed the full firmware verifier. These runs include 48,042 memory alignment/overlap cases, 4,812,370 physical-cache checks over 163,969 frames and 928,786 stick vectors, 3,002,160 scan assertions, 415,284 Fn-continuity assertions, 468,896 native input checks, 180,995 keyboard release checks, and 12,504 synthetic USB checks. Both browser-to-C protocol integration suites passed.
- All 29 offline Pages regression commands passed, including factory/custom routing, checksum and image approval behavior, diagnostic cadence and simulated recovery. The linked audit passed 192 trampoline variants, 18 malformed-image rejections, six stack-audit tests and a 2,800-packet offline flash stream. [Standard results](../../../firmware/custom/ae64-xinput/v0.14.6/verification.json) · [ASan](../../../firmware/custom/ae64-xinput/v0.14.6/verification-address.json) · [UBSan](../../../firmware/custom/ae64-xinput/v0.14.6/verification-undefined.json) · [Trampolines](../../../firmware/custom/ae64-xinput/v0.14.6/input-trampoline-verification.json)

The container SHA-256 is `e863b6df190063dff631f8f302eb7398dd86df19ec16b871adb913fe4fa96897`. The payload CRC-32 is `58D3F4DD`. The archived ELF SHA-256 is `3c51ae7569e9035430255b2dca8c5844b91fb1a920cc16a72eb688c5239823b7`.

## Test image and flash layout

The 156,776-byte container fits inside the 256 KiB application bank. The offline footprint calculation uses 613 contiguous 256-byte program blocks spanning `0x80020000–0x800464FF`. It covers at least 39 of the 4 KiB sectors by address geometry, up from 38 for v0.14.5. The candidate exceeds the 149,416-byte largest previously captured installed container by 7,360 bytes. Actual updater erase behavior, bootloader acceptance, physical USB timing and independent recovery still require hardware validation. No keyboard was flashed during this work. [Bootloader and flash layout trace](../protocol/BOOTLOADER_READBACK.md)

On the local Web Driver, **Firmware → Development builds → v0.14.6-Tung-beo** loads the archived candidate and checks its exact size and SHA-256. The existing review requires explicit confirmation to start a hardware test. The public release catalog and its exact image approvals retain their prior entries. [Local Web Driver setup](../../../README.md#getting-started)

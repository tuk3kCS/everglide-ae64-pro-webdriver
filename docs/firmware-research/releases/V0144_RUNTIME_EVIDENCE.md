# v0.14.4 runtime measurement evidence

The factory analysis below uses the AE64 Pro v0.1.0.0 container with SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. Addresses are application VMAs unless labeled as payload offsets. The evidence comes from read-only RV32 disassembly and offline host models. No physical keyboard measurements were collected.

## Stack sampling and timing

Startup at `0x80021014–0x8002101C` loads `sp` with `0x00098C00`. The initializer at `0x800353D6–0x800353EC` clears the factory BSS through `0x0008D388`. Neither instruction sequence establishes the lower bound of the running task stack or the stacks involved in scheduler and interrupt context switches. The linked audit establishes known call frames. It cannot establish stack high-water across interrupt paths or validate the free space below the sampled pointer. Any minimum SP emitted by the diagnostic is scoped to the sampled task hook context. The firmware uses no RAM watermark writes. [Factory startup maps](../hardware/STARTUP_MEMORY_MAPS.md) · [Stack measurement plan](V013B_STACK_MEASUREMENT.md)

The pinned timebase at `0x80033B92` loads a 32-bit word from `0x0008D2F4`. Timer initialization at payload `0xE6D0` loads the divisor 1000 and divides the input clock by it. The GPTMR reload ISR increments the software counter. Unsigned subtraction can measure differences in observed ticks across wraparound. It has 1 ms granularity and can undercount elapsed wall time while the ISR is masked. It cannot establish worst-case interrupt-disabled time or cycle-accurate scan latency. [Factory timer trace](../gamepad/INPUT_FN_TIMING_FIX_V07.md)

## Native allocator accounting

The system heap call at `0x8003167C` supplies `0x00087964` as the start and `0x0008B964` as the factory end. The linked patch retains the start and uses `0x0008A960` as the end to leave the existing custom RAM reservation intact.

| Address | Verified behavior |
| --- | --- |
| `0x800323BC–0x800323FC` | The factory `rt_system_heap_init` routine rounds the supplied bounds to four bytes, initializes the small allocator at aligned start, and stores its returned instance pointer at `0x0008D32C`. The assertion string at `0x8003B168` names the routine. |
| `0x8003252C–0x800325AA` | The small allocator constructor clears the first 64 bytes and writes accounting capacity at instance offset `0x24`. It excludes the 64-byte control block and two 12-byte boundary headers, leaving 12,196 accounted capacity bytes with the patched end. |
| `0x8003244A–0x80032470` | The system allocation wrapper enters the heap lock when a task context exists, reads the published allocator instance, calls the allocator routine and unlocks before returning the result. |
| `0x80032666–0x800326AA` | Allocation reads current accounted bytes at instance offset `0x28` and peak at `0x2C`. It updates the current amount using aligned request and allocator overhead and writes peak only when the new amount exceeds it. |
| `0x80032840–0x80032854` | The free path subtracts the block's accounting from `0x28`. It preserves peak at `0x2C`. |

Heap diagnostics may sample these read-only fields under the existing snapshot lock after confirming the instance pointer is exactly `0x00087964`, capacity matches 12,196, and `current ≤ peak ≤ capacity`. The difference `capacity − peak` is minimum unaccounted capacity. Fragmentation may leave less contiguous allocatable space. A null allocation can also mean a zero-size request. The traced allocator has no failure counter that distinguishes these outcomes, so allocation failures remain unavailable.

## Runtime snapshot protocol

AGP1 operation `0x2f` takes an empty payload and returns a 54-byte, read-only schema 1 snapshot. Byte 0 is the schema. Byte 1 indicates which fields are available. All multibyte fields are little-endian and offsets below are relative to the reply payload.

| Mask bit | Offsets | Observed value |
| --- | --- | --- |
| 0 | 2–5 | Current and peak sampled stock ring occupancy, boot then NKRO. A queue with an unavailable sample uses `0xff`. Peak is the highest sampled modular index difference. |
| 1 | 8, 12, 16 | Three 32-bit counters for periodic refresh requests, priority refresh requests, and deferred refresh checks. |
| 2 | 6, 20 | Two 16-bit maximum observed native scan and scheduler durations. Each uses 1 ms resolution and saturates at 65,535 ms. |
| 3 | 22 | 32-bit minimum sampled task stack pointer. |
| 4 | 26, 30 | Two 32-bit native USB write API acceptance counts, boot then NKRO. |
| 5 | 34, 38 | Two 32-bit native USB write API rejection counts, boot then NKRO. |
| 6 | 42, 44 | Two 16-bit allocator counters for peak accounted bytes and minimum unaccounted capacity. |
| 7 | 46, 50 | Two 32-bit successful full-length completion event counts for the boot and NKRO endpoint and packet-size pairs. |

A successful event matches endpoint and transferred length. The native callback provides no report identity, descriptor generation or payload to associate with an earlier submission. The firmware and Web Driver expose event counts independently of accepted writes. Per-report delivery, dropped-report counts, transfer error and duration statistics, stack high-water, native allocation failures and maximum interrupt-disabled time remain unavailable. No runtime diagnostic data is written to flash. [Native USB delivery audit](V0144_NATIVE_USB.md)

## Physical update boundary

The retained second-stage bootloader readback gives an application bank at `[0x80020000, 0x80060000)` and a backup bank beginning at `0x80060000`. Its recovered host model programs 256-byte blocks and erases each inferred 4 KiB sector before the first program operation there. The model computes programmed blocks and touched sectors from the container length and keeps the banks in separate buffers. It verifies uploaded bytes and selected boot state. Switching the model's active header to an invalid value with a valid stock backup exercised the documented restore selection. It does not exercise the flash controller, the board's start-up handoff or physical recovery after interrupted writes. The latest captured installed application container is 149,416 bytes. A bootloader validation reply alone cannot measure physical erase footprint or establish an independent recovery option. [Bootloader readback](../protocol/BOOTLOADER_READBACK.md#startup-and-restore-decisions) · [Physical flash readback](../hardware/PHYSICAL_FLASH_READBACK.md#active-and-backup-images)

A native C harness fed the three exact image files to the checked-in reference model in 56-byte chunks. It verified the completed payload plus byte-for-byte image contents, zero padding up to the last programmed block, the remaining erased tail up to the modeled sector boundary, and unchanged sentinels through the rest of the active bank. The modeled startup selected each new active image. After damage to its magic, modeled startup restored the full backup bank byte-for-byte from an independent buffer containing the pinned stock image. The backup checksum stayed unchanged across these cases.

| Image | Bytes | 256-byte blocks | 4 KiB sectors | Last block zero padding | Remaining erased tail |
| --- | ---: | ---: | ---: | ---: | ---: |
| v0.14.2 | 150,104 | 587 | 37 | 168 bytes | 1,280 bytes |
| v0.14.3 | 152,240 | 595 | 38 | 80 bytes | 3,328 bytes |
| v0.14.4 diagnostic candidate | 153,952 | 602 | 38 | 160 bytes | 1,536 bytes |

The v0.14.4 test used image SHA-256 `42b826e92624d95a3b9a511296d6888bf09e9ae035cacf74de220e46ff765550`. The observed model boundary was `[0x80020000, 0x80046000)`. Candidate approval still requires actual updater and bootloader acceptance, physical erase-footprint verification, and independent physical recovery evidence.

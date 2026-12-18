# AE64 Pro v0.13 reliability candidate

The candidate builds on released v0.12 and the exact AE64 Pro factory application v0.1.0.0 for board `0x0030000A`. It is an offline-verified development build. The normal release path continues to accept stock and released v0.12. The Web Driver entry and local file approval for this original v0.13 build are retired. Hardware flashing, boot, rollback, USB operation, and timing remain unverified.

| Artifact | Details |
| --- | --- |
| [Candidate image (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/custom/ae64-xinput/v0.13/AE64-Pro-v0.13-reliability.candidate) | 146,856 bytes, 142,760-byte payload, CRC-32 `69A9C755` |
| SHA-256 | `56f288689e1b7d5c1fd5df36a61161215fbe3bca31780fe063f6b77b531e1b3f` |
| [Source and rebuild instructions](../../../firmware/custom/ae64-xinput/README.md#rebuild) | Zig `0.17.0`, RV32IMAC, ILP32 soft float |
| [Build manifest](../../../firmware/custom/ae64-xinput/v0.13/build-manifest.json) | Exact factory SHA, patch bytes, linked symbols and sections, compiler commands, source hashes and budgets |
| Verification evidence | [Regular](../../../firmware/custom/ae64-xinput/v0.13/verification.json) · [UndefinedBehaviorSanitizer](../../../firmware/custom/ae64-xinput/v0.13/verification-undefined.json) · [AddressSanitizer](../../../firmware/custom/ae64-xinput/v0.13/verification-address.json) |

## Issue status and changelog

| # | Priority and issue | Status | Root cause and change |
| --- | --- | --- | --- |
| 1 | P0 · Flash safety and recovery | HARDWARE VALIDATION REQUIRED | An application can pass CRC and still fail before USB starts. Independently reconstructed all 23 allowed changes from the factory image and linked ELF, checked firmware-bank boundaries and pinned the released v0.12 size as the build ceiling. Physical recovery independent of application startup is unproven. |
| 2 | P0 · Power-loss-safe persistence | BLOCKED | Native save erases the previous keymap and trailer records together. The new write guard admits only exact native-aligned record writes in the active slot. A/B or a journal requires independently erasable storage with proven ownership and update retention. |
| 3 | P0 · XUSB transfer watchdog | HARDWARE VALIDATION REQUIRED | A missing IN callback kept its software ownership indefinitely. Watchdog requests a bounded EP5 IN flush and prioritizes a neutral report when the controller releases DMA. OUT rejection now retries periodically. |
| 4 | P1 · Stuck keyboard releases | HARDWARE VALIDATION REQUIRED | Previous keyboard retries depended on controller suppression remaining active. A separate retry budget covers mapping and lifecycle transitions and uses stock keyboard report generation. Host reception remains unobservable from this firmware. |
| 5 | P1 · Stack, heap and RAM | PARTIALLY RESOLVED | Cold profile decoding shared a stack frame with scan evaluation, and publication re-decoded an already validated wire profile. Separating those lifetimes reduced the largest statically known custom chain. Native, indirect, and interrupt stack use still require bounds. |
| 6 | P1 · Sensor coherence and latency | PARTIALLY RESOLVED | The native scanner exits early after some events. Sparse iteration skips unbound keys, and a known early exit vetoes release-to-rearm. There is no observed per-key or frame generation for active readings. |
| 7 | P1 · IRQ and DMA ownership | HARDWARE VALIDATION REQUIRED | Native reset notification can precede hardware flush, and configuration can arrive with old completions queued in the same ISR. Buffer reclaim now waits for a scheduler-side fence. Physical coherency and interrupt timing need validation. |
| 8 | P1 · Pinned factory ABI | PARTIALLY RESOLVED | Centralized the board runtime and profile fields, retained linker bindings, verified the patch/trampoline sites, and added ABI field and DMA-alignment assertions. Some inherited behavior still relies on factory internals with incomplete context. |
| 9 | P2 · Flash write amplification | PARTIALLY RESOLVED | Identical gamepad and already-persisted Main RGB uploads now skip the native erase. Fn RGB and settled USB no-ops retain their existing behavior. A genuine changed persistent setting still shares the native erase. |
| 10 | P2 · Calibration failure handling | HARDWARE VALIDATION REQUIRED | An invalid mapped channel could neutralize the controller without identifying the cause. The controller still fails neutral and requires release before rearm. Diagnostics now identify a physical key, failure reason, and consecutive invalid sample count. |

## Boot and recovery evidence

- The factory image SHA-256 is `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. The stock scan and control flows and the patch signatures are pinned to that image. The physical low flash capture SHA-256 was rechecked as `29dc1a39f1ee6c0cacde9a3f9f0d24e36cd147730ae9821ef90199ef5ac90a86`. Startup, NOR configuration and USB MMIO match the HPMicro HPM5300 family. The package, exact part and running clock are still unconfirmed. [MCU and toolchain evidence](../hardware/HARDWARE_AND_TOOLCHAIN.md)
- V1.0.4.0 second-stage bootloader logic in `0x80000000–0x8001FFFF` checks the configuration record, then the application’s magic `0xBEAF5AA5`, board ID and declared payload CRC-32. Invalid active application data triggers validation of the backup at `0x80060000`. A valid backup is copied back into the 256 KiB active bank and rechecked. CRC-valid application startup failure can escape that fallback. Recovery entry initiated by the application depends on it functioning. [Bootloader disassembly](../protocol/BOOTLOADER_READBACK.md)
- The 4,096-byte container header starts at `0x80020000`, executable payload at `0x80021000`, and custom extension at `0x8003D000`. The candidate’s payload ends exclusively at `0x80043DA8`. The 256-byte program-block rounding ends at `0x80043E00`, with 36 covered 4 KiB sectors as a lower bound. The captured updater uses 56-byte host chunks and 4 KiB erase granularity. Its full erase footprint, rollback behavior, and maximum accepted image size still need hardware evidence. The 149,416-byte captured maximum applies only to previously tested builds. [Physical flash readback](../hardware/PHYSICAL_FLASH_READBACK.md)
- The separate audit reconstructs the application from the pinned stock file, 23 rules, and the linked ELF. It checks all unchanged factory bytes, JAL destination and link register, descriptor pointers, flash helpers, header/CRC, program padding, ELF sections and segments, and unresolved relocations. The input-trampoline audit checks stack alignment, displaced instructions, argument sources, register preservation and continuation. The 18 negative fixtures include bad stock and rollback hashes, out-of-policy jumps, writable initializers, relocation, section overlap, and a range crossing the active bank. [Patch rules](../../../firmware/custom/ae64-xinput/source/flash-safety-policy.json) · [Image auditor](../../../firmware/custom/ae64-xinput/source/verify_flash_safety.py) · [Trampoline auditor](../../../firmware/custom/ae64-xinput/source/check_input_trampolines.py)

## Storage and write behavior

| Slot layout | Size and use |
| --- | --- |
| `0x800B0000 + profile × 0x4000` | Four native profile allocations. Metadata and macros occupy the first two sectors of each slot. |
| `0x800B2000 + profile × 0x4000` | Native keymap erase pair, 8 KiB with `0x16AC` bytes of native header and data. |
| Keymap pair `+0x1700` | Legacy FNR1 or compact FNR2. The next changed Fn save can migrate FNR1. |
| Keymap pair `+0x1C00`, `+0x1D00`, `+0x1D20` | GPR2 mapping, GPU1 USB preference, MRG1 Main RGB respectively. |
| `0x800A1000` and `0x800A2000` | Native shared calibration and lighting. Shared lighting uses the stock save with the shared baseline matrix restored for that call. |

Native keymap save at `0x8002BF9A` erases before rebuilding the slot. Custom codecs write data first and validate it by readback before the checksum-bearing header. Each record is checked independently so a program failure in one does not skip the later records. The failed transaction returns a storage error and leaves the previous live Main RGB or gamepad state installed. After reboot a data or header interruption can still leave a missing record, a mix of committed records, or a damaged native keymap if power fails inside its save. Synthetic cuts cover all seven custom write positions and independent failures of each write. The native ROM erase and program calls are modeled. [Factory keymap ownership](../fn-rgb/fn-storage/FINDINGS.md) · [Host fault injection](../../../firmware/custom/ae64-xinput/source/board/test_main_rgb.c)

An A/B design would stage and verify a complete native-plus-custom image in a separately erasable allocation, then write a generation-checked commit record. A second record in the same erase pair dies with the first. Other profile sectors belong to their own settings and the updater backup belongs to firmware recovery. The 48 KiB gap and 256 KiB upper region read erased in one capture. Their factory, servicing, and upgrade ownership remains unresolved. A journal, wear leveling, and power-cut recovery are gated on that evidence.

Main and gamepad no-op detection checks the on-flash record as well as the submitted content. A missing or damaged stored record still takes the normal write path. Identical gamepad submissions advance the established live AGP1 transaction revision. Main RGB returns its existing stored revision on a no-op. Temporary analog or RGB application and flash-wear counters were deferred. Browser previews remain local. A USB retry after a failed persona transition can still rewrite the preference under the existing revision contract.

## Native ABI and synchronization

Addresses below are absolute unless labeled as payload offsets. The runtime definitions cover the fields used by the patch and are pinned with the factory SHA. [Runtime definitions](../../../firmware/custom/ae64-xinput/source/board/stock_runtime_abi.h) · [Profile definitions](../../../firmware/custom/ae64-xinput/source/board/stock_profile_abi.h) · [Code entries and heap reservation](../../../firmware/custom/ae64-xinput/source/board/memory.ld)

| Area | Native evidence and use |
| --- | --- |
| Scanner | Payload `0x5ECE–0x6CD2`. Records at `0x82BB8` use 21 × `0x48`-byte entries per row. Performance records start at `0x865CC` with ten bytes per entry. Native scan stores calibrated travel at record `+0x1A`, normal/RT press latch at `+8`, maximum at performance `+2`, calibration state at `+8`. Matrix positions are checked against the factory table at payload `0x1A734`. |
| Early exit | Payload `0x6BB6–0x6C0A` sets bit 0 in `0x8D2D0` to indicate an event-driven exit. A full traversal stores the aggregate at `0x82BA2`. The caller clears the event bit after the hook near `0x6E1C`. The guard only vetoes startup or recovery rearm. Existing digital edges continue on active frames. |
| Keyboard | Native report preparation at payload `0x53F4` tests the ready flag at `0x8D2D0`, sets the selected report via `0x8081C` and uses boot/NKRO rings at `0x8D224` and `0x8D21C`. Payload `0x54F8–0x5514` uses the valid-cache byte at `0x8D200`. Existing ledger `0x80608` and its count/dirty flags remain covered by the ownership tests. |
| Fn and vendor | Layer/momentary flags at `0x82B9D–0x82BA1`, Fn pixels at `0x8D084`, redraw time at `0x8D260`. Native vendor dispatch uses request/reply at `0x8115C/0x8111C` and EP3 ring cursors at `0x8D2B0/0x8D2B1`. Factory DeviceInfo version and UID fields are preserved with a custom tail extension. |
| USB control | The stock USB base is `0xF300C000`. `+0x1B0`, `+0x1B4`, `+0x1B8`, `+0x1BC` expose PRIME, FLUSH, active status, and W1C completion. Callback registration records use ILP32 layouts with static sizes and critical field offsets. |
| Timebase | Native `0x80033B92` reads the counter at `0x8D2F4`. The factory GPTMR reload uses its clock divided by 1000. Host tests exercise unsigned timer wraparound. |

- **USB transport.** A 100 ms missed IN completion neutralizes the controller state and starts recovery. With PRIME quiescent, the scheduler issues one EP5 IN flush and waits for activity and the EP5 completion latch to clear. The deadline is 20 ms. If a fence cannot be established, the buffer remains quarantined. A late verified completion before the flush, a confirmed flush, or a later native reset can retire it safely. OUT rejected starts retry at 8 ms. OUT remains owned until completion or a reset fence. EP5 IN recovery leaves native HID endpoints out of the flush mask.
- **ISR ordering.** Native event 1 is emitted at payload `0x1013A` before the `0xF440 → 0xED08 → 0x13D1C` global cleanup path. Endpoint completion bits can be sampled by the ISR at `0xF48C–0xF4A8` before configuration is handled at `0xF4BA`. Event 4 is a port-change indication. Events 5 and 12 logically suspend/disconnect the custom transport while leaving buffer ownership intact. The scheduler checks for retirement after the ISR, with interrupt exclusion. Native EP0 copies returned configuration descriptors into its own `0x9081C` staging buffer before transmit. Existing Windows cache separation through bcdDevice is retained.
- **Keyboard recovery.** Three fresh native report requests, at least 50 ms apart, follow relevant transitions even after the suppression mask clears. The scheduler waits for the selected native ring to be empty and for any existing native report request to take priority. Existing suppressed-mode refresh behavior remains. The completion path at payload `0xE9B8 → 0xB662` reports endpoint readiness without identifying the key image. Firmware cannot infer host receipt, especially on EP2 with multiplexed keyboard and other reports.
- **State ownership.** The native scan/task owns sensor scratch, the serialized vendor command path owns upload scratch, and the scheduler/USB callbacks share XUSB transport state. IRQ locking restores the previous MIE state and acts as a compiler memory barrier. The scan evaluator runs on a local mapping/context snapshot with interrupts enabled and discards publication if reset or a mapping change advances its generation. Flash routines remain outside the custom IRQ lock because a native helper changes interrupt state internally.
- **DMA limits.** RV32 link puts board state at `0x8A980` and the OUT allocation at `0x8B040`, 64-byte aligned with 32 bytes posted. IN has a dedicated 20-byte packet at `0x8AD22`. The native dTD builder at payload `0xEF50` accepts a byte address for its first pointer. Cache/PMA attributes and visibility under interrupt load remain physical validation gates.

### New read-only diagnostics

These optional AGP1 version 1 commands use zero-length requests and leave the existing `0x28` and `0x29` reply layouts intact. Offsets are relative to reply payload.

| Command | Reply fields |
| --- | --- |
| `0x2A` | 32 bytes. Version at 0, health at 1 (0 ready, 1 waiting PRIME, 2 flushing, 3 quarantined after flush, 4 quarantined before flush), ownership bits at 2 (IN, OUT, reset pending, retry pending). LE32 values at 4/8/12/16/20/24/28 count timeouts, flushes, recovery deadline misses, max IN callback latency ms, rejected OUT starts, current IN age ms and current OUT age ms. |
| `0x2B` | 5 bytes. Version, fault reason, physical key index (255 when unset), and LE16 consecutive invalid frames. Reasons are 0 none, 1 inactive sensor, 2 calibrating, 3 calibration missing, 4 invalid maximum, 5 travel exceeds maximum, 6 mapping window exceeds maximum, 7 other mapping rejection. The last fault remains visible after the streak clears. |

## Memory and timing comparison

These are linked sizes and synthetic work counts. The native stack starts at `0x98C00`. The reconstructed startup zero region ends at `0x8D388`. The intervening address distance does not establish an available stack budget. The full nested stack, heap high-water, and worst-case IRQ occupancy remain unknown.

| Metric | Released v0.12 | v0.13 candidate |
| --- | ---: | ---: |
| Image | 148,480 B | 146,856 B |
| Patch `.text` / `.rodata` | 29,082 / 608 B | 27,582 / 486 B |
| Writable initialized data | 0 B | 0 B |
| Patch `.bss` / alignment before it | 3,056 / 32 B | 3,120 / 32 B |
| 4 KiB reservation used / available | 3,088 / 1,008 B | 3,152 / 944 B |
| Board state | 2,048 B | 2,112 B |
| Native heap `0x87964–0x8A960` | 12,284 B | 12,284 B |
| Largest decoded linked custom stack chain | 2,768 B | 2,016 B |
| Scan path / scheduling path, decoded custom stack | 2,768 / 64 B | 1,968 / 96 B |
| Scan direct frame / cached evaluator direct frame | 656 / 416 B | 672 / 416 B |

The candidate removes firmware-unreachable sections while retaining all external hook targets. The remaining high-water estimate sums decoded immediate frame allocations along statically resolved custom edges, conservatively including tail edges. Native callees, ISR nesting, and indirect callbacks require additional bounds. The builder checks a 256-byte minimum static headroom, 1,024-byte direct-frame limit, a 2,048-byte known custom call-chain limit and the 148,480-byte image limit. These are review budgets. No stack canary writes to space whose native ownership is unresolved.

For the six-bound-key fixture, the custom selection loop visits six set bits in v0.13 versus checking 64 positions previously. A typical mapped idle pass measured 31 modeled native RAM accesses. Empty mapping passed with one modeled access. These counts exclude native scanning and do not measure MCU latency. The 1/2/4 ms configuration sets report scheduling targets. Physical USB rate, scan jitter, interrupt duration and input-to-host latency were not measured. Mixed-age active samples remain possible because the scanner has no verified per-key sequence counter.

## Verification and hardware gates

Regular Node/WASI, WASI UBSan traps, and Windows x64 ASan with the Microsoft runtime all ran the C suites. The ASan runtime was separately checked with an intentional host-only buffer overflow. Verification collected 163,958 cached-versus-reference frames, 100,000 malformed vendor mutations, 13,353 USB ownership/retry checks, 157,325 keyboard reconciliation checks, 2,938,921 scan checks, 423 real FNR1 packets through browser JS and compiled C, and 67 AGP1 codec and staging checks. Twenty-seven separate Web Driver suites passed, including stock/custom connection decoding and the simulated flasher handoff. All verification here is offline. A separate candidate build reproduced the image byte-for-byte. The archived portable reference's four standalone C suites passed. Its optional browser bridge still expects legacy AGC1 and cannot consume the current browser's AGC2 input. The current AGC2/C integration passed using the candidate sources.

1. **Establish independent recovery first.** Confirm the package and board identity on a spare unit. Verify vendor-supported entry into recovery when the application cannot enumerate, and confirm the board-matched stock image can be restored using the approved path. Back up profiles, mappings, calibration, and lighting before hardware tests.
2. **Confirm normal recovery behavior.** Verify the active/update-backup checks and readback on a lab unit. Record the erase extent, backup state, unchanged low flash and calibration, and successful rollback. Use the restricted manual test path with the exact candidate and establish independent recovery before a wider release.
3. **Validate USB lifecycle and timing.** Measure IN/XUSB captures and reports on Windows while exercising real bus resets, USB persona changes, suspend/resume, report-rate changes, missing completion, failed OUT priming, and keyboard/mouse/consumer/vendor use. Confirm no late completion can retire a newer transfer and the first recovered controller report is neutral.
4. **Validate input and persistence.** Test all WASD press orders, diagonals, opposing directions, Enter, modifiers, RT, advanced mappings, and Fn1–Fn3. Exercise blocked rearm with held controls and invalid calibration alongside all four profile slots and legacy RGB. Perform interrupted-save tests only on a recoverable lab unit with backups and confirm the documented data-loss window.
5. **Measure RAM and latency.** Establish native heap high-water and combined stack depth across USB IRQ, native setup, profile save/load, controller evaluation, and nested interrupts. Use a validated trace or probe to measure scan generation and jitter before changing publication timing or memory reservations.

# AE64 Pro v0.1.0.0-base-performance

This diagnostic build starts with the pinned factory v0.1.0.0 application for board `0030000A`. The repository contains the compiled factory image. The included source builds an append-only patch for it. The stock DeviceInfo version and USB descriptors remain factory values. The patch adds a separate DeviceInfo marker so the Web Driver can show performance telemetry while keeping factory settings and profile handling.

[Candidate (archived)](https://github.com/tuk3kCS/everglide-ae64-pro-webdriver/blob/f59a01c4ebfe68ee71e2e72fce75b02db03b5fe4/firmware/custom/base-performance/v0.1.0.0-base-performance/AE64-Pro-v0.1.0.0-base-performance.candidate) · [Build manifest](../../../firmware/custom/base-performance/v0.1.0.0-base-performance/build-manifest.json) · [Patch source](../../../firmware/custom/base-performance/source/diagnostics.c)

## Measurements

| Request | Measurement |
| --- | --- |
| AGP1 `0x36` | Cumulative native scan-loop invocations and the factory millisecond tick. The browser reads the request at most every two seconds while Diagnostics is visible and the keyboard is available. |
| AGP1 `0x2F` | Manually requested boot and NKRO queue samples and sampled peaks, writes and full-length completions, coarse native scan and report-scheduler timing, minimum sampled task stack pointer, and guarded allocator accounting. |
| AGP1 `0x37` | Manually requested boot and shared EP2 software-watchdog expiries. |

Scan invocations include partial passes. Full-matrix acquisition frequency, ADC conversion frequency, USB polling frequency, stack high-water and per-report delivery remain unavailable. Profiling intentionally adds a counter, clock probes and queue samples, making this an instrumented factory baseline. The native tick has nominal 1 ms resolution and can lag wall time during interrupt exclusion. The browser uses actual device tick differences and keeps its history locally. [Scanner and timing evidence](V0145_NATIVE_SCAN.md) · [USB and ownership evidence](V0145_NATIVE_DMA.md)

The patch contains no custom gamepad, Fn, SOCD, RGB, report-refresh, USB recovery or storage implementation. An ordinary vendor command continues through the complete factory dispatcher. The two expiry observers count events after the native code has already taken its watchdog branch, and preserve the elapsed value returned in `a0`. The EP3 reply path remains native. A completion event continues to represent endpoint and length, with no report-specific acknowledgement.

## Factory patch boundaries

The factory BSS zero-fill covers `[0x80598, 0x8D388)`. Shortening the allocator's end from `0x8B964` to `0x8B924` reserves 64 bytes inside that zeroed area. The fixed pointer table at `0x8B964` remains outside the reservation. The native raw heap span is 16,320 bytes and allocator-accounted capacity is 16,232 bytes. Diagnostic state uses 48 bytes in the reservation.

Seven checked JAL sites attach observers to the scanner, report scheduler, expiry paths, vendor-dispatch call, and USB write wrappers. Three checked pointers attach the identity and boot/NKRO completion observers. The only other change to the original payload is the lower immediate for the heap end. Reversing those 11 four-byte units reproduces the factory payload, with 31 original payload bytes differing before reversal. The factory scanner and report scheduler remain the wrapped callees. The scan-counter update is one load, increment and store. The scanner and scheduler wrappers add 16-byte direct frames. The manual snapshot sender has a 128-byte linked frame. These are machine-code observations. Device latency and stack usage remain unmeasured.

## Build and verification

```powershell
python firmware/custom/base-performance/source/build_base_performance.py --zig C:\path\to\zig.exe --stock firmware/XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin --out build/base-performance
```

Zig 0.17.0 reproduced the **120,352-byte** image and ELF byte-for-byte. The image is 1,576 bytes larger than factory, covers 30 calculated 4 KiB sectors and retains the factory container header layout. Independent RV32 disassembly verified the branch targets, callback pointers, preserved BSS initialization and image-to-ELF bytes. Standard, UBSan and ASan telemetry harnesses passed. All 29 Web Driver workflow checks passed. The localhost flasher test verifies the exact image, the returned base identity, and refusal of retired v0.13 and v0.14.4 files. Those archives remain in the repository.

SHA-256 `43ca9f2cc1b3d6bd62da0eb1e69469e75e18d4e6b64b68d34178ae6e2863a47a`. Payload CRC-32 `70F6A1B7`. Physical timing, boot, and updater acceptance remain unverified.

From a loopback address, open **Firmware → Development builds → v0.1.0.0-base-performance**. The Web Driver requires manual review and confirmation. After the keyboard reconnects, open **Diagnostics → Scan Rate** or click **Read runtime diagnostics**.

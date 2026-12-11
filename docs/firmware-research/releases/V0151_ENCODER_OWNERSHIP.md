# v0.15.1 factory RGB encoder and DMA ownership

## Pinned image and patch boundary

The audit used the 118,776-byte factory image `XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin`, SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. File offset `0x1000` maps to application address `0x80021000`. The encoder entry is `0x8002B456` (payload `0xA456`). The four bytes at the hook `0x8002B4F0` (payload `0xA4F0`, file `0xB4F0`) are `B3 16 E8 00`, which decode to `sll a3,a6,a4`.

| Address | Factory operation preserved ahead of the hook |
| --- | --- |
| `0x8002B456–0x8002B45A` | Read the high byte of `0xAARRGGBB`. Select the default brightness path for alpha zero. |
| `0x8002B50E–0x8002B520` | Use configuration byte `+7` as an index into `0x8003A524` and rejoin at `0x8002B45C`. |
| `0x8002B45C–0x8002B496` | Scale each 8-bit channel with `(channel * (brightness + 1)) >> 8`. Set all three scaled values to zero if their maximum is at most 8. |
| `0x8002B498–0x8002B4D4` | Multiply the scaled channels by configuration bytes `+0x2C` (red), `+0x2D` (green), and `+0x2E` (blue), then divide each product unsigned by 100. Zero the red quotient when the red product is at most 199 and both other products are at most 99. |
| `0x8002B4D6–0x8002B4DE` | Pack `(green_code << 16) \| (red_code << 8) \| blue_code` without separate 8-bit masks. This preserves native overlap from quotients above 255. The loop consumes bits 23 through 0 of this value in order. |
| `0x8002B4E0–0x8002B4EE` | Read the output base through configuration pointer `a2`, add `24 * pixel_index`, and initialize the loop registers. |

At `0x8002B4F0`, `a0` is the destination, `a5` is the packed color, `a4` is 23, `a6` is 1, and `a1` is `0xFFFFFFFF`. The original caller return address remains in `ra`. The stock body changes `a0` to destination + 24, `a4` to `0xFFFFFFFF`, `a3` to `a5 & 1`, and `a2` to `0xF8` if bit zero is one or `0xC0` otherwise. The remaining register values, including `ra`, `sp`, and the callee-saved registers, survive the stock loop. `0x8002B508` branches back to the patch site while `a4 != a1`. `0x8002B50C` returns through `ra`.

The candidate's non-linking jump dispatches to a leaf with no stack frame. The aligned path uses six little-endian LUT loads and six word stores, restores the native loop's final register values, and returns through the original `ra`. Its fallback reproduces the native byte loop with an extension-local back-edge. This keeps an unaligned or active-DMA path out of the replaced native instruction without changing its byte-write semantics. The verified candidate with SHA-256 `ce0da1ecf5e32da4e7d0161e8d43f8340e79acdb48019c2f0b9f56152a5dcbb7` contains `6F 40 41 21` at the hook, decoding to `jal zero,0x8003F704`. The aligned 64-byte table begins at `0x80046530`.

## Native callers and output boundaries

All three decoded direct calls to `0x8002B456` occur in the compositor at `0x8002B536`. Each native caller overwrites `a0` before it can use the return value. The candidate still reproduces it along with the other loop outputs.

| Call | Return | Configuration | Native output index |
| --- | --- | --- | --- |
| `0x8002B852` | `0x8002B856` | `gp+0x558`, Main | Accumulated row count plus position in a reversed source row (`s10 + a7`). |
| `0x8002B86A` | `0x8002B86E` | `gp+0x558`, Main | Accumulated row count plus position in a forward source row (`s10 + a4`). |
| `0x8002B8D0` | `0x8002B8D4` | `gp+0x588`, strip | Strip output offset plus increasing row position (`lw 0(sp) + s9` before increment). A mask selects the source traversal direction independently. |

The Main descriptor at `0x8003C020` describes a 15 by 6 compositing grid. The encoder emits the populated Main pixels in physical output order. The strip descriptor at `0x8003C054` describes 38 by 1. Descriptor field `+0x14` supplies each encoded RAM base and field `+0x1C` supplies the starting output index. The encoder reads the descriptor via the configuration pointer passed by the caller. Native status and `0x8002B5A4–0x8002B61A` calibration overlays contribute color upstream of the same three calls.

Static references were checked by decoding potential direct jumps and branches across the factory payload at halfword offsets, then resolving each candidate against valid instruction boundaries. The apparent references at `0x8002B5B2`, `0x8002C47E`, and `0x8002C4C6` start in the second half of a different 32-bit instruction. The interior branches from `0x8002B508` and `0x8002B520` stay inside the encoder. Scanning the payload at every byte offset found no absolute pointers into the encoder. A bounded scan for `auipc` or `lui` with a nearby `jalr` or `addi` found no matching split-address construction. The bounded audit found no independent calibration encoder, indirect entry, or outside caller of the encoder interior.

The independent Unicorn replay covered 12 factory-encoder compositor frames with profiles 0 and 3, Main, Fn1–3, and calibration with the overlay enabled and disabled. It observed 40 calls from `0x8002B852`, 28 calls from `0x8002B86A`, and 38 calls from `0x8002B8D0` in every frame. All 1,272 pixel entries followed `base + 24 * index` in contiguous output order, and the stock loop made 30,528 byte stores across the 12 frames. The fixture models the sender and delay at their call boundaries.

| Buffer | Valid index | First byte | Last aligned pixel start | Final encoded byte | Native zero terminator | Native send length |
| --- | --- | --- | --- | --- | --- | --- |
| Main | 0–67 | `0x0008C388` | `0x0008C9D0` | `0x0008C9E7` | `0x0008C9E8` | `0x661` (1,633) |
| Strip | 0–37 | `0x0008BFF4` | `0x0008C36C` | `0x0008C383` | `0x0008C384` | `0x391` (913) |

The word-store path requires a word-aligned destination and a full 24-byte span inside one encoded range. The eligible start intervals are checked separately, protecting both terminators and the three bytes of padding after each. The native sender writes the terminating bytes at `0x8002B6B4` and `0x8002B6CE`. These ordinary RAM destinations fall within HPM5301 local data memory. The native sender passes the same buffer addresses straight to HDMA. The SDK's HPM5301 local-to-system helper also returns the input address. HPMicro documents that CPU accesses to the local DLM bypass the data cache. [HPM5301 memory definitions](https://hpm-sdk.readthedocs.io/en/v1.10.0/_static/api_doc/html/HPM5300_2HPM5301_2hpm__misc_8h_source.html), [HPMicro cache and local memory guide](https://www.hpmicro.com/service-support/technical-articles/202)

## Native sender and transfer exclusion

The RGB task calls the compositor at `0x8002BA24` and sets the next compositor deadline to the current tick plus ten at `0x8002BA2E`. The compositor fills both buffers before it calls `0x80033B6A` with channel 0 at `0x8002B6B8`. It waits four ticks through `0x80033BB6` using the software tick at `0x0008D2F4`, then calls `0x80033B6A` with channel 1 at `0x8002B6D2`. Direct-reference and absolute-pointer scans found the one RGB task call to the compositor and these two submissions to the LED sender. The four-tick gap and the ten-tick deadline govern scheduling. Neither samples DMA completion before the next encode pass.

The sender indexes 16-byte records at `0x8003B54C`. The Main record uses SPI3 base `0xF007C000` and HDMA channel 0. The strip record uses SPI2 base `0xF0078000` and HDMA channel 1. Initialization at `0x8002F4CE–0x8002F5D0` assigns DMAMUX request `0x2F` (SPI3 TX) and `0x2D` (SPI2 TX), respectively. The record values 13 and 23 are IOC pin indices used at `0x8002F4D8`, separate from the DMA request identifiers. The native sender selects the channel record at `0x80033B6A`, enters `0x8002F5D2`, clears any matching terminal-count, half-transfer, error and abort status bits, and configures the SPI and HDMA transfer. This clearing happens as part of a new submission after encoding. `0x8002F678` supplies the source pointer and `0x8002F686` the transfer length. The configuration routine at `0x80034092` places the original source pointer into channel `SRCADDR` at `0x8003412A`, sets a zero next-descriptor pointer, and arms one finite byte-wide transfer at `0x800341E6`. The HDMA destination is `SPI base + 0x2C`. The audited setup uses ordinary DLM stores and the existing native MMIO stores. No explicit data-cache maintenance was identified in this bounded path. [HPM5301 peripheral bases](https://hpm-sdk.readthedocs.io/en/latest/api_doc/HPM5300_2HPM5301_2hpm__soc__ip_8h_source.html), [HPM5301 DMAMUX requests](https://hpm-sdk.readthedocs.io/en/v1.5.0/_static/api_doc/html/HPM5301_2hpm__dmamux__src_8h_source.html), [HPM5300 HDMA registers](https://hpm-sdk.readthedocs.io/en/v1.10.0/_static/api_doc/html/HPM5300_2ip_2hpm__dmav2__regs_8h_source.html)

The candidate also samples `HDMA_CHEN` at `0xF00C8034` before each eligible pixel. This read-only register reflects the individual channel enable bits. The mask covers channels 0 and 1. The factory GPIO scan configuration at `0x8002EBA4–0x8002EC56` uses channel 2, selected by the initialized RAM record at `0x00080418 + 4`. If either LED channel is enabled, the original byte write sequence runs for that pixel. The candidate leaves the submission path, transfer widths, request selection, wait, deadlines, and register acknowledgements in native code. The fallback preserves stock behavior during a prior transfer and does not attempt to repair or extend the factory sender's timing. [HPM5300 HDMA channel enable and state fields](https://hpm-sdk.readthedocs.io/en/v1.10.0/_static/api_doc/html/HPM5300_2ip_2hpm__dmav2__regs_8h_source.html)

An additional linked-candidate replay checked all eight combinations of channel-enable bits 0–2. The two LED buffers, output indices, and sender arguments matched v0.15 in all eight cases. Each frame used 636 word stores when neither LED channel was enabled and 2,544 native byte stores when either LED channel was enabled. Channel 2 alone allowed the word path. This model controls the register values directly.

Static analysis establishes pointer provenance, the channel selection, and the tested control-flow boundaries. The RAM model checks encoded bytes and submissions. Physical validation should sample channel-enable lifetime and the LED bus across back-to-back frames, including the final data beat, full-brightness animations, calibration, and transitions among Main and all Fn layers. The physical LED waveform, time spent in the fast path, frame timing, and effect on input latency remain unmeasured.

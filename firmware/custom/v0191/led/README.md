# v0.19.1 lighting and RAM

This revision keeps [v0.19 lighting](../../v019/led/README.md) on the XS117 0.1.3.0 factory base. It adds a separate runtime refresh target for each profile. The SU66 image contributes no executable bytes or hardware addresses.

## Refresh per side

Open RGB Settings, enable Per LED RGB and choose 60, 75, 90 or 120 Hz under **Refresh per side**. Use **Apply changes**. The target controls how often north and south switch on the keyboard. Animation speed and browser preview speed remain separate.

The keyboard starts at 60 Hz per side. All four rates live in RAM. When a v0.19.1 keyboard has a usable 12-byte identity, the Web Driver remembers your choices in this browser and restores saved choices on connect or profile reload. A different browser or a blocked storage policy can leave the rate at 60 Hz after a power cycle. Missing, all-zero or all-FF identity disables local persistence. The palette journal and its record format are unchanged. No rate-only command programs flash.

| Target per side | Scheduled ticks per side change at 24 MHz | Both sides per second in ideal replay |
| ---: | ---: | ---: |
| 60 Hz | 200,000 | 120 |
| 75 Hz | 160,000 | 150 |
| 90 Hz | 133,333 plus one tick every third change | 180 |
| 120 Hz | 100,000 | 240 |

Each change requires at least 88,800 ticks for blanking, settling and the 3 ms transfer guard. The 120 Hz target leaves only about 467 μs of additional time before the next change. The scheduler may slow down under load or while DMA remains active. Higher targets may reduce visible flicker but perceived brightness and flicker have not been tested physically.

The Web Driver gates this option on custom firmware `0.19.1.0` and Max capability. NSL2 op 5 reads one target and op 6 sets it. Byte 2 guards the active profile, byte 3 selects the target profile, byte 4 must be zero and bytes 5–8 contain NSL2. A write carries the rate in byte 9 and a little-endian CRC32 of bytes 1–9 in bytes 10–13. Replies carry the rate and `46 50 53 01` in bytes 9–13. A successful write is followed by a separate readback. Both operations are rejected during a pending profile switch.

## Data flow

- The startup selector calls `ns_init`. It clears both LED state objects before invoking the factory RGB initialization at file offset `+15A22`.
- A profile with enabled split RGB normally runs one bank per 200,000 machine ticks. Assuming 24 MHz this targets 60 submissions per side per second. Each switch first clears both gates, waits at least 2,400 ticks, then powers the incoming side for at least 14,400 ticks before sending. Hardware completion and timer behavior are unverified.
- Fn or a safe-mode amber pulse temporarily selects the original compositor after both channels become idle. The separate `board_fn_render_hook` at `+C948` keeps the native overlay logic and applies the enabled FNR2 palette for the active function layer. Releasing Fn resumes split lighting on north. No journal read is needed for an ordinary overlay transition.
- Main L19 and L20 use the same 12-center overlap logic as v0.17.6-beta. The factory initializer at `+B936` snapshots the matrix and clears the count. These two callbacks reuse native scratch. Max per-LED L20 has a separate staggered-grid renderer. Its key edges use two 68-bit bitsets, each rounded to three 32-bit words.
- The encoder replaces the bit loop at `+C83A`. Unlike the previous base, this encoder must unwind a saved register frame, so both the LUT path and byte fallback rejoin at `+C856`. Both Main and split rendering share the 16-entry lookup table. Static RGB is brightness-scaled and put into GRB wire order once per palette load. It expands on demand from the existing 408-byte live buffer. This removes two 1,632-byte caches at the cost of extra instructions per cached frame.

## Ownership

The split module uses 1,424 bytes of static RAM including 16 bytes for profile periods. The common extension reservation is `[0x8ac7c,0x8c47c)` and the remaining native heap spans `[0x8847c,0x8ac7c)`. The allocator test invokes the actual heap setup and two native thread creations. It checks that a further 1,624-byte allocation succeeds, 1,628 bytes fail and the protected range remains unchanged. This does not measure runtime minimum free heap or stack headroom.

NSL2 commands share the board dispatcher and reply buffer. [The existing NSL3 journal](../../v018/storage.h) owns two 4 KiB pages at `0x800d0000–0x800d1fff` on the assumed flash map. A native profile save erases its own keymap area and republishes Fn, Main and other Endgame trailers. Split RGB is stored separately and survives those erases and normal profile resets. Legacy LED storage is read-only and never enables output automatically. Foreign bytes block writes. The archive shows blank pages but actual ownership and erase boundaries still require physical confirmation.

## Verification

Run `python -B verify_led.py` here after building v0.19.1. It requires Python with Unicorn and pyelftools, Node, and the v0.18 replay fixture in this repository. [The result](verification.json) is tied to the candidate SHA-256. The runner checks the linked ELF sections, branches, native/optimized encoder parity, two overlapping Main waves and saturation, Fn1–3, amber precedence, simulated bank timing at all four targets across timer wrap, full dispatch through the native input and output queues to the endpoint submission boundary, profile trailers and nine flash-service boundaries during page rotation. Browser preview parity reuses the v0.18 Node harness with the v0.19.1 command handler and both native 16-slot queues. SPI, flash services, interface registration and USB transfers are modeled. No keyboard was flashed or measured.

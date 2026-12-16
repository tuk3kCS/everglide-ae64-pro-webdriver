# v0.19 lighting and RAM

This is the local XS117 AE64 Pro 0.1.3.0 port of this repository's v0.17.6-beta Main effects, Fn and native encoder, alongside v0.18 split lighting. The v0.18 image on the working tree when this work began had SHA-256 `13c9716519ddfbd7d7a614c4a00e6ddd3f42bce888256015738ca3db911a6f11`. The SU66 image contributes no executable bytes or hardware addresses.

## Data flow

- The startup selector calls `ns_init`. It clears both LED state objects before invoking the factory RGB initialization at file offset `+15A22`.
- A profile with enabled split RGB normally runs one bank per 200,000 machine ticks. Assuming 24 MHz this targets 60 submissions per side per second. Each switch first clears both gates, waits at least 2,400 ticks, then powers the incoming side for at least 14,400 ticks before sending. Hardware completion and timer behavior are unverified.
- Fn or a safe-mode amber pulse temporarily selects the original compositor after both channels become idle. The separate `board_fn_render_hook` at `+C948` keeps the native overlay logic and applies the enabled FNR2 palette for the active function layer. Releasing Fn resumes split lighting on north. No journal read is needed for an ordinary overlay transition.
- Main L19 and L20 use the same 12-center overlap logic as v0.17.6-beta. The factory initializer at `+B936` snapshots the matrix and clears the count. These two callbacks reuse native scratch. Max per-LED L20 has a separate staggered-grid renderer. Its key edges use two 68-bit bitsets, each rounded to three 32-bit words.
- The encoder replaces the bit loop at `+C83A`. Unlike the previous base, this encoder must unwind a saved register frame, so both the LUT path and byte fallback rejoin at `+C856`. Both Main and split rendering share the 16-entry lookup table. Static RGB is brightness-scaled and put into GRB wire order once per palette load. It expands on demand from the existing 408-byte live buffer. This removes two 1,632-byte caches at the cost of extra instructions per cached frame.

## Ownership

The split module uses 1,408 bytes of static RAM. The common extension reservation is `[0x8af00,0x8c47c)` and the remaining native heap spans `[0x8847c,0x8af00)`. The allocator test invokes the actual heap setup and two native thread creations. It checks that a further 2,268-byte allocation succeeds, 2,272 bytes fails and the protected range remains unchanged. This does not measure runtime minimum free heap or stack headroom.

NSL2 commands share the board dispatcher and reply buffer. [The existing NSL3 journal](../../v018/storage.h) owns two 4 KiB pages at `0x800d0000–0x800d1fff` on the assumed flash map. A native profile save erases its own keymap area and republishes Fn, Main and other Endgame trailers. Split RGB is stored separately and survives those erases and normal profile resets. Legacy LED storage is read-only and never enables output automatically. Foreign bytes block writes. The archive shows blank pages but actual ownership and erase boundaries still require physical confirmation.

## Verification

Run `python -B verify_led.py` here after building v0.19. It requires Python with Unicorn and pyelftools, Node, and the v0.18 replay fixture in this repository. [The result](verification.json) is tied to the candidate SHA-256. The runner checks the linked ELF sections, branches, native/optimized encoder parity, two overlapping Main waves and saturation, Fn1–3, amber precedence, simulated bank timing, full dispatch through the native input and output queues to the endpoint submission boundary, profile trailers and nine flash-service boundaries during page rotation. Browser preview parity reuses the v0.18 Node harness with the v0.19 command handler and both native 16-slot queues. SPI, flash services, interface registration and USB transfers are modeled. No keyboard was flashed or measured.

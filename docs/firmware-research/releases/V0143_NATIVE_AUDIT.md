# v0.14.3 native SOCD and Fn audit

This instruction trace uses the pinned factory v0.1.0.0 image for board `0030000A`, SHA-256 `3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d`. Addresses are virtual instruction addresses. Subtract `0x80021000` for payload offsets. The observations come from offline RV32IMAC disassembly.

## SOCD dispatch and ownership

The key processor's type 6 branch calls the native SOCD handler at `0x80025EBA` from `0x80026B16`. The handler rereads the configured partner row and column, self and partner actions, and strategy byte from the current settings record. It sets bit 7 in the selected key's 16-bit record flags and the scan-event bit in `0x8D2D0`. Its decisions use event byte `record+9`. The physical logical latch used by the custom Last Override logic is separately held at `record+8` bit 0. The strategy values are per member. A Priority sends `[1,2]` for A/B, B Priority sends `[2,1]`, Neutral sends `[3,3]`, and Last Override sends `[0,0]`. [Wire representation](../../AE64_PROTOCOL.md#advanced-keys-and-macros)

| Native member strategy | Event 1 | Event 2 | Event 11 |
| --- | --- | --- | --- |
| 0 | Press self and release partner | Press self if partner event is 11 | Release self and clear record bit 7 |
| 1 | Press self and release partner | Keep current output | Release self and clear record bit 7 |
| 2 | Press self if partner event is 0 | Press self if partner event is 11 | Release self and clear record bit 7 |
| 3 | Press self if partner event is 0 | Release self if partner event is 1, press self if partner event is 11 | Release self and clear record bit 7 |

The native self-press calls are at `0x80025F0A` and `0x80025FA4`. The shared release call at `0x80025F1E` is a 4-byte `jal ra,0x8002587A` encoded `eff0df95`. In modes 0 and 1 on event 1, registers `a0` and `a1` hold the partner action and `(row+1)*(column+1)` owner. Mode 3 on event 2 with partner event 1 branches directly from `0x80025FDE` to that same call, preserving the self action and self owner in `a0` and `a1`. The ordinary self-release call is at `0x80025F66`. Each stock routine receives the selected direction's packed action. An owner remap based solely on the outer call's physical source misattributes mode 0 and 1 partner releases. Comparing native owner tokens cannot distinguish sources when two row/column products collide.

Rappy Snappy is advanced type 7, dispatched separately at `0x80026B22` to `0x80025FEA`. It also has cross-member calls. `0x8002606C` releases the partner, `0x800260CA` presses the partner, `0x80026074` presses self, and `0x800260DC` and `0x800260EE` release self. It compares travel and has distinct state at record offset `0x3C`. The SOCD strategy audit does not establish continuity or normalized ownership for Rappy Snappy.

## Live advanced settings

The factory command table at `0x8003A5BC` resolves family `06` subcommand `02` to `0x8002D790`. Accepted writes, including type zero to clear, update the active RAM table at `0x84F28 + row*0x3C6 + column*0x2E`. The instruction at `0x8002D8A2` (`a388b700`) stores the accepted type from `a1` at `0x11(a5)`. Register `a5` holds the selected record base. At `0x8002D8AC` (`ef70efbc`), the native copy helper takes destination `a0=record+0x1E`, source `a1=vendor_request+5`, and length `a2=16`. This path changes action, partner, delay, and strategy bytes live. It schedules persistence with `0x8D2D4 |= 0x04` without resetting the ledger. The main task calls the input routine and then the vendor dispatcher, so the next input pass can observe the updated RAM.

The deferred task at `0x8002C5D2–0x8002C600` schedules the write for stock tick plus `0x1F4`, then invokes the active keymap save routine at `0x8002BF9A`. That routine erases and rewrites the profile allocation. The `02 02` handler at `0x8002CAE6` only forms a status reply and checks that request bytes 2 and 3 are zero in this image. The Web Driver's group-5 packet therefore gives no evidence of a native held-state reset or successful physical persistence.

The keymap load routine at `0x8002BE5E` copies the saved 5,796-byte table into `0x84F28`, or zeros and initializes it if signatures fail. Profile selection `02 03` subcommand 2 changes the selected slot and requests deferred reload. In that reload, the native global held-ledger reset at `0x8002C638` runs only if the Fn-active flag is set. The reload also has a no-reset branch into the load routines at `0x8002BC9C`, `0x8002BD4C` and `0x8002BE5E`. A firmware guard for ownership must account for direct record replacement and table reload independently of the native reset branch.

Layout handlers `03 02` and `03 04` at `0x8002CF64` and `0x8002D07A` write layer-map halfwords at offsets `0x00–0x0F`. Performance write `04 02` at `0x8002DB0A` changes tuning field `+0x10`, thresholds `+0x12–0x1D` and the related performance records. These identified writes leave the advanced type and SOCD fields alone.

## Fn release effects and native all-release

The factory Fn release at `0x80026AA2–0x80026AAF` calls three routines. v0.14.2 had already replaced that sequence with selective cleanup to preserve ordinary held keys. This audit distinguishes native keyboard working state from USB report queues.

| Factory routine | Side effects | Selective cleanup boundary |
| --- | --- | --- |
| `0x80025938` | Clears the current 256-byte usage/owner ledger at `0x80608`, previous comparison ledger at `0x80708`, 14-byte scratch areas at `0x805E8` and `0x805F8`, and counts at `0x8D1F8` and `0x8D1FC`. | Keep the tracked owners in the working ledger and its previous comparison state. Native composer `0x80025B7E–0x80025BC0` publishes the working ledger into the comparison ledger. Genuine reset can still run the original full clear. |
| `0x80025584` with argument 1 | Invalidates NKRO cache `0x8D200`, clears boot and NKRO working buffers, requests report types 0–4, and clears non-keyboard payloads at `0x80837–0x80838`, `0x8083A–0x8083B`, and `0x8083D–0x80840`. | Preserve keyboard report scratch, cache, queued packet ownership and flag bits 0/1. Clear the same non-keyboard fields and request bits 2/3/4 for release. |
| `0x80026104` | Clears the word at key record offset `0x34` and flag bit 1 in all 126 records. The vendor long-hold handler `0x80024FCC` uses `+0x34` as a tick deadline and bit 1 to keep pending processing active. | Retain the record state for the tracked ordinary and SOCD keys. Leave the stock cancellation of other per-record state in place. |

The three factory calls emit no explicit macro-player cancellation. The full ledger clear drops the keyboard entries that a macro has already emitted. The macro timeline and descriptors are outside these ranges. Native macro-edit paths at `0x8002DE54` and `0x8002DF3C` separately invoke the full reset helper at `0x800261E4` after updating macro execution fields. Future continuity work must account for ordinary and advanced keys, macros, mouse button/relative channels, and media/system singleton report fields as separate state lifetimes. Ordinary standalone modifiers and packed modified keyboard actions already follow the tracked keyboard ledger. These findings establish no hardware HID timing or coverage of every advanced-action combination.

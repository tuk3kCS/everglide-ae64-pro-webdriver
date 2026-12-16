# v0.19.1 input integration

This port targets the XS117 AE64 Pro v0.1.3.0 application. Offsets below include the container header and are relative to 0x80020000. The 0.1.0.0 Endgame sources stay intact. The builder applies [input.py](input.py) to its generated board port.

## What changed

The [v0.18 group validation and travel optimizations](../../v018/input.md) remain. The native scanner continues to own physical down, RT arming and filtering. Native SOCDV2 still controls tie order, priority and history. This layer supplies the Endgame ledger identity, suppression and release behavior.

* +7108 already uses a running cursor in the first pass. The ordinary pass at +71C6 and +71E8 now uses s11 instead of repeating the row and column arithmetic. It preserves the column increment, event mask, second read at +71F2 and event clear, including any intervening latch change. The next record advances 72 bytes at +73F0 and the next row advances 1,512 bytes at +7426.
* +7206 determines the exact physical owner from s11 before ordinary dispatch, +729A from s10 for timed actions. +734C resolves an ordinary press against its original binding. +744C records the accepted press. +753A releases its saved action, then resumes the 013 release-state update at +7566. Fn release +7628 preserves tracked keys and active triple winners during cleanup.
* +58F4 and +5A5A normalize ledger ownership on both edges. The 013 ledger begins at 0x810E8. Count and dirty flag are at 0x8DD10 and 0x8DD09. Physical rows 1:2 and 2:1 have the same factory token. Keeping independent physical owners prevents either release from erasing the other.
* +7956 dispatches two-key SOCD. +66FC resolves a partner-directed release. +F834 and +F8CE watch both the 13-byte triple and 16-byte advanced-setting copy paths to end affected delegated lifetimes. +6374 clears software and native ownership together.
* +6F8E applies controller-only, rearm and profile-cycle exclusions before a triple selects a winner. +70B6 and +5B52 use the individual member identity for press and release. Release uses the validated cached group, protecting against a subsequent live edit. +6EB4 supplies the correct owner for layer reconciliation.
* +6E0A defers transitions out of an active group while its eligible history remains held. Conversely a held ordinary Fn-layer action prevents that same position being reinterpreted as a new group press on return to Main. Group activation resumes after release. This fixed a reproduced case where an Fn binding and a Main triple binding both remained in the ledger, leaving the Fn action held on key-up. Tracking the winner mask uses eight static bytes.
* The factory scanner dispatches a triple every scan. +6F30 keeps the event flag set even when every sensor has been processed. A rearm check inherited from 0.1.0.0 treated this as a partial scan, leaving the controller permanently neutral in replay. The port compares the traversal counter before and after scanning. +8B08 records a complete traversal. The +8AC6 early exit skips it. Both a successful rearm with an active triple and continued rearm protection during consecutive partial scans are covered.

## Verification

After the parent build, run `python -B verify_input.py` with Unicorn 2.1.4 and pyelftools 0.33. The verifier checks both candidate and ELF hashes, all input hook targets and original instruction bytes, then extracts the linked board state offsets from DWARF. It writes [input-verification.json](input-verification.json).

The replay compares 126 complete 72-byte runtime records on each of 828 directed RT frames and 1,024 additional randomized frames across 64 active sensors. It exercises 864 mirrored group transitions, 57 Fn sequences, 28 edit/reset scenarios and 14 ledger collision checks. The synthetic XInput test executes the actual +8CBC to +8CD8 scheduler slice across 172 frames. A mapped negative X key produces -32768 internally while its ordinary key usage is suppressed. Switching to mixed mode requires release before keyboard reactivation. Switching back to controller-only hands the keyboard direction to the still-held eligible partner.

These checks initialize controlled RAM and clock values, use synthetic sensor readings and capture settings traffic before USB enqueue. They do not test electrical noise, physical bus transfer, interrupt preemption, actual firmware installation or recovery. The XInput result is the internal gamepad report before USB delivery.

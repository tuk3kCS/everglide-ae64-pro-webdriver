# AE64 Pro profile backup and restore review

The review covered the Web Driver, firmware, USB protocol, documentation, tests and release packaging. Three reviewers divided these areas. The checks combined static inspection, simulated WebHID sessions, packaged browser tests and targeted execution of linked firmware in Unicorn. They did not exercise a physical keyboard or manually inspect every line in the repository.

## Findings

| Priority | Finding | Result |
| --- | --- | --- |
| High | Switching profiles during a Per LED RGB save can leave the shared journal read-only. | Reproduced in linked v0.19.1 under a forced interleaving. Firmware issue remains open. The driver can export a recoverable record. |
| High | A delayed reply could pass a newer profile check or return another key’s performance data. | Fixed for reads with confirmed echoed fields in [protocol.js](../protocol.js). A repeated identical request still has no sequence number. |
| High | Controller bindings could be checked against the old switch range during a migration. | Preflight now uses recognized replacement switch ranges. The upload checks the device again. Conflicting switch assignments are skipped. |
| Medium | The single-profile JSON omitted split lighting, and a partial Auto Apply could leave split colors behind. | Both export choices include the supported split settings. A pending split lighting import requires manual Apply. |
| Medium | Live animation bytes could trigger unnecessary writes to shared lighting. | Both browser editions issued zero color packets for changes to unassigned cells, down from 48 across four profiles. A separate test with real override changes issued nine Main and three strip packets in the simulation. |
| Medium | Unsupported actions could enter a factory import through advanced keys or macro outputs. | Factory imports discard custom sections and exclude incompatible action tables, preserving the existing table on the target. |

## Open firmware issue

The [shared LED writer](../firmware/custom/v018/storage.h) programs a record body and verifies it before programming a four-byte commit marker. If the profile changes between these operations, the writer can return early. The next scan sees a partially committed record and refuses further writes. v0.18, v0.19 and v0.19.1 use this shared design.

The reviewer ran the v0.19.1 image with SHA-256 `9161ed8bb70e162a0f3c3fad7bb84f3bf26c03a80e7772eb7d865411b30fb41d`. After one successful save, the replay asserted the switching flag immediately after the second 428-byte body write. The command returned a profile-change error. On simulated restart, all four slots reported read-only status. Only the previously saved slot advertised a readable palette. This is evidence of a possible ordering failure. Its frequency on a keyboard is unknown.

**Avoid switching profiles or unplugging during a save.** On v0.19.1, backup can recover the last readable palette with its enabled flag off when the firmware advertises that capability. Otherwise the backup reports the omitted palette. The driver does not erase or repair the journal. Normal editing and saves retain their write guards.

For a future firmware revision, test the profile-switch boundary between body and commit marker, including interruption during page rotation. Ensure that saving one slot cannot disable writes for the other slots. Keep recovery from unrecognized formats read-only.

## Verification

- All 33 offline Node test suites listed in the Pages workflow passed, plus the smoke test and validation of 82 switch profiles.
- Four Edge suites ran with simulated HID devices. The profile test covered both driver editions, active and full exports, cancellation, factory filtering, preflight failure, partial failure reporting and return to the original slot.
- The Pages package was built locally. Both HTML entry points included the converter. All 14 firmware images matched their recorded hashes.
- The linked v0.19.1 audit verified 69 source hashes, 107 patches and 90 ABI targets. The candidate is 196,076 bytes, with a calculated 48-sector footprint and 5,296 of 6,144 reserved static RAM bytes. The synthetic input replay included 828 scanner frames, 1,024 dense frames and 864 additional three-key press and release permutations. These figures do not establish physical USB delivery or flash durability.

## Repeating the checks

Run these commands from the repository root. Browser tests need Playwright and Microsoft Edge. All use simulated devices.

~~~powershell
node smoke-test.cjs
node tests/profiles/profile-bundle-tests.cjs
node tests/profiles/profile-reply-tests.cjs
node tests/lighting/ns-led-tests.cjs
node tests/profiles/migration-browser-tests.cjs
node tests/lighting/ns-led-browser-tests.cjs
node tests/firmware/recovery-browser-tests.cjs
node tests/firmware/v018-browser-tests.cjs
~~~

See [My Profiles](../README.md#my-profiles) for backup scope and [the restore workflow](../README.md#back-up-and-convert-profiles-before-a-firmware-update) for device-wide settings and calibration.

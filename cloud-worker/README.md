# AE64 Cloud Configs

The standalone Worker uses the MongoDB Node driver over TLS. The production web driver selects its URL in `v2/config.js`. Only the canonical origin opens a production workspace. The Worker checks the origin, limits requests per IP, and disables caching and invocation logs. Do not log request URLs, serials, macros or database credentials.

## Storage and access

A normal DeviceInfo response supplies 12 bytes from offsets 17 through 28. The API uses 24 lowercase hex digits, excluding all-zero and all-FF placeholders. The displayed serial stays unchanged. There is no proof of possession. Anyone with the serial can view or modify all eight slots. CORS and rate limits cannot prevent a caller outside the browser from supplying an allowed origin.

Atlas database `ae64` uses the default unique primary keys. The first open upserts `keyboards` by serial with a creation timestamp. Every successful registration or reopen adds the two-letter country from Cloudflare’s [request metadata](https://developers.cloudflare.com/workers/runtime-apis/request/#incomingrequestcfproperties) to the keyboard’s `countries` array with an atomic `$addToSet`. Unavailable or unknown values add nothing. Existing records acquire the field on their next open. The database stores no IP address or per-country timestamps, and the API never returns the list. The countries describe requests for a serial. VPNs, proxies and other people using the serial can affect the list.

The first save inserts a `cloud_profiles` document keyed by serial and slot. Empty slots have no document. Deleting the last slot leaves the keyboard record. Monitor free-tier space, CPU, latency and connections before raising limits.

Use a dedicated Atlas project and a generated database user scoped to readWrite on `ae64` and only the intended cluster. The current project allows IPv4 access from any network for changing Worker egress IPs. Keep unrelated data out of that project. Use a restricted egress arrangement if network isolation is required.

## v0.20 and v0.20.1 backup compatibility

The Worker uses the same profile parser as the Web Driver. It accepts backups from both variants of v0.20 and v0.20.1, including up to 21 reciprocal three-key groups and optional per-profile lighting flags (0–3). A two-key destination cannot restore three-key groups. Earlier formats retain their validation rules. No database migration or change to serial keys, slot numbering, permissions or CORS is required.

Run `node ../tests/profiles/v020-cloud-tests.cjs` alongside `npm test` before deploying a parser update. Publish the Worker to the existing service with its existing secrets and origin settings before publishing the driver.

## API

Under `/v1/keyboards/{serial}`, all responses are no-store. Slot numbers run from 1 through 8.

| Operation | Result |
| --- | --- |
| POST /open?event=connected | Register a normal keyboard connection and return occupied cards |
| POST /open | Open or retry the workspace without recording a new connection |
| GET /cloud-slots | List cards without the settings |
| GET /cloud-slots/{slot} | Read bundle and revision |
| PUT /cloud-slots/{slot} | Send the JSON bundle with `If-None-Match: *` for creation or a quoted `If-Match` revision for replacement |
| DELETE /cloud-slots/{slot} | Supply the quoted `If-Match` revision |

A stale revision returns 409. Refresh and review the current card. Every insert or replacement receives a new random UUID. The driver never retries a write automatically.

The Worker validates the version 2 driver export with the same parser used in the browser. `prepare.js` builds the ignored parser module from repository sources. The bundle adds `sourceLabel`, 64 device-wide `switches`, and a separate `reference` for preferences. Shared Main RGB and strip colors are separate from per-profile data. Absent optional blocks indicate unsupported features. Empty arrays represent cleared banks. Failed reads stop an upload. Calibration, recovery commands and USB changes are outside restore.

The 4 MiB cap covers the bundled Typing export expanded to 64 advanced records, all lighting blocks, gamepad and 16 macros. The test fixture measured 83,672 bytes with 64 actions each and 2,953,432 with 3,840 each. The latter is a synthetic protocol ceiling. Physical firmware can impose a smaller total bank.

MongoDB sets `ae64.keyboards.lastConnectedAt` to the UTC server date on each accepted connection event. Existing records gain the field on the next connection. Cloud retries and profile operations leave it alone. This records the last online connection reported by the driver, including automatic reconnects. It cannot prove possession, detect offline connections, or tell whether the keyboard remains connected. The API does not expose this field.

## Test and deploy

Use Node 24 or newer in this directory.

```sh
npm ci
npx playwright install chromium --only-shell
npm test
node ../tests/profiles/cloud-capture-tests.cjs
npx wrangler deploy --dry-run
```

The tests run a temporary local MongoDB daemon and two isolated browser processes with synthetic keyboards. No physical device or production database is required. To test the UI manually, serve the repository on localhost port 4176 and run Wrangler on 8787 with a local development database. Set `MONGODB_URI` and `ORIGINS=http://localhost:4176,http://127.0.0.1:4176` in an ignored `.dev.vars` file. Use a separate database for development.

For the production Worker use `npx wrangler login`, `npx wrangler secret put MONGODB_URI` and `npm run deploy`. Supply the URI only at the secret prompt. Deploy parser changes to the Worker before publishing the matching frontend. The GitHub Pages workflow packages only the driver, without the Worker directory. Confirm the two generated deployments independently.

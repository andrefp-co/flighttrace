# FlightTrace cloud projects

The studio works locally without an account. On the configured HTTPS host, **Sign in** offers passkeys and optionally GitHub. A cloud account can store project revisions, merge Academy progress and check [PCB quote replies](QUOTES.md). A local device profile never authorizes a server request.

## Accounts and working copies

- **Create a passkey account** creates a new account each time. To return, choose **Sign in with a passkey** and use the same passkey, including a copy synced by your passkey provider. Use a device that supports discoverable credentials and user verification. FlightTrace receives a public key and a server-generated account identifier. Your private key stays with your authenticator.
- A passkey account currently has one credential. There is no email reset, second credential or account linking. Losing access to the passkey can permanently prevent access to your cloud projects. Keep an independent project export.
- GitHub and passkey accounts have separate storage and quotas. Each new account starts on Free. The server uses the numeric GitHub ID or a server-generated `pk_` identifier as the owner. Never identify users by display name.
- Signed-in working copies are scoped to the tab and verified session. Upload or export work and sync progress before signing out. Sign-out clears private working data in active tabs. Local projects, exports and explicitly saved encrypted copies remain. Keep their passphrases separately.
- The server checks the project envelope and byte count. Validate detailed geometry and run fields before use. Saved JSON can contain locations, telemetry, code and engineering IP. Authorized database operators can read it. Do not upload restricted information without appropriate controls and approval.

## Hosted quotas

| Plan | Projects | Total revisions | Snapshot bytes | Metadata |
| --- | ---: | ---: | ---: | ---: |
| Community (Free) | 3 | 300 | 32 MiB | 96 KiB |
| Pro | 30 | 3,000 | 320 MiB | 960 KiB |
| Business | 150 | 15,000 | 1,600 MiB | 4,800 KiB |

Each revision can contain up to 1,600,000 bytes of serialized SWORT-1 JSON and 20,000 recorded rows. Each revision also consumes the UTF-8 byte lengths of its name, ID and timestamp plus 32 bytes of metadata allowance. Actual D1 usage includes indexes and database overhead. Keep larger files locally.

Saving to an existing project remains possible at the project-count limit when other allowances permit. The Worker checks the current revision and all quotas in one conditional write. Triggers maintain account usage and project heads. History is append-only. Deleting a cloud project removes its entire history. Existing projects above a new limit remain readable.

Plans cover one account each. Business adds capacity only. There is no automatic billing, entitlement, seat management or shared project access. Only an authorized operator should change `accounts.plan` to `free`, `pro` or `team` after verifying the account ID and entitlement independently. Never provision upgrades from browser-supplied prices or redirects.

## Deployment checklist

Use **one** deployment target for `swort.org`. The apex opens the hub and both `/flighttrace` and `/flighttrace/` redirect there. Studio links use `/index.html`. GitHub Pages remains a separate static copy. A configuration file alone does not enable DNS, storage or authentication.

1. Start with a clean checkout, Node 22.13+ or 24 and an up-to-date lockfile. Run `npm ci --ignore-scripts` and `npm test`. Keep local secrets, customer data and private logs outside the checkout. Never upload the source directory.
2. Confirm the intended Cloudflare account, zone and existing apex records before attaching a domain. Preserve unrelated records, including mail. Keep previews and staging separate from production bindings, secrets and backups. The Pages adapter and browser identity code trust only the production host for hosted use. A separate staging hostname needs a reviewed matching client and server origin, a distinct D1 database and its own passkeys and OAuth app. Do not wildcard the origin or RP ID.
3. Bind a dedicated D1 database as `DB`. Apply all five [migrations](../cloud/migrations) in order, once per database. For upgrades, verify backups and rehearse on an isolated copy first. Migration 0004 backfills project usage, **removes old unverified quote email addresses** and retains compatible briefs. Migration 0005 creates passkey tables and a server-only random throttle seed. Verify migration tracking before switching between a manual dashboard install and Wrangler. Avoid running 0004 twice.
4. Configure any optional GitHub credentials below. Passkeys need the migrated database and matching HTTPS host, with no OAuth or email provider secret. To disable passkeys set `PASSKEYS_ENABLED` to the literal string `false`. Disabling a provider can lock its users out. With neither provider enabled the cloud API is disabled.
5. Configure WAF rules and monitoring, test restoration and check [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) against planned storage and request rates. Establish a schedule for removing expired data, including from backup copies in accordance with your policy.

### Hosted build and caching

The Pages build turns each main document into a single deferred script and stylesheet. CAD, electronics, package libraries, multilayer layout, World and FEA / flow studies load when opened, or when a saved revision needs their data. Core flight and bus calculations still run at startup. The unbundled development and desktop versions use the same source files.

Before changing deployed assets, increment the release in `tools/browser-groups.json`, update the matching URL stamps and service worker fallback version, and run the tests. Never reuse a deployed release path for changed bytes. The Pages adapter keeps HTML, the offline installer and account responses out of long-lived caches. The hosted CSP permits the versioned Cloudflare performance beacon path and the automatic same-origin collection endpoint. Desktop builds do not add the beacon.

### Cloudflare Pages direct upload

1. Run `node tools/stage-pages.cjs` after the clean install. Zip the **contents** of `node_modules/.cache/flighttrace-assets`, including `_worker.js`, `_routes.json`, `_headers` and server notices at the top level. The build replaces that directory and bundles the WebAuthn verifier into the server worker.
2. Upload the ZIP to `swort-flighttrace`. Verify the hub, `/index.html`, `/flighttrace`, `/learn`, `/validate` and `/api/session`. A pages.dev URL must report `configured:false`. Keep preview deployments unbound.
3. Attach the reviewed custom domain and production bindings. Redeploy after changing any binding or secret. Each subsequent release needs a fresh ZIP from a tested commit. Direct uploads do not follow GitHub pushes.
4. Pages runs cleanup on API traffic. For idle periods, use a separate scheduled maintenance Worker with access to the same production D1 database or schedule operator maintenance. Follow the [quote retention procedure](QUOTES.md).

### Cloudflare Workers alternative

1. Use `npx wrangler@4 login` and `npx wrangler@4 whoami` to verify the authorized operator. For a new installation create a dedicated database with `npx wrangler@4 d1 create flighttrace-projects`. Add its UUID as `database_id` to the existing DB binding in `wrangler.jsonc`. Keep `PUBLIC_ORIGIN` exactly `https://swort.org` without a trailing slash. Check that the five rate-limit namespace IDs are dedicated to this service.
2. Rehearse migrations with `npx wrangler@4 d1 migrations apply DB --local`. When authorized, apply pending migrations to the verified production database with `npx wrangler@4 d1 migrations apply DB --remote`.
3. Run `npx wrangler@4 deploy --dry-run`. The build runs `node tools/stage-worker.cjs`. Review the bundle and staged public assets. Use `npx wrangler@4 deploy` when ready to activate the custom domain. Verify the 15-minute cleanup trigger and all rate-limit bindings.

### Optional GitHub login

[Register a dedicated GitHub OAuth app](https://github.com/settings/applications/new) with homepage `https://swort.org` and callback `https://swort.org/api/callback`. Set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` as private production bindings through Cloudflare's secret controls. Keep credentials separate from repository automation. Never put the client secret in source, frontend assets or build logs. Rotate compromised credentials immediately.

The [GitHub authorization flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps) requests no additional scopes and uses state, S256 PKCE and a ten-minute Secure, HttpOnly, SameSite=Lax host cookie. The Worker exchanges the code, verifies the profile server-side, retains ID and login, and discards the GitHub token.

## Authentication and API

The Worker requires the configured HTTPS origin. On other hosts `GET /api/session` reports the service as disabled. Other cloud routes return 503. Static clients should fall back to local mode. Authenticated access is scoped by a Secure, HttpOnly, SameSite=Lax host cookie. The Worker stores session token hashes for seven days. Signing in replaces the current session. Logout revokes it.

For passkeys use the [browser helper](../passkeys.js). Registration and authentication begin with an empty JSON object. The finish request carries a single `credential` field. Both steps require a same-origin POST, JSON and `X-FlightTrace-Auth: passkey-v1`. Each challenge is tied to an HttpOnly cookie, expires after 180 seconds and is consumed once, even on a failed verification. The server checks the RP hostname, HTTPS origin, challenge and user verification. Begin a new ceremony after cancellation or expiration.

For authenticated POST and DELETE operations send the current `/api/session` value of `csrf` as `X-CSRF-Token`, with same-origin cookies, Origin and JSON. Send that token on private reads as well to detect an account switch. A mismatched token on these reads returns 403. Responses use `Cache-Control: private, no-store`.

| Request | Result |
| --- | --- |
| GET /api/session | `{configured,passkeys,github,user,csrf,limits}`. User is null or `{id,login,provider,plan}`. |
| POST /api/passkey/register/begin or /finish | Generate creation options or verify registration and start a new account session. |
| POST /api/passkey/login/begin or /finish | Generate request options or verify an assertion and start a returning session. |
| GET /api/login | Start GitHub authorization when enabled. |
| POST /api/logout | Revoke this session and clear the cookie. |
| GET /api/projects | `{projects:[{id,name,revision,updated}]}` |
| GET /api/projects/:id/revisions | `{revisions:[{revision,name,updated,bytes}],nextBefore}`. Up to 25 entries, newest first. When nextBefore is non-null, use `?before=<nextBefore>` for the next page. |
| POST /api/projects/:id/revisions | Submit `{name,base,project}`. Use base 0 for a new project, latest revision for edits. Returns 201 with `{id,name,revision,updated}`. |
| GET /api/projects/:id/revisions/:revision | `{name,revision,updated,project}` |
| DELETE /api/projects/:id | Submit `{base}` with the latest revision to remove the project and all its revisions. |
| GET or POST /api/quotes | Read account replies or submit a consented [pricing brief](QUOTES.md). |
| GET or POST /api/quotes?kind=pilot | Read private [pilot replies](QUOTES.md#workspace-pilots) or send a plan, goal and project count for review. |
| GET /api/progress | `{progress:null}` or `{progress:{last,solved,misses}}` |
| POST /api/progress | Submit `{progress:{last,solved,misses}}` up to 16 KiB. Merges solved lessons and highest recorded miss counts. |

Use a fresh ID for each project with 1 to 64 ASCII letters, digits, hyphens or underscores. On 409 refresh the base or save a separate copy. On 413 reduce the payload. Keep a local copy on failure.

## Abuse controls and operations

| Category | Requests per source per minute | Requests per account per minute |
| --- | ---: | ---: |
| OAuth and passkey steps, including callbacks | 20 | Source only |
| Session, progress and project list reads | 360 | 120 |
| Revision and quote reads | 120 | 60 |
| Writes | 90 | 40 |
| Logout | 30 | 10 |

Cloudflare's ingress IP identifies each source, grouped by /64 for IPv6. Missing addresses share one budget. D1 enforces fixed one-minute windows using rotating keyed pseudonyms for source and account. Worker isolates also cache local counters. The Workers deployment adds edge limits, while the Pages deployment relies on the in-process and D1 controls. Each accepted API request consumes D1 writes, including public session checks. Monitor cost and add upstream WAF controls for distributed abuse. Shared networks can hit limits together. Respect `Retry-After` on 429 responses and avoid automatic retry loops.

Alert on surges in 429 and 5xx responses, the aggregate `api_rate_limit` event and D1 utilization. Never log request headers, callback query strings, IPs, credentials, snapshots or briefs. Each cleanup pass removes up to 500 expired rows per table for rate windows, sessions, passkey challenges and pricing requests. Check backlog and increase maintenance frequency if needed. API reads enforce expiry independently of cleanup.

## Verification

Run `node --test tests/cloud.test.cjs tests/quote.test.cjs tests/pages.test.cjs` for offline regression tests. With Playwright, Chromium and OpenSSL available, run `node tests/browser/passkeys.cjs` for a virtual authenticator against a temporary HTTPS server.

On the target host verify `/api/session` flags, sign in, upload two revisions, restore one, sync a lesson, sign out and confirm `/api/projects` returns 401. Use two authorized test accounts to check project and quote isolation. Confirm that returning via the original provider restores access. Verify GitHub separately when configured. Use synthetic data only.

### Encrypted file handoff

Use **Projects → Encrypted project files** to download a password-protected copy. The file uses the existing Web Crypto AES-GCM implementation with fresh salt and IV and a different authenticated context from per-device backups. Transfer a unique passphrase separately. There is no reset or escrow. A recipient with the passphrase can read, copy and change that file. This does not authenticate the author.

The file protects only the exported copy. An unlocked tab can access plaintext. Restoring to a local profile saves readable working copies in browser storage. Signed-in tabs use session storage. Ordinary JSON exports, cloud revisions, application metadata and previous copies do not acquire this protection. Cloud uploads require a separate confirmation and remain readable by authorized service operators. For sensitive engineering data use an approved environment, reviewed build, managed endpoint and approved storage. The public service is not approved to handle restricted or classified data.

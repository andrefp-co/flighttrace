# FlightTrace cloud projects

The open-source studio works locally without an account. The optional hosted service adds GitHub sign-in, private revision history and Academy progress. The target in `wrangler.jsonc` is **swort.org**. The root serves the full workspace. Both /flighttrace and /flighttrace/ redirect to that same workspace. The studio lives at /index.html and the GitHub Pages copy stays separate. A configuration file alone does not activate DNS or sign-in.

## What the limits cover

| Hosted plan | Projects | Total saved revisions by size |
| --- | ---: | ---: |
| Community (Free) | 3 | 32 MiB |
| Pro | 30 | 320 MiB |
| Business | 150 | 1,600 MiB |

Each revision can contain up to 1,600,000 bytes of serialized SWORT-1 JSON. Keep larger runs and raw input files locally. Every saved revision counts toward the storage limit. Saving a new revision of an existing project remains possible at the project-count limit. The service never drops old revisions to make room. Deleting a cloud project removes all of its revisions. Keep an independent export.

Plans apply to one GitHub user. Business (API plan `team`) currently adds capacity only. There is no payment processing, automatic entitlement, seat management or shared project access. An operator can set the verified GitHub user ID's `accounts.plan` in the D1 console to `free`, `pro` or `team`. A new account starts on Free. Do not provision upgrades from a browser redirect or a client-supplied plan.

## Dashboard deployment with Cloudflare Pages

Cloudflare project name `swort-flighttrace`. This is the direct-upload option for the same app. Use one deployment target for `swort.org` at a time.

1. Run `node tools/stage-pages.cjs` from the repository root. Zip the **contents** of `node_modules/.cache/flighttrace-assets`, including `_worker.js`, `_routes.json` and `_headers` at the top level. A fresh build replaces this directory. Never upload the source checkout or a local credentials file.
2. Upload the ZIP to the Pages project. Verify the main workspace, `/index.html`, `/flighttrace`, `/learn`, `/validate` and `/api/session`. The Pages adapter preserves Studio links when Pages normalizes HTML URLs. A project hostname ending in pages.dev does not enable sign-in.
3. Attach `swort.org` as the Pages custom domain after reviewing its current records. Set up the D1 database with all three [migrations](../cloud/migrations), including the [quote queue](QUOTES.md) and bind it as `DB` in production. Set the two GitHub OAuth credentials below as encrypted production secrets. Redeploy after changing bindings or secrets. Verify the session on the production domain.
4. Later releases need a fresh ZIP from the tested commit. Direct uploads do not automatically follow GitHub pushes.

## Alternative deployment with Workers

1. Use a clean checkout and Node 22.13+ or 24. Run `npm test` and `npx wrangler@4 deploy --dry-run`. The build runs `node tools/stage-worker.cjs`. Review the staged site under `node_modules/.cache/flighttrace-assets`. Keep local secrets, private logs and customer files outside the checkout. Exclude local `.wrangler` and `.dev.vars*` files from version control.
2. Confirm the correct account has the active `swort.org` zone and check existing apex DNS records, redirects and Worker routes for conflicts before enabling the custom domain. Preserve unrelated records, including mail. If a different host is needed, update the custom domain, `PUBLIC_ORIGIN` without a trailing slash and both URLs for GitHub. Use a separate domain and D1 database for staging.
3. Use `npx wrangler@4 login` and `npx wrangler@4 whoami` to check the authorized account. Create a dedicated database with `npx wrangler@4 d1 create flighttrace-projects`. Add its UUID as `database_id` to the **existing** DB binding in `wrangler.jsonc`. Apply all three SQL migrations with `npx wrangler@4 d1 migrations apply DB --remote`. Use `--local` instead for isolated schema tests.
4. [Register a dedicated GitHub OAuth app](https://github.com/settings/applications/new) with homepage `https://swort.org` and callback `https://swort.org/api/callback`. The Worker requests no additional scopes. Keep the credentials separate from any repository automation.
5. Store the client ID and secret in a private JSON file outside the repository with keys `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. Restrict file permissions. When ready to activate the subdomain, use `npx wrangler@4 deploy --secrets-file /private/path/flighttrace-secrets.json`. Keep the original credentials in a secure vault and remove the temporary file. Rotate compromised credentials immediately.
6. Verify `/api/session` returns `configured:true`, then complete a real GitHub login and confirm the return to `/hub.html`. Save two revisions, restore the first as a new revision, sync a lesson, then log out and check that `/api/projects` returns 401. Check isolation with a second authorized tester. Review costs and access controls before onboarding users.

Configure rate limits on login, callback and API writes. Monitor D1 usage, Worker failures and backups. Each account's allowance is subject to the deployment's [D1 limits](https://developers.cloudflare.com/d1/platform/limits/). Provision enough database capacity before offering larger plans. Establish a retention policy and test recovery independently. Avoid logging OAuth URLs, cookies, tokens, project JSON or headers.

## Data and authentication

The [GitHub authorization flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps) uses state, S256 PKCE and a ten-minute Secure, HttpOnly, SameSite=Lax host cookie. The Worker exchanges the code and reads the authenticated profile server-side. It retains the stable GitHub ID and login. FlightTrace stores session token hashes with a seven-day expiry. Logout invalidates the current session. The Worker discards GitHub tokens after the request.

The server stores submitted snapshots as JSON in D1, scoped by authenticated ID. It checks the project envelope and size. The studio must still validate detailed geometry and run fields before applying a snapshot. These records can include locations, flight telemetry, code and engineering IP. Operators with database access can read them. Do not send restricted data without appropriate controls and approval. Signing out leaves local browser data intact.

## HTTP contract

All endpoints use the configured HTTPS origin. Send the current `/api/session` value as `X-CSRF-Token` on every POST or DELETE with same-origin cookies and `Content-Type: application/json`. Session, project and progress responses use `Cache-Control: private, no-store`. Missing configuration disables cloud actions. Clients on static hosts should fall back to local mode.

| Request | Result |
| --- | --- |
| GET /api/session | `{configured,user,csrf,limits}`. User is null or `{id,login,plan}`. |
| GET /api/quotes | List the current account’s 20 most recent quote references and statuses. |
| POST /api/quotes | Store a consented quote brief and return a receipt. |
| GET /api/login | Start GitHub authorization. |
| POST /api/logout | Revoke this session and clear its cookie. |
| GET /api/projects | `{projects:[{id,name,revision,updated}]}` |
| GET /api/projects/:id/revisions | `{revisions:[{revision,name,updated,bytes}]}` in descending order. |
| POST /api/projects/:id/revisions | Submit `{name,base,project}`. Use base 0 for a new project or the latest revision for edits. Returns 201 and `{id,name,revision,updated}`. |
| GET /api/projects/:id/revisions/:revision | `{name,revision,updated,project}` |
| DELETE /api/projects/:id | Submit `{base}` with the current revision. Removes that project's entire cloud history. |
| GET /api/progress | `{progress:null}` or `{progress:{last,solved,misses}}` |
| POST /api/progress | Submit `{progress:{last,solved,misses}}` up to 16 KiB. Merges solved lessons and the highest recorded miss count per lesson. |

Project IDs use 1 to 64 ASCII letters, digits, hyphens or underscores. Generate a fresh ID for each new project. A 409 means the base revision changed. Offer to refresh or save a separate copy. A 413 means the payload exceeds its byte limit. Keep a local copy on any failure.

Run `node --test tests/cloud.test.cjs` to exercise the Worker against SQLite with simulated GitHub responses. The test does not require credentials or network access.

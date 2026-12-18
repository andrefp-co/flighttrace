# PCB pricing and workspace pilot requests

Open [Fabrication](../hub.html#fabricate), select bare boards or assembly, set quantity and finish, then choose who supplies components for assembly. Use a reference SWORT may see. Inspect **Review the exact brief** before sending.

The preview reads the current saved multilayer layout. Dimensions are the horizontal and vertical extents in millimetres, including empty corners on irregular boards. The local sketch shows up to 256 holes and 2,000 component centres. Potential placements count all layout parts before population exclusions. Confirm quantities and assembly requirements with the supplier. With no usable layout, enter board details in the notes.

## Submitting a brief

- **Submit to SWORT** requires a signed-in cloud account and explicit consent. Editing the brief clears consent. Save the SW reference. Return to the same account and check the latest 20 requests and replies within 30 days of submission. If interrupted, check the history before resubmitting. An unchanged retry in the same form reuses its request key.
- **Open email draft** opens the device's email app addressed to contact@swort.net. Review and send it there. This works on static hosting with an installed mail handler. Separate email correspondence bypasses the web queue and its retention controls.
- **Save brief** downloads a plain text copy locally for your records or when your email app truncates long drafts.

A request asks for pricing. It does not authorize production, collect payment, validate manufacturability or guarantee a response time. No files are attached. Agree separately on secure transfer before sending design files. Keep names, contact details, private designs, restricted information and payment details out of all text fields.

## Hosted queue

Complete the [cloud deployment](CLOUD.md) with all five migrations before accepting requests. Migration 0004 removes the old unverified contact field from existing records. Replies belong to the original authenticated account. Operators monitor the queue and reply manually. There is no automatic email, supplier integration or checkout.

`POST /api/quotes` accepts only `{brief,consent:true,key}` where key is a UUIDv4 retry key. The brief includes reference, quantity, service, finish, sourcing and notes. The optional board summary includes extents, thickness, layer count and, for assembly, a placement count. The Worker rejects unexpected fields, including reply addresses, and bodies above 8 KiB. It stores account ID, timestamp, consent version, retry key, brief, SW reference, status and optional staff reply.

A new request returns 201. An identical retry returns 200 with the original receipt. A changed brief using that key returns 409. The account limit is five new requests per rolling 24 hours, enforced together with insertion. Respect `Retry-After` on 429. `GET /api/quotes` returns the signed-in owner's 20 latest references, dates, statuses and replies within 30 days.

## Workspace pilots

In [Plans](../hub.html#plans), choose **Request Pro pilot** or **Request Business pilot**. Pick a goal, enter the expected number of projects and sign in to your cloud account. Confirm the three answers and select **Send pilot request**. Return to Plans to read the private reply. The request leaves the current plan and billing unchanged.

Pilot inquiries use `GET` and `POST /api/quotes?kind=pilot`. The POST envelope and consent rules are the same as for board pricing. The brief accepts exactly `plan` (Pro or Business), `goal` (projects, history or storage) and `projects` (integer from 1 to 9,999). No price, address or design data is accepted. Both queues share the five-request daily limit, account checks, retry protection, existing database tables, operator audit and 30-day retention. No additional migration is required.

The operator inbox below includes both types. Route references beginning with `SWP-` to workspace review and `SW-` to board pricing. Only Plans shows pilot receipts, and only Fabrication shows board receipts. Each account can see its latest 20 requests per type. Reply through the same audited process. Handle any entitlement change separately using the [cloud account guidance](CLOUD.md).

## Operator workflow

Limit direct D1 access to named, authorized staff with MFA and the minimum necessary permissions. Never expose database credentials to the browser. D1 operators can see other tables too. The following procedures rely on operator compliance. The database does not enforce read auditing automatically. Use a dedicated access-controlled staff service before expanding operator access.

Find open references without displaying the briefs.

```sql
SELECT reference, datetime(created_ms / 1000, 'unixepoch') AS received_utc, status
FROM quote_requests
WHERE status IN ('requested', 'reviewing')
  AND created_ms > (unixepoch() - 2592000) * 1000
ORDER BY created_ms ASC LIMIT 25;
```

Use a private D1 client with bound parameters and audited operator identity. Log each read and pair the following statements in a D1 batch with the same reference. Do not include customer data, tokens or brief contents in audit events.

```sql
INSERT INTO quote_audit (reference, staff_id, event, created_ms)
SELECT reference, ?, 'read', unixepoch() * 1000
FROM quote_requests
WHERE reference = ? AND created_ms > (unixepoch() - 2592000) * 1000;

SELECT brief, status, reply
FROM quote_requests
WHERE reference = ? AND created_ms > (unixepoch() - 2592000) * 1000;
```

Claim a request before reviewing. Use the authenticated operator ID as staff_id. In one batch, run the conditional update and log a review only when that update changes a row. Proceed only if both operations affect one row.

```sql
UPDATE quote_requests SET status = 'reviewing'
WHERE reference = ? AND status = 'requested'
  AND created_ms > (unixepoch() - 2592000) * 1000;

INSERT INTO quote_audit (reference, staff_id, event, created_ms)
SELECT ?, ?, 'review', unixepoch() * 1000 WHERE changes() = 1;
```

To deliver an actual price, bind a plain-text reply of at most 2,048 UTF-8 bytes. Include currency, quantity, scope, assumptions and expiry. Keep private contact data out of replies. Use the same reference in both statements and verify both changes. For a declined request set status to `declined` and give a reason. For closure use `closed` and log a `close` event.

```sql
UPDATE quote_requests SET status = 'quoted', reply = ?
WHERE reference = ? AND status = 'reviewing'
  AND created_ms > (unixepoch() - 2592000) * 1000;

INSERT INTO quote_audit (reference, staff_id, event, created_ms)
SELECT ?, ?, 'reply', unixepoch() * 1000 WHERE changes() = 1;
```

## Retention

The API excludes requests 30 days after creation. Cleanup deletes batches of up to 500 expired rows. Audit rows cascade with requests. Workers runs the scheduled job every 15 minutes. Pages performs cleanup on API traffic, so an idle site needs independent maintenance. Schedule the following query on a private D1 client for Pages and repeat until no expired rows remain. Monitor failures and backlog. Backup copies can have different expiry dates. Restrict access to them, document their retention and reapply cleanup after a restore.

```sql
DELETE FROM quote_requests WHERE rowid IN (
  SELECT rowid FROM quote_requests
  WHERE created_ms <= (unixepoch() - 2592000) * 1000
  ORDER BY created_ms LIMIT 500
);
```

Run `node --test tests/quote.test.cjs tests/cloud.test.cjs` with Node 22.13+ or 24 after a clean install. Tests use in-memory databases and simulated identities.

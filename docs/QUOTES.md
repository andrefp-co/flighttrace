# PCB pricing requests

Open [Fabrication](../hub.html#fabricate) from FlightTrace. Select bare boards or assembly, set the quantity and surface finish, and choose who supplies components for assembly. Use a customer reference that SWORT may see. Inspect the preview under **Review the exact brief** before sending.

The preview reads the current saved multilayer layout. Its dimensions are the horizontal and vertical extents of the outline in millimetres, including empty corners on irregular boards. The viewer draws a local sketch with up to 256 holes and 2,000 component centres. Potential placements count all layout parts before any population exclusions. Confirm quantities and assembly requirements with the supplier. With no usable layout, enter board details in the notes.

## Submitting a brief

- **Submit to SWORT** appears for a signed-in account on the configured cloud host. Provide a reply email and explicitly consent. Editing the brief or address clears consent. A successful submission returns an SW reference. If interrupted, check recent requests first. Retrying an unchanged request in the same form reuses its request key.
- **Open email draft** opens the device's email app addressed to contact@swort.net. Review and send it there. This also works on static hosting with an installed mail handler. Email drafts bypass the web queue.
- **Save brief** downloads a plain text copy locally. Use this if the device has no mail handler or truncates long drafts.

Requests ask for pricing. They do not authorize production, collect payment, validate manufacturability or guarantee a response time. No files are attached. Agree separately on how to transfer production data securely before sending design files. Keep private designs, restricted information and payment details out of all text fields.

## Hosted queue

Apply the existing cloud account migrations and [0003_quotes.sql](../cloud/migrations/0003_quotes.sql) to the D1 database bound as `DB` before enabling requests. Sign-in, origin validation and CSRF protection come from the same Worker as project storage. Operators must monitor D1 and respond manually. There is no automatic forwarding, email notification, checkout or supplier integration.

`POST /api/quotes` accepts a JSON brief with an explicit consent flag, reply address and UUID retry key. The brief includes the customer reference, quantity, service, finish, sourcing and notes. Where available it also includes board extents, thickness, copper layer count and, only for assembly, a placement count. The handler rejects extra fields and bodies over 8 KiB. It stores the account ID, timestamp, consent version, retry key, reply address, brief, SW reference and status. A new request returns 201. Identical retries return 200 with the existing receipt. Reusing a key with changed content returns 409. Each account can submit five new requests in a rolling 24 hours. Exceeding this returns 429.

`GET /api/quotes` lists only that account's latest 20 references, dates and statuses. The queue retains briefs until the operator removes them or the owning account row is deleted with foreign keys enforced. Set an appropriate retention schedule and limit database access to authorized staff before accepting customer inquiries. A reply address is customer supplied and unverified.

Operators can inspect the oldest open requests in the private D1 console.

```sql
SELECT reference, datetime(created_ms / 1000, 'unixepoch') AS received_utc,
       json_extract(brief, '$.service') AS service,
       json_extract(brief, '$.quantity') AS boards
FROM quote_requests
WHERE status = 'requested'
ORDER BY created_ms ASC LIMIT 25;
```

Use bound parameters in an admin client to inspect an individual brief and claim the request. Confirm exactly one row changed before proceeding. Mark the request quoted only after sending the customer actual prices. The other terminal states are declined and closed.

```sql
SELECT brief, contact FROM quote_requests WHERE reference = ?;
UPDATE quote_requests SET status = 'reviewing'
WHERE reference = ? AND status = 'requested';
```

Run `node --test tests/quote.test.cjs` with a Node version that includes `node:sqlite` to exercise the migrations, aggregate extraction, request validation, privacy boundaries, retry handling and per-account limits. Tests use an in-memory database and send no requests to SWORT.

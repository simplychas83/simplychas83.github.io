# Enhancement Three: Databases

## Reservations and availability

Travlr now links reservations to customers and trips, tracks trip capacity, exposes customer-owned history and cancellation, and provides aggregate availability for the customer page and administrator report. It retains the completed role-based security and min-heap recommendation enhancements. This is a classroom reservation-management feature, not a payment system, current travel calendar, or production booking service.

## Data model

![Customer, trip, and reservation references](database-model.png)

The existing `users` and `trips` collections remain. The new `reservations` collection stores ObjectId references to customer and trip, a traveler count, server-set booking date, confirmed/cancelled status, optional cancellation date, and requestId. These are application-validated MongoDB references, not relational foreign-key constraints enforced against every direct database write.

Trip adds `capacity` and server-managed `reservedSeats` integer fields. Capacity zero means unconfigured/not bookable; old records do not automatically receive a positive capacity. Normal trip editing still accepts the original eight trip fields and does not replace seat counters. No startup reseeding or bulk migration is introduced. The original String price contract and historical course dates remain compatible.

Reservation creation fixes ownership and status on the server. Cancellation is only confirmed to cancelled; it retains history and releases seats once. Repeated cancellation is harmless. There is no general reservation edit/delete, reactivation, customer impersonation, or payment workflow.

## Public and protected API

All paths are relative to `/api`.

- `GET /availability`: public aggregate array with trip identity/name/resort, capacity, reservedSeats, bookedSeats, remainingSeats, configured, and consistent. No customer credentials/details.
- `GET /reports/availability`: administrator-only `{trips, totals}` with aggregate seat totals, confirmed/cancelled counts, and consistency indicators.
- `PUT /trips/:tripId/capacity`: administrator-only `{capacity}`. Capacity must be a JSON integer 0..100000 and may not be reduced below reserved seats. It does not update unrelated trip fields.
- `POST /reservations`: authenticated own booking. Body `{tripId, travelers, requestId}`; travelers must be a JSON integer 1..100 and requestId a UUID. First creation201; exact idempotent replay200; different-body requestId reuse409.
- `GET /reservations`: authenticated own history. Optional scalar positive integer `page`, default1; fixed pageSize20. Returns `{reservations, page, pageSize, hasMore}`. Sorted newest booking date, then identifier; fetches one extra row to detect the next page.
- `PATCH /reservations/:reservationId`: authenticated own cancellation with exactly `{status:"cancelled"}`. First/repeated successful cancellation200; missing/non-owned id404.

Reservation DTOs contain identifiers, public trip code/name, travelers, booking/cancellation dates, status, and requestId. CustomerId is the caller's own identity, never another user's private record. Dates are stored as MongoDB Dates/UTC and serialized as ISO strings; the interface handles local display.

All new request bodies and queries are whitelisted, scalar-shape checked, and strictly validated. IDs must be 24-hex ObjectIds. The API rejects unknown keys, fractional/numeric-string counts, invalid status changes, and user-supplied customer/counter/date fields. Ownership derives from a verified JWT and an existing user record. Invalidinput400; invalid/missingauth401; disallowedrole403; absent/non-ownedresource404; capacity/state/idempotencyconflict409; unsupportedtransactiondeployment503. Unexpected failures still use the existing generic JSON500 middleware.

## Atomic creation and cancellation

![Transaction-backed reservation creation](reservation-transaction.png)

A single-document conditional `$inc` prevents allocating seats beyond capacity. It does not by itself make a subsequent reservation insert atomic. Creation therefore performs the counter update and linked reservation insert inside one Mongoose session transaction. If insertion fails, the transaction aborts the increment too. Cancellation changes status and decrements the counter in one transaction. All operations share a session and run sequentially; separate concurrent requests use separate transactions.

```text
verify token identity and validate the whitelisted request
verify replica-set topology and the ready unique requestId index
start transaction
    recheck the customer's existing identity
    check customer's requestId for an identical previous booking
    if identical, return the original without another allocation
    verify the new trip reference and consistent seat state
    conditionally allocate requested seats only if enough remain
    insert reservation with server-owned customer/status/date
commit both writes together
on failure, abort both writes
on identical retry, return the original reservation without another allocation
```

```text
start transaction
    locate caller's own reservation
    if already cancelled, return it without changing seats
    change confirmed status to cancelled
    release exactly that reservation's traveler count
commit status and counter together
on failure, abort both writes
```

The driver's transaction helper handles transient retries. A unique customer/requestId index protects simultaneous duplicate creates; a duplicate conflict is resolved by checking the stored request after abort, never by performing an unrelated extra increment. The requestId is a retry identifier, not a customer identifier or payment token. The Angular page retains it only in transient form state for retries of the same booking attempt.

## Indexes and aggregation

Customer/date/identifier indexing supports filtered newest-first history. A trip/status index supports confirmed-seat aggregation and reservation counts. The unique customer/requestId index enforces idempotency across requests. A capacity/reserved-seat compound index supports the configured-capacity prefix filter; it is not a claim that subtracting fields or scanning every trip in a report is automatically index-only.

The aggregate joins trips to reservations, sums only confirmed traveler counts, and calculates remaining capacity and consistency. Cancelled records are counted for reporting but not booked seats. Counter-versus-aggregate mismatches are visible, not silently repaired. Existing baseline indexes remain. New tests check actual index presence and relevant query planning; no wall-clock performance benchmark or production throughput promise is claimed.

History uses bounded offset pagination for a small classroom application. Deep pages incur skip cost; keyset pagination and larger-scale search/report tuning are future work. Data-model trade-offs include a fast stored counter plus independent aggregate verification and linked documents that require transactional deployment.

## Deployment and safe demonstration

MongoDB standalone servers do not support multi-document transactions. Reservation writes fail closed rather than falling back to inconsistent writes. Existing browsing, search, authentication, trip CRUD, availability reads, own history, and controlled capacity updates remain available with normal local configuration. This implementation explicitly requires a MongoDB replica set with logical sessions for linked reservation writes; creation also checks that the unique customer/requestId index is ready. Converting the course database is not required by the local walkthrough.

`npm run reservations:demo` deliberately starts a fresh guarded one-member `mongodb-memory-server` replica set and Express on port 3000, creates only temporary sample data and explicitly published demo accounts, and never reads `.env` or connects the normal database. It refuses an occupied server port and verifies exact local URI/name/host/port before initialization. Ctrl+C removes that temporary instance. The demo is not persistent, not a production service, and not high availability. Do not reuse demo credentials outside that disposable database.

## Test responsibilities and limits

The new database suites use guarded disposable replica sets and fixture-only configuration before importing the app. They test validation, referential/owner checks, simultaneous booking capacity, rollback, idempotent replay/conflict, repeated/concurrent cancellation, aggregate counts, capacity management, and indexes. Customer-availability and Angular tests check integration states without real user data. The earlier suites remain part of cumulative regression. See [Verification](VERIFICATION.md) for the completed counts and connected-demo observations.

The enhancement does not introduce payments, trip deletion, reservation reactivation, real destination/date inventory, automatic reconciliation, production credential handling, HA deployment, or a security audit. Direct manual database changes are outside the API's integrity guarantees. Existing dependency/runtime/security limits remain documented in the main README.

## References

- [MongoDB: Atomicity and transactions](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/)
- [MongoDB: Transaction production considerations](https://www.mongodb.com/docs/manual/core/transactions-production-consideration/)
- [Mongoose: Transactions](https://mongoosejs.com/docs/transactions.html)

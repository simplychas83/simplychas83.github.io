# Enhancement Two: Algorithms and Data Structures

## Customer trip search

The customer Travel page now supports optional destination/resort text and a maximum price per person. It reports the total number of eligible matches and displays no more than the three highest-ranked recommendations. Reset returns to the original unfiltered trip list. The Angular administrator interface and administrator-only POST/PUT protections remain unchanged.

This is a deterministic ranking feature, not a personalized prediction. The existing data has no separate geographical destination field: the term is matched against `name` and `resort`. Reservation, booking-capacity, and availability-schema work are outside this enhancement.

## API contract

`GET /api/trips/search?destination=reef&maxPrice=1200`

Both query values are optional scalar strings. Blank values mean no criterion. `destination` is trimmed, limited to 120 characters, and rejects HTML/control characters. Matching is case-insensitive, literal substring matching; regular-expression characters are not evaluated. `maxPrice` must be a positive decimal string with at most seven integer digits and two fractional digits. Currency signs, commas, exponent notation, arrays/objects/repeated fields, and unknown query keys receive JSON400 with readable field errors. The number of recommendations is fixed at three; callers cannot override a limit.

Successful response:

```json
{
  "criteria": { "destination": "Gale Reef", "maxPrice": "1000.00" },
  "matchedCount": 1,
  "limit": 3,
  "trips": [
    {
      "code": "GALR210214",
      "name": "Gale Reef",
      "perPerson": "799.00",
      "recommendationScore": 68,
      "scoreBreakdown": { "destination": 60, "budget": 8 }
    }
  ]
}
```

The example's trip object is abbreviated; the actual endpoint supplies all public trip fields, including image, resort, length, start, description, and identifier. This example represents the exact-name query `destination=Gale%20Reef&maxPrice=1000.00` for a database containing one such matching trip. A no-result response is JSON200 with `matchedCount: 0` and `trips: []`. Server/database errors use the existing sanitized JSON500 contract. Search is public and read-only. `GET /api/trips` and normal code lookups continue returning arrays.

The literal lowercase GET path `/api/trips/search` is reserved for search. It is registered before `/api/trips/:tripCode`. A hypothetical record with code exactly lowercase `search` cannot also use that same GET URL for code lookup; other codes and authenticated PUT behavior remain unchanged.

## Eligibility and scoring

Explicit stored `active: false` excludes a record; a legacy record without that field remains eligible. No active-management field or schema migration is introduced. Dates are not used to exclude the original 2021 course samples. A valid positive decimal-string stored price is required; malformed legacy prices are skipped without altering the records.

For eligible trips, destination/resort substring matching and price <= maximum are required when those criteria are present. Decimal strings are split into integer cents rather than lexically compared or converted by floating-point multiplication. The original String storage format remains unchanged.

Destination score: 60 points when the normalized term exactly equals the trip name or resort, 40 for other substring matches, and 0 when no term was specified. Budget score: `floor(40 * (maximumCents - priceCents) / maximumCents)` when a budget is specified; otherwise 0. This rewards savings within the maximum, rather than assuming an expensive trip is better. Total score is destination plus budget points. Equal scores are resolved by lower price in cents, then lexically ascending trip code, then document identifier. These tie rules make the output independent of cursor arrival order.

## Custom bounded min-heap

`app_api/algorithms/min-heap.js` implements `BoundedMinHeap` with private array state and a supplied comparator. For recommendation candidates the comparator places the weakest retained trip at the root. `offer` inserts and sifts upward while there is room; once full it rejects candidates no better than the root or replaces the root and sifts down. `peek` inspects the weakest candidate in constant time. `pop` removes that root and repairs heap order. `toArray` returns a copy; the heap's internal array is not a fully sorted list.

For zero-based array index i, parent is `floor((i - 1) / 2)`, left child is `2*i + 1`, and right child is `2*i + 2`. Every parent is no stronger than its children under the worst-first comparator. The same total ordering is reversed for final best-first display.

```text
validate destination and maximum price
create bounded min-heap with capacity k = 3
matchedCount = 0
open a lean, projected database cursor
for each trip from the cursor:
    skip explicit inactive or malformed-price records
    skip records that fail the optional destination/budget criteria
    calculate destination points and budget-savings points
    matchedCount += 1
    if heap size < k:
        insert candidate; restore heap order upward
    else if candidate is better than heap root:
        replace root; restore heap order downward
    else:
        discard candidate
close cursor, including on failure
copy the retained heap entries
sort only those entries by best-first ordering
return criteria, matchedCount, k, and public ranked trip fields
```

The database query is fixed `find({})`, projected to necessary public fields plus compatibility `active`, using `lean().cursor({batchSize: 100})`. User terms/operators never enter a MongoDB query. The service processes one cursor record at a time; it does not collect all matches or sort the database population.

## Complexity and trade-offs

Let n be scanned records, m eligible matches, and k retained recommendations. Bounded-length text filtering costs O(n). Each qualifying candidate takes at most O(log k) heap work; candidates discarded at the root comparison need only constant comparison work. Final ordering costs O(k log k). Total upper bound is O(n + m log k + k log k), and with fixed k = 3 it is O(n). The ranking state is O(k), in addition to cursor batches, public output, request buffers, and other application memory. This is not a claim that the whole application uses only O(k) memory.

A full-sort alternative collects and sorts all m candidates, costing O(m log m) ranking work and O(m) candidate storage after filtering. It is simpler and useful when every candidate must be ordered; the bounded heap better expresses a top-three-only requirement. The classroom dataset is too small for a meaningful performance claim. Correctness tests compare the heap with an independent full-sort oracle, not a wall-clock benchmark. The current design still scans the collection to apply literal matching and count all eligible records. Geographic indexing, pagination, and production-scale search optimization would be separate work.

## Tests and code map

From the backend root, `npm test` runs all existing security/configuration tests plus the new algorithm, search-API, and customer-rendering suites. To focus on the new work:

```bash
npm test -- --runTestsByPath tests/min-heap.test.js tests/trip-recommendations.test.js tests/search.integration.test.js tests/travel-page.test.js
```

Heap tests check root/invariant correctness, capacity, comparator behavior, copying, and seeded offers/pops. Recommendation tests include exact integer-cent boundaries, optional criteria, inactive/legacy handling, empty/fewer-than-three inputs, frozen/read-only inputs, deterministic tie permutations, and an independent BigInt-based full-sort oracle across seeded data and shuffled/reversed arrivals. API tests cross the 100-record cursor batch with 225 temporary records, verify snapshots of both trips and users, and check validation, failure responses, route ordering, and preserved write authorization. Customer tests render actual HTML with mocked fetch and check safe legacy descriptions, escaped criteria, readable errors, timeouts, image/header/footer preservation, and reset behavior.

Integration tests use guarded `mongodb-memory-server` databases with test-only environment configuration before importing the application. The normal course database is not used or reseeded. See [Verification](VERIFICATION.md) for the completed test-run summary.

- `app_api/validation/search.js`: strict scalar criteria and integer-cent conversion.
- `app_api/services/trip-recommendations.js`: filtering, scoring, comparison, incremental selection, and iterable/cursor helpers.
- `app_api/controllers/trips.js`: public cursor-backed search.
- `app_api/routes/index.js`: search route before code lookup, unchanged protected writes.
- `app_server/controllers/travel.js`: validated search forwarding, response checks, read-only description sanitization, timeout/error rendering.
- `app_server/views/travel.hbs` and `public/css/trip-search.css`: customer form, summary, ranked cards, and scoped styles.

## Reference

Sedgewick, R., & Wayne, K. (n.d.). *2.4 Priority queues*. Algorithms, 4th Edition. https://algs4.cs.princeton.edu/24pq/

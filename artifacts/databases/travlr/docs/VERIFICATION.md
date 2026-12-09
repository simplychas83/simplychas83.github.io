# Verification Report

## Milestone Four: Databases and cumulative regression

Development verification completed November 30, 2026 Pacific time (December 1 UTC), on Linux with Node.js v22.23.4, npm 10.9.9, and Chromium 156.0.8078.73; Karma reports ChromeHeadless 156.0.0.0. These are completed development runs, not current firsthand Windows results.

The full backend command `npm test -- --json --outputFile=<external-results-path>` passed **662 tests across 12 suites**, with zero failures, zero pending tests, Jest `success:true`, and process exit 0. Per-suite counts:

- Existing API/security integration:117.
- Existing configuration:8.
- Custom bounded min-heap:19.
- Filtering/scoring/recommendations:101.
- Cursor-backed public search API:44.
- Customer-page rendering and safeguards:83.
- New reservation schema/validation:94.
- New replica-set reservation integration:77.
- New standalone no-write refusal:3.
- New customer availability browser-script behavior:85.
- New rendered availability integration:18.
- New disposable-demo safeguards:13.

The final Angular production build passed with exit 0. `CHROME_BIN=/usr/bin/chromium npm run test:ci` passed **157 Karma/Jasmine tests**, also exit 0: the 82 preceding cases and 75 new cases. The final run includes two native-form submit/button regression cases added after the connected check identified a capacity form that was incorrectly listening for ngSubmit without a supporting form directive. The corrected native submit handler prevents page reload and sends the controlled update. No automated browser E2E runner is configured.

All previous regression cases remain. One prior backend test file, `tests/travel-page.test.js`, has a narrow security-helper change: exactly one fixed empty external availability script is permitted, and the remaining HTML is checked for untrusted script tags case-insensitively. The description sanitization, escaping, injection, timeout, heap, scoring, and authorization assertions are retained. All other prior backend tests and all prior Angular spec files are byte-identical to the Milestone Three baseline. Dependency versions/lockfiles, shared authorization/error middleware, previous algorithm modules, trip CRUD controller, original shared assets/partials, and the preserved original source remain unchanged. The added demo npm script is not a dependency change.

## Database correctness and isolation

New database tests use explicitly created, guarded disposable one-member wiredTiger replica sets; the standalone refusal suite uses a guarded temporary standalone instance. New suites mock dotenv before app import and establish fixture-only configuration. Exact URI, generated database name, host, ephemeral port, client database name, and connected state are checked before fixture cleanup. No normal course database is connected, converted, reseeded, migrated, or exported. Older tests retain their existing dotenv/configuration behavior and guarded fixture connections; they are not claimed to have been rewritten to the new import pattern.

The integration suite verifies real transaction rollback after insertion failure and cancellation-release failure;20 competing requests for capacity5 yielding5 confirmed bookings and15 conflicts; ten duplicate retries creating one record; twelve concurrent cancellations releasing seats once; same-body/conflicting/cancelled-create retries; current user existence and roles; cross-customer and administrator ownership isolation; strict input/reference/status/query validation; bounded history; aggregate totals and raw-counter corruption; and capacity conflicts/races. Actual index listing and hinted explain checks cover history match/sort, trip/status queries, the unique customer/requestId key, and configured-capacity prefix filtering. Missing idempotency-index readiness refuses booking rather than using an application-only fallback.

A separate controlled absent-read injection lets an actual MongoDB duplicate-key error exercise post-abort recovery. Ordinary concurrency can instead be resolved by the driver's transient transaction retry, so the tests do not mislabel every competing retry as a duplicate-key branch. Standalone checks verify503 with no linked mutation while public browsing/search and normal trip-management/read functions remain usable. Unexpected/disconnected database errors are sanitized.

Customer HTML tests verify original cards, descriptions, images, search/reset, safe links, and templates. Browser-script tests use DOM/transport fixtures to verify strict DTO arithmetic/boolean checks, textContent-only updates, timeout coverage, and fail-closed availability states. Angular tests cover typed HTTP contracts, forms, own-history display, retries, loading/errors, capacity controls, navigation, and guards using isolated fixtures rather than the normal database.

## Connected disposable demo

A separate real Express 3000/Angular 4200 browser check used only `npm run reservations:demo`, with three temporary sample trips and published fixture-only customer/admin accounts. The demo verified its generated local database identity, initialized model indexes, and did not read private `.env` or the normal database configuration.

The browser showed initial availability of Gale Reef5 seats, Dawson's Reef3, and Claire's Reef unconfigured, with original trip images and descriptions. Gale's portal link preselected its valid ObjectId. The demo customer signed in and booked two travelers; confirmed history appeared and availability fell to3. A fresh customer search for reef/maxPrice1000 retained Gale's previous score48 and showed3 available seats. Reopening the portal retained the persisted history. Browser cancellation used the real cross-origin PATCH request, changed history to cancelled, and restored Gale's5 seats.

The second customer had empty own history and could not open the administrator report. Anonymous report navigation redirected to login with a safe return URL. The demo administrator reached the report, which counted Gale's cancelled reservation but no confirmed booked seats. A deliberate native capacity submission set only Claire's Reef to2; the report totals became capacity 10, booked 0, remaining 10. The independent customer Travel page then showed Claire's2 remaining seats. All three final rows were consistent. Browser observations are separate from automated test counts; no payment or actual travel reservation occurred.

The first capacity browser check exposed the missing native-submit handling, which was corrected and regression-tested before the final build/test run. The connected repeat confirmed persistence and no reload. Optional Angular analytics was declined; its temporary local preference was restored so delivered angular.json remains baseline-identical.

## Historical local acceptance

On November 15, 2026 the project owner reported successful Windows checks for Enhancement One:125 backend tests,82 Angular tests, the build, and browser/Postman/Compass walkthrough. That recorded environment used Node v24.20.0/npm 11.19.0 and ChromeHeadless 157.0.0.0. On November 29, 2026 the owner reported completing all Milestone Three instructions and tests successfully with no problems; that version had372 backend cases and82 Angular cases. These are historical owner reports, not relabeled as current database-enhancement Windows results. Current local acceptance remains to be completed using the separate setup guide.

## Reproduction and limits

Run `npm test` from the backend root; run `npm run build` and `npm test -- --watch=false --browsers=ChromeHeadless` from `app_admin`. The first temporary MongoDB launch may download a binary. Existing experimental VM-module notices, Mongoose option deprecations, dependency warnings, and audit findings may appear; passing tests do not resolve audit findings.

Linked reservation writes require a replica set with logical sessions, and creation requires the ready unique index. The demo is one-member, temporary, and not high availability. Public aggregate results are unpaginated snapshots; final booking checks are authoritative. Offset history paging is bounded but has deep-page cost and may shift with concurrent records. Direct manual database changes bypass API guarantees and are not automatically reconciled.

Angular 17.3's historical Node range is `^18.13.0 || ^20.9.0`; observed Node 22/24 passes are outside that matrix, and Angular 17 is no longer supported. Retaining the baseline is not a production runtime recommendation. The work is not a penetration test, exhaustive browser/device test, measured throughput benchmark, full responsive redesign, or production certification. Existing password/token/dependency limits remain in the main README. No source/secret export or production deployment was performed.

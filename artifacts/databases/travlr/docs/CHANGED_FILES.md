# Source Change Inventory

The CS 465 source in `original/travlr` is preserved byte-for-byte. The enhanced tree includes all three capstone enhancements. No original or preceding enhanced source file is removed. These inventories exclude installed dependencies, build/cache output, private configuration, and raw historical verification logs.

## Milestone Four versus Milestone Three

Database models, strict reservation validation, transaction services, availability aggregation, controllers/routes, and guarded database tests are added. Trip capacity fields and model registration are additive. CORS gains PATCH and the backend npm scripts gain an explicit disposable demo command; dependency versions and lockfiles are retained. Angular gains customer-owned reservations, administrator reporting/capacity management, typed services, and tests, with minimal route/navigation/login-return changes. Customer availability uses a separate safe asynchronous resource without changing prior ranking or trip-display behavior. Technical documentation is updated.

All prior algorithm/security test cases remain. One prior test file, `tests/travel-page.test.js`, is intentionally updated: its HTML security helper permits exactly one fixed empty external availability script, strips only that trusted tag for the remaining assertions, and rejects other script tags case-insensitively. This maintains XSS protection rather than avoiding an assertion through tag casing. All other prior backend and Angular test sources are byte-identical.

## Modified since Milestone Three

- `README.md`
- `app.js`
- `app_admin/README.md`
- `app_admin/src/app/app.routes.ts`
- `app_admin/src/app/login/login.component.ts`
- `app_admin/src/app/navbar/navbar.component.html`
- `app_admin/src/app/navbar/navbar.component.ts`
- `app_api/models/db.js`
- `app_api/models/travlr.js`
- `app_api/routes/index.js`
- `app_server/controllers/travel.js`
- `app_server/views/travel.hbs`
- `docs/CHANGED_FILES.md`
- `docs/VERIFICATION.md`
- `package.json`
- `tests/travel-page.test.js`

## Added since Milestone Three

- `app_admin/src/app/availability/availability.component.css`
- `app_admin/src/app/availability/availability.component.html`
- `app_admin/src/app/availability/availability.component.spec.ts`
- `app_admin/src/app/availability/availability.component.ts`
- `app_admin/src/app/login/login-reservations.spec.ts`
- `app_admin/src/app/models/reservation.ts`
- `app_admin/src/app/navbar/navbar-reservations.spec.ts`
- `app_admin/src/app/reservation-routes.spec.ts`
- `app_admin/src/app/reservations/reservations.component.css`
- `app_admin/src/app/reservations/reservations.component.html`
- `app_admin/src/app/reservations/reservations.component.spec.ts`
- `app_admin/src/app/reservations/reservations.component.ts`
- `app_admin/src/app/services/reservation-data.service.spec.ts`
- `app_admin/src/app/services/reservation-data.service.ts`
- `app_admin/src/app/testing/reservation-fixtures.ts`
- `app_admin/src/app/utils/reservation-form.spec.ts`
- `app_admin/src/app/utils/reservation-form.ts`
- `app_api/controllers/availability.js`
- `app_api/controllers/reservations.js`
- `app_api/models/reservation.js`
- `app_api/services/availability.js`
- `app_api/services/reservations.js`
- `app_api/validation/reservations.js`
- `docs/ENHANCEMENT_THREE.md`
- `docs/database-model.mmd`
- `docs/database-model.png`
- `docs/reservation-transaction.mmd`
- `docs/reservation-transaction.png`
- `public/css/trip-availability.css`
- `public/js/trip-availability.js`
- `scripts/reservations-demo.js`
- `tests/customer-availability-page.test.js`
- `tests/customer-availability.test.js`
- `tests/demo-safety.test.js`
- `tests/reservation-validation.test.js`
- `tests/reservations-standalone.integration.test.js`
- `tests/reservations.integration.test.js`

## Removed since Milestone Three

None.

## Cumulative changes versus the original CS 465 project

## Modified compared with original

- `README.md`
- `app.js`
- `app_admin/README.md`
- `app_admin/angular.json`
- `app_admin/package.json`
- `app_admin/src/app/add-trip/add-trip.component.html`
- `app_admin/src/app/add-trip/add-trip.component.spec.ts`
- `app_admin/src/app/add-trip/add-trip.component.ts`
- `app_admin/src/app/app.component.spec.ts`
- `app_admin/src/app/app.config.ts`
- `app_admin/src/app/app.routes.ts`
- `app_admin/src/app/auth-response.spec.ts`
- `app_admin/src/app/authentication.service.spec.ts`
- `app_admin/src/app/edit-trip/edit-trip.component.html`
- `app_admin/src/app/edit-trip/edit-trip.component.spec.ts`
- `app_admin/src/app/edit-trip/edit-trip.component.ts`
- `app_admin/src/app/login/login.component.html`
- `app_admin/src/app/login/login.component.spec.ts`
- `app_admin/src/app/login/login.component.ts`
- `app_admin/src/app/models/trip.ts`
- `app_admin/src/app/models/user.ts`
- `app_admin/src/app/navbar/navbar.component.html`
- `app_admin/src/app/navbar/navbar.component.spec.ts`
- `app_admin/src/app/navbar/navbar.component.ts`
- `app_admin/src/app/services/authentication.service.ts`
- `app_admin/src/app/services/trip-data.service.spec.ts`
- `app_admin/src/app/services/trip-data.service.ts`
- `app_admin/src/app/storage.spec.ts`
- `app_admin/src/app/storage.ts`
- `app_admin/src/app/trip-card/trip-card.component.html`
- `app_admin/src/app/trip-card/trip-card.component.spec.ts`
- `app_admin/src/app/trip-card/trip-card.component.ts`
- `app_admin/src/app/trip-listing/trip-listing.component.html`
- `app_admin/src/app/trip-listing/trip-listing.component.spec.ts`
- `app_admin/src/app/trip-listing/trip-listing.component.ts`
- `app_admin/src/app/user.spec.ts`
- `app_admin/src/app/utils/jwt.interceptor.spec.ts`
- `app_admin/src/app/utils/jwt.interceptor.ts`
- `app_api/config/passport.js`
- `app_api/controllers/authentication.js`
- `app_api/controllers/trips.js`
- `app_api/models/db.js`
- `app_api/models/travlr.js`
- `app_api/models/user.js`
- `app_api/routes/index.js`
- `app_server/controllers/travel.js`
- `app_server/views/travel.hbs`
- `package-lock.json`
- `package.json`

## Added compared with original

- `.env.example`
- `app_admin/karma.conf.js`
- `app_admin/src/app/availability/availability.component.css`
- `app_admin/src/app/availability/availability.component.html`
- `app_admin/src/app/availability/availability.component.spec.ts`
- `app_admin/src/app/availability/availability.component.ts`
- `app_admin/src/app/forbidden/forbidden.component.spec.ts`
- `app_admin/src/app/forbidden/forbidden.component.ts`
- `app_admin/src/app/login/login-reservations.spec.ts`
- `app_admin/src/app/models/reservation.ts`
- `app_admin/src/app/navbar/navbar-reservations.spec.ts`
- `app_admin/src/app/reservation-routes.spec.ts`
- `app_admin/src/app/reservations/reservations.component.css`
- `app_admin/src/app/reservations/reservations.component.html`
- `app_admin/src/app/reservations/reservations.component.spec.ts`
- `app_admin/src/app/reservations/reservations.component.ts`
- `app_admin/src/app/services/api-config.ts`
- `app_admin/src/app/services/reservation-data.service.spec.ts`
- `app_admin/src/app/services/reservation-data.service.ts`
- `app_admin/src/app/testing/reservation-fixtures.ts`
- `app_admin/src/app/testing/test-helpers.ts`
- `app_admin/src/app/utils/admin.guard.spec.ts`
- `app_admin/src/app/utils/admin.guard.ts`
- `app_admin/src/app/utils/api-error.ts`
- `app_admin/src/app/utils/reservation-form.spec.ts`
- `app_admin/src/app/utils/reservation-form.ts`
- `app_admin/src/app/utils/trip-form.spec.ts`
- `app_admin/src/app/utils/trip-form.ts`
- `app_api/algorithms/min-heap.js`
- `app_api/config/environment.js`
- `app_api/controllers/availability.js`
- `app_api/controllers/reservations.js`
- `app_api/middleware/authentication.js`
- `app_api/middleware/errors.js`
- `app_api/models/reservation.js`
- `app_api/services/availability.js`
- `app_api/services/reservations.js`
- `app_api/services/trip-recommendations.js`
- `app_api/validation/authentication.js`
- `app_api/validation/reservations.js`
- `app_api/validation/search.js`
- `app_api/validation/trips.js`
- `docs/CHANGED_FILES.md`
- `docs/ENHANCEMENT_ONE.md`
- `docs/ENHANCEMENT_THREE.md`
- `docs/ENHANCEMENT_TWO.md`
- `docs/VERIFICATION.md`
- `docs/database-model.mmd`
- `docs/database-model.png`
- `docs/reservation-transaction.mmd`
- `docs/reservation-transaction.png`
- `public/css/trip-availability.css`
- `public/css/trip-search.css`
- `public/js/trip-availability.js`
- `scripts/reservations-demo.js`
- `scripts/set-admin.js`
- `tests/api.integration.test.js`
- `tests/configuration.test.js`
- `tests/customer-availability-page.test.js`
- `tests/customer-availability.test.js`
- `tests/demo-safety.test.js`
- `tests/min-heap.test.js`
- `tests/reservation-validation.test.js`
- `tests/reservations-standalone.integration.test.js`
- `tests/reservations.integration.test.js`
- `tests/search.integration.test.js`
- `tests/travel-page.test.js`
- `tests/trip-recommendations.test.js`

## Removed original files

None.


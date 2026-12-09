# Source Change Inventory

The CS 465 source in `original/travlr` is preserved unchanged. The lists below compare the delivered source, tests, configuration, and technical documentation. Installed dependencies, build/cache files, private configuration, and archived raw verification logs are not part of these inventories. No original source files are removed.

## This milestone versus the previous capstone enhancement

Four existing functional source files are modified: the trip API controller and route table, plus the customer Travel controller and template. The original CRUD/authentication contracts are retained; algorithm/validation/service modules, search styling, and four test suites are added. README and verification/design inventories are updated. Angular source, dependency manifests/lockfiles, schemas, authorization middleware, existing backend tests, and shared header/footer partials remain unchanged.

## Modified since Milestone Two

- `README.md`
- `app_api/controllers/trips.js`
- `app_api/routes/index.js`
- `app_server/controllers/travel.js`
- `app_server/views/travel.hbs`
- `docs/CHANGED_FILES.md`
- `docs/VERIFICATION.md`

## Added since Milestone Two

- `app_api/algorithms/min-heap.js`
- `app_api/services/trip-recommendations.js`
- `app_api/validation/search.js`
- `docs/ENHANCEMENT_TWO.md`
- `public/css/trip-search.css`
- `tests/min-heap.test.js`
- `tests/search.integration.test.js`
- `tests/travel-page.test.js`
- `tests/trip-recommendations.test.js`

Earlier raw Windows verification files remain archived outside this package; their factual summary is retained in `docs/VERIFICATION.md`. This packaging choice does not remove or change application source.

## Cumulative changes versus the CS 465 original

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
- `app_admin/src/app/forbidden/forbidden.component.spec.ts`
- `app_admin/src/app/forbidden/forbidden.component.ts`
- `app_admin/src/app/services/api-config.ts`
- `app_admin/src/app/testing/test-helpers.ts`
- `app_admin/src/app/utils/admin.guard.spec.ts`
- `app_admin/src/app/utils/admin.guard.ts`
- `app_admin/src/app/utils/api-error.ts`
- `app_admin/src/app/utils/trip-form.spec.ts`
- `app_admin/src/app/utils/trip-form.ts`
- `app_api/algorithms/min-heap.js`
- `app_api/config/environment.js`
- `app_api/middleware/authentication.js`
- `app_api/middleware/errors.js`
- `app_api/services/trip-recommendations.js`
- `app_api/validation/authentication.js`
- `app_api/validation/search.js`
- `app_api/validation/trips.js`
- `docs/CHANGED_FILES.md`
- `docs/ENHANCEMENT_ONE.md`
- `docs/ENHANCEMENT_TWO.md`
- `docs/VERIFICATION.md`
- `public/css/trip-search.css`
- `scripts/set-admin.js`
- `tests/api.integration.test.js`
- `tests/configuration.test.js`
- `tests/min-heap.test.js`
- `tests/search.integration.test.js`
- `tests/travel-page.test.js`
- `tests/trip-recommendations.test.js`

## Removed original files

None.


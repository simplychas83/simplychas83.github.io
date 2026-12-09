# Verification Report

**Project:** Travlr Getaways — Software Design and Engineering Enhancement  
**Verification date:** November 15, 2026  
**Manual reviewer:** Chastity Keniston

## Local environment

Recorded tools: Windows, Node.js **v24.20.0**, npm **11.19.0**, and Chrome Headless **157.0.0.0**. Karma reports the platform label as Windows 10; that label is not a separate operating-system inspection.

Node 24 is outside Angular 17's supported Node range. The successful results below describe this specific local run, not a supported production deployment configuration.

## Automated results

- **Backend:** 125 tests passed in 2 suites, with zero failed or pending tests. The Jest JSON reports `success: true`. The recorded backend exit code is **0**.
- **Angular build:** `Application bundle generation complete` is recorded in the build log. The local checklist records build exit code **0**.
- **Angular tests:** all **82 tests passed**, with `Executed 82 of 82 SUCCESS` and `TOTAL: 82 SUCCESS` in the Karma log. The result is established by that test summary; a separate Angular test process exit code was not retained in the submitted evidence.

The backend suite uses Supertest and a temporary MongoDB test process. It overrides the normal database connection and checks the isolated database identity before fixture cleanup. It does not reset the normal `travlr` database. Angular tests use simulated HTTP responses and isolated browser storage; they are not live-database end-to-end tests.

Node experimental-module and Mongoose deprecation warnings are retained in the backend log. PowerShell also renders some progress/warning output through its error stream. These messages did not prevent the recorded successful test and build outcomes.

## Manual acceptance results

The reviewer confirmed successful completion of the local browser, Postman, and Compass walkthrough. The following are recorded manual observations, not automated end-to-end assertions:

- Logged-out browsing displayed trips without Add/Edit controls; direct maintenance routes redirected to login.
- The promoted administrator could log in, see controls, add a labeled practice trip, and edit it. Refresh and Compass checks confirmed persistence, and the edit form loaded the stored date.
- A negative price was rejected without changing the saved price.
- The Express customer travel page continued to display database trip data.
- A newly registered customer could browse, but maintenance controls were absent and direct administrator routes were denied.
- Public trip GET returned **200**; unauthenticated POST returned **401**; customer-token POST returned **403**, with no denied record saved.
- An administrator-token POST with invalid trip input returned **400**, with no record created.

These checks used the reviewer's configured local database. Practice trips and test accounts remain local records; database contents and credentials are not exported in the source package. No manual screenshots are included.

## Supporting evidence

The machine-generated local files are preserved without editing under `verification/local-windows-20261115-164121/`:

- `run-info.txt`
- `backend-results.json`
- `backend-log.txt`
- `angular-build-log.txt`
- `angular-test-log.txt`

This delivery contains the current Windows evidence. Historical development-run logs and screenshots are archived separately. Local paths, warning formatting, and original text encoding remain in the supplied Windows logs.

## Limitations

Passing tests and focused manual checks are not a production security audit, comprehensive penetration test, or complete browser/device compatibility assessment. Dependency audit findings, stronger password parameters, transport security, rate limiting, token revocation, and browser-token storage hardening remain separate work. Reproduce checks after functional changes.

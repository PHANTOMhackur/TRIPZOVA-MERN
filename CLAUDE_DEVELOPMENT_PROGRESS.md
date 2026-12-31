# Development progress — 31 December 2026 (Claude)

## Fixed
- Online money is counted in the cash limit, cancellation refunds, no-show refunds, outstanding totals and trip records (`engine.js`, `ownerOps.js`, `governance.js`, `customer.js`).
- A payment captured after cancellation or repricing is recorded, and any excess becomes a refund obligation (`paymentRoutes.js`).
- Partial Google outage: offers report how many vehicles could not be checked, and the page says so.
- Demo site: checkout failed because its state cookie passed 4096 bytes. Now compressed and trimmed. Trip, records, saved items, vehicle and operator pages return the real API's shapes.
- A rendering fault shows a recovery screen instead of a blank page.

## Redesigned
- 3D hero, home page sections, ride results, one colour set, admin record tables, sidebar, motion with reduced-motion support.

## Verified here
- Server tests without a database: 69 of 95 passed. The other 26 could not start (24 need MongoDB, 2 need Vite).
- Demo app in Chrome: sign-in, search, quote, hold, booking and trip at 1440 and 390 px. 79 pages for four roles at 11 widths, 869 checks, no script error and no horizontal overflow.

## Not verified
- The payment fixes against MongoDB (new test in `tranche11.test.js`), the Vite production build, Edge browser suites, Firefox/Safari, real phones, frame rate on real GPUs, live Google and Razorpay.

## Still open
- Requirement register: 13 missing and 129 partial workflows (`REMAINING_REQUIREMENTS.md`).
- Refunds cover a full payment only; when a cancellation fee applies, a partial refund still needs building.

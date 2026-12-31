# Remaining requirements — through Phase 5C

Do not deploy or enable live payments based on the local regression run. This register supersedes the original P/M estimates in [FEATURE_CHECKLIST.md](FEATURE_CHECKLIST.md). [Phase 5B evidence](PHASE_5B_PROGRESS.md) describes tested contracts. [Phase 5C evidence](PHASE_5C_PROGRESS.md) covers the customer review. No production records were inspected.

## Release gates, grouped by dependency

1. **Security and data (foundation / Phase 1).** Review all remaining public legacy assets and aliases, restrict static serving, verify production origins, TLS, proxy trust, cookie boundaries, distributed rate limits, MFA key custody, private enrollment handoff, recovery and audited break-glass procedures. Independently verify the production index plan, backups, restore, duplicate reconciliation, migration dry run, rollback and monitoring. Do not execute a migration from this register.
2. **Inventory (Phase 2).** Sign off on service matrices, allowed journeys and timing, rate/commission/fee schedules, quote, hold and response expiry, duty, buffers and cash rules. Reconcile historic registrations, commitments and legacy bookings. Exercise multi-instance contention, job outage recovery, routing refresh, expired offers, replacement, overruns and high-volume queries. Approved dynamic areas support request-scoped route calculation. Validate real operator coverage before activation.
3. **Customer (Phase 5C).** Verify real provider identity changes, address lookup, tour and review administration, campaign approvals, full lifecycle navigation and accessibility. See rows 1-89 for individual gaps.
4. **Partner / driver (Phase 4).** Complete onboarding and secure file intake for pending applicants, evidence review criteria, appeals and expiry enforcement. Finish branch-aware dispatch, full calendar, operational history beyond summary limits, review replies, promotions, directory and driver income rules. Confirm real-device navigation, GPS refusal, stationary controls, safe synchronization and notification delivery. Test concurrent archive/reassignment and reinstatement with realistic branch structures.
5. **Admin / support (Phases 5–5B).** Configure a vetted scanner, retention policy and private store; scan historical files before importing. Verify encrypted backups, deletion and legal holds. Extend the PNG-only adapter if other formats are approved. Finalize SLA ownership, overdue escalation, provider contracts and staffed emergency procedures. No live emergency dispatch. Review authorization for evidence and personal data, signed-off rejection reasons, access reporting, backlog triage, case retention and long conversations. Validate large financial exports, adjustments, reporting periods, timezone and approval thresholds. Test every scoped UI path, including lost access and recovery while editing.
6. **Payments.** Sandbox controls only. Require independent reconciliation, accounting, compliance and release review before considering live activation. No live approval has been given.
7. **Design and QA.** Accept against the original brand palette, locally bundled Inter, responsive workflows and accessibility, not design-file dimensions. Keyboard, zoom, assistive technology and real-device QA remain release work.

## Shared acceptance requirements (checklist lines 194–200)

| Requirement | Classification | Gap |
|---|---|---|
| Customer entry points, aliases, safe return and deep links | Partially implemented | Several proposed detail routes and legacy aliases lack parity. |
| Partner, driver and admin route families | Partially implemented | Shared workspace views are not every named screen. |
| Shared controls and state recovery | Partially implemented | Focus, unknown-write retries, file progress, receipts and stale form coverage. |
| Explore and checkout | Partially implemented | Pin mapping, wider filter coverage, campaign approval and full package checkout tests. |
| Trip controls, help and chatbot | Partially implemented | Chatbot and support tested; sharing tested; live tracking unavailable and review UI needs full lifecycle tests. |
| Operations and driver safety | Partially implemented | Appeals, GPS, backup dispatch and operational evidence coverage. |
| Every action, three widths and accessibility | Partially implemented | See LATEST_REMEDIATION_PROGRESS.md for browser evidence and gaps. |

## All 176 functional entries

Status covers functional behavior, not pixel parity. “Implemented and tested” is limited to exercised core workflows; missing secondary paths are conservatively marked partial. Provider blocks do not imply a completed integration. The original register remains authoritative for the full action text.

- Implemented and tested: 11
- Partially implemented: 129
- Blocked by external integration: 10
- Missing: 13
- Implemented but unverified: 8
- Blocked by business policy approval: 5

| ID | Area / screen | Classification | Evidence or remaining gap |
|---:|---|---|---|
| 1 | Explore/home - Where to? | Implemented and tested | Home planner → results and scheduled search exercised in browser; unavailable catalog does not invent routes. |
| 2 | Explore/service - Choose your trip | Partially implemented | Trip selection and saved route reuse exist; not every service/route combination exercised. |
| 3 | Explore/places - Choose pickup | Partially implemented | Google Places selection, pin UI and server-verified India coverage implemented. Restricted-key live verification pending. |
| 4 | Explore/location - Location unavailable | Partially implemented | Manual fallback and permission-based location available. Device denial, poor GPS and provider recovery need field testing. |
| 5 | Explore/saveplace - Save a place | Implemented and tested | Places → home save, reload and reuse in browser; owner boundary and mutation tests. Service areas only. |
| 6 | Explore/flight - Airport transfer | Partially implemented | Scheduled car search; no flight-specific lookup or flight-change handling. |
| 7 | Explore/schedule - Plan an outstation trip | Partially implemented | Scheduled search and stop editor tested; not a distinct outstation flow. |
| 8 | Explore/round - Round trip | Partially implemented | Return time and route pricing supported; round-trip date edits not browser tested. |
| 9 | Explore/roundquote - Return journey quote | Blocked by external integration | Server quote exists; online payment is off. |
| 10 | Explore/rounddone - Return trip booked | Partially implemented | Shared trip record after reservation; no paid return confirmation. |
| 11 | Explore/multi - Build your route | Implemented and tested | Keyboard stop reorder and comparison exercised in Edge. HTTP fixtures cover Google stop IDs, server road legs and a competing hold. |
| 12 | Explore/quote - Quote requested | Partially implemented | Synchronous quote and route editing; no asynchronous quote inbox. |
| 13 | Explore/rental - Hourly rental | Partially implemented | Rental packages depend on policy; full selection and back path unverified. |
| 14 | Explore/rentpay - Confirm rental | Partially implemented | Shared checkout with package data; package edit and reconfirm untested. |
| 15 | Explore/rentdone - Rental confirmed | Partially implemented | Trips and help available; no rental-specific confirmation test. |
| 16 | Explore/tours - Explore Gujarat | Implemented and tested | Published tour list → itinerary tested with isolated dated inventory; no seeded live listings. |
| 17 | Explore/tour - Dumas Beach escape | Partially implemented | Itinerary → priced checkout tested; full package submission tested at API level only. |
| 18 | Explore/tourdone - Tour reserved | Partially implemented | Shared booking and cancellation engine; post-tour confirmation navigation unverified. |
| 19 | Explore/results - Cars near Rander | Implemented and tested | Browser selects an actual offer; inventory conflict handled on hold. |
| 20 | Explore/filter - Filter rides | Partially implemented | Server passenger, bag, price, category, model and attribute filters; reset and combined pagination need tests. |
| 21 | Explore/compare - Compare fares | Partially implemented | Per-page fare/capacity sort and side-by-side comparison, with approved photos when supplied. Cross-page sorting not implemented. |
| 22 | Explore/empty - No cars nearby | Partially implemented | Separate coverage, verification failure and no eligible inventory states. Pagination is page-local. |
| 23 | Explore/out - Surat to Mumbai | Implemented and tested | Results → exact vehicle view tested; pricing depends on journey. |
| 24 | Explore/compareout - Compare operators | Partially implemented | Comparison includes operator and fare; operator-specific navigation not exhaustively tested. |
| 25 | Explore/car - Innova Crysta | Partially implemented | Vehicle detail and favourite tested. Offer images use returned photos, not stock vehicle claims. |
| 26 | Explore/operator - Coast Travels | Partially implemented | Operator directory and scoped saves; business metadata and archived-state UI coverage limited. |
| 27 | Explore/ratings - Passenger reviews | Partially implemented | Moderated aggregates and paged feedback; public review navigation unverified in browser. |
| 28 | Explore/checkout - Review and pay | Partially implemented | Cash checkout with quote expiry, hold contention, passenger consent and booking replay exercised. No live payment. |
| 29 | Explore/passenger - Passenger details | Implemented and tested | Other-passenger consent → booking exercised; private fields excluded from shared status and restricted by API. |
| 30 | Explore/coupon - Available offers | Blocked by business policy approval | Fixture-only discounts and concurrent redemption tested; owner must approve campaigns and stacking. |
| 31 | Explore/payment - Payment method | Partially implemented | Cash remains the booking method. Demo and test transactions are isolated and disabled in production. |
| 32 | Explore/pending - Verifying payment | Partially implemented | Checkout signature is not capture. Signed exact-amount INR capture and duplicate delivery tested; test-provider reconciliation not exercised externally. |
| 33 | Explore/failed - Payment failed | Partially implemented | Demo failure and retry exercised. Ambiguous test-provider writes remain reserved pending finance reconciliation. |
| 34 | Explore/confirmed - Booking confirmed | Partially implemented | Booking details, history and status exist; not a payment confirmation. |
| 35 | Explore/contact - Contact TRIPZOVA | Partially implemented | Contact and help cases exist; inquiry-to-thread return unverified. |
| 36 | Explore/policy - Cancellation terms | Partially implemented | Cancellation terms depend on quote; complete policy navigation needs verification. |
| 37 | Explore/terms - Terms and privacy | Blocked by business policy approval | Approved legal copy and versioned consent text required. |
| 38 | Explore/economy - Economy | Partially implemented | Economy: compare eligible vehicles and request booking; no model-specific fixture journey. |
| 39 | Explore/matcheconomy - Finding a driver | Partially implemented | Economy: real pending/assignment status; no synthetic match or dedicated no-match test. |
| 40 | Explore/meeteconomy - Driver arriving | Partially implemented | Economy: conditional contact, PIN and support; driver alone starts after verification. Arrival flow not browser verified. |
| 41 | Explore/rideeconomy - Airport bound | Partially implemented | Economy: active timeline and safety help; no GPS feed. Completion requires driver action. |
| 42 | Explore/paideconomy - Ride complete | Partially implemented | Economy: completed bookings permit feedback and cases; no automatic paid assertion or full model journey. |
| 43 | Explore/dzire - Dzire | Partially implemented | Dzire: compare eligible vehicles and request booking; no model-specific fixture journey. |
| 44 | Explore/matchdzire - Finding a driver | Partially implemented | Dzire: real pending/assignment status; no synthetic match or dedicated no-match test. |
| 45 | Explore/meetdzire - Driver arriving | Partially implemented | Dzire: conditional contact, PIN and support; driver alone starts after verification. Arrival flow not browser verified. |
| 46 | Explore/ridedzire - Airport bound | Partially implemented | Dzire: active timeline and safety help; no GPS feed. Completion requires driver action. |
| 47 | Explore/paiddzire - Ride complete | Partially implemented | Dzire: completed bookings permit feedback and cases; no automatic paid assertion or full model journey. |
| 48 | Explore/innova - Innova Crysta | Partially implemented | Innova: compare eligible vehicles and request booking; no model-specific fixture journey. |
| 49 | Explore/matchinnova - Finding a driver | Partially implemented | Innova: real pending/assignment status; no synthetic match or dedicated no-match test. |
| 50 | Explore/meetinnova - Driver arriving | Partially implemented | Innova: conditional contact, PIN and support; driver alone starts after verification. Arrival flow not browser verified. |
| 51 | Explore/rideinnova - Airport bound | Partially implemented | Innova: active timeline and safety help; no GPS feed. Completion requires driver action. |
| 52 | Explore/paidinnova - Ride complete | Partially implemented | Innova: completed bookings permit feedback and cases; no automatic paid assertion or full model journey. |
| 53 | Account/login - Welcome back | Implemented and tested | Login → authenticated account and sign-out exercised; API rejects invalid sessions. |
| 54 | Account/register - Create account | Blocked by external integration | Verified fixture signup only; provider delivery unavailable. |
| 55 | Account/otp - Verify your mobile | Blocked by external integration | OTP binding and replay tested with mocks; real device verification blocked. |
| 56 | Account/expired - Code expired | Blocked by external integration | Expiry and resend need provider acceptance and device tests. |
| 57 | Account/forgot - Recover account | Blocked by external integration | Recovery mail mocked; no delivery assurance. |
| 58 | Account/reset - Set new password | Blocked by external integration | One-use reset and session revocation tested; real recovery link delivery unavailable. |
| 59 | Account/google - Choose account type | Blocked by external integration | Google role completion uses fixture identity; real OAuth disabled here. |
| 60 | Account/welcome - Google sign-in complete | Blocked by external integration | Callback proof single-use tested; live welcome redirect unverified. |
| 61 | Account/account - Your travel dashboard | Partially implemented | Private dashboard links to planner and help; full return paths untested. |
| 62 | Account/profile - Profile settings | Partially implemented | Profile editing and sign-out exist; provider contact reverification outstanding. |
| 63 | Account/privacy - Privacy and sharing | Partially implemented | Privacy controls exist; consent history and all sharing defaults not verified. |
| 64 | Account/delete - Delete your account? | Partially implemented | Request only, retained history; no approved purge or complete resolution workflow. |
| 65 | Account/alerts - Notification settings | Implemented and tested | Notifications → in-app preference persisted in browser and tested on API; external channels disabled. |
| 66 | Account/messages - Notification centre | Partially implemented | Notice history exists; not every notice links to a specific trip. |
| 67 | Account/favorites - Saved operators | Partially implemented | Scoped favourites and vehicle persistence tested; operator suspension and restore need browser coverage. |
| 68 | Account/rewards - Wallet and rewards | Blocked by business policy approval | Rewards disabled; credit eligibility, expiry and accounting require approval. |
| 69 | Account/trips - My trips | Partially implemented | Booking list and new trip links; complete upcoming/past navigation not retested. |
| 70 | Account/manage - Manage booking | Implemented and tested | Detail → status → back tested; private controls and API versions enforced. |
| 71 | Account/modify - Change your pickup | Partially implemented | Ordinary journey change proposals only; no repricing of tours or discounted bookings. |
| 72 | Account/request - Awaiting operator | Partially implemented | Pending status and trip links; proposal timeout recovery needs browser tests. |
| 73 | Account/replacement - Replacement offer | Partially implemented | Versioned replacement actions exist; decline and refund follow-up incomplete. |
| 74 | Account/changed - Vehicle updated | Implemented but unverified | Accepted vehicle appears in trip data; verify customer return and contact after change. |
| 75 | Account/cancel - Cancel this trip? | Partially implemented | Cancellation and obligations recorded; no online refund execution. |
| 76 | Account/refund - Refund tracker | Partially implemented | Approved full-attempt cancellation refunds only. No real refunds; partial-amount workflow outstanding. |
| 77 | Account/invoice - Advance receipt | Blocked by external integration | Downloadable booking summary only; no gateway receipt or tax invoice. |
| 78 | Account/pickup - Meet your driver | Partially implemented | Conditional driver disclosure and pickup PIN; no live approach map. |
| 79 | Account/noshow - Cannot find driver | Partially implemented | Trip-linked no-show reporting; no automatic replacement search. |
| 80 | Account/active - On your way | Partially implemented | Active timeline, private help and record access; no live tracking. |
| 81 | Account/share - Share this trip | Implemented and tested | Browser creates restricted link and revokes it; API expiry and owner checks tested. |
| 82 | Account/receipt - Airport ride receipt | Partially implemented | Acknowledged cash history and review action; no online receipt. |
| 83 | Account/review - How was the trip? | Implemented but unverified | Completion eligibility, moderation and reporting API tested; customer review form needs end-to-end browser coverage. |
| 84 | Account/safety - Private safety help | Partially implemented | Private safety reporting available; emergency response not connected. |
| 85 | Account/private - Private case opened | Partially implemented | Owner-linked case status; reply and back-to-trip journey needs verification. |
| 86 | Account/breakdown - Breakdown support | Partially implemented | Breakdown case linked to trip; no automated replacement. |
| 87 | Account/support - Help centre | Partially implemented | Help, chatbot and case intake exist; complete escalation routes not verified. |
| 88 | Account/report - Report an issue | Partially implemented | Trip-specific complaints and safety cases; live attachments disabled. |
| 89 | Account/ticket - Support case 819 | Implemented but unverified | Case history and replies available; customer thread navigation not fully exercised. |
| 90 | Traveller/fleet - Operations overview | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 91 | Traveller/join - Become a partner | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 92 | Traveller/owner - Owner driver setup | Missing | No complete corresponding workflow. Do not substitute a static page, summary or support case. |
| 93 | Traveller/documents - Verify your business | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 94 | Traveller/await - Application submitted | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 95 | Traveller/permit - Replace expired permit | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 96 | Traveller/bookings - Booking calendar | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 97 | Traveller/offline - Reserve offline time | Partially implemented | Core action tested; complete alternate action, navigation or exception handling has not been demonstrated. |
| 98 | Traveller/available - Time slot available | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 99 | Traveller/conflict - Schedule conflict | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 100 | Traveller/dispatch - Dispatch details | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 101 | Traveller/assign - Assign a driver | Partially implemented | Core action tested; complete alternate action, navigation or exception handling has not been demonstrated. |
| 102 | Traveller/assigned - Driver assigned | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 103 | Traveller/change - Pickup change request | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 104 | Traveller/replace - Substitute vehicle | Partially implemented | Core action tested; complete alternate action, navigation or exception handling has not been demonstrated. |
| 105 | Traveller/pcancel - Operator cancellation | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 106 | Traveller/vehicles - Fleet availability | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 107 | Traveller/addcar - List a vehicle | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 108 | Traveller/pricing - Set vehicle prices | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 109 | Traveller/vehicle - Vehicle profile | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 110 | Traveller/maintenance - Block vehicle time | Partially implemented | Core action tested; complete alternate action, navigation or exception handling has not been demonstrated. |
| 111 | Traveller/drivers - Driver register | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 112 | Traveller/adddriver - Invite a driver | Partially implemented | Shared commands and views exist, but the dedicated screen and both actions are not fully covered. |
| 113 | Traveller/earnings - Earnings and payouts | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 114 | Traveller/payout - Settlement details | Blocked by business policy approval | Needs signed-off terms, retention or settlement rules. Existing requests or ledger information are not execution. |
| 115 | Traveller/customers - Customer directory | Missing | No complete corresponding workflow. Do not substitute a static page, summary or support case. |
| 116 | Traveller/feedback - Business reviews | Missing | No complete corresponding workflow. Do not substitute a static page, summary or support case. |
| 117 | Traveller/reply - Reply to a review | Missing | No complete corresponding workflow. Do not substitute a static page, summary or support case. |
| 118 | Traveller/offers - Create an offer | Missing | No complete corresponding workflow. Do not substitute a static page, summary or support case. |
| 119 | Traveller/analytics - Monthly performance | Missing | No complete corresponding workflow. Do not substitute a static page, summary or support case. |
| 120 | Traveller/settings - Business settings | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 121 | Traveller/business - Business profile | Implemented but unverified | Relevant route, command or form exists. Both actions have not been independently verified in the browser. |
| 122 | Traveller/staff - Team access | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 123 | Traveller/notices - Operator alerts | Partially implemented | Operations workspace, command or review exists. Complete onboarding, conflict resolution, dispatch, statement and secondary paths still need validation. |
| 124 | Traveller/psupport - Operator support | Partially implemented | Shared commands and views exist, but the dedicated screen and both actions are not fully covered. |
| 125 | Driver/shift - Driver home | Partially implemented | Driver shift creation, declared work and support exercised in Edge. No real-time dispatch claims. |
| 126 | Driver/gps - Location access | Blocked by external integration | Requires a verified provider, real-device permission flow or sandbox payments; mocks are not live verification. |
| 127 | Driver/off - Off duty | Partially implemented | Shift, assignment, trip and case controls exist; location, live dispatch delivery and dedicated incident states are incomplete. |
| 128 | Driver/offer - City ride request | Implemented but unverified | Relevant route, command or form exists. Both actions have not been independently verified in the browser. |
| 129 | Driver/approach - Navigate to pickup | Partially implemented | Shift, assignment, trip and case controls exist; location, live dispatch delivery and dedicated incident states are incomplete. |
| 130 | Driver/pin - Verify pickup | Partially implemented | Core action tested; complete alternate action, navigation or exception handling has not been demonstrated. |
| 131 | Driver/wait - Passenger not found | Partially implemented | Shift, assignment, trip and case controls exist; location, live dispatch delivery and dedicated incident states are incomplete. |
| 132 | Driver/drive - Trip in progress | Partially implemented | Shift, assignment, trip and case controls exist; location, live dispatch delivery and dedicated incident states are incomplete. |
| 133 | Driver/drop - Complete drop-off | Partially implemented | Core action tested; complete alternate action, navigation or exception handling has not been demonstrated. |
| 134 | Driver/income - Driver earnings | Missing | No complete corresponding workflow. Do not substitute a static page, summary or support case. |
| 135 | Driver/next - Next scheduled trip | Partially implemented | Shift, assignment, trip and case controls exist; location, live dispatch delivery and dedicated incident states are incomplete. |
| 136 | Driver/incident - Driver assistance | Partially implemented | Shift, assignment, trip and case controls exist; location, live dispatch delivery and dedicated incident states are incomplete. |
| 137 | Driver/drivercase - Dispatch notified | Partially implemented | Shift, assignment, trip and case controls exist; location, live dispatch delivery and dedicated incident states are incomplete. |
| 138 | Admin/admin - Platform overview | Partially implemented | Core action tested; complete alternate action, navigation or exception handling has not been demonstrated. |
| 139 | Admin/users - Customer accounts | Partially implemented | Admin lists, approvals, schedule and event views exist; richer detail, evidence, exception and dispatch links remain. |
| 140 | Admin/user - Account review | Partially implemented | Admin lists, approvals, schedule and event views exist; richer detail, evidence, exception and dispatch links remain. |
| 141 | Admin/partners - Partner verification | Partially implemented | Admin lists, approvals, schedule and event views exist; richer detail, evidence, exception and dispatch links remain. |
| 142 | Admin/verify - Application OP 130 | Partially implemented | Admin lists, approvals, schedule and event views exist; richer detail, evidence, exception and dispatch links remain. |
| 143 | Admin/afleet - Vehicle verification | Partially implemented | Admin lists, approvals, schedule and event views exist; richer detail, evidence, exception and dispatch links remain. |
| 144 | Admin/approve - Approve vehicle | Partially implemented | Admin lists, approvals, schedule and event views exist; richer detail, evidence, exception and dispatch links remain. |
| 145 | Admin/adriver - Driver checks | Partially implemented | Admin lists, approvals, schedule and event views exist; richer detail, evidence, exception and dispatch links remain. |
| 146 | Admin/adminbook - All bookings | Partially implemented | Admin lists, approvals, schedule and event views exist; richer detail, evidence, exception and dispatch links remain. |
| 147 | Admin/detail - Booking TZ 2051 | Partially implemented | Admin lists, approvals, schedule and event views exist; richer detail, evidence, exception and dispatch links remain. |
| 148 | Admin/live - Live dispatch | Partially implemented | Admin lists, approvals, schedule and event views exist; richer detail, evidence, exception and dispatch links remain. |
| 149 | Admin/queue - Dispatch exceptions | Partially implemented | Admin lists, approvals, schedule and event views exist; richer detail, evidence, exception and dispatch links remain. |
| 150 | Admin/dispatchcase - Find backup driver | Missing | No complete corresponding workflow. Do not substitute a static page, summary or support case. |
| 151 | Admin/payments - Payment ledger | Partially implemented | Read models, reviewed settings, private cases and ledger corrections exist. External execution, broader reporting and integrated resolution flows are not complete. |
| 152 | Admin/finance - Settlement hold | Missing | No complete corresponding workflow. Do not substitute a static page, summary or support case. |
| 153 | Admin/reconcile - Payment mismatch | Partially implemented | Finance-scoped test reconciliation endpoint uses provider reads only. Provider and operational exception drills outstanding. |
| 154 | Admin/refunds - Refund approval | Partially implemented | Finance permission, elevated session, cancellation, overpayment and approved amount required. Dedicated approval UI and partial refunds outstanding. |
| 155 | Admin/settlements - Partner earnings | Partially implemented | Read models, reviewed settings, private cases and ledger corrections exist. External execution, broader reporting and integrated resolution flows are not complete. |
| 156 | Admin/settlement - Payout details | Blocked by business policy approval | Needs signed-off terms, retention or settlement rules. Existing requests or ledger information are not execution. |
| 157 | Admin/cases - Support inbox | Partially implemented | Read models, reviewed settings, private cases and ledger corrections exist. External execution, broader reporting and integrated resolution flows are not complete. |
| 158 | Admin/emergency - Private incident | Partially implemented | Shared commands and views exist, but the dedicated screen and both actions are not fully covered. |
| 159 | Admin/evidence - Investigate overcharge | Partially implemented | Read models, reviewed settings, private cases and ledger corrections exist. External execution, broader reporting and integrated resolution flows are not complete. |
| 160 | Admin/resolution - Record decision | Partially implemented | Read models, reviewed settings, private cases and ledger corrections exist. External execution, broader reporting and integrated resolution flows are not complete. |
| 161 | Admin/moderation - Review moderation | Missing | No complete corresponding workflow. Do not substitute a static page, summary or support case. |
| 162 | Admin/atours - Manage tours | Missing | No complete corresponding workflow. Do not substitute a static page, summary or support case. |
| 163 | Admin/edittour - Tour details | Missing | No complete corresponding workflow. Do not substitute a static page, summary or support case. |
| 164 | Admin/reports - Platform reports | Partially implemented | Read models, reviewed settings, private cases and ledger corrections exist. External execution, broader reporting and integrated resolution flows are not complete. |
| 165 | Admin/controls - Platform settings | Partially implemented | Read models, reviewed settings, private cases and ledger corrections exist. External execution, broader reporting and integrated resolution flows are not complete. |
| 166 | Admin/roles - Staff permissions | Partially implemented | Core action tested; complete alternate action, navigation or exception handling has not been demonstrated. |
| 167 | Admin/rules - Pricing policies | Partially implemented | Core action tested; complete alternate action, navigation or exception handling has not been demonstrated. |
| 168 | Admin/campaign - Create campaign | Missing | No complete corresponding workflow. Do not substitute a static page, summary or support case. |
| 169 | Admin/broadcast - Notification centre | Partially implemented | Read models, reviewed settings, private cases and ledger corrections exist. External execution, broader reporting and integrated resolution flows are not complete. |
| 170 | Admin/health - Service health | Implemented but unverified | Relevant route, command or form exists. Both actions have not been independently verified in the browser. |
| 171 | Admin/audit - Activity log | Implemented but unverified | Relevant route, command or form exists. Both actions have not been independently verified in the browser. |
| 172 | System/offlineweb - You are offline | Partially implemented | Fallback states exist but all retry, switch-account, cancellation and recovery paths have not been exercised. |
| 173 | System/missing - Page not found | Implemented but unverified | Relevant route, command or form exists. Both actions have not been independently verified in the browser. |
| 174 | System/denied - Access restricted | Partially implemented | Fallback states exist but all retry, switch-account, cancellation and recovery paths have not been exercised. |
| 175 | System/loading - Finding available cars | Partially implemented | Fallback states exist but all retry, switch-account, cancellation and recovery paths have not been exercised. |
| 176 | System/error - Route unavailable | Partially implemented | Provider failures and unsupported areas distinguished in HTTP tests; recovery under sustained provider outage remains open. |


All 176 identifiers checked. Unchanged classifications retain earlier evidence; this is not a claim of 176 new tests. [Current remediation evidence](./LATEST_REMEDIATION_PROGRESS.md).

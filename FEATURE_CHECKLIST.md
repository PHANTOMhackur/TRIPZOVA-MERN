# TRIPZOVA · Screen and feature register

29 Dec 2026 · [Local verification](SYSTEM_ARCHITECTURE.md) · [Contracts](API_SPECIFICATION.md) · [Release gates](IMPLEMENTATION_PLAN.md)

Working specification 1.0 (26 Dec, 45 pages), pp.34–45 supplies actions. [Figma](https://www.figma.com/design/ttegaKp8oZPMrpQpeynhDn) browser layer list: matched 176 IDs plus directory, menuExplore, menuAccount, menuTraveller, menuDriver, menuAdmin and menuSystem at **each** of 390/820/1440 (549 Studio labels). These seven are design navigation, not required production pages. MCP Starter quota prevented node inspection; browser Prototype view requested login. All widths remain unverified for visual parity, hidden states, hotspots, overlays, secondary destinations and actual wiring. No independent wireframe set established. Do not claim a tested prototype.

Additional observed layer families outside Studio (not additional approved requirements): City Studio includes Choose → Review → Finding → Pickup variants and no supply; compare explicit review vs Studio Find driver before choosing final navigation. Earlier Rider, Options, Desktop, Tablet, Driver, Traveller and Admin boards overlap Studio. Preserve as references pending design sign-off.

## How to use this register

P = partial local analogue, not parity; M = target workflow missing or not evidenced, even where a shell exists. No row is runtime verified. Last column proposes screen family / gap / access / API domain; use area + ID as test key, not one URL per modal. Titles and actions are simulated, including sample amounts, names and fixed records. Payment, start, drop and approval buttons must await authoritative state; never follow preview links as commands. Public discovery stops before reservation; login/recovery pages are guest-accessible, private cases require safety scope. See API for narrower mutation permissions.

|# Area/ID|View · action → target ID|Alternate|Implementation mapping|
|---|---|---|---|
|1 Explore/home|Where to? · Compare rides → results|Schedule a trip|search / P / public / GET offers|
|2 Explore/service|Choose your trip · Compare rides → results|Saved routes|search / P / public / GET offers|
|3 Explore/places|Choose pickup · Confirm pin → home|Type an address|search / P / public / GET offers|
|4 Explore/location|Location unavailable · Try again → places|Enter address|search / P / public / GET offers|
|5 Explore/saveplace|Save a place · Save address → places|Discard|search / P / public / GET offers|
|6 Explore/flight|Airport transfer · Find airport cars → results|Change service|search / P / public / GET offers|
|7 Explore/schedule|Plan an outstation trip · Compare vehicles → out|Add stops|search / P / public / GET offers|
|8 Explore/round|Round trip · Check return fares → roundquote|One way|search / P / public / GET offers|
|9 Explore/roundquote|Return journey quote · Pay ₹3,000 → rounddone|Edit dates|search / P / public / GET offers|
|10 Explore/rounddone|Return trip booked · My trips → trips|Home|search / P / public / GET offers|
|11 Explore/multi|Build your route · Request a quote → quote|Remove stops|enquiry / M / customer / enquiries|
|12 Explore/quote|Quote requested · View messages → messages|Edit route|enquiry / M / customer / enquiries|
|13 Explore/rental|Hourly rental · Choose 8 hours → rentpay|Other services|rental / M / customer / quotes|
|14 Explore/rentpay|Confirm rental · Confirm rental → rentdone|Edit package|rental / M / customer / quotes|
|15 Explore/rentdone|Rental confirmed · My trips → trips|Help|rental / M / customer / quotes|
|16 Explore/tours|Explore Gujarat · Explore Dumas → tour|All services|tours / M / public + customer reserve / departures|
|17 Explore/tour|Dumas Beach escape · Reserve for ₹1,800 → tourdone|Other tours|tours / M / public + customer reserve / departures|
|18 Explore/tourdone|Tour reserved · My trips → trips|Contact us|tours / M / public + customer reserve / departures|
|19 Explore/results|Cars near Rander · Review Economy → economy|No cars nearby|results / P / public / offers|
|20 Explore/filter|Filter rides · Show 1 match → innova|Reset filters|results / P / public / offers|
|21 Explore/compare|Compare fares · Choose Innova → innova|All results|results / P / public / offers|
|22 Explore/empty|No cars nearby · Search again → results|Change pickup|results / P / public / offers|
|23 Explore/out|Surat to Mumbai · View exact car → car|Edit journey|results / P / public / offers|
|24 Explore/compareout|Compare operators · Choose Coast Travels → car|Back|results / P / public / offers|
|25 Explore/car|Innova Crysta · Review ₹7,500 fare → checkout|Compare|results / P / public / offers|
|26 Explore/operator|Coast Travels · Save operator → favorites|Vehicle details|supplier / M / public / operators|
|27 Explore/ratings|Passenger reviews · View vehicle → car|Operator profile|supplier / M / public / operators|
|28 Explore/checkout|Review and pay · Choose payment → payment|Cancellation rules|checkout / P / customer / quotes + holds|
|29 Explore/passenger|Passenger details · Save passenger → checkout|Cancel|checkout / P / customer / quotes + holds|
|30 Explore/coupon|Available offers · Continue without offer → checkout|Back|checkout / P / customer / quotes + holds|
|31 Explore/payment|Payment method · Pay ₹1,500 → confirmed|Payment processing|payment / M / customer / payments|
|32 Explore/pending|Verifying payment · Check status → confirmed|Payment failed|payment / M / customer / payments|
|33 Explore/failed|Payment failed · Check availability → out|Contact support|payment / M / customer / payments|
|34 Explore/confirmed|Booking confirmed · Manage trip → manage|View receipt|confirmation / P / customer / bookings|
|35 Explore/contact|Contact TRIPZOVA · Send inquiry → ticket|Help centre|contact / P / public / contact|
|36 Explore/policy|Cancellation terms · Return to booking → checkout|Read terms|terms / M / public / policies|
|37 Explore/terms|Terms and privacy · Back to account → account|Contact us|terms / M / public / policies|
|38 Explore/economy|Economy · Find driver → matcheconomy|Compare cars|city / M / customer to match / matches + bookings|
|39 Explore/matcheconomy|Finding a driver · Preview match → meeteconomy|No match|city / M / customer to match / matches + bookings|
|40 Explore/meeteconomy|Driver arriving · Start ride → rideeconomy|Get help|city / M / customer to match / matches + bookings|
|41 Explore/rideeconomy|Airport bound · Finish ride → paideconomy|Private support|city / M / customer to match / matches + bookings|
|42 Explore/paideconomy|Ride complete · Rate ride → review|Report issue|city / M / customer to match / matches + bookings|
|43 Explore/dzire|Dzire · Find driver → matchdzire|Compare cars|city / M / customer to match / matches + bookings|
|44 Explore/matchdzire|Finding a driver · Preview match → meetdzire|No match|city / M / customer to match / matches + bookings|
|45 Explore/meetdzire|Driver arriving · Start ride → ridedzire|Get help|city / M / customer to match / matches + bookings|
|46 Explore/ridedzire|Airport bound · Finish ride → paiddzire|Private support|city / M / customer to match / matches + bookings|
|47 Explore/paiddzire|Ride complete · Rate ride → review|Report issue|city / M / customer to match / matches + bookings|
|48 Explore/innova|Innova Crysta · Find driver → matchinnova|Compare cars|city / M / customer to match / matches + bookings|
|49 Explore/matchinnova|Finding a driver · Preview match → meetinnova|No match|city / M / customer to match / matches + bookings|
|50 Explore/meetinnova|Driver arriving · Start ride → rideinnova|Get help|city / M / customer to match / matches + bookings|
|51 Explore/rideinnova|Airport bound · Finish ride → paidinnova|Private support|city / M / customer to match / matches + bookings|
|52 Explore/paidinnova|Ride complete · Rate ride → review|Report issue|city / M / customer to match / matches + bookings|
|53 Account/login|Welcome back · Sign in → account|Create account|identity / P / public / auth|
|54 Account/register|Create account · Send code → otp|Already registered|identity / P / public / auth|
|55 Account/otp|Verify your mobile · Verify → account|Code expired|identity / P / public / auth|
|56 Account/expired|Code expired · Request new code → otp|Sign in|identity / P / public / auth|
|57 Account/forgot|Recover account · Send recovery link → reset|Sign in|identity / P / public / auth|
|58 Account/reset|Set new password · Save password → login|Request another link|identity / P / public / auth|
|59 Account/google|Choose account type · Continue as customer → welcome|Back|identity / P / public / auth|
|60 Account/welcome|Google sign-in complete · Open dashboard → account|Book a ride|identity / P / public / auth|
|61 Account/account|Your travel dashboard · Book another ride → home|Help centre|account / P / customer / me|
|62 Account/profile|Profile settings · Save profile → account|Sign out|account / P / customer / me|
|63 Account/privacy|Privacy and sharing · Save preferences → profile|Back|preferences / M / customer / me|
|64 Account/delete|Delete your account? · Manage booking → manage|Keep account|preferences / M / customer / me|
|65 Account/alerts|Notification settings · Save preferences → profile|Cancel|preferences / M / customer / me|
|66 Account/messages|Notification centre · View trips → trips|Settings|inbox / M / customer / notifications|
|67 Account/favorites|Saved operators · View operator → operator|Dashboard|saved / M / customer / me|
|68 Account/rewards|Wallet and rewards · Book a trip → home|Dashboard|saved / M / customer / me|
|69 Account/trips|My trips · Plan another trip → service|Dashboard|trips / P / customer / bookings|
|70 Account/manage|Manage booking · Request a change → modify|Review cancellation|trips / P / customer / bookings|
|71 Account/modify|Change your pickup · Send change request → request|Keep original|changes / M / customer / changes|
|72 Account/request|Awaiting operator · View trip → manage|Contact support|changes / M / customer / changes|
|73 Account/replacement|Replacement offer · Accept replacement → changed|Decline and refund|recovery / M / customer / replacements|
|74 Account/changed|Vehicle updated · My trips → trips|Contact operator|recovery / M / customer / replacements|
|75 Account/cancel|Cancel this trip? · Cancel and refund → refund|Keep booking|cancel / P / customer / cancellations|
|76 Account/refund|Refund tracker · Get payment help → support|My trips|money / M / customer / refunds + receipts|
|77 Account/invoice|Advance receipt · View booking → manage|Payment help|money / M / customer / refunds + receipts|
|78 Account/pickup|Meet your driver · View active ride → active|Driver missing|journey / M / participant / bookings + safety|
|79 Account/noshow|Cannot find driver · Find replacement → results|Private help|journey / M / participant / bookings + safety|
|80 Account/active|On your way · View receipt → receipt|Safety support|journey / M / participant / bookings + safety|
|81 Account/share|Share this trip · Confirm sharing → active|Cancel|journey / M / participant / bookings + safety|
|82 Account/receipt|Airport ride receipt · Rate your trip → review|Report an issue|journey / M / participant / bookings + safety|
|83 Account/review|How was the trip? · Submit rating → trips|Private report|feedback / M / customer / reviews|
|84 Account/safety|Private safety help · Request private help → private|Return to ride|help / M / participant / safety + cases|
|85 Account/private|Private case opened · View trip → active|Add details|help / M / participant / safety + cases|
|86 Account/breakdown|Breakdown support · View replacement → replacement|Safety team|help / M / participant / safety + cases|
|87 Account/support|Help centre · Create ticket → report|Dashboard|help / M / participant / safety + cases|
|88 Account/report|Report an issue · Submit report → ticket|Help centre|help / M / participant / safety + cases|
|89 Account/ticket|Support case 819 · View trips → trips|Reopen case|help / M / participant / safety + cases|
|90 Traveller/fleet|Operations overview · Add offline booking → offline|Sign up|operations / P / partner / dashboard|
|91 Traveller/join|Become a partner · Continue → documents|Sign in|onboarding / P / owner / applications|
|92 Traveller/owner|Owner driver setup · Continue → documents|Fleet registration|onboarding / P / owner / applications|
|93 Traveller/documents|Verify your business · Submit application → await|Update permit|onboarding / P / owner / applications|
|94 Traveller/await|Application submitted · View update request → permit|Back to application|onboarding / P / owner / applications|
|95 Traveller/permit|Replace expired permit · Resubmit → await|Documents|onboarding / P / owner / applications|
|96 Traveller/bookings|Booking calendar · Add offline ride → offline|Manage fleet|schedule / P / dispatch / calendar|
|97 Traveller/offline|Reserve offline time · Check availability → available|Conflicting times|allocation / M / dispatch / blocks + assignments|
|98 Traveller/available|Time slot available · Save reservation → bookings|Edit slot|allocation / M / dispatch / blocks + assignments|
|99 Traveller/conflict|Schedule conflict · Choose another time → offline|View calendar|allocation / M / dispatch / blocks + assignments|
|100 Traveller/dispatch|Dispatch details · View assignment → assign|Cancel service|allocation / M / dispatch / blocks + assignments|
|101 Traveller/assign|Assign a driver · Assign Ravi → assigned|Add driver|allocation / M / dispatch / blocks + assignments|
|102 Traveller/assigned|Driver assigned · Booking calendar → bookings|Reassign|allocation / M / dispatch / blocks + assignments|
|103 Traveller/change|Pickup change request · Approve request → bookings|Offer another time|recovery / M / dispatch / changes + replacements|
|104 Traveller/replace|Substitute vehicle · Send offer → bookings|Cannot provide car|recovery / M / dispatch / changes + replacements|
|105 Traveller/pcancel|Operator cancellation · Confirm cancellation → bookings|Find replacement|recovery / M / dispatch / changes + replacements|
|106 Traveller/vehicles|Fleet availability · Add vehicle → addcar|Price rules|inventory / P / owner / vehicles + rates|
|107 Traveller/addcar|List a vehicle · Configure pricing → pricing|Cancel|inventory / P / owner / vehicles + rates|
|108 Traveller/pricing|Set vehicle prices · Save and review → vehicle|Manage offers|inventory / P / owner / vehicles + rates|
|109 Traveller/vehicle|Vehicle profile · Manage downtime → maintenance|Fleet|inventory / P / owner / vehicles + rates|
|110 Traveller/maintenance|Block vehicle time · Save block → vehicles|Cancel|workforce / M / dispatch / blocks + drivers|
|111 Traveller/drivers|Driver register · Add driver → adddriver|View calendar|workforce / M / dispatch / blocks + drivers|
|112 Traveller/adddriver|Invite a driver · Submit invite → drivers|Cancel|workforce / M / dispatch / blocks + drivers|
|113 Traveller/earnings|Earnings and payouts · View settlement → payout|Get support|finance / P / owner / statements|
|114 Traveller/payout|Settlement details · Earnings → earnings|Raise dispute|finance / P / owner / statements|
|115 Traveller/customers|Customer directory · View reviews → feedback|Overview|directory / P / owner / customers|
|116 Traveller/feedback|Business reviews · Respond to review → reply|Customers|reputation / M / owner / reviews|
|117 Traveller/reply|Reply to a review · Publish response → feedback|Cancel|reputation / M / owner / reviews|
|118 Traveller/offers|Create an offer · Save offer → settings|Cancel|growth / M / owner / campaigns + reports|
|119 Traveller/analytics|Monthly performance · View earnings → earnings|Overview|growth / M / owner / campaigns + reports|
|120 Traveller/settings|Business settings · Save settings → fleet|Sign out|settings / P / owner / profile|
|121 Traveller/business|Business profile · Save profile → settings|Cancel|settings / P / owner / profile|
|122 Traveller/staff|Team access · Send invite → settings|Cancel|team / M / owner / memberships + notifications + cases|
|123 Traveller/notices|Operator alerts · View bookings → bookings|Settings|team / M / owner / memberships + notifications + cases|
|124 Traveller/psupport|Operator support · Submit ticket → notices|Cancel|team / M / owner / memberships + notifications + cases|
|125 Driver/shift|Driver home · See request → offer|End shift|duty / M / driver / shifts + presence|
|126 Driver/gps|Location access · Retry location → shift|Stay offline|duty / M / driver / shifts + presence|
|127 Driver/off|Off duty · Go online → shift|Sign out|duty / M / driver / shifts + presence|
|128 Driver/offer|City ride request · Accept ride → approach|Decline|execution / M / driver / assignments|
|129 Driver/approach|Navigate to pickup · I have arrived → pin|Need assistance|execution / M / driver / assignments|
|130 Driver/pin|Verify pickup · Verify and start → drive|Passenger missing|execution / M / driver / assignments|
|131 Driver/wait|Passenger not found · Request review → incident|Passenger arrived|execution / M / driver / assignments|
|132 Driver/drive|Trip in progress · Confirm arrival → drop|Emergency|execution / M / driver / assignments|
|133 Driver/drop|Complete drop-off · Confirm drop → income|Report payment issue|execution / M / driver / assignments|
|134 Driver/income|Driver earnings · Back to shift → shift|Report issue|earnings / M / driver / statements|
|135 Driver/next|Next scheduled trip · Keep scheduled ride → shift|Contact dispatcher|assistance / M / driver / assignments + cases|
|136 Driver/incident|Driver assistance · Notify dispatch → drivercase|Return to shift|assistance / M / driver / assignments + cases|
|137 Driver/drivercase|Dispatch notified · View status → off|Contact support|assistance / M / driver / assignments + cases|
|138 Admin/admin|Platform overview · Open dispatch → live|Audit log|oversight / P / admin / dashboard + users|
|139 Admin/users|Customer accounts · Inspect account → user|Dashboard|oversight / P / admin / dashboard + users|
|140 Admin/user|Account review · Review evidence → cases|All customers|oversight / P / admin / dashboard + users|
|141 Admin/partners|Partner verification · Review application → verify|Vehicle queue|verification / P / verifier / applications|
|142 Admin/verify|Application OP 130 · Request documents → audit|Partner queue|verification / P / verifier / applications|
|143 Admin/afleet|Vehicle verification · Inspect Dzire → approve|Driver checks|verification / P / verifier / applications|
|144 Admin/approve|Approve vehicle · Approve listing → audit|Return for changes|verification / P / verifier / applications|
|145 Admin/adriver|Driver checks · Request verification → audit|Fleet|driver-review / M / verifier / applications|
|146 Admin/adminbook|All bookings · Inspect TZ 2051 → detail|Live rides|desk / P / operations / bookings|
|147 Admin/detail|Booking TZ 2051 · Open case → cases|Bookings|desk / P / operations / bookings|
|148 Admin/live|Live dispatch · Resolve queue → queue|Safety desk|dispatch / M / operations / exceptions|
|149 Admin/queue|Dispatch exceptions · Contact operator → dispatchcase|Live map|dispatch / M / operations / exceptions|
|150 Admin/dispatchcase|Find backup driver · Escalate to operator → audit|Dispatch queue|dispatch / M / operations / exceptions|
|151 Admin/payments|Payment ledger · Reconcile pending → reconcile|Payouts|accounting / M / finance / reconciliation + refunds + payouts|
|152 Admin/finance|Settlement hold · View audit history → audit|Ledger|accounting / M / finance / reconciliation + refunds + payouts|
|153 Admin/reconcile|Payment mismatch · Check transactions → payments|Escalate|accounting / M / finance / reconciliation + refunds + payouts|
|154 Admin/refunds|Refund approval · Send for approval → audit|Dispute|accounting / M / finance / reconciliation + refunds + payouts|
|155 Admin/settlements|Partner earnings · View settlement → settlement|Ledger|accounting / M / finance / reconciliation + refunds + payouts|
|156 Admin/settlement|Payout details · View ledger → payments|Audit log|accounting / M / finance / reconciliation + refunds + payouts|
|157 Admin/cases|Support inbox · Open safety case → emergency|Review complaints|trust / M / scoped support or safety / cases|
|158 Admin/emergency|Private incident · Assign safety lead → audit|Support queue|trust / M / scoped support or safety / cases|
|159 Admin/evidence|Investigate overcharge · Review resolution → resolution|Inbox|trust / M / scoped support or safety / cases|
|160 Admin/resolution|Record decision · Submit to finance → audit|Back to evidence|trust / M / scoped support or safety / cases|
|161 Admin/moderation|Review moderation · Inspect evidence → evidence|Inbox|moderation / M / moderator / reviews|
|162 Admin/atours|Manage tours · Edit Dumas tour → edittour|Dashboard|products / M / content / tours|
|163 Admin/edittour|Tour details · Save tour → atours|Cancel|products / M / content / tours|
|164 Admin/reports|Platform reports · Inspect bookings → adminbook|Operations|reporting / P / analyst / reports|
|165 Admin/controls|Platform settings · Review permissions → roles|Dashboard|control / M / scoped admin / settings + audit|
|166 Admin/roles|Staff permissions · Save role → audit|Settings|control / M / scoped admin / settings + audit|
|167 Admin/rules|Pricing policies · Save draft → audit|Cancel|control / M / scoped admin / settings + audit|
|168 Admin/campaign|Create campaign · Save draft → audit|Cancel|control / M / scoped admin / settings + audit|
|169 Admin/broadcast|Notification centre · Save template → audit|Settings|control / M / scoped admin / settings + audit|
|170 Admin/health|Service health · Inspect delays → reconcile|Settings|control / M / scoped admin / settings + audit|
|171 Admin/audit|Activity log · Review settings → controls|Dashboard|control / M / scoped admin / settings + audit|
|172 System/offlineweb|You are offline · Reconnect → account|Check payment|fallback / M / inherited / retry original read|
|173 System/missing|Page not found · Home → home|Help|fallback / M / inherited / retry original read|
|174 System/denied|Access restricted · Switch account → login|Dashboard|fallback / M / inherited / retry original read|
|175 System/loading|Finding available cars · Preview results → results|Cancel|fallback / M / inherited / retry original read|
|176 System/error|Route unavailable · Edit pickup → places|Retry|fallback / M / inherited / retry original read|

## Route and component acceptance (applies to every row)

- [ ] Keep current entry points from client/src/App.jsx including .html aliases. Map home to /, results to /vehicles, checkout to /booking, confirmed to /booking-status, account/trips to /dashboard, contact to /contact; retain /login, /register, /forgot-password, /reset-password, /google-account-type and /google-success. Proposed deep links: /trips/:id, /support/:id, /operators/:id, /tours/:id, /account/:section. Restore safe intent after sign-in, never price or permission from history.
- [ ] Under /partner retain index, bookings, vehicles, add-vehicle, customers, earnings, profile, notifications, reviews, settings. Add drivers, calendar, applications, staff, statements and dispatch/:id. Under /driver add shift, offers/:id, trips/:id, income and help. Under /admin retain index, users, partners, partner-requests, vehicles, bookings, tours, rides, payments, partner-earnings, reports, reviews, notifications and settings. Add drivers, live, cases, safety, refunds, reconciliation, roles, audit, health and chatbot. Use nested detail and confirmation states with back/cancel; direct links recheck access.
- [ ] Shared: responsive shells, role switch, breadcrumbs, menus, labelled inputs, validation summary, code entry, stepper, dialogs with focus return, status text, live announcements, retry/banner, skeleton, empty CTA, cursor table/cards, filters, file progress, timeline, printable receipt. Distinguish invalid, pending, unavailable, lost permission, expired session, offline, stale version and unknown write. Preserve safe fields; disable repeated submit; refetch before retry.
- [ ] Explore: service tabs, swap, map/manual landmark and entrance, saved addresses, stop editor, date/time and return, terminal/reference, rental package and tour inclusions, seat/bag/accessibility counters. Compare AC, capacity, area, rating, ETA, total, operator verification, sponsorship, photos, year, amenities and policy. Favourites do not lock inventory. Show quote countdown, change reason, passenger consent, coupon rejection, advance/balance, offline-only options when permitted. No valid method → block checkout.
- [ ] Trip: status and payment badges separately, masked contact countdown, PIN warning, route timestamp and text directions, share/revoke, replacement diff, waiting and cancellation preview, disputed readings, receipts, review history and moderated reply. Always provide private help, including before pickup and after cancellation. Additional requested chatbot (no dedicated Studio ID found): nested options, answer, back/home, contact fallback; admin tree editor, reorder, preview, disable, publish, rollback and stale draft conflict.
- [ ] Operations: document checklist, reasons, appeals, expiry warnings, branch selector, calendar with travel buffers, conflicts and accessible alternative list, assignment deadline, backup queue, incident ownership, split balances and restricted exports. Driver: large stationary actions, GPS denial, pending sync, superseded assignment, no typing while moving. Never expose restricted evidence in general queues.
- [ ] For each ID exercise both actions, direct entry, refresh and back at all three widths; desktop tables to compact mobile rows, no lost actions. Verify keyboard, visible focus, 200% zoom, contrast, non-colour status, reduced motion, screen reader, long Gujarati/Hindi strings, offline and slow connections against WCAG 2.2 AA target. Record frame link, actual path, build, screenshot, result and defect. Recheck index paths home→results→innova→matchinnova, account→trips→manage→cancel, fleet→bookings→offline→available, shift→offer→approach→pin→drive, admin→cases→emergency→audit and all five System states.

## Additional Figma layer inventory (names only)

- 00 / Foundations
- 01 / Book a ride
- Admin / Audit trail
- Admin / Incidents
- Admin / Overview
- Admin / Partners
- Admin / Payments
- Admin / Trips
- Admin / Verification
- City Studio / 1440 / Choose · Dzire
- City Studio / 1440 / Choose · Economy
- City Studio / 1440 / Choose · Innova Crysta
- City Studio / 1440 / Finding · Dzire
- City Studio / 1440 / Finding · Economy
- City Studio / 1440 / Finding · Innova Crysta
- City Studio / 1440 / No cars nearby
- City Studio / 1440 / Pickup · Dzire
- City Studio / 1440 / Pickup · Economy
- City Studio / 1440 / Pickup · Innova Crysta
- City Studio / 1440 / Review · Dzire
- City Studio / 1440 / Review · Economy
- City Studio / 1440 / Review · Innova Crysta
- City Studio / 390 / Choose · Dzire
- City Studio / 390 / Choose · Economy
- City Studio / 390 / Choose · Innova Crysta
- City Studio / 390 / Finding · Dzire
- City Studio / 390 / Finding · Economy
- City Studio / 390 / Finding · Innova Crysta
- City Studio / 390 / No cars nearby
- City Studio / 390 / Pickup · Dzire
- City Studio / 390 / Pickup · Economy
- City Studio / 390 / Pickup · Innova Crysta
- City Studio / 390 / Review · Dzire
- City Studio / 390 / Review · Economy
- City Studio / 390 / Review · Innova Crysta
- City Studio / 820 / Choose · Dzire
- City Studio / 820 / Choose · Economy
- City Studio / 820 / Choose · Innova Crysta
- City Studio / 820 / Finding · Dzire
- City Studio / 820 / Finding · Economy
- City Studio / 820 / Finding · Innova Crysta
- City Studio / 820 / No cars nearby
- City Studio / 820 / Pickup · Dzire
- City Studio / 820 / Pickup · Economy
- City Studio / 820 / Pickup · Innova Crysta
- City Studio / 820 / Review · Dzire
- City Studio / 820 / Review · Economy
- City Studio / 820 / Review · Innova Crysta
- Desktop / Choose a ride
- Desktop / Driver on the way
- Desktop / Finding a driver
- Desktop / On your way
- Desktop / Review your ride
- Desktop / Trip receipt
- Driver / 0 Ready to drive
- Driver / 1 New request
- Driver / 2 Pickup
- Driver / 3 Verify pickup
- Driver / 4 Trip in progress
- Driver / 5 Earnings
- Driver / 6 Driver support
- Driver / 7 Support notified
- Generated Image
- Generated illustration
- Options / 0 Review your ride
- Options / 1 Finding a driver
- Options / 2 Driver on the way
- Options / 3 On your way
- Options / 4 Trip receipt
- Options / 5 Review your ride
- Options / 6 Finding a driver
- Options / 7 Driver on the way
- Options / 8 On your way
- Options / 9 Trip receipt
- Rider / 0 Ride now
- Rider / 1 Choose a ride
- Rider / 10 No cars nearby
- Rider / 11 Trip assistance
- Rider / 12 Payment pending
- Rider / 13 Manage booking
- Rider / 14 Support ticket
- Rider / 15 Cancel booking?
- Rider / 16 My trips
- Rider / 17 Welcome back
- Rider / 18 Verify phone
- Rider / 2 Review your ride
- Rider / 3 Finding a driver
- Rider / 4 Driver on the way
- Rider / 5 On your way
- Rider / 6 Trip receipt
- Rider / 7 Schedule a trip
- Rider / 8 Select a vehicle
- Rider / 9 Booking confirmed
- START / TRIPZOVA 2.0
- Tablet / Book a ride
- Traveller / Bookings
- Traveller / Drivers
- Traveller / Earnings
- Traveller / Fleet
- Traveller / Overview
- Traveller / Reserve time
- Traveller / Support

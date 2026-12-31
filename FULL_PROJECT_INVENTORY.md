# TRIPZOVA | source review inventory

Working tree: tripzova-v2-rebuild, 2026-12-30. Original bytes below; archive hashes cover the sanitized copy. This generated inventory and SHA256SUMS (archive path manifest, excluding itself) are review metadata, not input files. No history or staged-only snapshots.

Static triage, not runtime certification. Linked = reachable by literal module imports from React/Node entry points; dynamic Express routes, legacy loaders and public URLs can evade this test. Unlinked means investigate, not proof of obsolescence. Legacy page trees are retirement candidates; public scripts may still be served. Dependencies show direct imports or asset/runtime family; see lockfiles for transitives. Flags are search leads, not proven defects. Review V2 policy gaps against REMAINING_REQUIREMENTS.md, particularly payments, rewards, campaigns, contact verification and provider delivery. No production configuration inferred.

## Exclusions

Generated/vendor/history trees counted, not content inspected. Environment values, logs and nested archives not opened.
- .git/ (536 files): history
- client/dist/ (73 files): build output
- client/node_modules/ (8158 files): installed dependencies
- server/node_modules/ (4422 files): installed dependencies
- phase5-browser.log (16068 bytes, ignored): potentially sensitive runtime log
- phase5-control.log (21618 bytes, ignored): potentially sensitive runtime log
- phase5-test.log (17432 bytes, ignored): potentially sensitive runtime log
- phase5b-browser.log (24414 bytes, ignored): potentially sensitive runtime log
- phase5b-test.log (45938 bytes, ignored): potentially sensitive runtime log
- phase5c-browser.log (36406 bytes, ignored): potentially sensitive runtime log
- phase5c-test.log (60478 bytes, ignored): potentially sensitive runtime log
- TRIPZOVA-PLANNING.zip (29655 bytes, untracked): nested archive
- client/.env (203 bytes, ignored): private configuration
- server/.env (1503 bytes, ignored): private configuration

## Review-copy substitutions

Review only, not a runnable release. Synthetic test identifiers and fixture phone numbers are not live records. Images checked by contact sheet, metadata and container markers, not exhaustive OCR or forensic analysis.
- README.md: configuration example, contact literal, database URI
- UPGRADE_NOTES.md: contact literal
- client/.env.example: blank template
- client/public/legacy/login.js: phone literal, token-like example
- client/src/pages/partner/PartnerBookingsPage.jsx: phone literal
- client/src/pages/public/ContactPage.jsx: contact literal, phone literal
- client/src/pages/public/HomePage.jsx: contact literal, phone literal
- server/.env.example: blank template
- server/controllers/contactController.js: contact literal
- server/test/booking.test.js: fixture credentials
- server/test/customer.browser.cjs: fixture credentials, fixture login
- server/test/foundation.test.js: contact literal, database URI, fixture credentials, provider fixture
- server/test/phase5b.cjs: contact literal, fixture credentials
- server/test/unit.test.js: database URI

## Included inputs

Path | Bytes | Git | Architecture | Apparent use | Purpose / symbols | Dependencies | Review
---|---:|---|---|---|---|---|---
.gitignore | 144 | tracked | Shared | tool/config | .gitignore configuration | none detected | -
API_SPECIFICATION.md | 18123 | untracked | Shared | reference | API_SPECIFICATION documentation | none detected | -
DATABASE_DESIGN.md | 8786 | untracked | Shared | reference | DATABASE_DESIGN documentation | none detected | -
DEVELOPMENT_PROGRESS.md | 10459 | untracked | Shared | reference | DEVELOPMENT_PROGRESS documentation | none detected | -
FEATURE_CHECKLIST.md | 30094 | untracked | Shared | reference | FEATURE_CHECKLIST documentation | none detected | -
IMPLEMENTATION_PLAN.md | 14134 | untracked | Shared | reference | IMPLEMENTATION_PLAN documentation | none detected | -
MIGRATION_REPORT.md | 5692 | tracked | Shared | reference | MIGRATION_REPORT documentation | none detected | -
PHASE_2_PROGRESS.md | 12089 | untracked | Shared | reference | PHASE_2_PROGRESS documentation | none detected | -
PHASE_3_PROGRESS.md | 6461 | untracked | Shared | reference | PHASE_3_PROGRESS documentation | none detected | -
PHASE_4_PROGRESS.md | 6702 | untracked | Shared | reference | PHASE_4_PROGRESS documentation | none detected | -
PHASE_5B_PROGRESS.md | 12280 | untracked | Shared | reference | PHASE_5B_PROGRESS documentation | none detected | -
PHASE_5C_PROGRESS.md | 7072 | untracked | Shared | reference | PHASE_5C_PROGRESS documentation | none detected | -
PHASE_5_PROGRESS.md | 7396 | untracked | Shared | reference | PHASE_5_PROGRESS documentation | none detected | -
PROJECT_AUDIT.md | 45842 | untracked | Shared | reference | PROJECT_AUDIT documentation | none detected | -
README.md | 14631 | tracked | Shared | reference | README documentation: names | none detected | security: browser/data or dependencies; sanitized
REMAINING_REQUIREMENTS.md | 36116 | untracked | Shared | reference | REMAINING_REQUIREMENTS documentation | none detected | -
SYSTEM_ARCHITECTURE.md | 10473 | untracked | Shared | reference | SYSTEM_ARCHITECTURE documentation: and | none detected | -
UPGRADE_NOTES.md | 2577 | tracked | Shared | reference | UPGRADE_NOTES documentation | none detected | security: browser/data or dependencies; sanitized
client/.env.example | 188 | tracked | Shared | tool/config | .env configuration | browser | security: browser/data or dependencies; sanitized
client/index.html | 2953 | tracked | Shared | tool/config | index configuration | browser | security: browser/data or dependencies
client/package-lock.json | 74228 | modified | Shared | tool/config | Resolved dependency graph configuration | npm | security: browser/data or dependencies
client/package.json | 521 | modified | Shared | tool/config | Package scripts and dependencies configuration | @fontsource-variable/manrope, @vitejs/plugin-react, axios, lucide-react, playwright-core, react, react-dom, react-router-dom, vite | security: browser/data or dependencies
client/public/legacy/admin/css/admin.css | 43409 | tracked | Legacy | unlinked? | admin styles | browser | -
client/public/legacy/admin/js/admin.js | 10753 | modified | Legacy | unlinked? | admin module: enforceAdminAccess, initializeAdmin, setupSidebar, closeSidebar, setupLogout | browser | security: browser/data or dependencies
client/public/legacy/admin/js/bookings.js | 20928 | tracked | Legacy | unlinked? | bookings module: loadBookings, setupBookingFilters, applyBookingFilters, updateBookingStats, renderBookings | browser | security: browser/data or dependencies
client/public/legacy/admin/js/dashboard.js | 8635 | tracked | Legacy | unlinked? | dashboard module: loadDashboard, loadDashboardStats, loadRecentPartners, createPartnerRow, getInitials | browser | security: browser/data or dependencies
client/public/legacy/admin/js/notifications.js | 4666 | tracked | Legacy | unlinked? | notifications module: loadNotifications, buildNotifications, renderNotifications, showLoading, showError | browser | security: browser/data or dependencies
client/public/legacy/admin/js/partner-earnings.js | 4840 | tracked | Legacy | unlinked? | partner-earnings module: loadEarnings, buildPartnerEarnings, renderSummary, applyEarningsSearch, renderTable | browser | security: browser/data or dependencies
client/public/legacy/admin/js/partners.js | 13856 | tracked | Legacy | unlinked? | partners module: loadPartners, updatePartnerStats, applyPartnerFilters, renderPartners, openPartnerDetails | browser | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/public/legacy/admin/js/payments.js | 5480 | tracked | Legacy | unlinked? | payments module: loadPayments, updatePaymentStats, applyPaymentFilters, renderPayments, showLoading | browser | security: browser/data or dependencies
client/public/legacy/admin/js/reports.js | 8384 | tracked | Legacy | unlinked? | reports module: loadReports, renderSummary, renderRevenueByMonth, renderStatusBreakdown, renderServiceSplit | browser | security: browser/data or dependencies
client/public/legacy/admin/js/rides.js | 5537 | tracked | Legacy | unlinked? | rides module: loadRides, updateRideStats, applyRideFilters, renderRides, showLoading | browser | security: browser/data or dependencies
client/public/legacy/admin/js/settings.js | 2992 | tracked | Legacy | unlinked? | settings module: loadProfile, sendResetLink, showMessage, capitalize, setText | browser | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/public/legacy/admin/js/tours.js | 5323 | tracked | Legacy | unlinked? | tours module: loadTours, updateTourStats, applyTourFilters, renderTours, showLoading | browser | security: browser/data or dependencies
client/public/legacy/admin/js/users.js | 19543 | tracked | Legacy | unlinked? | users module: loadUsers, updateUserStats, applyUserFilters, renderUsers, openUserDetails | browser | security: browser/data or dependencies
client/public/legacy/admin/js/vehicles.js | 8376 | tracked | Legacy | unlinked? | vehicles module: loadVehicles, updateVehicleStats, applyVehicleFilters, renderVehicles, renderVehicleRow | browser | security: browser/data or dependencies
client/public/legacy/booking-status.css | 2969 | tracked | Legacy | unlinked? | booking-status styles | browser | -
client/public/legacy/booking-status.js | 16080 | tracked | Legacy | unlinked? | booking-status module: getToken, getStoredUser, customerFetch, escapeHTML, formatCurrency | browser | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/public/legacy/booking.css | 19851 | tracked | Legacy | unlinked? | booking styles | browser | -
client/public/legacy/booking.js | 62573 | tracked | Legacy | unlinked? | booking module: initBookingMap, loadSelectedVehicle, displaySelectedVehicle, supports, setElementText | browser | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/public/legacy/contact.css | 10173 | tracked | Legacy | unlinked? | contact styles | browser | -
client/public/legacy/customer-dashboard.css | 4719 | tracked | Legacy | unlinked? | customer-dashboard styles | browser | -
client/public/legacy/customer-dashboard.js | 11118 | modified | Legacy | unlinked? | customer-dashboard module: getToken, getStoredUser, customerFetch, escapeHTML, formatCurrency | browser | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/public/legacy/forgot-password.css | 7113 | tracked | Legacy | unlinked? | forgot-password styles | browser | -
client/public/legacy/forgot-password.js | 2459 | modified | Legacy | unlinked? | forgot-password module: showError | browser | security: browser/data or dependencies
client/public/legacy/google-account-type.css | 4373 | tracked | Legacy | unlinked? | google-account-type styles | browser | -
client/public/legacy/google-account-type.js | 9558 | modified | Legacy | unlinked? | google-account-type module: chooseRole, normalizePhone, isValidIndianPhone, displayPhone, extractAccessToken | browser | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/public/legacy/login.css | 12959 | tracked | Legacy | unlinked? | login styles | browser | -
client/public/legacy/login.js | 25155 | modified | Legacy | unlinked? | login module: initMsg91WidgetIfNeeded, normalizePhoneNumber, isValidIndianPhone, setOtpStatus, extractAccessToken | browser | security: browser/data or dependencies; check gaps/gates or UI placeholders; sanitized
client/public/legacy/partner/css/partner.css | 70626 | tracked | Legacy | unlinked? | partner styles | browser | -
client/public/legacy/partner/js/add-vehicle.js | 20716 | tracked | Legacy | unlinked? | add-vehicle module: routeRowTemplate, escapeAttr, addRouteRow, renderRouteRows, collectFixedRoutes | browser | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/public/legacy/partner/js/bookings.js | 36277 | tracked | Legacy | unlinked? | bookings module: loadPartnerBookings, updateBookingStats, getFilteredBookings, updateBookingList, renderBooking | browser | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/public/legacy/partner/js/customers.js | 7842 | tracked | Legacy | unlinked? | customers module: loadCustomers, buildCustomerRows, updateStats, renderTable, applySearch | browser | security: browser/data or dependencies
client/public/legacy/partner/js/dashboard.js | 16532 | tracked | Legacy | unlinked? | dashboard module: loadPartnerDashboard, updateStats, updateProfile, updateVehicles, renderVehicle | browser | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/public/legacy/partner/js/earnings.js | 6880 | tracked | Legacy | unlinked? | earnings module: loadEarnings, renderSummary, renderChart, renderTable, showLoading | browser | security: browser/data or dependencies
client/public/legacy/partner/js/notifications.js | 5110 | tracked | Legacy | unlinked? | notifications module: loadNotifications, buildNotifications, renderNotifications, showLoading, showError | browser | security: browser/data or dependencies
client/public/legacy/partner/js/partner.js | 16352 | modified | Legacy | unlinked? | partner module: getPartnerToken, getStoredUser, requirePartnerLogin, partnerFetch, setText | browser | security: browser/data or dependencies
client/public/legacy/partner/js/profile.js | 19480 | tracked | Legacy | unlinked? | profile module: loadProfile, fillProfile, setValue, updateProfileStatus, updateVisibility | browser | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/public/legacy/partner/js/settings.js | 3985 | tracked | Legacy | unlinked? | settings module: loadSettings, sendResetLink, showMessage, showError, hideError | browser | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/public/legacy/partner/js/vehicles.js | 15394 | tracked | Legacy | unlinked? | vehicles module: loadVehicles, updateStats, renderVehicles, renderVehicleCard, formatAvailability | browser | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/public/legacy/register.css | 12454 | tracked | Legacy | unlinked? | register styles | browser | -
client/public/legacy/register.js | 36425 | modified | Legacy | unlinked? | register module: waitForMSG91, showPartnerMode, normalizePhone, isValidIndianPhone, displayPhone | browser | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/public/legacy/reset-password.css | 7694 | tracked | Legacy | unlinked? | reset-password styles | browser | -
client/public/legacy/reset-password.js | 3045 | modified | Legacy | unlinked? | reset-password module | browser | security: browser/data or dependencies
client/public/legacy/style.css | 190 | tracked | Legacy | unlinked? | style styles | browser | -
client/public/legacy/user/css/style.css | 45948 | tracked | Legacy | unlinked? | style styles | browser | -
client/public/legacy/user/js/main.js | 10880 | modified | Legacy | unlinked? | main module: updateAuthenticationState, showGuestButtons, localDateString, showSearchMessage, goToVehicleList | browser | security: browser/data or dependencies
client/public/legacy/vehicle-list.css | 22474 | tracked | Legacy | unlinked? | vehicle-list styles | browser | -
client/public/legacy/vehicle-list.js | 33251 | tracked | Legacy | unlinked? | vehicle-list module: escapeHTML, formatCurrency, formatStatus, getInitials, getSearchParams | browser | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/public/travel/0.jpg | 271464 | untracked | Shared | public asset | 0 travel photo | browser | -
client/public/travel/1.jpg | 53471 | untracked | Shared | public asset | 1 travel photo | browser | -
client/public/travel/2.jpg | 74489 | untracked | Shared | public asset | 2 travel photo | browser | -
client/public/travel/3.jpg | 57228 | untracked | Shared | public asset | 3 travel photo | browser | -
client/public/travel/4.jpg | 62733 | untracked | Shared | public asset | 4 travel photo | browser | -
client/src/Admin.jsx | 10976 | untracked | V2 | linked | Admin UI: Editor, move, save, Metrics, Verification | ./Controls, ./Help, ./admin.css, ./context/AuthContext, ./customer/api, ./customer/ui, react, react-router-dom | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/App.jsx | 731 | modified | Shared | linked | App UI: App | ./Admin, ./Operations, ./components/ProtectedRoute.jsx, ./customer/Customer, react, react-router-dom | security: browser/data or dependencies
client/src/Controls.jsx | 12216 | untracked | V2 | linked | Controls UI: Security, PolicyFields, Settings, load, save | ./context/AuthContext, ./customer/api, ./customer/ui, react | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/Help.jsx | 5167 | untracked | V2 | linked | Help UI: Conversation, Ticket, Inbox, Panel, Help | ./Controls, ./context/AuthContext, ./customer/api, ./customer/ui, lucide-react, react, react-router-dom | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/Operations.jsx | 17333 | untracked | V2 | linked | Operations UI: Photo, Deadline, Rows, Action, Detail | ./Controls, ./Help, ./context/AuthContext, ./customer/api, ./customer/ui, ./ops.css, axios, lucide-react, react, react-router-dom | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/admin.css | 1647 | untracked | V2 | linked | admin styles | browser | -
client/src/components/Button.jsx | 146 | tracked | Shared | unlinked? | Button UI: Button | browser | security: browser/data or dependencies
client/src/components/Loader.jsx | 138 | tracked | Shared | linked | Loader UI: Loader | browser | security: browser/data or dependencies
client/src/components/Modal.jsx | 182 | tracked | Shared | unlinked? | Modal UI: Modal | browser | security: browser/data or dependencies
client/src/components/ProtectedRoute.jsx | 762 | tracked | Shared | linked | ProtectedRoute UI: ProtectedRoute | ../context/AuthContext.jsx, ../utils/auth.js, ./Loader.jsx, react-router-dom | security: browser/data or dependencies
client/src/context/AuthContext.jsx | 1154 | modified | Shared | linked | AuthContext UI: AuthProvider, accept, end, logout, refreshAuth | ../customer/api, ../utils/auth, react | security: browser/data or dependencies
client/src/customer/Auth.jsx | 5561 | untracked | V2 | linked | Auth UI: otp, Auth, send | ../context/AuthContext, ../utils/auth, ./api, ./ui, react, react-router-dom | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/customer/Customer.jsx | 4646 | untracked | V2 | linked | Customer UI: Private, Customer | ../Help, ../context/AuthContext, ./Auth, ./Explore, ./Info, ./Search, ./Trips, ./customer.css, ./ui, @fontsource-variable/manrope, lucide-react, react, react-router-dom | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/customer/Explore.jsx | 11970 | untracked | V2 | linked | Explore UI: Load, Pages, Stars, Save, PlanLink | ../Help, ../context/AuthContext, ./api, ./explore.css, ./ui, lucide-react, react, react-router-dom | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/customer/Info.jsx | 4130 | untracked | V2 | linked | Info UI: Contact, Info | ../context/AuthContext, ./ui, axios, react, react-router-dom | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/customer/Journey.jsx | 6579 | untracked | V2 | linked | Journey UI: RoutePreview, Stops, move, locate, Filters | ../context/AuthContext, ./api, ./ui, lucide-react, react, react-router-dom | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/customer/Records.jsx | 5842 | untracked | V2 | linked | Records UI: AccountLinks, History, NoticePrefs, Review, Sharing | ../Help, ./Explore, ./api, ./ui, react, react-router-dom | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/customer/Search.jsx | 13590 | untracked | V2 | linked | Search UI: read, Picker, Countdown, Planner, search | ../context/AuthContext, ./Explore, ./Journey, ./api, ./ui, lucide-react, react, react-router-dom | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/customer/Trips.jsx | 8559 | untracked | V2 | linked | Trips UI: List, Actions, Detail, Trips | ../Controls, ../context/AuthContext, ./Journey, ./Records, ./api, ./ui, lucide-react, react, react-router-dom | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/customer/api.js | 3447 | untracked | V2 | linked | api module: renew, message, command, clearJourney | ../utils/auth, axios | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/customer/customer.css | 9935 | untracked | V2 | linked | customer styles | browser | -
client/src/customer/explore.css | 1587 | untracked | V2 | linked | explore styles | browser | -
client/src/customer/ui.jsx | 3833 | untracked | V2 | linked | ui UI: Alert, useRead, load, useTask, run | ./api, lucide-react, react, react-router-dom | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/hooks/useLegacyPage.js | 3782 | tracked | Legacy | unlinked? | useLegacyPage module: setPageReady, appendStyle, appendScript, useLegacyPage | react | security: browser/data or dependencies
client/src/hooks/usePageTitle.js | 246 | tracked | Shared | unlinked? | usePageTitle module: usePageTitle | react | security: browser/data or dependencies
client/src/layouts/AdminLayout.jsx | 71 | tracked | Legacy | unlinked? | AdminLayout UI: AdminLayout | browser | security: browser/data or dependencies
client/src/layouts/MainLayout.jsx | 70 | tracked | Legacy | unlinked? | MainLayout UI: MainLayout | browser | security: browser/data or dependencies
client/src/layouts/PartnerLayout.jsx | 73 | tracked | Legacy | unlinked? | PartnerLayout UI: PartnerLayout | browser | security: browser/data or dependencies
client/src/main.jsx | 546 | modified | Shared | linked | main UI | ./App.jsx, ./context/AuthContext.jsx, ./customer/api, ./styles/tripzova-global.css, react-dom/client | security: browser/data or dependencies
client/src/ops.css | 955 | untracked | V2 | linked | ops styles | browser | -
client/src/pages/admin/AdminBookingsPage.jsx | 11698 | tracked | Legacy | unlinked? | AdminBookingsPage UI: AdminBookingsPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/admin/AdminDashboardPage.jsx | 18256 | tracked | Legacy | unlinked? | AdminDashboardPage UI: AdminDashboardPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/admin/AdminNotificationsPage.jsx | 8052 | tracked | Legacy | unlinked? | AdminNotificationsPage UI: AdminNotificationsPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies
client/src/pages/admin/AdminPartnerEarningsPage.jsx | 10820 | tracked | Legacy | unlinked? | AdminPartnerEarningsPage UI: AdminPartnerEarningsPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/admin/AdminPartnersPage.jsx | 15127 | tracked | Legacy | unlinked? | AdminPartnersPage UI: AdminPartnersPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/admin/AdminPaymentsPage.jsx | 11782 | tracked | Legacy | unlinked? | AdminPaymentsPage UI: AdminPaymentsPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/admin/AdminReportsPage.jsx | 12550 | tracked | Legacy | unlinked? | AdminReportsPage UI: AdminReportsPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies
client/src/pages/admin/AdminReviewsPage.jsx | 6939 | tracked | Legacy | unlinked? | AdminReviewsPage UI: AdminReviewsPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/admin/AdminRidesPage.jsx | 11802 | tracked | Legacy | unlinked? | AdminRidesPage UI: AdminRidesPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/admin/AdminSettingsPage.jsx | 8841 | tracked | Legacy | unlinked? | AdminSettingsPage UI: AdminSettingsPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies
client/src/pages/admin/AdminToursPage.jsx | 11809 | tracked | Legacy | unlinked? | AdminToursPage UI: AdminToursPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/admin/AdminUsersPage.jsx | 16031 | tracked | Legacy | unlinked? | AdminUsersPage UI: AdminUsersPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/admin/AdminVehiclesPage.jsx | 11761 | tracked | Legacy | unlinked? | AdminVehiclesPage UI: AdminVehiclesPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/partner/PartnerAddVehiclePage.jsx | 20041 | tracked | Legacy | unlinked? | PartnerAddVehiclePage UI: PartnerAddVehiclePage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/partner/PartnerBookingsPage.jsx | 16047 | tracked | Legacy | unlinked? | PartnerBookingsPage UI: PartnerBookingsPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders; sanitized
client/src/pages/partner/PartnerCustomersPage.jsx | 10183 | tracked | Legacy | unlinked? | PartnerCustomersPage UI: PartnerCustomersPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/partner/PartnerDashboardPage.jsx | 21539 | tracked | Legacy | unlinked? | PartnerDashboardPage UI: PartnerDashboardPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies
client/src/pages/partner/PartnerEarningsPage.jsx | 10726 | tracked | Legacy | unlinked? | PartnerEarningsPage UI: PartnerEarningsPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies
client/src/pages/partner/PartnerNotificationsPage.jsx | 8005 | tracked | Legacy | unlinked? | PartnerNotificationsPage UI: PartnerNotificationsPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies
client/src/pages/partner/PartnerProfilePage.jsx | 14204 | tracked | Legacy | unlinked? | PartnerProfilePage UI: PartnerProfilePage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/partner/PartnerReviewsPage.jsx | 7157 | tracked | Legacy | unlinked? | PartnerReviewsPage UI: PartnerReviewsPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/partner/PartnerSettingsPage.jsx | 9770 | tracked | Legacy | unlinked? | PartnerSettingsPage UI: PartnerSettingsPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies
client/src/pages/partner/PartnerVehiclesPage.jsx | 11739 | tracked | Legacy | unlinked? | PartnerVehiclesPage UI: PartnerVehiclesPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/public/BookingPage.jsx | 7448 | tracked | Legacy | unlinked? | BookingPage UI: BookingPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/public/BookingStatusPage.jsx | 4818 | tracked | Legacy | unlinked? | BookingStatusPage UI: BookingStatusPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies
client/src/pages/public/ContactPage.jsx | 8576 | tracked | Legacy | unlinked? | ContactPage UI: ContactPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle, react | security: browser/data or dependencies; check gaps/gates or UI placeholders; sanitized
client/src/pages/public/CustomerDashboardPage.jsx | 2651 | tracked | Legacy | unlinked? | CustomerDashboardPage UI: CustomerDashboardPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies
client/src/pages/public/ForgotPasswordPage.jsx | 1722 | tracked | Legacy | unlinked? | ForgotPasswordPage UI: ForgotPasswordPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/public/GoogleAccountTypePage.jsx | 4616 | modified | Legacy | unlinked? | GoogleAccountTypePage UI: GoogleAccountTypePage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/public/GoogleSuccessPage.jsx | 1390 | modified | Legacy | unlinked? | GoogleSuccessPage UI: GoogleSuccessPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle, react | security: browser/data or dependencies
client/src/pages/public/HomePage.jsx | 16239 | tracked | Legacy | unlinked? | HomePage UI: HomePage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders; sanitized
client/src/pages/public/LoginPage.jsx | 4607 | modified | Legacy | unlinked? | LoginPage UI: LoginPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/public/RegisterPage.jsx | 6186 | modified | Legacy | unlinked? | RegisterPage UI: RegisterPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies; check gaps/gates or UI placeholders
client/src/pages/public/ResetPasswordPage.jsx | 2508 | modified | Legacy | unlinked? | ResetPasswordPage UI: ResetPasswordPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies
client/src/pages/public/VehicleListPage.jsx | 9799 | tracked | Legacy | unlinked? | VehicleListPage UI: VehicleListPage | ../../hooks/useLegacyPage, ../../hooks/usePageTitle | security: browser/data or dependencies
client/src/services/api.js | 777 | modified | Shared | unlinked? | api module | axios | security: browser/data or dependencies
client/src/styles/tripzova-global.css | 1112 | tracked | Shared | linked | tripzova-global styles | browser | -
client/src/utils/auth.js | 561 | modified | Shared | linked | auth module: getStoredUser, getStoredToken, clearStoredAuth, roleHome | browser | security: browser/data or dependencies
client/vercel.json | 251 | tracked | Shared | tool/config | vercel configuration | npm | security: browser/data or dependencies
client/vite.config.js | 283 | tracked | Shared | tool/config | vite.config module | @vitejs/plugin-react, vite | security: browser/data or dependencies
docs/phase-3/history.jpg | 35574 | untracked | V2 | reference | history fixture screenshot | none detected | -
docs/phase-3/home-desktop.jpg | 250106 | untracked | V2 | reference | home-desktop fixture screenshot | none detected | -
docs/phase-3/home-mobile.jpg | 124898 | untracked | V2 | reference | home-mobile fixture screenshot | none detected | -
docs/phase-3/home-tablet.jpg | 228464 | untracked | V2 | reference | home-tablet fixture screenshot | none detected | -
docs/phase-3/login.jpg | 82314 | untracked | V2 | reference | login fixture screenshot | none detected | -
docs/phase-3/offers.jpg | 85221 | untracked | V2 | reference | offers fixture screenshot | none detected | -
docs/phase-3/review.jpg | 89697 | untracked | V2 | reference | review fixture screenshot | none detected | -
docs/phase-3/trip.jpg | 122150 | untracked | V2 | reference | trip fixture screenshot | none detected | -
docs/phase-4/driver.jpg | 26761 | untracked | V2 | reference | driver fixture screenshot | none detected | -
docs/phase-4/fleet.jpg | 53165 | untracked | V2 | reference | fleet fixture screenshot | none detected | -
docs/phase-4/partner.jpg | 63952 | untracked | V2 | reference | partner fixture screenshot | none detected | -
docs/phase-4/shifts.jpg | 26682 | untracked | V2 | reference | shifts fixture screenshot | none detected | -
docs/phase-5/answers.png | 385222 | untracked | V2 | reference | answers fixture screenshot | none detected | -
docs/phase-5/dashboard.png | 108457 | untracked | V2 | reference | dashboard fixture screenshot | none detected | -
docs/phase-5/editor.png | 104423 | untracked | V2 | reference | editor fixture screenshot | none detected | -
docs/phase-5/settings.png | 167748 | untracked | V2 | reference | settings fixture screenshot | none detected | -
docs/phase-5/tablet.png | 112166 | untracked | V2 | reference | tablet fixture screenshot | none detected | -
docs/phase-5c/booking.png | 163502 | untracked | V2 | reference | booking fixture screenshot | none detected | -
docs/phase-5c/comparison.png | 167915 | untracked | V2 | reference | comparison fixture screenshot | none detected | -
docs/phase-5c/places.png | 77362 | untracked | V2 | reference | places fixture screenshot | none detected | -
docs/phase-5c/planner.png | 486148 | untracked | V2 | reference | planner fixture screenshot | none detected | -
docs/phase-5c/records.png | 70254 | untracked | V2 | reference | records fixture screenshot | none detected | -
docs/phase-5c/tour.png | 61544 | untracked | V2 | reference | tour fixture screenshot | none detected | -
docs/phase-5c/vehicle.png | 57557 | untracked | V2 | reference | vehicle fixture screenshot | none detected | -
package.json | 425 | tracked | Shared | tool/config | Package scripts and dependencies configuration | npm | security: browser/data or dependencies
server/.env.example | 1041 | tracked | Shared | tool/config | .env configuration | none detected | security: trust boundary; sanitized
server/app.js | 3121 | untracked | Shared | linked | app module: createApp | ./config/passport, ./routes/, ./v2/core, ./v2/pricing, ./v2/router, cors, express, express-rate-limit, helmet | security: trust boundary
server/config/cloudinary.js | 607 | tracked | Shared | linked | cloudinary module: hasCloudinaryConfig, configureCloudinary | cloudinary | security: trust boundary
server/config/database.js | 963 | modified | Shared | linked | database module | mongoose | security: trust boundary
server/config/passport.js | 890 | modified | Shared | linked | passport module: googleIdentity | passport, passport-google-oauth20 | security: trust boundary
server/controllers/adminController.js | 25774 | modified | Legacy | dynamic/gated | adminController module: getUserById, updateUserStatus, getBookings, getBookingById, updateBookingStatus | ../models/Booking, ../models/User, ../models/Vehicle, ../services/availabilityService | security: trust boundary
server/controllers/authController.js | 7228 | modified | Legacy | linked | authController module: phone, verifyPhone, loginUser, loginWithPhoneOTP, verifyPhoneOTP | ../config/passport, ../models/User, ../v2/core, ../v2/models, ../v2/session, bcryptjs | security: trust boundary
server/controllers/authSessionController.js | 129 | tracked | Legacy | dynamic/gated | authSessionController module: getCurrentUser | Node | security: trust boundary
server/controllers/bookingController.js | 27002 | modified | Legacy | dynamic/gated | bookingController module: createBooking, getMyBookings, getPartnerBookings, getBookingById, acceptBooking | ../models/Booking, ../models/User, ../models/Vehicle, ../services/availabilityService, ../utils/pricing, mongoose | security: trust boundary; check gaps/gates or UI placeholders
server/controllers/contactController.js | 3458 | modified | Legacy | dynamic/gated | contactController module: validEmail, createContactMessage, getContactMessages | ../models/ContactMessage, nodemailer | security: trust boundary; sanitized
server/controllers/otpController.js | 76 | modified | Legacy | dynamic/gated | otpController module | ./authController | security: trust boundary
server/controllers/partnerController.js | 32866 | modified | Legacy | dynamic/gated | partnerController module: sanitizeFixedRoutes, getMyProfile, updateMyProfile, getMyVehicles, addVehicle | ../models/Booking, ../models/PartnerProfile, ../models/User, ../models/Vehicle, ../services/availabilityService | security: trust boundary; check gaps/gates or UI placeholders
server/controllers/partnerDashboardController.js | 4546 | modified | Legacy | dynamic/gated | partnerDashboardController module | ../models/Booking, ../models/PartnerProfile, ../models/User, ../models/Vehicle | security: trust boundary
server/controllers/passwordController.js | 1512 | modified | Legacy | linked | passwordController module: forgotPassword, resetPassword | ../models/User, ../services/emailService, ../v2/core, ./authController, bcryptjs | security: trust boundary
server/controllers/uploadController.js | 2225 | modified | Legacy | dynamic/gated | uploadController module: uploadBuffer, uploadVehicleImage | ../config/cloudinary | security: trust boundary
server/controllers/userController.js | 112 | modified | Legacy | dynamic/gated | userController module | ./authController | security: trust boundary
server/controllers/vehicleSearchController.js | 8965 | modified | Legacy | dynamic/gated | vehicleSearchController module: publicVehiclePayload | ../models/PartnerProfile, ../models/Vehicle, ../services/availabilityService | security: trust boundary; check gaps/gates or UI placeholders
server/createAdmin.js | 1605 | modified | Shared | tool/config | createAdmin module: run | ./v2/core, ./v2/staff, mongoose | security: trust boundary
server/middleware/adminMiddleware.js | 197 | modified | Shared | unlinked? | adminMiddleware module | ../v2/session | security: trust boundary
server/middleware/authMiddleware.js | 56 | modified | Shared | unlinked? | authMiddleware module | ../v2/session | security: trust boundary
server/middleware/authorizeRole.js | 374 | tracked | Shared | unlinked? | authorizeRole module: authorizeRole | Node | security: trust boundary
server/middleware/partnerMiddleware.js | 745 | tracked | Shared | unlinked? | partnerMiddleware module: partnerMiddleware | Node | security: trust boundary
server/middleware/sanitizeInput.js | 1612 | tracked | Shared | unlinked? | sanitizeInput module: isPlainObject, sanitizeInPlace, sanitizeInput | Node | security: trust boundary
server/middleware/vehicleImageUpload.js | 1034 | tracked | Shared | unlinked? | vehicleImageUpload module: vehicleImageUpload | multer | security: trust boundary
server/models/Booking.js | 6001 | modified | Shared | linked | Booking schema | mongoose | security: trust boundary
server/models/ContactMessage.js | 825 | tracked | Shared | unlinked? | ContactMessage schema | mongoose | security: trust boundary
server/models/PartnerProfile.js | 1818 | tracked | Shared | linked | PartnerProfile schema | mongoose | security: trust boundary
server/models/User.js | 4138 | modified | Shared | linked | User schema | mongoose | security: trust boundary
server/models/Vehicle.js | 4756 | modified | Shared | linked | Vehicle schema | mongoose | security: trust boundary; check gaps/gates or UI placeholders
server/models/VehicleReservation.js | 953 | tracked | Shared | unlinked? | VehicleReservation schema | mongoose | security: trust boundary
server/package-lock.json | 84871 | modified | Shared | tool/config | Resolved dependency graph configuration | npm | security: trust boundary
server/package.json | 930 | modified | Shared | tool/config | Package scripts and dependencies configuration | bcryptjs, cloudinary, cors, dotenv, express, express-rate-limit, helmet, jsonwebtoken, mongodb-memory-server-core, mongoose, multer, nodemailer, nodemon, otpauth, passport, passport-google-oauth20, pngjs | security: trust boundary
server/routes/adminRoutes.js | 2474 | tracked | Legacy | dynamic/gated | adminRoutes module | ../controllers/adminController, ../middleware/adminMiddleware, express | security: trust boundary
server/routes/authRoutes.js | 1281 | modified | Legacy | linked | authRoutes module | ../controllers/authController, ../controllers/passwordController, ../v2/core, ../v2/session, express | security: trust boundary
server/routes/bookingRoutes.js | 1200 | modified | Legacy | dynamic/gated | bookingRoutes module | ../controllers/bookingController, ../middleware/authMiddleware, ../v2/session, express | security: trust boundary
server/routes/contactRoutes.js | 443 | tracked | Legacy | dynamic/gated | contactRoutes module | ../controllers/contactController, ../middleware/adminMiddleware, ../middleware/authMiddleware, express | security: trust boundary
server/routes/otpRoutes.js | 353 | tracked | Legacy | dynamic/gated | otpRoutes module | ../controllers/otpController, express | security: trust boundary
server/routes/partnerRoutes.js | 2147 | modified | Legacy | dynamic/gated | partnerRoutes module | ../controllers/partnerController, ../controllers/partnerDashboardController, ../controllers/uploadController, ../middleware/authMiddleware, ../middleware/partnerMiddleware, ../middleware/vehicleImageUpload, ../v2/session, express | security: trust boundary
server/routes/passwordRoutes.js | 301 | tracked | Legacy | dynamic/gated | passwordRoutes module | ../controllers/passwordController, express | security: trust boundary
server/routes/userRoutes.js | 314 | modified | Legacy | dynamic/gated | userRoutes module | ../controllers/userController, ../v2/core, express | security: trust boundary
server/routes/vehicleSearchRoutes.js | 366 | tracked | Legacy | dynamic/gated | vehicleSearchRoutes module | ../controllers/vehicleSearchController, express | security: trust boundary
server/scripts/migrateDatabase.js | 1678 | modified | Shared | tool/config | migrateDatabase module: plan | Node | security: trust boundary
server/server.js | 1189 | modified | Shared | linked | server module: start | ./app, ./config/database, ./v2/jobs, ./v2/routes, dotenv, mongoose | security: trust boundary
server/services/availabilityService.js | 8936 | modified | Shared | unlinked? | availabilityService module: toDateKey, dateKeyToUtcDate, getReservationDateKeys, findBlockingBooking, findReservationConflict | ../models/Booking, ../models/VehicleReservation | security: trust boundary
server/services/emailService.js | 1089 | modified | Shared | linked | emailService module: hasSmtpConfig, sendPasswordResetEmail | nodemailer | security: trust boundary
server/test/booking.test.js | 17581 | untracked | V2 | test | booking.test test: session, call | ../app, ../models/Booking, ../models/User, ../models/Vehicle, ../v2/core, ../v2/jobs, ../v2/models, ../v2/pricing, ../v2/routes, ../v2/transactions, ./phase5b.cjs, ./phase5c.cjs, mongodb-memory-server-core, mongoose | security: trust boundary; check gaps/gates or UI placeholders; sanitized
server/test/control.cjs | 6234 | untracked | V2 | test | control test: control, enter, shot | ../v2/core, ../v2/models, path | security: trust boundary
server/test/customer.browser.cjs | 12248 | untracked | V2 | test | customer.browser test: session | ../app, ../models/Booking, ../models/PartnerProfile, ../models/User, ../models/Vehicle, ../v2/core, ../v2/models, ./control.cjs, ./customer5c.cjs, bcryptjs, express, mongodb-memory-server-core, mongoose, path | security: trust boundary; check gaps/gates or UI placeholders; sanitized
server/test/customer5c.cjs | 4815 | untracked | V2 | test | customer5c test: shot | ../v2/models, path | security: trust boundary; check gaps/gates or UI placeholders
server/test/foundation.test.js | 14319 | untracked | V2 | test | foundation.test test | ../app, ../config/database, ../config/passport, ../models/User, ../scripts/migrateDatabase, ../v2/core, ../v2/models, ../v2/session, ../v2/transactions, bcryptjs, mongodb-memory-server-core, mongoose, nodemailer | security: trust boundary; sanitized
server/test/phase5b.cjs | 11879 | untracked | V2 | test | phase5b test: run | ../models/User, ../v2/core, ../v2/models, ../v2/staff, bcryptjs, otpauth, pngjs | security: trust boundary; check gaps/gates or UI placeholders; sanitized
server/test/phase5c.cjs | 8480 | untracked | V2 | test | phase5c test | ../models/Booking, ../v2/core, ../v2/jobs, ../v2/models | security: trust boundary
server/test/unit.test.js | 2012 | untracked | V2 | test | unit.test test | ../scripts/migrateDatabase, ../v2/core, ../v2/payments, ../v2/session | security: trust boundary; sanitized
server/utils/pricing.js | 4209 | tracked | Shared | unlinked? | pricing module: normalizeCity, cityMatches, findFixedRoute, calculateBookingAmount | Node | security: trust boundary
server/v2/contactChange.js | 2683 | untracked | V2 | linked | contactChange module | ../models/User, ./core, ./models, ./pricing, ./session, ./transactions, bcryptjs, express, express-rate-limit | security: trust boundary
server/v2/core.js | 4410 | untracked | V2 | linked | Shared service primitives module: config, trace, guard, inspect, fields | ./models | security: trust boundary; check gaps/gates or UI placeholders
server/v2/customer.js | 11589 | untracked | V2 | linked | customer module: rating, activePartner, detail, owned | ../models/Booking, ../models/PartnerProfile, ../models/User, ../models/Vehicle, ./core, ./models, ./pricing, ./products, ./session, ./staff, ./transactions, express, express-rate-limit, mongoose | security: trust boundary
server/v2/engine.js | 42015 | untracked | V2 | linked | Booking commands and lifecycle module: shape, scoped, staff, post, quoteView | ../config/cloudinary, ../models/Booking, ../models/PartnerProfile, ../models/User, ../models/Vehicle, ./customer, ./inventory, ./models, ./pricing, ./products, ./session, ./staff, ./transactions, express, mongoose | security: trust boundary
server/v2/evidence.js | 5039 | untracked | V2 | linked | evidence module: subject | ./core, ./models, ./pricing, ./session, ./staff, ./transactions, express, multer, pngjs | security: trust boundary
server/v2/governance.js | 12243 | untracked | V2 | linked | Controls and reconciliation module: report, mount | ../models/Booking, ../models/User, ../models/Vehicle, ./inventory, ./models, ./policies, ./pricing, ./session, ./staff, ./transactions, express, mongoose | security: trust boundary; check gaps/gates or UI placeholders
server/v2/help.js | 15614 | untracked | V2 | linked | help module: check, str, validate, visible, readMenu | ../models/Booking, ../models/User, ../models/Vehicle, ./core, ./governance, ./models, ./policies, ./session, ./staff, express, express-rate-limit, mongoose | security: trust boundary
server/v2/inventory.js | 3327 | untracked | V2 | linked | Resource scheduling module: fence, vehicle, eligible, driver, duty | ../models/Booking, ../models/User, ../models/Vehicle, ./models, ./pricing, ./transactions | security: trust boundary
server/v2/jobs.js | 4454 | untracked | V2 | linked | Background job processing module: expire, deliver, start, tick | ../models/Booking, ./inventory, ./models, ./policies, ./products, ./transactions | security: trust boundary
server/v2/models.js | 11168 | untracked | V2 | linked | Schemas and index definitions module: define | mongoose | security: trust boundary
server/v2/payments.js | 426 | untracked | V2 | linked | payments module: disabled | ./core | security: trust boundary; check gaps/gates or UI placeholders
server/v2/policies.js | 6132 | untracked | V2 | linked | policies module: safeBase, validate, proposed, mount | ./core, ./models, ./pricing | security: trust boundary
server/v2/pricing.js | 5954 | untracked | V2 | linked | pricing module: date, policy, price, add | ./core, mongoose | security: trust boundary
server/v2/products.js | 9349 | untracked | V2 | linked | Tours and promotions module: discount, redeem, reverse, passenger, tourFields | ../models/Vehicle, ./core, ./inventory, ./models, ./pricing, ./session, ./staff, ./transactions, express | security: trust boundary
server/v2/router.js | 2293 | untracked | V2 | linked | router module | ../routes/authRoutes, ./contactChange, ./core, ./customer, ./engine, ./evidence, ./governance, ./help, ./models, ./payments, ./policies, ./products, ./session, express, mongoose | security: trust boundary
server/v2/routes.js | 2396 | untracked | V2 | linked | Routing provider refresh module: resolveRoutes, prepare, tick | ./core, ./pricing | security: trust boundary
server/v2/session.js | 3978 | untracked | V2 | linked | session module: cookie, set, publicUser, active, credentials | ../models/User, ./core, ./models | security: trust boundary
server/v2/staff.js | 6138 | untracked | V2 | linked | Staff access and MFA module: access, key, seal, validate, verify | ../models/User, ./core, ./models, ./pricing, ./transactions, bcryptjs, otpauth | security: trust boundary
server/v2/transactions.js | 4058 | untracked | V2 | linked | Atomic writes and retries module: canonical, command, replay, updateVersion, reserve | ./core, ./models, mongoose | security: trust boundary

## Reconciliation

No byte-identical project inputs. Legacy controllers and screens overlap V2 functions; retain for audit. No separate infrastructure deployment manifest detected. Inspect package scripts, Vite, server startup and origin enforcement.

{'tracked': 103, 'untracked': 89, 'modified': 50}; 14 review copies with substitutions. All other inputs preserved byte for byte.

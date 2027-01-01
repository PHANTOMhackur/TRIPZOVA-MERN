# TRIPZOVA user guide

How to use the customer, partner, driver and admin sides of the site, with a practice run you can follow on the demo.

## 1. Before you start

**Demo link:** https://tripzova-2026-git-tripzova-v2-rebuild-tripzova.vercel.app/login
If Vercel shows its own sign-in page first, sign in with your Vercel account.

**Password for every demo account:** `TripzovaDemo@2026`

| Role | Emails | Opens |
|---|---|---|
| Customer | `customer@tripzova.test`, `customer2@`, `customer3@` | Home page, `/dashboard` |
| Partner | `partner@tripzova.test`, `partner2@` to `partner6@` | `/partner` |
| New partner waiting for approval | `newpartner@tripzova.test` | `/partner` |
| Driver | `driver@tripzova.test`, `driver2@` to `driver6@` | `/driver` |
| Admin | `admin@tripzova.test`, `admin2@tripzova.test` | `/admin` |

Every email ends in `@tripzova.test`. Partner 2 works with driver 2, partner 3 with driver 3, and so on.

| Partner login | Sample business |
|---|---|
| `partner@` | Tapti Breeze Travels |
| `partner2@` | Diamond City Cabs |
| `partner3@` | Sahyadri Premium Rides |
| `partner4@` | Athwa Family Cabs |
| `partner5@` | Narmada Group Tours |
| `partner6@` | Dumas Coast Travels |

**Important for practice:** stay in one browser window, and sign out and in to change role. The demo saves your changes in that browser only, for 24 hours. In a second or private window you will not see them.

Everything in the demo is a sample: businesses, people, cars and prices. No real money moves. These logins do not work on tripzova.in.

## 2. Practice run: one trip from start to finish

1. **Customer** (`customer@`): enter Surat to Vadodara, set **When** to **Schedule**, choose a pickup time, press **Find rides**.
2. Press **Choose** on a car from **Tapti Breeze Travels**. Select **Cash**, press **Hold vehicle**, then **Submit booking**.
3. **Partner** (`partner@`): open **Bookings**, **Open trip**, **Assign driver**, and choose **Imran Shaikh**.
4. **Driver** (`driver@`): open **Trips**, **Open trip**, **Accept offer**, then **Arrived at pickup**.
5. **Customer**: open **My trips** and the trip. Note the **Pickup PIN**.
6. **Driver**: **Verify PIN and start**, then **Reached destination**, then **Report cash**.
7. **Customer**: press **Yes, I paid this amount**.
8. **Driver**: press **Complete trip**.
9. **Customer**: open the trip and use **Submit review**.
10. **Partner**: see the money in **Earnings**. **Admin**: see it in **Ledger**.

## 3. Practice run: add a new partner

1. **Newpartner**: sign in. Only the document review page shows, because the account is not approved.
2. **Admin**: **Approvals**, **Manage** on Hardik Modi's row, choose **approved**, give a reason, **Save decision**.
3. **Newpartner**: **Profile**, **Business details**, then **Create branch**.
4. **Newpartner**: **Fleet**, **Register vehicle**, then **Propose rates** on that car.
5. **Admin**: **Fleet**, type `pending` in **Exact status**, **Apply**, then approve the car with a document date.
6. **Admin**: **Approvals**, approve the pricing row.
7. **Customer**: search again. The new car is in the results.

## 4. Customer guide

| I want to | Where and how |
|---|---|
| Book a city, outstation, airport or hourly ride | Home page tabs, then **Find rides** |
| Book a return trip, add bags or pick a vehicle type | **Journey, luggage & vehicle options** |
| Add stops on the way | **+ Add stop** (up to 8) |
| Compare cars | Tick **Compare** on up to three cars, or use **Filter rides & fares** and sorting |
| See what the fare includes | **Route & charges** on any car |
| Book for someone else | At checkout, set **Booking for** to **Another passenger** |
| Pay a 20% advance (test only) | Open the trip, **Pay advance** |
| Change the pickup time | Open the trip, **Reschedule or report a flight delay**, then accept the new quote |
| Accept or refuse a different car | Open the trip, **Accept change** or **Decline and keep original** |
| Cancel | Open the trip, **Review cancellation**. The fee and refund show before you confirm |
| Share trip status with family | Open the trip, **Create sharing link**. It shows status, not live location |
| Report a problem | Open the trip, **Report a problem**, or use the chat button |
| Save places, routes and favourite cars | **Saved places** and **Favourites** |
| Download records | **Profile**, **Booking records** |

**Cancellation fee:** free with 6 hours or more before pickup. After that it is 10% of the fare, never more than ₹100.

**Pickup PIN:** tell it to the driver only after checking the car and the driver. Never share a bank OTP.

## 5. Partner guide

| Page | What you do there |
|---|---|
| **Overview** | See fleet, requests, trips, earnings and anything that needs attention |
| **Bookings** | Accept or reject requests, assign or change the driver, offer another car, change the time, cancel |
| **Fleet** | Register and edit cars, send document references, propose rates, block time for repairs, archive a car |
| **Drivers** | Invite a driver, suspend, or bring a driver back |
| **Dispatch** | See what each car is booked or blocked for. Release a block you made |
| **Earnings** | See earnings, commission and cash, and download a CSV |
| **Settlements** | See the weekly commission bill. Raise a dispute if it looks wrong |
| **Analytics** | See month by month bookings and money |
| **Notifications**, **History** | See updates and older records |
| **Profile** | Edit business details, create a branch, invite a dispatcher |

- A new or edited car goes to Admin for approval before customers can book it.
- New rates apply only after Admin approves them.
- If the customer does not come, open the trip after the driver arrives and send a no-show report. Admin decides.
- **Settlements:** commission is 5%. You collect the cash, then pay TRIPZOVA its commission each week.

## 6. Driver guide

| Page | What you do there |
|---|---|
| **Overview** | See whether you are on shift and how many trips are waiting |
| **Trips** | Accept or decline offers and run the trip |
| **Shift** | Add the hours you can work |
| **Declared work** | Record driving done elsewhere, so you do not go over the daily limit |
| **Activity** | See trips by month. This is not a pay slip |
| **Profile** | See your status and send a document reference |

**Order of buttons on a trip:** Accept offer → Arrived at pickup → Verify PIN and start → Reached destination → Report cash → Complete trip.

**Complete trip** stays hidden after you report cash until the customer confirms the amount. Park safely before using the buttons.

## 7. Admin guide

Changes need a staff code. Type it in **One-time staff code** and press **Verify for changes**. In the demo the code is `123456`, and you are already verified when you sign in. On the real site the code comes from your authenticator app, set up with **Enroll or rotate authenticator**.

**Daily work**

| Page | What you do there |
|---|---|
| **Overview** | See totals for accounts, fleet, bookings, money and open reports |
| **Approvals** | Approve or reject partners, prices and documents. Waiting items are at the top |
| **Drivers**, **Fleet** | Approve, reject or suspend. Correct a number plate, or block a car |
| **Schedule** | See bookings and blocks. Release a block |
| **Bookings**, **Events**, **Assignments** | Look up trips, and cancel one if needed |
| **Support**, **Safety** | Answer reports, set priority and status, add internal notes |
| **Cancellation reviews** | Decide no-show and fee waiver requests |

**People and access**

| Page | What you do there |
|---|---|
| **Accounts** | Approve, block, suspend or reactivate an account |
| **Staff** | Change what each staff member can open |
| **Privacy** | See consent and deletion requests |
| **Audit**, **Denials** | See who changed what, and refused attempts |

**Money**

| Page | What you do there |
|---|---|
| **Ledger** | See every earning, commission and cash entry, and download a CSV |
| **Settlement statements** | Create the weekly bill, record a payment you have checked, decide disputes |
| **Commission agreements** | Set a special rate for one partner, up to 7.5% |
| **Refund commission reversal** | Give back commission after a refund |
| **Reconcile** | Record a correction |

To fill a **Partner ID** box, open **Accounts** and press the short code in the **Record** column. That copies the full ID.

**Site setup**

| Page | What you do there |
|---|---|
| **Settings** | Change booking rules and vehicle categories: **Save validated draft**, then **Approve**, then **Publish**. On the real site a second admin must approve |
| **Chatbot** | Edit help questions and answers, **Preview**, **Publish** |
| **Launch invites** | Invite a partner for a city |
| **Launch metrics** | Check booking health. Stop new bookings in an emergency, and release the stop |
| **Branches**, **Members** | Rename or archive branches, manage team access |
| **Notices**, **Documents**, **Duplicates**, **Jobs**, **Health** | Check messages, papers, repeated records and system status |

Use the **Search sections** box at the top to find any page quickly.

## 8. What is a sample or switched off

- Payments are test only. No card is asked for.
- Uploading documents and car photos is switched off until a virus scanner and private storage are set up. Only a reference can be sent.
- Creating an account needs SMS verification, which is not set up on the demo. Use the accounts above.
- There is no live car tracking and no emergency dispatch. In danger, call 112.
- The demo is simpler than the real site. Prices are estimates, one admin can approve alone, an approved price is live at once, an approved driver joins the team without accepting, and the emergency stop only shows its status.

# Turning on Google Maps, Google login, email and SMS

The code is ready. These services start only on the real V2 server, with your
own accounts. The demo site never sends email or SMS. Type keys only into
Render, Vercel or `server/.env`. Never put them in chat or in Git.

## Free setup (start here)

| Feature | Free service | Steps |
| --- | --- | --- |
| Google Maps and Google login | Google Cloud free monthly limit (billing card required) | Section 1 |
| Sign-up codes and booking emails | Brevo, 300 emails a day | Section 2 |
| Booking alerts on phones, in place of SMS | Web push, no account | Section 3 |
| Booking SMS | Not free. Leave off until you want it | Section 4 |

Customers confirm by email code or Google. Their mobile number is saved for
the driver but not verified; they can verify it later in their profile.
Partners and drivers still verify their mobile by SMS through MSG91, so that
account needs a small balance.

## 1. Google Cloud (maps and login)

Project: the one that owns the current keys. Billing must be on.

**Enable these APIs:** Maps JavaScript, Geocoding, **Places API (New)**,
**Routes API**, **Maps Embed API**. Checked on 1 January 2027 with the current browser key:
the map and Geocoding work; address search (Places), Routes and Embed are refused.

**Keys**

| Key | Where it goes | Restrict it to |
| --- | --- | --- |
| Browser key | Vercel `VITE_GOOGLE_PLACES_KEY` | Websites `https://tripzova.in/*`, `https://www.tripzova.in/*`; APIs Maps JavaScript, Places (New), Geocoding, Maps Embed |
| Server key | Render `GOOGLE_PLACES_SERVER_KEY` and `GOOGLE_ROUTES_SERVER_KEY` | APIs Places (New) and Routes |

Set the two server keys first. Without them the server refuses Google
addresses. After Maps Embed is on, set Vercel `VITE_GOOGLE_ROUTE_MAP=yes` to
draw the route on trip pages. "Open route in Google Maps" needs no key.

**Login:** open Credentials, then the OAuth client, then Authorised redirect URIs, and add
`https://api.tripzova.in/api/auth/google/callback`. Google refuses it today;
only the localhost address is registered. Publish the OAuth consent screen.
On Render set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and
`GOOGLE_CALLBACK_URL` (that same address). A first-time Google user confirms
a mobile number. For customers this is typed only and free; partners get an
SMS code.

## 2. Email

Choose one, then set `TRIPZOVA_ALLOW_MAIL=yes` on Render.

- **Brevo (recommended):** verify your sender address or domain, create an API
  key, set `BREVO_API_KEY` and `SMTP_FROM`. It works on Render's free plan,
  which blocks normal mail ports.
- **Gmail or other SMTP:** `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`,
  `SMTP_USER`, `SMTP_PASS` (a Google *app password*, not your login password)
  and `SMTP_FROM`. Needs a paid Render plan.

## 3. Phone alerts (free)

From the `server` folder run `npm run push:keys` once. Put both printed lines
in Render. Keep the private one secret, and do not make new keys later: that
switches off alerts people already allowed. Each person presses **Turn on
alerts** on a trip or the Notifications page. On iPhone they first add the
site to the Home Screen.

## 4. SMS (MSG91)

Indian law requires a registered sender and template (DLT).

1. Register the business on a DLT portal and get a sender ID approved.
2. Get this service template approved, and add it in MSG91 as a Flow with the
   variable names `number`, `status`, `pickup`:
   `TRIPZOVA booking ##number##: ##status##. Pickup ##pickup##. See My trips on tripzova.in`
3. On Render set `MSG91_AUTHKEY`, `MSG91_BOOKING_TEMPLATE_ID` and
   `TRIPZOVA_ALLOW_SMS=yes`.

## 5. Test one message

Put the same values in `server/.env`, then from the `server` folder run:

```
npm run check:providers -- --email you@example.com --phone 919876543210
```

It sends one test email and one test SMS, and touches no database.

## 6. Launch

Follow `CUTOVER_ROLLBACK.md` (backup first). This release adds the
`deliveries` and `pushDevices` collections; their indexes must exist before the server starts.
`node scripts/check-indexes.js` lists what is missing.

## Who gets what

| Event | Customer | Partner | Driver |
| --- | --- | --- | --- |
| Booking made | email, SMS | email, SMS | |
| Accepted / refused / request expired | email, SMS | email (expired) | |
| Driver offered a trip | | | email, SMS |
| Driver accepted | email, SMS | email | |
| Driver declined or did not answer | | email, SMS | |
| Driver arrived | email, SMS | | |
| Change proposed | email | | |
| Replacement vehicle proposed | email, SMS | | |
| Customer accepted the change | email | email, SMS | |
| Cancelled | email, SMS | email, SMS | email, SMS, if assigned |
| Completed | email | | |

Phone alerts go out for every event in this table, to devices that turned them
on. SMS goes only to verified mobile numbers. Customers can switch email or SMS
off in their profile. Each message is sent once, retried if the provider
fails, and dropped after six hours. The pickup PIN is never included.

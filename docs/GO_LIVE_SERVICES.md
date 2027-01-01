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
| Partner documents, with virus scanning | Amazon AWS free limits (payment card required) | Section 5 |
| Car photos | Your existing Cloudinary account | Section 6 |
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
`https://api.tripzova.in/api/auth/google/callback`. Done on 1 January 2027,
and the consent screen is published.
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

## 5. Partner documents (Amazon AWS)

Partners send phone photos or PDFs up to 10 MB. Each file is scanned, then kept
in private storage. If the scan gives no answer, nothing is saved. Scanning is
free up to 1,000 requests and 1 GB a month; storage and requests cost a little.

1. Create the AWS account. Turn on MFA for the main login.
2. **Spending alert:** Billing, Budgets, create a monthly cost budget of $1 with
   an email alert. It warns you; it does not stop charges.
3. Choose the region **Asia Pacific (Mumbai) ap-south-1**. Check that GuardDuty
   offers *Malware Protection for S3* there before you continue.
4. **S3, Create bucket:** keep *Block all public access* on, ACLs disabled,
   versioning off, encryption SSE-S3.
5. **GuardDuty, Malware Protection for S3, Enable:** choose the bucket, limit it
   to the prefix `incoming/`, and switch **tag scanned objects on**. Let AWS
   create the role. The server cannot read results without the tags.
6. **Bucket, Management, Lifecycle rules:** delete `incoming/` objects after 1
   day, and `documents/` objects 30 days after your retention period. The server
   deletes expired documents itself; these rules catch anything left over.
7. **IAM, Users:** create `tripzova-server` without console access and attach
   only this policy, with your bucket name. Then create one access key.

```json
{"Version":"2012-10-17","Statement":[
  {"Effect":"Allow","Action":["s3:PutObject","s3:DeleteObject"],
   "Resource":["arn:aws:s3:::BUCKET/incoming/*","arn:aws:s3:::BUCKET/documents/*"]},
  {"Effect":"Allow","Action":"s3:GetObjectTagging","Resource":"arn:aws:s3:::BUCKET/incoming/*"},
  {"Effect":"Allow","Action":"s3:GetObject","Resource":"arn:aws:s3:::BUCKET/documents/*"},
  {"Effect":"Allow","Action":"s3:ListBucket","Resource":"arn:aws:s3:::BUCKET"}]}
```

8. Put `EVIDENCE_S3_BUCKET`, `EVIDENCE_S3_REGION`, `EVIDENCE_S3_ACCESS_KEY_ID`,
   `EVIDENCE_S3_SECRET_ACCESS_KEY` and `EVIDENCE_RETENTION_DAYS` in
   `server/.env`, then from `server` run `npm run check:providers -- --documents`.
   It stores and deletes one small file and scans a harmless test virus.
   Remove these lines from `server/.env` afterwards: local development refuses
   to start with live storage keys.
9. Put the same values on Render, with `TRIPZOVA_ALLOW_DOCUMENT_UPLOAD=yes`.

Your lawyer decides `EVIDENCE_RETENTION_DAYS` (1 to 3650). It counts from the
upload and must be longer than a document's validity, or that approval fails.
The required document list (`TRIPZOVA_DOCUMENT_POLICY_JSON`) is also still your
decision.

## 6. Car photos (Cloudinary)

With the `CLOUDINARY_*` keys on Render, set `TRIPZOVA_ALLOW_PHOTO_UPLOAD=yes`.
Partners send photos under Fleet. Staff approve them under Admin, Car photos.
The partner then adds the photo, which sends the car back for approval. Before
approval a photo is never shown on the site, but it has a long, hard-to-guess
Cloudinary address. Refused and withdrawn photos are deleted; photos nobody
reviews within 30 days stay in Cloudinary until you delete them there.

## 7. Test one message

Put the same values in `server/.env`, then from the `server` folder run:

```
npm run check:providers -- --email you@example.com --phone 919876543210
```

It sends one test email and one test SMS, and touches no database.

## 8. Launch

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

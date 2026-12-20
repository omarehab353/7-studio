# 7 STUDIO

Use Node 24. Run `npm ci` and `npm start` and open [7 STUDIO](http://127.0.0.1:3000). Express creates a private local SQLite repository and separate image files under the ignored `.studio/` directory. Back up both together. New server installations start empty. Register a business owner to create the first shop.

## Deployment checks

The Vercel project uses separate Neon and private Blob resources for Preview and Production. The resource names are `studio7-preview` and `studio7-production` respectively. Do not connect a preview deployment to production storage. The application uses its own email and password authentication. The database connection and Blob token are server-only.

- Apply the idempotent migration with `vercel env run -e preview -- node scripts/migrate.cjs` and repeat for production after verifying the target.
- Verify private storage with `vercel env run -e preview -- node scripts/check-blob.cjs`. It creates and removes a unique test image.
- Only on an **empty staging database**, run `vercel env run -e preview -- node tests/server.cjs --cloud-test`. This starts Express locally with the linked services, runs browser tests and removes the records created by that run. The default `npm test` uses isolated local data.
- Preview branch protection stays enabled. The Vercel build checks PostgreSQL access and Blob listing before publishing the site.

## Hosting and upgrades

1. Use Node 24. Leave `STUDIO_STORAGE` unset during setup. Express uses SQLite and files on this computer. Vercel serves the browser demo and disables the account API until cloud mode is selected. Individual credentials alone do not enable shared storage.
2. Create a dedicated Neon Postgres project in the Vercel function region. In the [Neon console](https://console.neon.tech/) open SQL Editor on the intended branch and database. Run [database/repository.sql](database/repository.sql) as the database owner. This migration creates the private schema and the single JSONB repository only if absent. Check that `SELECT id FROM studio.repository;` returns one row with ID 1. Do not run the unrelated database/booking.sql sketch. Use Connect with the same branch, database and role and enable connection pooling. Save the full connection string with its SSL options as `DATABASE_URL` under the project's Vercel Settings → Environment Variables.
3. In Vercel Storage create a **private** Blob store. Connect it to 7-studio and enable the read-write token environment variable option. Check that `BLOB_READ_WRITE_TOKEN` exists in the same deployment environment. Never put either credential in source, chat or client code.
4. Only after deploying the code that supports the storage switch, set `STUDIO_STORAGE` to `cloud` in that environment and redeploy. Use separate resources for preview and production. The build checks schema access and Blob listing without writing data. Verify private access, registration, booking, photo upload and retrieval in a second session before launch. To revert to the browser demo, unset the switch and redeploy. No automatic data transfer occurs.
5. Server writes serialize on the repository row. Slot checks and appointment edits happen in the same transaction. This approach suits small deployments. Before larger rollouts add request limits and monitoring, split high-volume operations into indexed records and test database backups and recovery.
6. The previous site had no shared customer database. Use `/?local` on the original browser and origin to open its local archive. File-based installations still open via index.html. The archive keeps legacy accounts, password verifiers, relationships and bookings in place. Images there use IndexedDB. The data is browser-local and anyone with access to that browser can inspect it. Never use real personal data in demo mode. No browser account is granted server access by importing its local role. Moving private legacy data into shared storage requires an operator-reviewed migration with identity and business ownership verification.
7. On repository access the slug backfill assigns a stable suffix once, keeping shop IDs intact. Existing slugs are aliases. Legacy shop hashes resolve to canonical links on HTTP. Original directory entries share preassigned random codes across browsers. Custom archive entries only resolve where their records exist. In Shop Settings change the readable part and confirm to keep the suffix and previous links.

## Sign-in and email recovery

The production origin is `https://7-studio-virid.vercel.app`. Register this exact origin in a Google Identity Services web client, without a path. Set `GOOGLE_CLIENT_ID` for the appropriate deployment. The browser uses the public client ID. The server verifies the Google token, audience, nonce and role. Existing accounts link a matching Google identity from profile settings after password login. New Google accounts complete the phone and owner business fields.

Recovery requires `APP_ORIGIN` (HTTPS origin), `GMAIL_USER` and a separate `GMAIL_APP_PASSWORD` stored only in server environment settings. Redeploy after configuration. The server queues mail through Gmail SMTP on port 465. Single-use links expire in 15 minutes. A successful change invalidates existing sessions. A generic recovery response does not confirm email delivery. Verify the inbox separately. Do not use production mail credentials on arbitrary preview branches.

## Working hours and controls

Each barber has seven weekly working windows, optional recurring breaks, one-off blocks and an optional interval in minutes. The default interval follows the service. An end time earlier than the start represents an overnight shift. All bookings use Cairo time. A date off blocks the entire calendar date including spillover. Service durations and existing booking snapshots determine overlap checks.

The existing repository grows additively on writes. Optional collections include reviews, subscriptions, settings, admin sessions, private notes, login throttles and audit entries. Older records retain their IDs. Unknown registration dates remain blank. Manual subscriptions have no payment gateway. Read-only operations avoid rewriting unchanged repository contents.

The platform administrator is a separate server-only principal. Set the sensitive Production variable `STUDIO_ADMIN` through the local setup script. It stores the username, salt and verifier. The optional `STUDIO_ADMIN_TOTP` variable accepts an authenticator's base32 secret. Keep it private and enroll the same secret before activation. Require HTTPS and a matching `APP_ORIGIN`. Dashboard writes require the admin password again. Five failed attempts trigger a 15-minute lockout. Login expires after 30 minutes. No private controls are linked from public pages.

## Shop links and Google Maps

In **Share Your Shop**, copy a shop or branch URL. Shop slugs are assigned once and retained after renaming. The QR code is generated locally. The Express route `/shop/:slug/:branch?` opens the shop directly. Vercel rewrites public URLs to the app and checks dashboard access through a server function. File links and loopback URLs are local previews only. Social sharing requires a publicly reachable site. Server-created shops and appointments persist across sessions. Photos accept JPEG, PNG and WebP up to 3 MB and 25 megapixels. The app crops square previews and stores re-encoded WebP images separately. Personal images require a session with access to the profile or an associated customer booking.

In **Branches**, paste a Google Maps pin link and preview the location. Direct coordinates are range checked, not proof a business exists. Check the pin and address before saving. Express follows supported Google short redirects. Set server-only `GEOAPIFY_API_KEY` for Geoapify Free address and reverse lookups. Owners confirm the preview before saving. Google-only place IDs require a pin or address on this plan. The alternative Google Geocoding integration uses `GOOGLE_MAPS_API_KEY` only when the free provider is absent. Google billing is not required for pin parsing. Keep the key off the client. Unresolvable redirects or ambiguous results require an expanded location link. Previewing loads an external Google Maps iframe with branch coordinates. The server listens on loopback for local development. External geocoding requests require an owner session and are limited to 10 per owner per minute and 100 per rolling day across the deployment. Coordinate pins remain usable without a geocoding key.


## Try both sides in the local archive

- Every page load starts as a guest. Choose **Log in**, select the customer or business owner card and choose **Try demo account** to use sample data. Log out before switching roles. On small screens scroll the dashboard navigation horizontally.
- **Sign up** opens two role cards. Both forms require a name, phone, email, password and confirmation. Business owners also enter their business name, which prefills their first shop name.
- Guest confirmation stores only the selection route in tab session storage. Customer registration or login returns to review, including after an auth-page refresh. A draft does not reserve a slot. Confirm or cancel to clear it.
- Make a booking at **The Gentlemen’s Club** or **Blade & Co.** to see it in the demo owner's calendar. Other shops represent independent owners. Choose a date more than two hours ahead to test changes and cancellation with the initial policy.
- In **Booking calendar**, select the date and update a visit to Completed. The customer earns 50 points and the visit contributes to revenue. Cancelled bookings release their time and earn no points.
- For a new business, register as a business owner and add a shop, branch, service and barber. Assign the service when creating or editing the barber. In Working hours, uncheck closed days, add a blocked date or time range, or uncheck an existing block to release it. Existing reservations are preserved when availability changes.
- Listings use Cairo time (Africa/Cairo) and EGP. The language switch changes the layout and interface labels. User-entered names stay as entered.
- The demo stores state under `7-studio-v2` and the language under `lang` in browser local storage. Use sample details only. Clear those keys and reload for fresh data.

## Nearby branches

Choose **Find Nearby Barbershops** on Home or Explore and confirm **Use my location**. Use HTTPS or localhost when hosting. The browser controls permission. The page computes straight-line distances locally and retains only a temporary table of distances. Clear filters or reload to discard it. Search by city, neighborhood or address without sharing a location.

For a local example, set a test browser's location to 30.04442, 31.23571 in Cairo. The demo includes approximate Cairo and other Egyptian branch locations. Owners can paste a Maps link or optionally enter coordinates. Unlocated branches remain searchable by address.

New sample services start without prices. Owners enter a price in Services. Unpriced services show **Price unavailable** and remain bookable. Completed bookings without a recorded price are excluded from revenue. Existing stored amounts are preserved. Updating a service price does not reprice existing bookings.


## Frontend boundaries

- `js/data.js` contains the mock repository, demo records, scheduling, cancellation and points rules. The other scripts provide shared rendering, discovery, booking, account and management views. Hash routes allow navigation without server rewriting.
- The local account verifier and role guards are for demonstration. Guest, customer and business owner routes are separated in the browser. The active identity stays in memory and is cleared on logout or reload. All demo records are local to this browser. There is no barber login. Google sign-in and email recovery are available only on configured server deployments.
- The server API in `database/service.cjs` enforces account roles and ownership and derives prices, appointment durations and rewards. Passwords are verified using PBKDF2. Browser sessions use host-only HttpOnly cookies (Secure on Vercel) with a rolling one-year lifetime. Logout revokes the current session. Password reset revokes every session for the account. Public results omit private profiles and bookings.

## Browser checks

With Node.js and Microsoft Edge installed, run `npm ci` followed by `npm test`. Playwright uses an isolated browser profile and saves screenshots to `samples/`. These tools are only for development.

## Assets

Local DM Sans, Playfair Display and Noto Sans Arabic files via Fontsource. Icons adapted from Lucide. License texts are in `assets/`. Demo photography from Unsplash follows.

- [0.jpg](https://images.unsplash.com/photo-1585747860715-2ba37e788b70)
- [1.jpg](https://images.unsplash.com/photo-1503951914875-452162b0f3f1)
- [2.jpg](https://images.unsplash.com/photo-1621605815971-fbc98d665033)
- [7.jpg](https://images.unsplash.com/photo-1517832606299-7ae9b720a186)
- [9.jpg](https://images.unsplash.com/photo-1599351431202-1e0f0137899a)
- [10.jpg](https://images.unsplash.com/photo-1512690459411-b9245aed614b)
- [12.jpg](https://images.unsplash.com/photo-1622286342621-4bd786c2447c)
- [13.jpg](https://images.unsplash.com/photo-1567894340315-735d7c361db0)
- [16.jpg](https://images.unsplash.com/photo-1592647420148-bfcc177e2117)

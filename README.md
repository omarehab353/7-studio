# 7 STUDIO

Run `npm ci` and `npm start`, then open [7 STUDIO](http://127.0.0.1:3000). This enables the Express Maps resolver and clean shop links. Opening [index.html](./index.html) directly still supports coordinate links and hash routes. Browser storage is separate for each origin.

## Shop links and Google Maps

In **Share Your Shop**, copy a shop or branch URL. Shop slugs are assigned once and retained after renaming. The QR code is generated locally. The Express route `/shop/:slug/:branch?` opens the shop directly. Static hosting uses hash links. File links and loopback URLs are local previews only. Social sharing requires a publicly reachable site. Custom shops and appointments only exist in the same browser profile and origin until shared persistence is connected.

In **Branches**, paste a Google Maps pin link and preview the location. Direct coordinates are range checked, not proof a business exists. Check the pin and address before saving. Express follows supported Google short redirects. For named addresses, place IDs and reverse lookup, enable Google's Geocoding API and supply `GOOGLE_MAPS_API_KEY` through the server environment before startup. Keep the key off the client. Unresolvable redirects or ambiguous results require an expanded location link. Previewing loads an external Google Maps iframe with branch coordinates. The server listens on loopback for local development. Add authenticated owner checks and request limits before exposing the resolver.

[PostgreSQL design draft](database/booking.sql) targets a private Supabase schema behind Express. It has not been applied. Enforce owner and customer roles server-side and allocate unique slugs with retry on conflict. Serve public shop records from an explicit field allowlist.

## Try both sides

- Every page load starts as a guest. Choose **Log in**, select the customer or business owner card and choose **Try demo account** to use sample data. Log out before switching roles. On small screens scroll the dashboard navigation horizontally.
- **Sign up** opens two role cards. Both forms require a name, phone, email, password and confirmation. Business owners also enter their business name, which prefills their first shop name.
- Guest confirmation stores only the selection route in tab session storage. Customer registration or login returns to review, including after an auth-page refresh. A draft does not reserve a slot. Confirm or cancel to clear it.
- Make a booking at **The Gentlemen’s Club** or **Blade & Co.** to see it in the demo owner's calendar. Other shops represent independent owners. Choose a date more than two hours ahead to test changes and cancellation with the initial policy.
- In **Booking calendar**, select the date and update a visit to Completed. The customer earns 50 points and the visit contributes to revenue. Cancelled bookings release their time and earn no points.
- For a new business, register as a business owner and add a shop, branch, service and barber. Assign the service when creating or editing the barber. In Working hours, uncheck closed days, add a blocked date or time range, or uncheck an existing block to release it. Existing reservations are preserved when availability changes.
- Listings use Dubai time (UTC+4) and EGP. The language switch changes the layout and interface labels. User-entered names stay as entered.
- The demo stores state under `7-studio-v2` and the language under `lang` in browser local storage. Use sample details only. Clear those keys and reload for fresh data.

## Nearby branches

Choose **Find Nearby Barbershops** on Home or Explore and confirm **Use my location**. Use HTTPS or localhost when hosting. The browser controls permission. The page computes straight-line distances locally and retains only a temporary table of distances. Clear filters or reload to discard it. Search by city, neighborhood or address without sharing a location.

For a local example, set a test browser's location to 30.04442, 31.23571 in Cairo. The demo includes approximate Cairo and Dubai branch locations. Owners can paste a Maps link or optionally enter coordinates. Unlocated branches remain searchable by address.

New sample services start without prices. Owners enter a price in Services. Unpriced services show **Price unavailable** and remain bookable. Completed bookings without a recorded price are excluded from revenue. Existing stored amounts are preserved. Updating a service price does not reprice existing bookings.

For a future Express API backed by Supabase PostgreSQL, store prices as fixed precision amounts in EGP, and save address and nullable paired latitude/longitude fields per branch. The client can keep calculating distances from public branch records without transmitting visitor coordinates.

## Frontend boundaries

- `js/data.js` contains the mock repository, demo records, scheduling, cancellation and points rules. The other scripts provide shared rendering, discovery, booking, account and management views. Hash routes allow navigation without server rewriting.
- The local account verifier and role guards are for demonstration. Guest, customer and business owner routes are separated in the browser. The active identity stays in memory and is cleared on logout or reload. All demo records are local to this browser. There is no barber login. Google sign-in remains disabled pending OAuth and profile phone completion.
- Future Express and PostgreSQL work should move authentication, role checks, appointment validation, conflict prevention across simultaneous users, status transitions and rewards to the server. Replace the local repository and direct state updates with API calls. The local Express helper handles static files, links and Maps only.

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

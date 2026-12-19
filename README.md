# 7 STUDIO

Open [index.html](./index.html) directly in a current Edge or Chrome browser. The site runs from the files in this directory, with no build or server required. Localhost or HTTPS is recommended if hosting the files, as the demo account functions use Web Crypto.

## Try both sides

- Every page load starts as a guest. Choose **Log in**, select the customer or business owner tab and choose **Try demo account** to use sample data. Log out before switching roles. On small screens scroll the dashboard navigation horizontally.
- **Sign up** opens two role cards. Both forms require a name, phone, email, password and confirmation. Business owners also enter their business name, which prefills their first shop name.
- Guests can select a slot. Signing in as a customer opens the overview with a **Resume booking** link. The slot is checked again at confirmation.
- Make a booking at **The Gentlemen’s Club** or **Blade & Co.** to see it in the demo owner's calendar. Other shops represent independent owners. Choose a date more than two hours ahead to test changes and cancellation with the initial policy.
- In **Booking calendar**, select the date and update a visit to Completed. The customer earns 50 points and the visit contributes to revenue. Cancelled bookings release their time and earn no points.
- For a new business, register as a business owner and add a shop, branch, service and barber. Assign the service when creating or editing the barber. In Working hours, uncheck closed days, add a blocked date or time range, or uncheck an existing block to release it. Existing reservations are preserved when availability changes.
- Listings use Dubai time (UTC+4) and EGP. The language switch changes the layout and interface labels. User-entered names stay as entered.
- The demo stores state under `7-studio-v2` and the language under `lang` in browser local storage. Use sample details only. Clear those keys and reload for fresh data.

## Nearby branches

Choose **Find Nearby Barbershops** on Home or Explore and confirm **Use my location**. Use HTTPS or localhost when hosting. The browser controls permission. The page computes straight-line distances locally and retains only a temporary table of distances. Clear filters or reload to discard it. Search by city, neighborhood or address without sharing a location.

For a local example, set a test browser's location to 30.04442, 31.23571 in Cairo. The demo includes approximate Cairo and Dubai branch locations. Owners can enter both coordinates in Branches. Unlocated branches stay available for manual searches. There is no map provider or geocoding service.

New sample services start without prices. Owners enter a price in Services. Unpriced services show **Price unavailable** and remain bookable. Completed bookings without a recorded price are excluded from revenue. Existing stored amounts are preserved. Updating a service price does not reprice existing bookings.

For a future Express API backed by Supabase PostgreSQL, store prices as fixed precision amounts in EGP, and save address and nullable paired latitude/longitude fields per branch. The client can keep calculating distances from public branch records without transmitting visitor coordinates.

## Frontend boundaries

- `js/data.js` contains the mock repository, demo records, scheduling, cancellation and points rules. The other scripts provide shared rendering, discovery, booking, account and management views. Hash routes allow navigation without server rewriting.
- The local account verifier and role guards are for demonstration. Guest, customer and business owner routes are separated in the browser. The active identity stays in memory and is cleared on logout or reload. All demo records are local to this browser. There is no barber login. Google sign-in remains disabled pending OAuth and profile phone completion.
- Future Express and PostgreSQL work should move authentication, role checks, appointment validation, conflict prevention across simultaneous users, status transitions and rewards to the server. Replace the local repository and direct state updates with API calls. No backend, external auth provider or database is included.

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

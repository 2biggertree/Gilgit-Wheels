# Gilgit Wheels — Research & Product Spec

Updated Dec 19, 2026

## Summary

Build a mobile-first car marketplace for Gilgit-Baltistan and the north (Malakand, Swat, Chitral, ex-FATA) that lists NCP, locally registered and custom-paid vehicles, with each car's paperwork status shown on the listing.

- **The gap:** national platforms barely cover GB. OLX's Gilgit car category showed only 4 results in December 2026, some of them actually in Abbottabad. Trade happens on Facebook, WhatsApp and in dealer yards.
- **The demand:** NCP cars sell at roughly half their legal price, and the north holds hundreds of thousands of them.
- **The catch:** NCP status is legally grey and federal policy is being reworked right now. The product must be built so a policy change makes it stronger, not illegal.
- **Founders:** you (product/build) and your friend (co-founder).

## Market

The north is a large NCP market whose listings are mostly offline. GB is the smaller, underserved end of it.

| Region | NCP vehicles (estimate) | Source |
| --- | --- | --- |
| ex-FATA + PATA (incl. Malakand) | ~400,000 (FBR to Senate, Nov 2026) | [pkrevenue](https://pkrevenue.com/fbr-400000-ncp-vehicles-former-fata-pata/) |
| Malakand Division, profiled | ~130,000 (Excise, Oct 2026) | [ProPakistani](https://propakistani.pk/2026/10/08/excise-department-completes-profiling-of-130000-ncp-vehicles/) |
| Gilgit-Baltistan | 13,000+ (older official estimate; likely higher now) | [Express Tribune](https://tribune.com.pk/story/117736/entertainment) |

- **Where GB's fleet sits:** mostly Gilgit, then Skardu.
- **Price gap:** about 50% below showroom price is typical; PakWheels quoted a Haval at Rs 76 lac NCP against Rs 1.3 crore legal ([PakWheels](https://www.pakwheels.com/blog/?p=186946)).
- **Where trade happens today:** Swat and Malakand showrooms, Facebook groups, WhatsApp and word of mouth. NCP ads on Facebook are open and common ([ProPakistani](https://propakistani.pk/?p=207782)).
- **Open question:** how many cars change hands in GB per month. This needs field research (see Next steps).

## Legal and regulatory landscape (Dec 2026)

NCP vehicles are tolerated inside specific zones but illegal to drive elsewhere, and their future is under active federal review. This is the biggest risk to the business. Get a lawyer's opinion before launch.

| Date | Development | Source |
| --- | --- | --- |
| Nov 2026 | FBR told the Senate finance committee ~400,000 NCP vehicles circulate in ex-FATA/PATA; committee asked for a registration and taxation policy. No final decision yet. | [Daily Pakistan](https://en.dailypakistan.com.pk/25-Nov-2026/registration-policy-expected-for-400000-non-customs-paid-cars-in-pakistan) |
| Oct 2026 | KP Excise finished profiling ~130,000 NCP vehicles in Malakand and told showrooms to profile cars in stock. | [ProPakistani](https://propakistani.pk/2026/10/08/excise-department-completes-profiling-of-130000-ncp-vehicles/) |
| May 2026 | Customs ran a nationwide anti-smuggling crackdown that included NCP vehicles. | [Customs Today](https://customstoday.media/no-amnesty-for-non-customs-paid-vehicles-fbr/) |
| May 2026 | Dir: only profiled NCP cars with an official board allowed on roads after the deadline. | [Dawn](https://www.dawn.com/news/amp/1999560) |
| Apr 2026 | Bajaur police cracked down on unprofiled NCP vehicles. | [Express Tribune](https://tribune.com.pk/story/2566841/bajaur-police-crack-down-on-ncp-vehicles) |
| Jan 2026 | Customs seized NCP vehicles from a Quetta showroom. | [PID](https://pid.gov.pk/site/press_detail/31541) |

**What this means for the product**

- **Showrooms are a target.** Enforcement has hit dealers directly (Quetta). A platform listing their stock could be asked for data or held liable.
- **Profiling is the new baseline in KP.** A profiled car is the safest kind of NCP listing; an unprofiled one is a risk.
- **GB's position differs from KP's.** GB has its own special tax status and police-issued temporary registration for NCP vehicles. Its current 2026 rules were not found online and must be checked with GB Excise in person.
- **Regularisation would help us.** If the federal policy lets owners pay duty and register, a marketplace that already tracks paperwork status becomes the obvious place to trade those cars.

## Competitor landscape

No platform is built for the north. The real competitor is Facebook and WhatsApp, not PakWheels.

| Competitor | What it does well | What it misses for the north |
| --- | --- | --- |
| [PakWheels](https://www.pakwheels.com/used-cars) | Pakistan's largest car marketplace; inspections, finance, auto parts, ~5 lac daily visitors | Few GB listings; no paperwork-status fields; Swat showed 17 Toyota listings |
| [OLX Pakistan](https://www.olx.com.pk/gilgit_g4060618/cars_c84) | Free general classifieds, wide reach | 4 car listings in Gilgit; no vehicle-specific trust features |
| [DrivePK](https://apps.apple.com/app/drivepk/id6752898198) | New AI-led marketplace with verified listings and a 24-hour inspection promise | National focus; very early (1 App Store rating) |
| Facebook groups and pages | Where NCP cars are actually advertised; free; fast | No search, no filters, scams, posts vanish, no verification |
| WhatsApp dealer groups | Trusted personal networks | Closed; hard for new buyers to enter |
| Showrooms in Swat, Mingora, Gilgit | Physical inspection, local trust | No online catalogue; buyers must travel |

**To research next:** list the 10 largest Facebook groups for GB and Swat cars, with member counts and posts per week. That shows the real demand and where to recruit early users.

## Target users

Dealers supply most listings; local buyers supply the traffic. Both must be won for the site to work.

| User | Who they are | What they need |
| --- | --- | --- |
| Dealer | Showrooms in Gilgit, Skardu, Hunza, Mingora, Batkhela | Cheap way to show stock to more buyers; leads by WhatsApp; bulk upload from phone |
| Local buyer | Resident of GB or Malakand looking for a jeep, pickup or car | Honest price, real photos, paperwork status, the car's exact town |
| Private seller | Owner selling one vehicle | Post in a few minutes, in Urdu, without a laptop |
| Transporter / tour operator | Runs Hiace, Prado or Land Cruiser fleets for tourism | 4x4s and vans that are reliable on mountain roads |
| Mechanic / inspector (later) | Trusted local workshop | Paid inspection jobs from the platform |

## Product principles and positioning

Position it as "the car marketplace for the north", not "the NCP site".

1. **All vehicles, not only NCP.** Custom-paid, GB-registered and NCP cars, plus jeeps, pickups and bikes. More listings, less legal exposure.
2. **Paperwork status is shown, never hidden.** Every listing states its status and where the car may legally be driven.
3. **Local first.** Towns and valleys as locations (Gilgit, Skardu, Hunza, Ghizer, Astore, Swat, Dir), Urdu and English, prices in lac.
4. **Works on a weak connection.** Light pages, compressed photos, usable on 3G.
5. **WhatsApp is the contact channel.** That is how people already trade; don't force in-app chat at launch.

## Scope (v1, one build)

Version 1 is the complete product, built in one go: everything a buyer, seller, dealer and admin needs, including paid promotions. Working name: **Gilgit Wheels**.

| Area | In v1 |
| --- | --- |
| Buyers | Search, filters, sorting, listing page, WhatsApp/call contact, favourites, saved searches with alerts, price guide, share, report an ad |
| Sellers | Phone sign-in, profile, post-ad wizard with photos, my ads (edit, renew, mark sold, hide, delete), ad stats |
| Dealers | Dealer account and public profile page, stock list, dealer plans, verified badge, lead stats |
| Money | Dealer plans (Basic, Standard, Premium), top placement, home-page featured cars, promoted dealerships, Instagram posts; paid by JazzCash, Easypaisa or bank transfer and confirmed by admin |
| Services | Tourist car rentals from partner companies and owners (10% commission); inspection and paperwork-check requests handled by staff with local partners |
| Admin and staff | Moderation queue, reports, users, dealers, payments, requests, catalogue, NCP rules, assisted listing (staff post ads for sellers who send them on WhatsApp), settings, audit log, dashboard |
| Platform | Urdu and English, installable web app with offline viewing, notifications, SEO, analytics, legal pages |
| Vehicle types | Cars, jeeps, pickups, vans, trucks and motorbikes |

**Not in v1** (each needs an outside partner or contract first):

- Card or wallet payments through an online gateway (v1 uses manual confirmation)
- WhatsApp Business API messages (v1 uses SMS and in-app notifications)
- Native Android or iOS app (v1 is an installable web app)
- Spare parts section
- Financing and insurance

## Site map

Every public and account page exists in Urdu (`/ur/…`, default) and English (`/en/…`). Admin pages are under `/[lang]/admin`.

| Route | Page | Who |
| --- | --- | --- |
| `/` | Home: search box, featured cars, promoted dealers, latest ads, rentals teaser, browse by area and by make | Everyone |
| `/vehicles` | Search results with filters, sort and pagination | Everyone |
| `/vehicles/[id]-[slug]` | Listing page | Everyone |
| `/dealers` | Dealer directory, promoted dealers first, filter by town | Everyone |
| `/dealers/[slug]` | Dealer profile and stock | Everyone |
| `/rentals` | Rental search by pickup town, dates, seats, type | Everyone |
| `/rentals/[id]` | Rental vehicle page with calendar, price, rules, reviews, booking request | Everyone |
| `/price-guide` | Price lookup by make, model and year | Everyone |
| `/login` | Phone sign-in | Signed out |
| `/sell` | Post-ad wizard (also edits a draft) | Signed in |
| `/account` | Profile: name, language, phone | Signed in |
| `/account/ads` | My ads with status, stats and actions | Signed in |
| `/account/ads/[id]/edit` | Edit an ad | Owner |
| `/account/ads/[id]/promote` | Top placement, home-page feature, Instagram post | Owner |
| `/account/favourites` | Saved ads | Signed in |
| `/account/searches` | Saved searches and alert settings | Signed in |
| `/account/notifications` | Notification list | Signed in |
| `/account/payments` | Orders, payment status, receipts | Signed in |
| `/account/requests` | My inspection and paperwork-check requests | Signed in |
| `/account/bookings` | My rental bookings and reviews | Signed in |
| `/account/dealer` | Register or manage a dealer account, plan, promoted profile, lead stats | Signed in |
| `/account/rentals` | Rental partner: apply, listings, calendar, requests, bookings | Signed in |
| `/pay/[orderId]` | Payment instructions and proof upload | Order owner |
| `/help`, `/contact` | Help, safety tips, contact form | Everyone |
| `/terms`, `/privacy`, `/prohibited`, `/ncp-notice`, `/rental-terms` | Legal pages | Everyone |
| `/admin` | Dashboard | Admin |
| `/admin/listings` | Moderation queue and all ads | Admin |
| `/admin/reports` | Reports queue | Admin |
| `/admin/users` | Users, ban, roles | Admin |
| `/admin/dealers` | Dealers, plans, verify | Admin |
| `/admin/payments` | Confirm or reject payments | Admin |
| `/admin/promotions` | Running promotions and the Instagram post queue | Admin |
| `/admin/rentals` | Rental partners, rental listings, bookings, cancellations | Admin |
| `/admin/requests` | Inspection and paperwork-check requests | Admin |
| `/admin/assisted` | Post an ad for a seller | Admin, staff |
| `/admin/catalogue` | Makes, models, districts, towns, NCP rules, driving-area notes | Admin |
| `/admin/settings` | Plan and product prices, limits, commission, payment accounts, SMS switch | Admin |
| `/admin/log` | Audit log | Admin |

Also: `sitemap.xml`, `robots.txt`, web app manifest, and a share image for every listing.

## Feature specs: buyers

Buyers never need an account to search, view or contact; an account adds favourites, saved searches and requests.

**Search and filters** (`/vehicles`)

- Filters: vehicle type, make, model (depends on make), year from/to, price from/to (in lac), mileage max, town or district, region (GB / KP), body type, fuel, transmission, drive (2WD/4WD), paperwork status (multi-select), seller type, verified dealers only, with photos only.
- Free-text search over make, model, variant and description, in Urdu and English (e.g. "prado", "پراڈو").
- Sort: newest (default), price low to high, price high to low, year newest, mileage lowest.
- Order of results: featured ads first (max 3 per page, rotated), then boosted ads, then the chosen sort.
- 20 results per page; every filter, sort and page lives in the URL so a search can be shared or saved.
- Result card: first photo, make model year, price in lac, town, mileage, paperwork badge, verified-dealer badge, featured label.
- Empty result: suggest removing the last filter and offer "Save this search".

**Listing page** (`/vehicles/[id]-[slug]`)

- Photo gallery (swipe, full screen), title, price, "negotiable" tag, town and district, posted date.
- Paperwork badge plus the driving-area note in a highlighted box (text from the admin-managed table; see Data model). Every NCP ad also shows the standard NCP notice and a link to `/ncp-notice`.
- Specs table: year, mileage, engine, fuel, transmission, body, drive, colour, registration area, chassis number masked to the last 4 characters.
- Description.
- Seller box: name, private or dealer, dealer badge and link, member since, number of live ads.
- Contact: **WhatsApp** opens `wa.me` with a pre-filled message naming the car and its link; **Call** reveals the number on tap, then dials. Each tap is counted as a lead.
- Price guide box: "Typical price for this model and year: Rs X–Y lac" when there is enough data.
- Actions: save to favourites, share (native share sheet, copy link), report, request an inspection, request a paperwork check.
- Similar ads: 6 ads of the same model, then the same make, in the same region.
- Sold ads stay visible for 30 days with a "Sold" banner and no contact buttons, then drop out of search (kept for the price guide).

**Favourites:** heart on cards and listing pages; list at `/account/favourites`; a note if a saved ad is sold or removed. Signed-out users are asked to sign in and the ad is saved after sign-in.

**Saved searches and alerts:** "Save this search" stores the URL filters with a name. Alerts: in-app always; SMS optional, at most one SMS per day per user, listing how many new ads match and a short link. Max 10 saved searches per user.

**Price guide** (`/price-guide` and on listing pages): for a model and year (±1 year), the middle 50% price range of active and sold ads from the last 180 days, split into NCP and custom-paid. Shown only with at least 5 ads in the group; otherwise "Not enough data yet". Recomputed nightly.

**Report an ad:** reasons fake, already sold, wrong price, possibly stolen, wrong paperwork, offensive, other; optional details; no sign-in needed. One report per ad per device per day. Three open reports on one ad hide it until an admin reviews it.

## Feature specs: sellers and dealers

Every seller signs in with a phone number; a dealer is a seller with a dealer account attached.

**Sign-in and profile**

- Phone number plus 6-digit SMS code; accepts `0300 1234567`, `3001234567`, `+92 300 1234567`.
- Limits: 5 codes per number per hour, 60 seconds between resends, 5 wrong attempts per code.
- Profile: display name (required before first ad), preferred language, optional WhatsApp number if different from the sign-in number.
- Banned users can sign in but cannot post, edit or pay; they see a short notice.

**Post-ad wizard** (`/sell`, 5 steps, saved as a draft after every step so a dropped connection loses nothing)

1. **Vehicle:** type, make, model, variant (optional), year.
2. **Details:** mileage, engine cc, fuel, transmission, body type, drive, colour.
3. **Paperwork:** paperwork status, registration area, chassis number (required). The driving-area note is shown as it will appear. NCP statuses are blocked when the seller's town is in a district where NCP posting is off, with an explanation.
4. **Photos:** 3 to 12. Resized on the phone to 1280 px long side, WebP at about 75% quality (target under 250 KB) plus a 400 px thumbnail; uploaded one by one with a progress bar and retry; drag to reorder; first photo is the cover.
5. **Price and place:** price in rupees (shown back in lac), negotiable yes/no, town, description (up to 4,000 characters), contact preference (WhatsApp, call, both). Review screen, then Submit.

After submit the ad is **pending** until an admin approves it; the seller gets a notification on approval or rejection (with the reason).

**Ad lifecycle**

| Status | Meaning | Who moves it there |
| --- | --- | --- |
| Draft | Wizard not finished; deleted after 30 days | Seller |
| Pending | Waiting for review | Seller submits or edits key facts |
| Active | Live in search | Admin approves |
| Rejected | Not allowed; reason shown; seller can fix and resubmit | Admin |
| Hidden | Paused by seller or auto-hidden after 3 reports | Seller, system |
| Sold | Marked sold; visible 30 days with banner | Seller, admin |
| Expired | 60 days after approval; seller renews free with one tap | System |

Editing price, paperwork status, chassis number, model or year on an active ad sends it back to pending; other edits stay live.

**Limits:** a private seller can have 3 active ads at a time for free; dealers by plan (see Payments). One live ad per chassis number.

**My ads** (`/account/ads`): tabs by status; each ad shows views, WhatsApp taps, call taps and favourites for the last 7 and 30 days; actions edit, renew, mark sold, hide/unhide, promote, delete.

**Dealer accounts** (`/account/dealer`)

- Register: business name, town, address, WhatsApp number, optional logo and cover photo. The profile goes public once a dealer plan is paid; the **verified** badge comes after a staff visit (CNIC and yard checked) and is set by an admin.
- Dealer page: logo, name, badge, town, address with map link, WhatsApp button, member since, all active ads with filters.
- Ads posted by a dealer show the dealer box; lead stats are summed on the dealer dashboard.
- A dealer can add up to 2 staff phone numbers who post ads under the dealer account.

## Feature specs: dealer plans, promotions and payments

Monthly dealer subscriptions are the main source of revenue from launch; promotions and services add to it. Users pay by JazzCash, Easypaisa or bank transfer and an admin confirms the payment; no gateway is integrated in v1. All prices, limits and durations are editable in `/admin/settings`.

**Dealer plans (monthly)**

| Plan | Price per month | Active car listings | Extras |
| --- | --- | --- | --- |
| Basic | Rs 2,000 | 5 | Dealer page, lead stats |
| Standard | Rs 5,000 | 15 | Dealer page, lead stats |
| Premium | Rs 8,000 | 30 | Featured dealership: promoted dealer profile all month (top of the dealer directory and the home-page dealer strip), priority review |

A dealer page needs an active plan. Private sellers keep 3 free active ads. When a plan lapses, the dealer’s ads above the free limit are hidden (not deleted) until the plan is renewed.

**Promotions (one-off)**

| Product | What it does | Starting price |
| --- | --- | --- |
| Top placement (7 days) | Ad shows above normal ads in matching search results | Rs 500 |
| Home-page featured car (7 days) | Ad appears in the featured row on the home page and can take one of the top 3 search slots; gold label | Rs 1,000 |
| Promoted dealership profile (7 days) | Dealer appears at the top of the dealer directory and in the home-page dealer strip (included in Premium) | Rs 2,000 |
| Instagram promotional post | Staff post the car or dealership on the Gilgit Wheels Instagram (post plus story) within 3 days; link back to the ad | Rs 1,500 |
| Inspection request | Partner mechanic checks the car | Rs 3,000 (Rs 2,000 to mechanic) |
| Paperwork check | Staff check profiling or registration status | Rs 1,500 |

Prices without a figure from the founders (all promotions except the plans) are starting guesses to test.

**Payment flow**

1. User picks a plan or product; an **order** is created with a unique 6-character reference code (e.g. `GW7K2Q`) and status `awaiting_payment`.
2. `/pay/[orderId]` shows the amount, the account details for each method (from settings) and the reference code to put in the payment note.
3. User enters the transaction ID and optionally uploads a screenshot; status becomes `submitted`.
4. Admin sees it in `/admin/payments`, checks the wallet or bank statement, and confirms or rejects with a reason.
5. On confirm the product starts at once (plan extended, promotion dates set, Instagram post queued, request opened, rental booking confirmed) and the user is notified; a receipt is available in `/account/payments`.
6. Orders not paid within 48 hours expire. A confirmed order can be refunded by an admin, which ends the product early.

**Rules:** promotions only run on active ads and pause while an ad is pending, hidden or expired (remaining days are kept). A second promotion of the same kind extends the end date. Renewing a plan before it ends adds the days on. Plans can be upgraded mid-month; the unused days of the old plan are credited.

## Feature specs: tourist car rentals

Gilgit Wheels lists rental vehicles from partner rental companies and individual owners and takes a 10% commission on each booking; it owns no vehicles. Example: a Rs 10,000-per-day rental earns Rs 1,000 per booking day. Demand peaks with the tourist season (roughly May to October).

**Partners.** Rental companies and owners apply at `/account/rentals`. Admin approves them after checking CNIC, vehicle papers and, for companies, the business; a signed partner agreement sets the commission (10% by default, editable per partner).

**Rental listing fields:** vehicle (make, model, year, type such as 4x4, Hiace, car), seats, with driver or self-drive, price per day (and per day for 7+ days, optional), what the price includes (driver, fuel, driver’s food and stay), km limit per day, pickup towns (e.g. Gilgit, Skardu, Hunza, Islamabad), paperwork status and the area the vehicle may be driven in, photos (3 to 12), rules, cancellation policy. Listings are reviewed by admin before going live.

**Search** (`/rentals`): pickup town, dates, seats, vehicle type, with driver or self-drive, price per day; sorted by price or rating. Only vehicles free on the chosen dates are shown.

**Booking flow**

1. Tourist picks dates and sends a booking request (phone sign-in required).
2. Owner accepts or declines within 12 hours; no answer cancels the request.
3. On acceptance the tourist pays the **booking fee = the commission (10% of the total)** through the normal payment flow.
4. After admin confirms the fee, the booking is confirmed, the dates are blocked, and both sides see each other’s phone and WhatsApp.
5. The tourist pays the remaining 90% directly to the owner at pickup.
6. After the trip both sides can leave a 1–5 star rating and a short review.

**Cancellations:** tourist cancels 72 hours or more before pickup: booking fee refunded; later: not refunded. Owner cancels: full refund, and the owner is flagged (3 flags suspend the partner).

**Owners** manage an availability calendar (block dates), see requests and bookings, and get notifications (SMS for new requests and confirmations).

**NCP rule:** an NCP rental vehicle shows its driving-area note, and its trips must stay inside the permitted area; NCP vehicles are offered with a driver only. To be confirmed by the lawyer before rentals open.

## Feature specs: admin and staff tools

Two staff roles: **admin** (everything) and **moderator** (listings, reports, assisted listing, requests; no payments, settings or roles). Every admin action is written to the audit log with who, what and when.

- **Dashboard:** pending ads, open reports, submitted payments, open requests (each a count linking to its queue); new users, new ads, leads and revenue for the last 7 and 30 days.
- **Moderation queue:** oldest first, Pro dealers first. Each item shows photos, all fields, seller history and duplicate warnings (same chassis number or same photos as another ad). Actions: approve, reject with a reason from a list plus free text, edit a field and approve. Keyboard shortcuts for approve and reject.
- **Reports queue:** grouped by ad with the reasons; actions: dismiss, hide ad, reject ad, ban seller.
- **Users:** search by phone or name; see ads, orders and reports; ban or unban with a reason; set role (admin only).
- **Dealers:** list with filters; verify or remove the badge with a note on the visit; edit details.
- **Payments:** submitted orders with transaction ID and screenshot; confirm, reject with reason, refund.
- **Requests:** inspection and paperwork-check requests; assign to a partner, set a date, add the result (text and PDF or photos), close. The requester is notified at each step.
- **Assisted listing:** staff fill the post-ad wizard for a seller who sent details on WhatsApp. The seller's phone number is entered; if no account exists one is created, and the seller gets an SMS with a link to claim and manage the ad.
- **Catalogue:** makes, models (with an NCP-common flag), districts, towns. Per district: **NCP posting allowed** on/off. Driving-area notes: one Urdu and one English text per paperwork status and registration area.
- **Settings:** product prices and durations, ad limits, payment account details, SMS on/off for alerts, contact details shown on the site.
- **Audit log:** filter by admin, action and date; read-only.

**Also in admin:** dealer plans per dealer (start, end, upgrade, credit); promotions with end dates and an **Instagram queue** (paid posts to publish, marked done with the post link); **rentals** (approve partners and rental listings, see requests and bookings, handle cancellations and owner flags, set commission per partner).

## Feature specs: notifications, services and platform

**Notifications.** Every event below creates an in-app notification (bell icon with unread count); SMS is sent only where marked, in the user's language.

| Event | To | SMS |
| --- | --- | --- |
| Ad approved / rejected | Seller | Yes |
| Ad expires in 3 days / expired | Seller | Expired only |
| New ads match a saved search | Buyer | Optional, max 1 a day |
| Favourite ad sold or price dropped | Buyer | No |
| Payment confirmed / rejected | Payer | Yes |
| Promotion or plan ends in 2 days | Payer | No |
| Request assigned / result ready | Requester | Yes |
| Dealer verified | Dealer | Yes |
| Assisted ad created for you | Seller | Yes (with claim link) |

**Inspection and paperwork-check requests.** From a listing page a signed-in buyer picks the service, a preferred date and a contact time, then pays through the normal payment flow. Staff assign a partner mechanic or do the paperwork check, record the result (text plus photos or PDF) and close the request. The seller is told an inspection was requested and asked to agree a time. Results are visible only to the requester.

**SEO and sharing.** Pages are server-rendered with titles and descriptions in the page's language; `hreflang` links between Urdu and English; listing pages carry Vehicle/Offer structured data; area pages (e.g. "Cars for sale in Skardu") and make/model pages are indexable; every listing has a share image with photo, price and town. Sold and expired ads return a page with a "no longer available" notice and similar ads, not a 404.

**Installable app and offline.** Web app manifest and service worker: install prompt after the second visit; the last 20 viewed listings and their thumbnails are readable offline; the post-ad wizard keeps its draft offline and uploads when back online.

**Analytics.** Privacy-friendly page and event tracking: searches, filters used, listing views, contact taps, ad submits, orders. No third-party ad trackers.

**Legal and help pages.** Terms of use, privacy policy, prohibited items, NCP notice (what NCP means, where it may be driven, buyer's responsibility), safety tips (meet in public, check papers and chassis number, never pay in advance), contact form that creates a ticket in the admin. Texts come from the lawyer.

## Data model

PostgreSQL in Supabase. Business rules (who may approve, verify, ban, confirm payments; ad limits; NCP posting) are enforced in the database with row-level security and triggers, not only in the app. The existing first migration covers the starred tables; everything else comes in a second migration.

| Table | Holds | Key fields |
| --- | --- | --- |
| profiles \* | One row per user | phone, display name, WhatsApp, role (user, moderator, admin), banned + reason, language |
| dealers \* | Dealer accounts | owner, name, slug, town, address, WhatsApp, logo, cover, verified + by + date + note |
| dealer\_members | Dealer staff numbers | dealer, profile |
| dealer\_subscriptions | Dealer plans | dealer, plan (basic, standard, premium), listing limit, starts at, ends at, order |
| districts \* / towns \* | Places | names in Urdu and English, region, NCP posting allowed |
| makes \* / models \* | Catalogue | names, vehicle type, NCP-common flag |
| listings \* | Ads | all fields in the table below |
| listing\_photos \* | Photos | listing, full and thumbnail paths, position, size |
| listing\_events | Views and leads | listing, type (view, whatsapp, call, favourite), day, anonymous visitor hash |
| favourites | Saved ads | user, listing |
| saved\_searches | Saved searches | user, name, filters (JSON), SMS on/off, last alerted at |
| notifications | In-app inbox | user, type, data (JSON), read at |
| sms\_log | Every SMS sent | phone, template, status, cost |
| products | Plans and things for sale | code, names, price, duration days, kind, listing limit |
| orders | Payments | user, product, listing, dealer or booking, amount, reference code, method, transaction ID, proof photo, status, confirmed by/at, refund |
| promotions | Paid visibility | kind (top placement, home-page feature, promoted dealership, Instagram post), listing or dealer, starts at, ends at, order, Instagram post link |
| rental\_partners | Rental companies and owners | profile, business name, kind (company, owner), CNIC checked, status, commission %, flags |
| rental\_listings | Rental vehicles | partner, make, model, year, type, seats, with driver / self-drive, price per day, weekly price, inclusions, km limit, pickup towns, paperwork status, rules, cancellation policy, status |
| rental\_photos | Rental photos | rental listing, paths, position |
| rental\_blocks | Unavailable dates | rental listing, from, to, reason (booked, owner) |
| rental\_bookings | Booking requests and bookings | rental listing, tourist, from, to, days, total, booking fee, status (requested, accepted, declined, paid, confirmed, completed, cancelled), cancelled by, order |
| rental\_reviews | Ratings after a trip | booking, author, rating 1–5, text |
| service\_requests | Inspections and paperwork checks | listing, requester, kind, preferred date, status, assigned partner, result text and files, order |
| partners | Mechanics and agents | name, phone, town, kind |
| reports \* | Reports on ads | listing, reason, details, status, resolved by |
| driving\_area\_notes | Text under paperwork badges | paperwork status, registration area, Urdu and English text |
| settings | Prices, limits, commission, payment accounts | key, value (JSON) |
| contact\_messages | Contact form | name, phone, message, status |
| admin\_log \* | Audit trail | admin, action, target, details |
| price\_guide (view) | Price ranges | model, year, paperwork group, low, median, high, count |

**Listing fields**

| Field | Rule |
| --- | --- |
| Vehicle type | Car, jeep, pickup, van, truck, motorbike |
| Make, model, variant | Make and model from the catalogue; variant free text |
| Year | 1960 to next year |
| Mileage (km), engine (cc) | Optional numbers |
| Fuel, transmission, body type, drive, colour | Lists; colour free text |
| Price (PKR) | Above 0; shown in lac; negotiable flag |
| Town | From the catalogue; district and region follow |
| Paperwork status | Custom-paid and registered · NCP, profiled · NCP, GB temporary registration · NCP, no papers · Auction car with documents |
| Registration area | GB, KP, Punjab, Islamabad, Sindh, Balochistan, AJK, none |
| Chassis number | Required; 5 to 30 characters; one live ad per number; shown masked |
| Description | Up to 4,000 characters |
| Contact preference | WhatsApp, call, both |
| Status | Draft, pending, active, rejected, hidden, sold, expired (see Ad lifecycle) |
| Rejection reason | Set by admin |
| Dates | Created, submitted, published, expires (published + 60 days), sold |
| Dealer | Set when posted by a dealer or dealer staff |
| Posted by staff | Staff member who used assisted listing, if any |

## Non-functional requirements

| Area | Requirement |
| --- | --- |
| Speed | Home and listing pages: first view under 3 s on 3G on a low-cost Android phone; under 300 KB on first load; search results under 2 s |
| Data use | No web fonts; photos WebP; thumbnails under 30 KB; lazy-load images below the fold |
| Devices | Android Chrome from version 90, Samsung Internet, iOS Safari 15+; screens from 320 px wide |
| Languages | Every screen in Urdu (right to left, default) and English; numbers and phone fields stay left to right |
| Accessibility | WCAG 2.2 AA: contrast, labels on every field, keyboard use, tap targets at least 44 px |
| Security | Row-level security on every table; all secrets server-side; rate limits on sign-in, posting, reports and contact form; uploads limited to images under 500 KB |
| Privacy | Phone numbers shown only after a tap; chassis numbers masked; users can delete their account and ads; no selling of data |
| Reliability | Daily database backups kept 30 days; staging and production kept separate |
| Monitoring | Error tracking (e.g. Sentry) on app and server; alert when error rate or SMS failures spike |
| Hosting | Vercel and Supabase; expect about USD 25–60 a month at launch, plus SMS costs |
| Testing | Unit tests for rules (phone numbers, limits, prices, price guide); database tests for security rules; end-to-end tests for sign-in, post ad, search, contact, pay, moderate |

## Trust, safety and compliance

Trust is the product. These features also protect the founders if regulators look at the site.

- **Status badges** on every ad, with a plain note on where the car may legally be driven.
- **Location limits for NCP ads:** NCP listings can only be posted from, and are shown first to, the permitted districts. A warning shows to buyers browsing from elsewhere.
- **Chassis-number check:** block duplicate ads and flag numbers reported stolen. Some NCP cars are stolen abroad, which is a real reputational risk.
- **Verified dealers:** a team member visits, photographs the yard and checks the CNIC before the badge goes on.
- **Report and takedown:** any user can report an ad; admins act within 24 hours.
- **Terms of use:** the site is a classifieds platform, sellers are responsible for legality, prohibited items listed. Have a lawyer draft them.
- **Data requests:** decide in advance, with the lawyer, how to respond if Customs or Excise asks for seller data.
- **No payments through the site at launch.** Buyer and seller deal directly; this keeps the platform out of the money flow.

## Technology and infrastructure

Build for patchy mobile data. 4G reached Hunza only in 2024 and connectivity complaints continue in districts like Ghizer, though 5G trials were approved for GB in 2026 ([Profit](https://profit.pakistantoday.com.pk/2026/05/21/gilgit-baltistan-moves-closer-to-5g-era-as-federal-govt-clears-trial-launch), [ProPakistani](https://propakistani.pk/2026/07/23/pta-to-fix-internet-problems-in-gilgit-baltistan/)).

- **Format:** a mobile web app that can be added to the home screen (PWA). No app-store approval needed, and one codebase.
- **Performance budget:** first page under 300 KB; photos resized on the phone to about 1280 px before upload; thumbnails under 30 KB; listings readable offline once loaded.
- **Suggested stack:** Next.js front end, PostgreSQL database (Supabase or similar for auth, storage and admin), images on Cloudflare R2 or similar with a CDN.
- **Login:** phone number + SMS OTP from a Pakistani SMS provider; WhatsApp OTP later.
- **Search:** PostgreSQL full-text and filters are enough for the first 10,000 listings.
- **Languages:** Urdu (right-to-left) and English from day one.
- **Hosting cost at launch:** expect roughly USD 25–60 a month until traffic grows (estimate).

## Go-to-market

Launch in Gilgit city first, with 15–20 dealers signed before the site goes public, then expand valley by valley.

1. **Weeks 1–4 (before launch):** visit every car dealer in Gilgit and Skardu. Photograph their stock and upload it for them, free. Target 150+ live listings on day one.
2. **Launch:** announce in the large GB Facebook car groups and local WhatsApp groups; dealers share their own profile links.
3. **Months 2–3:** add Hunza, Nagar and Ghizer. Recruit one part-time local agent per town, paid per verified listing.
4. **Months 4–6:** expand to Swat and Malakand, the larger NCP market, once the GB model works.
5. **Ongoing:** post new arrivals daily to the site's own Facebook page and WhatsApp channel, linking back to listings.

**Target for month 6 (to be agreed by the founders):** 1,000 live listings, 50 dealers, 10,000 monthly visitors.

## Monetization

Monthly dealer subscriptions are the primary revenue from launch; featured advertising adds to it, and tourist rentals add a seasonal commission stream. Listing stays free for private sellers (3 active ads).

| Revenue stream | Who pays | Price | Role |
| --- | --- | --- | --- |
| Dealer subscriptions | Dealers | Rs 2,000 / 5,000 / 8,000 a month (Basic, Standard, Premium) | Primary, from launch |
| Featured advertising | Dealers, private sellers | Top placement Rs 500, home-page featured car Rs 1,000, promoted dealership Rs 2,000 (7 days); Instagram post Rs 1,500 | Secondary |
| Tourist car rentals | Tourists, as a booking fee | 10% of the rental total (Rs 1,000 on a Rs 10,000 day) | Seasonal, May–October |
| Inspection requests | Buyers | Rs 3,000 (Rs 2,000 to the mechanic) | Small |
| Paperwork checks | Buyers | Rs 1,500 | Small |
| Banner ads | Workshops, tyre and parts shops | Monthly rate | Once traffic is steady |

**Example:** 30 paying dealers, 10 on each plan, bring Rs 150,000 a month (10 × 2,000 + 10 × 5,000 + 10 × 8,000).

Collect payments by JazzCash, Easypaisa or bank transfer.

## Risks and open questions

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Platform treated as helping smuggling or illegal sales | Medium | High | Lawyer's opinion before launch; all-vehicle positioning; status badges; location limits; clear terms |
| Federal NCP policy changes (crackdown or regularisation) | High | High | Paperwork-status fields adapt to either outcome; not dependent on NCP-only traffic |
| Too few listings at launch (empty marketplace) | High | High | Upload dealer stock ourselves before launch |
| Dealers stay on Facebook and WhatsApp | Medium | Medium | Free listings, WhatsApp-first contact, show them the leads we send |
| Stolen-car listings | Medium | High | Chassis checks, verified dealers, fast takedown |
| Weak connectivity in remote valleys | High | Medium | Light PWA, compressed photos, WhatsApp posting |
| PakWheels or OLX targets the region | Low | Medium | Local presence and dealer relationships they can't easily copy |

**Open questions**

- [ ] What exactly are GB's 2026 rules for NCP registration, transfer and travel?
- [ ] Can a listing platform be held liable for NCP sales in GB or KP?
- [ ] How many vehicles sell per month in Gilgit and Skardu?
- [ ] Will dealers pay, and how much?
- [ ] Brand name and domain

## Next steps alongside the build

The field research runs while the product is built; its answers are needed before public launch, not before coding.

- [ ] Meet a lawyer in Gilgit who knows customs and excise matters: platform liability, terms of use, NCP notice, data requests
- [ ] Visit GB Excise and Taxation: current NCP registration, transfer and movement rules (feeds the driving-area notes)
- [ ] Interview 10 dealers in Gilgit and Skardu: stock size, sales per month, how they advertise, what they would pay (feeds plan prices)
- [ ] Interview 10 recent buyers: how they searched, what went wrong, what they wish they had known
- [ ] Map the top 10 Facebook groups and WhatsApp groups for GB and Swat cars: members, posts per week
- [ ] Agree the founders' split: roles, equity, time commitment, who handles dealers versus product
- [ ] Register the domain and social handles for Gilgit Wheels
- [ ] Choose an SMS provider that delivers to all Pakistani networks and open JazzCash and Easypaisa merchant or business accounts
- [ ] Find 2–3 trusted mechanics in Gilgit and Skardu as inspection partners

## Acceptance criteria and sign-off

v1 is accepted when every check below passes on a low-cost Android phone over a 3G connection in Gilgit, in both Urdu and English.

| Feature | Acceptance check |
| --- | --- |
| Sign-up | A new user signs up with a Pakistani mobile number and an SMS code in under 1 minute; the same number cannot make two accounts; a 6th code request in an hour is refused |
| Post an ad | A seller posts an ad with 8 photos in under 3 minutes on 3G; each photo uploads under 300 KB; the ad cannot be submitted without paperwork status, chassis number, town, price or 3 photos; a dropped connection mid-wizard loses nothing |
| Ad limits | A private seller's 4th active ad is refused with a message offering a dealer plan; a Basic dealer’s 6th, Standard’s 16th and Premium’s 31st active ad are refused; a second live ad with the same chassis number is refused |
| Dealer plans | Paying for a plan publishes the dealer page and raises the limit within 1 minute of admin confirmation; when a plan lapses, ads above the free limit are hidden and come back on renewal; Premium dealers appear in the promoted-dealer spots |
| Moderation | A submitted ad appears in the admin queue within 1 minute; approval makes it searchable at once and notifies the seller by SMS; rejection shows the reason to the seller |
| Search and filters | Any combination of filters returns results in under 2 seconds; the URL reproduces the same results; home-page featured cars can take the top 3 slots |
| Listing page | Shows photos, specs, badge and driving-area note; first view under 3 seconds on 3G; chassis number masked |
| Contact | WhatsApp opens a chat with a pre-filled message naming the car; call reveals and dials the number; each tap appears in the seller's stats |
| Favourites and saved searches | Saving works from cards and listing pages; a new matching ad produces an in-app alert, and an SMS when switched on, no more than once a day |
| Expiry | An ad expires 60 days after approval, the seller is warned 3 days before, and renewal makes it live again in one tap |
| Dealers | A dealer page shows name, town, badge if verified and all live ads; dealer staff can post under the dealer |
| Payments | An order shows the reference code and account details; after admin confirmation the plan, promotion or booking starts within 1 minute and the user is notified; unpaid orders expire after 48 hours |
| Promotions | A top-placement ad ranks above normal ads in matching searches until its end date, then returns to normal; a paid Instagram post appears in the admin queue and the buyer is notified when it is marked posted |
| Rentals | A tourist can find a vehicle free on chosen dates, send a request, pay the 10% booking fee after the owner accepts, and see the owner’s contact once confirmed; overlapping bookings for the same vehicle are refused; cancellation 72+ hours before pickup refunds the fee |
| Services | An inspection request moves from paid to assigned to closed, with the result visible only to the requester |
| Price guide | Shows a range only with 5 or more comparable ads; otherwise "Not enough data yet" |
| Reports | Any visitor can report; 3 open reports hide the ad until reviewed |
| Admin | Every admin action is in the audit log; a moderator cannot open payments or settings |
| NCP rules | NCP ads always show the driving-area note and NCP notice; NCP posting is refused in districts where it is off; NCP rental vehicles can only be listed with a driver |
| Offline | The last 20 viewed listings open with no connection |
| SEO | Listing and rental pages have a title, description, share image and structured data; `sitemap.xml` lists every active ad |

**Sign-off**

- [ ] Founder approves the spec and these criteria
- [ ] Co-founder approves the spec and these criteria
- [ ] 3–5 dealers have used the screens and agree they would use it
- [ ] Lawyer has approved the terms, the NCP notice and the paperwork-status design

## Architecture

One Next.js web app does everything; Supabase provides the database, phone sign-in and photo storage, so two people can run it without servers.

```mermaid
flowchart TB
    Buyers["Buyers<br/>Search, view ads"]
    Sellers["Dealers, sellers<br/>Post and manage ads"]
    Tourists["Tourists<br/>Rent a vehicle"]
    Admins["Admins<br/>Approve, remove, ban"]
    WhatsApp["WhatsApp<br/>Chat with seller"]

    App["Web app (Next.js, installable PWA)<br/>Pages, search, post-ad, rentals, admin panel<br/>Urdu and English, hosted on Vercel"]

    subgraph Supabase
        DB["Postgres<br/>Listings, users, bookings"]
        Auth["Auth<br/>Phone sign-in"]
        Storage["Storage<br/>Car photos, CDN"]
    end

    SMS["SMS gateway<br/>Sign-up codes, alerts"]

    Buyers --> WhatsApp
    Buyers --> App
    Sellers --> App
    Tourists --> App
    Admins --> App
    App --> Supabase
    App --> SMS
```

Buyers never message through our servers: the WhatsApp button opens a chat on their own phone, which keeps the MVP simple and free of chat moderation.

## Build order

One continuous build of the whole of v1, in the order the parts depend on each other. With Claude Code doing most of the coding, plan for about 6–8 weeks to a launch-ready product. Done so far (the first prototype, live): app and languages, email and password sign-in with an emailed code (phone sign-in is not built), database 7 database migrations, the 5-step post-ad flow with photos, search and filters, listing page with full-screen photos, My ads and photo editing, dealer pages, a basic admin panel (moderation queue, reports, users, dealers, audit log), NCP posting rule, motorbikes, the dealer-or-private-seller choice after sign-up, installable app, terms and privacy pages. Everything else below is still to build.

- [ ] **Database, part 2:** second migration with all new tables, statuses (draft, expired), roles (moderator), vehicle type, settings, products, driving-area notes, price guide view; security rules and triggers for limits, promotions and payments; database tests.
- [ ] **Catalogue and places:** seed driving-area notes, products and settings; catalogue pages in admin.
- [ ] **Post-ad wizard:** 5 steps, drafts, photo resize and upload, NCP posting check, review and submit.
- [ ] **Listing page:** gallery, badge and driving-area note, specs, seller box, WhatsApp and call with lead counting, share image, similar ads, sold and expired states.
- [ ] **Search:** filters, text search, sort, featured and boosted ordering, pagination, URL state; home page sections.
- [ ] **Account area:** profile, my ads with stats and actions, expiry and renew, favourites, saved searches, notifications inbox.
- [ ] **Dealers:** dealer registration, dealer page and directory, staff numbers, dealer dashboard.
- [ ] **Admin core:** roles, dashboard, moderation queue, reports queue, users, dealers, audit log, assisted listing.
- [ ] **Payments and promotions:** products, orders, payment page and proof upload, admin confirmation, promotions and plans switching on and off, receipts.
- [ ] **Services and rentals:** rental partners, rental listings, availability calendar, booking requests, booking fees, cancellations and reviews; inspection and paperwork-check requests, partners, results.
- [ ] **Notifications and SMS:** in-app inbox, SMS templates in both languages, saved-search alerts job, expiry job, SMS log.
- [ ] **Price guide:** nightly calculation, listing-page box, `/price-guide` page.
- [ ] **Platform:** SEO and structured data, sitemap, area and model pages, installable app and offline, analytics, error tracking, legal and help pages, contact form.
- [ ] **Testing and fixing:** every acceptance check on low-cost Android phones over 3G in Gilgit; end-to-end tests; speed tuning to the budget.
- [ ] **Soft launch:** 5 Gilgit dealers use it for a week; upload their stock (150+ ads).

**Launch gate:** the site can be built and tested without the legal answers, but it does not open to the public until the lawyer has approved the terms and the paperwork design, and admin has switched on NCP posting for the districts the lawyer clears. Until then NCP posting stays off everywhere.

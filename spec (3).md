# Northern Pakistan Car Marketplace — Research & Product Spec

Dec 8, 2026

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

## MVP feature spec

The MVP is a searchable listings site with dealer profiles and WhatsApp contact. It should take 8–10 weeks for one developer.

**Must have (launch)**

- [ ] Phone-number sign-up with OTP (no email required)
- [ ] Post an ad: photos (up to 12, compressed on the phone), make, model, year, price, town, paperwork status
- [ ] Search and filters: make, model, year, price, town/district, body type, fuel, transmission, paperwork status
- [ ] Listing page with photo gallery, specs, status badge, and "where it can be driven" note
- [ ] Contact by WhatsApp button and call button
- [ ] Dealer profile page showing all of the dealer's stock
- [ ] Urdu and English interface
- [ ] Admin panel: approve or remove ads, ban users, edit dealer accounts
- [ ] Report-this-ad button

**Should have (first 3 months after launch)**

- [ ] Featured and boosted ads (first revenue)
- [ ] Saved searches with alerts by WhatsApp or SMS
- [ ] Verified-dealer badge after a visit
- [ ] Price guide: typical price for a model and year from past listings
- [ ] Post an ad by sending photos and details to a WhatsApp number (staff enter it)

**Later**

- [ ] Paid inspection booked through local mechanics
- [ ] Paperwork check service (profiling and registration lookup)
- [ ] Bikes, spare parts and rentals sections
- [ ] Android app (start as a web app that can be installed on the phone)

## Listing data model

The paperwork fields are what set this product apart. They should be required on every ad.

| Field | Type | Notes |
| --- | --- | --- |
| Make, model, variant | Lists | Include common NCP models (Land Cruiser, Prado, Hilux, Surf, Vitz, Aqua) |
| Year, mileage (km), engine (cc) | Numbers | |
| Fuel, transmission, body type, colour | Lists | Body type includes jeep, pickup, van |
| Drive | List | 2WD / 4WD; important for mountain roads |
| Price | Number (PKR) | Shown in lac; "negotiable" option |
| Town and district | Lists | Gilgit, Skardu, Hunza, Nagar, Ghizer, Astore, Diamer, Ghanche, Shigar, Kharmang, Swat, Dir, Malakand, Chitral |
| Paperwork status | List | Custom-paid and registered · NCP, profiled · NCP, GB temporary registration · NCP, no papers · Auction car with documents |
| Registration area | List | Where it is registered: GB, KP, Punjab, Islamabad, none |
| Where it may be driven | Text, from status | Filled in automatically, e.g. "Only within GB" (rules to be confirmed by a lawyer) |
| Chassis number | Text | Stored, partly hidden on the page; used for duplicate and stolen-car checks |
| Seller type | List | Dealer / private |
| Photos | Up to 12 | First photo must show the full car |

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

Free to list at first; charge dealers once they get leads. Prices below are starting guesses to test.

| Revenue stream | Who pays | Starting price (to test) | When |
| --- | --- | --- | --- |
| Featured / boosted ad | Dealers, private sellers | Rs 300–1,000 per ad per week | Month 3 |
| Dealer subscription | Dealers | Rs 3,000–8,000 per month for unlimited ads and a badge | Month 4 |
| Inspection booking | Buyers | Rs 2,000–5,000, shared with mechanic | Month 6+ |
| Paperwork check | Buyers | Rs 1,000–2,000 | Month 6+ |
| Banner ads | Workshops, tyre and parts shops, rental companies | Monthly rate | Once traffic is steady |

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

## Next steps (before writing code)

Spend 2–3 weeks on field research; it decides the legal design and the launch plan.

- [ ] Meet a lawyer in Gilgit who knows customs and excise matters: platform liability, terms of use, data requests
- [ ] Visit GB Excise and Taxation: current NCP registration, transfer and movement rules
- [ ] Interview 10 dealers in Gilgit and Skardu: stock size, sales per month, how they advertise, what they would pay
- [ ] Interview 10 recent buyers: how they searched, what went wrong, what they wish they had known
- [ ] Map the top 10 Facebook groups and WhatsApp groups for GB and Swat cars: members, posts per week
- [ ] Agree the founders' split: roles, equity, time commitment, who handles dealers versus product
- [ ] Pick a name and register the domain and social handles
- [ ] Then: clickable design of the post-ad and search screens, tested with 5 dealers

## Acceptance criteria and sign-off

The MVP is accepted when every check below passes on a low-cost Android phone over a 3G connection in Gilgit.

| Feature | Acceptance check |
| --- | --- |
| Sign-up | A new user signs up with a Pakistani mobile number and an SMS code in under 1 minute; the same number cannot make two accounts |
| Post an ad | A seller posts an ad with 8 photos in under 3 minutes on 3G; each photo uploads under 300 KB; the ad is rejected if paperwork status, town or price is missing |
| Search and filters | Filtering by make, year, price, town and paperwork status returns results in under 2 seconds; filters can be combined and shared as a link |
| Listing page | Shows photos, specs, status badge and "where it can be driven" note; first view loads in under 3 seconds on 3G |
| Contact | WhatsApp button opens a chat with the seller and a pre-filled message naming the car; call button dials the seller |
| Dealer profile | Shows the dealer's name, town, verified badge if given, and all live ads |
| Languages | Every screen works in Urdu (right to left) and English; the choice is remembered |
| Admin | An admin can approve, hide or delete an ad and ban a user; every action is logged with who did it and when |
| Report ad | Any visitor can report an ad with a reason; the report appears in the admin queue within 1 minute |
| NCP rules | NCP ads show the driving-area warning; posting an NCP ad from outside the permitted districts is blocked |

**Sign-off**

- [ ] Founder approves the spec and these criteria
- [ ] Co-founder approves the spec and these criteria
- [ ] 3–5 dealers have seen the screens and agree they would use it
- [ ] Lawyer has reviewed the paperwork-status design and terms of use

## Architecture

One Next.js web app does everything; Supabase provides the database, phone sign-in and photo storage, so two people can run it without servers.

```mermaid
flowchart TB
    Buyers["Buyers<br/>Search, view ads"]
    Sellers["Dealers, sellers<br/>Post and manage ads"]
    Admins["Admins<br/>Approve, remove, ban"]
    WhatsApp["WhatsApp<br/>Chat with seller"]

    App["Web app (Next.js, installable PWA)<br/>Pages, search, post-ad, admin panel<br/>Urdu and English, hosted on Vercel"]

    subgraph Supabase
        DB["Postgres<br/>Listings, users"]
        Auth["Auth<br/>Phone sign-in"]
        Storage["Storage<br/>Car photos, CDN"]
    end

    SMS["SMS gateway<br/>Sign-up codes"]

    Buyers --> WhatsApp
    Buyers --> App
    Sellers --> App
    Admins --> App
    App --> Supabase
    App --> SMS
```

Buyers never message through our servers: the WhatsApp button opens a chat on their own phone, which keeps the MVP simple and free of chat moderation.

## Build plan

Five 2-week sprints take the MVP from an empty repo to launch in about 10 weeks. Field research runs alongside sprints 1–2, and its results land before sprint 3 builds the NCP rules.

**Sprint 1: foundation (weeks 1–2)**

- [ ] Set up the repo, Next.js app, Supabase project, staging and production
- [ ] Database tables: users, dealers, listings, photos, makes/models, towns, reports, admin log
- [ ] Seed data: makes and models (incl. NCP-common models), GB and KP towns and districts
- [ ] Phone sign-up with SMS code; Urdu/English switch with right-to-left layout

**Sprint 2: post and view (weeks 3–4)**

- [ ] Post-an-ad form in steps, with photo resizing on the phone before upload
- [ ] Image storage and thumbnails on a CDN
- [ ] Listing page with gallery, specs, status badge, WhatsApp and call buttons
- [ ] My ads: edit, mark sold, delete

**Sprint 3: search and rules (weeks 5–6)**

- [ ] Search and filters, sorting, shareable filter links
- [ ] Paperwork-status rules: driving-area note, NCP posting limits by district (per lawyer's advice)
- [ ] Chassis-number duplicate check
- [ ] Dealer profile pages

**Sprint 4: admin and trust (weeks 7–8)**

- [ ] Admin panel: approval queue, hide/delete, ban, action log
- [ ] Report-an-ad flow
- [ ] Verified-dealer badge (set by admin)
- [ ] Terms of use and privacy pages (lawyer's text)

**Sprint 5: QA and launch (weeks 9–10)**

- [ ] Test every acceptance check on low-cost Android phones over 3G in Gilgit
- [ ] Fix bugs; speed tuning to the performance budget
- [ ] UAT with 5 Gilgit dealers; upload their stock (150+ ads)
- [ ] Analytics and error tracking; backups
- [ ] Public launch in Gilgit and Skardu

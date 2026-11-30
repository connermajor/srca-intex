# Faculty Meeting Notes (Mon 2026-11-30) and What They Mean for Us

Notes taken in the faculty talk at kickoff, plus how we read them. Keep this short and update it as we learn more. Where the notes and other sources differ, that is marked so we do not repeat a shaky fact in front of the judges.

## What We Heard

- The admin page must be **simple and easy to use**.
- Learn the **culture and the geopolitical context** of the Solomon Islands.
- People there mostly do not use computers; they use **low-cost phones**. About **30% of adults have a phone**. They message mainly on **Facebook Messenger**. The SRCA team itself **does have computers**.
- The islands are a major WWII site (Guadalcanal), with many sunken warships divers can visit.
- People speak **Solomon Pijin** and understand some English. Our **primary audience is other NGOs and people in the group**, so the site should be in plain English. A **Pijin toggle** might be a nice extra.
- **Infrastructure as code** (a CloudFormation template) for IS 404 earns **extra credit**.
- Servers **in the Solomon Islands as well as in Utah** (Availability Zones).
- We **can use the IS 404 domain site**, and must **not use the default AWS domain name**.

## What It Means for Our Design

| Note | Our reading | What we do |
|---|---|---|
| Admin simplicity | The grader will test "a staff member with no developer help publishes an update, approves a field entry, and exports the CRM" | Few screens, plain labels, one obvious button per task, drafts before publishing. Rehearse those three tasks with someone who did not build it, and put the steps in the admin guide |
| Low-cost phones, little data | Matches the brief (under 1 MB, slow 3G, offline) | The field app is built for this. Keep every in-country page small, with no video or large downloads |
| Messenger is how people talk | Email is not the main channel for the people SRCA serves | Put a **Messenger link** (and phone number) next to the inquiry form on the Contact page. Log the source of each inquiry in the CRM. A full Messenger integration is out of scope and would need Meta's business approval, so we say that honestly. This also matches our service-project pitch (bookings by Messenger) |
| SRCA staff have computers | The admin site can assume a desktop in the Honiara office and in the US | Design the admin site desktop-first but responsive; the field app is phone-first |
| Plain English first | Donors and partners (mostly US and NGOs) read the public site | Write the public site in plain English, short sentences. Pijin toggle is a stretch goal (see below) |
| Culture and geopolitics | We are judged on understanding the client's world | Short research notes for the pitch (see "Research To Do"). Respectful photos and wording; consent rules are already in the app |
| Infrastructure as code | One extra point in IS 404 | Write a CloudFormation template for the foundations (VPC, subnets, route tables, internet gateway, security groups). The brief says the database and Beanstalk parts are not required. We should also test that it really creates the stack |
| Servers in Solomon Islands and Utah | See the next section | Decide and write down the reasoning |
| IS 404 domain site | Solves the domain question for the web address | Ask the TA whether we can also add email records (see the AWS guide, section 12) |
| No default AWS URL | Already a requirement | Custom hostname plus HTTPS before submission |

## Servers "In the Solomon Islands and in Utah"

Two facts first:
- **AWS has no Solomon Islands region.** The closest AWS regions are in Australia (Sydney and Melbourne). Edge locations for content delivery are in places like Sydney and Auckland, not the Solomon Islands.
- **An Availability Zone is a group of data centers inside one region**, not a country. Two Availability Zones give us resilience to a data center failure; they do not put servers in two countries.

So we read the faculty comment as "make it work well for people in both places," and the brief's real requirement as "more than one Availability Zone." Our options:

| Option | For | Against |
|---|---|---|
| **A. Oregon (us-west-2), two Availability Zones** (the current plan) | Closest AWS region to Utah and most donors; matches our labs; cheapest | Higher delay from Honiara |
| B. Sydney (ap-southeast-2) | Closer to the Solomon Islands | Farther from US donors, who are the main audience; unfamiliar region |
| C. Option A plus a content delivery network (CloudFront) | Static files cached near Honiara (Sydney, Auckland edge) | More setup and cost; a CDN does not speed up logins or the database |

**Why A is defensible:** the audience for the website is mostly US donors and partners. The staff in the Solomon Islands use the **field app, which is installed on the phone and works offline**, so server distance matters far less for them than for a normal website. The sync is small (entries plus compressed photos). We say this explicitly in the pitch and the handoff, and name option C as a future step. **Ask the TA or faculty in `#intex` what they meant** so that the answer is on record.

## Pijin Toggle (Stretch)

Solomon Pijin is an English-based language used widely across the islands. Rules if we do it:
- Plain English stays the default (our main audience reads English).
- **Do not ship machine-translated Pijin on a charity's public site without a fluent reviewer.** A wrong translation can read as disrespectful. If we cannot get a reviewer, we say so and leave it as a documented next step, with the site built so strings are easy to translate later (all text in one place).
- The most useful place for Pijin may be the **field app labels**, but the staff may be comfortable in English. Ask SRCA (through the TA) before building it.

## Facts To Be Careful With

- The SRCA kickoff deck says about **29% use the internet** (ITU 2024). Faculty said about **30% of adults have a phone**. These are different measurements. Cite each with its source or say "roughly a third of people", and do not mix them.
- One note compared Solomon Pijin to another creole and gave word-count figures. We have not verified those; do not repeat them without a source.

## Research To Do (Feeds the Pitch)

Owner suggestion: Sharon and Carlos, alongside IS 401. A page each, with sources.
1. Mobile data and phone realities in Honiara and the provinces: price of data, typical handsets, coverage.
2. The islands' recent history in neutral terms (the deck mentions "The Tensions" 1998 to 2003 and the 2021 Honiara riots). Use respectful wording; avoid it on the donor-facing pages unless needed.
3. WWII and heritage: a respectful "About the Solomon Islands" section may help donors connect.
4. The Church's role and how SRCA identifies needs (Church leaders, Relief Society, ministering visits), so our admin workflow matches how they really work.

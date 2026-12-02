# Faculty Meeting Notes (Mon 2026-11-30) and What They Mean for Us

Notes taken in the faculty talk at kickoff, plus how we read them. Keep this short and update it as we learn more. Where the notes and other sources differ, that is marked so we do not repeat a shaky fact in front of the judges.

## What We Heard

- The admin page must be **simple and easy to use**.
- Learn the **culture and the geopolitical context** of the Solomon Islands.
- People there mostly do not use computers; they use **low-cost phones**. About **30% of adults have a phone**. They message mainly on **Facebook Messenger**. The SR&C team itself **does have computers**.
- The islands are a major WWII site (Guadalcanal), with many sunken warships divers can visit.
- People speak **Solomon Pijin** and understand some English. Our **primary audience is other NGOs and people in the group**, so the site should be in plain English. A **Pijin toggle** might be a nice extra.
- **Infrastructure as code** (a CloudFormation template) for IS 404 earns **extra credit**.
- The site has to **work well both in the Solomon Islands and in the US** (Conner's shorthand in his notes: "servers in the Solomon Islands and Utah"; the teacher was making a point about performance for both groups, not about where machines sit).
- We **can use the IS 404 domain site**, and must **not use the default AWS domain name**.

## What It Means for Our Design

| Note | Our reading | What we do |
|---|---|---|
| Admin simplicity | The grader will test "a staff member with no developer help publishes an update, approves a field entry, and exports the CRM" | Few screens, plain labels, one obvious button per task, drafts before publishing. Rehearse those three tasks with someone who did not build it, and put the steps in the admin guide |
| Low-cost phones, little data | Matches the brief (under 1 MB, slow 3G, offline) | The field app is built for this. Keep every in-country page small, with no video or large downloads |
| Messenger is how people talk | Email is not the main channel for the people SR&C serves | Put a **Messenger link** (and phone number) next to the inquiry form on the Contact page. Log the source of each inquiry in the CRM. A full Messenger integration is out of scope and would need Meta's business approval, so we say that honestly. This also matches our service-project pitch (bookings by Messenger) |
| SR&C staff have computers | The admin site can assume a desktop in the Honiara office and in the US | Design the admin site desktop-first but responsive; the field app is phone-first |
| Plain English first | Donors and partners (mostly US and NGOs) read the public site | Write the public site in plain English, short sentences. Pijin toggle is a stretch goal (see below) |
| Culture and geopolitics | We are judged on understanding the client's world | Short research notes for the pitch (see "Research To Do"). Respectful photos and wording; consent rules are already in the app |
| Infrastructure as code | One extra point in IS 404 | Write a CloudFormation template for the foundations (VPC, subnets, route tables, internet gateway, security groups). The brief says the database and Beanstalk parts are not required. We should also test that it really creates the stack |
| Works well in the Solomon Islands and the US | See the next section | Oregon plus two zones for the US; offline field app and small pages for the islands. Test and show both |
| IS 404 domain site | Solves the domain question for the web address | Ask the TA whether we can also add email records (see the AWS guide, section 12) |
| No default AWS URL | Already a requirement | Custom hostname plus HTTPS before submission |

## Working Well in the Solomon Islands and the US

The teacher's point is that the site must serve both groups well. (This was Conner's shorthand for it in his notes; nobody asked for machines in two countries.) Two facts shape the answer:
- **AWS has no Solomon Islands region.** The closest AWS regions are in Australia (Sydney and Melbourne).
- **An Availability Zone is a group of data centers inside one region**, not a country. Two zones protect us from a data center failure, and the IS 404 brief asks for more than one.

Our approach, and how to say it in the pitch:

| Group | What helps them | What we built |
|---|---|---|
| US donors, partners, NGOs, SR&C board (desktop and phone, good internet) | A server near them, plain English, fast pages | Oregon region (`us-west-2`), the closest AWS region to Utah, in two Availability Zones |
| SR&C field staff in the Solomon Islands (cheap Android, slow or no data) | Needing the server as little as possible | The **offline field app**: installed on the phone, works with no signal, sends small compressed photos later. Pages used in-country stay under 1 MB and load in about 5 seconds on slow 3G (we test both) |

Why Oregon is a sound choice: the people who need a fast server are mostly in the US, and the people in the Solomon Islands mostly talk to the phone, not the server. Options if more speed for the islands were ever needed: put a content delivery network (CloudFront, with edge locations in Sydney and Auckland) in front of the public pages, or move to Sydney. Neither is needed for this project, and each costs more.

## Pijin Toggle (Stretch)

Solomon Pijin is an English-based language used widely across the islands. Rules if we do it:
- Plain English stays the default (our main audience reads English).
- **Do not ship machine-translated Pijin on a charity's public site without a fluent reviewer.** A wrong translation can read as disrespectful. If we cannot get a reviewer, we say so and leave it as a documented next step, with the site built so strings are easy to translate later (all text in one place).
- The most useful place for Pijin may be the **field app labels**, but the staff may be comfortable in English. Ask SR&C (through the TA) before building it.

## Facts To Be Careful With

- The SR&C kickoff deck says about **29% use the internet** (ITU 2024). Faculty said about **30% of adults have a phone**. These are different measurements. Cite each with its source or say "roughly a third of people", and do not mix them.
- One note compared Solomon Pijin to another creole and gave word-count figures. We have not verified those; do not repeat them without a source.

## Research To Do (Feeds the Pitch)

Owner suggestion: Sharon and Carlos, alongside IS 401. A page each, with sources.
1. Mobile data and phone realities in Honiara and the provinces: price of data, typical handsets, coverage.
2. The islands' recent history in neutral terms (the deck mentions "The Tensions" 1998 to 2003 and the 2021 Honiara riots). Use respectful wording; avoid it on the donor-facing pages unless needed.
3. WWII and heritage: a respectful "About the Solomon Islands" section may help donors connect.
4. The Church's role and how SR&C identifies needs (Church leaders, Relief Society, ministering visits), so our admin workflow matches how they really work.

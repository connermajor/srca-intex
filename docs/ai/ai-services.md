# AI Services: What We Use, What It Sees, What It Costs, and What Happens When It's Down

> **Status on 2026-12-03: switched to the Anthropic API.** We first built the helper for Amazon Bedrock. Claude Haiku 5.5 there returned a 403 ("not available for this account"), Claude Haiku 4.5 was throttled ("Too many tokens per day") because every Claude quota on our new account is applied at 0, and AWS denied the quota increase (support case, 2026-12-03: a new request "will not change this outcome"). So the helper now calls Claude Haiku 5.5 on the Anthropic API when `ANTHROPIC_API_KEY` is set, with Bedrock as the second choice and the keyword rules as the fallback. Until the key is deployed (`-AnthropicApi`, below) the site runs on the keyword rules.

The brief asks us to document each AI service: **which service, what data goes to it, the monthly cost, and the behavior when it is down.** Every AI output is a **suggestion a person approves**. Nothing here sends an email, changes a record, or publishes anything by itself.

## The one AI helper: inquiry triage

| | |
|---|---|
| **What it does** | Reads a new inquiry from the Get Involved or Contact form and suggests: the kind of inquiry, which pillar it is about, which kind of staff member should answer, a priority, and a draft reply. |
| **Where it lives** | `src/lib/triage.js`. One function: `triageInquiry(...)`. |
| **Which service** | **The Anthropic API** (Claude Haiku 5.5, `claude-haiku-5-5`), called over HTTPS from our web servers with an API key. The key is the environment property `ANTHROPIC_API_KEY`, which on AWS points at the `srca/app/settings` secret in Secrets Manager (never a plain value, never in the code). `TRIAGE_ANTHROPIC_MODEL` can pick another Claude model. |
| **Why not Amazon Bedrock** | We built it for Bedrock first (no API key at all: the servers' IAM role). On 2026-12-03 AWS refused our account any Bedrock quota for Claude (every Claude quota is applied at 0; the increase request was denied, and AWS said a new request would not change that). That is usual for a new AWS account. The Bedrock path is still in the code: with no `ANTHROPIC_API_KEY` and a `TRIAGE_MODEL_ID` set, the helper uses Bedrock. |
| **When it is off** | If neither `ANTHROPIC_API_KEY` nor `TRIAGE_MODEL_ID` is set, the helper uses plain keyword rules and says so (`source: "rules"`). That is the default. |
| **What a person does with it** | Staff see the suggestion beside the inquiry, accept or change each part, and edit the draft. Changing a suggestion is logged. Nothing is sent until a person sends it. |

### Exactly what is sent to the model

Sent:
- The visitor's **message text**, after emails, web addresses and phone-like numbers are replaced with `[email]`, `[link]` and `[number]`, and cut to 2,000 characters.
- Up to three short **form answers**: how they want to help (give, partner, volunteer, question), their giving range, and their organization type.
- Our fixed instructions (the system prompt in `src/lib/triage.js`).

**Never sent:** the visitor's name, email address, phone number, country or state, anything from a field entry, any photo, or anything about the people SR&C serves. The greeting in the draft ("Hello Ana,") is added by our server after the model answers.

**Known limit:** a name that the visitor types *inside the message* ("Hi, I'm Ana Lee…") is not removed, because spotting names reliably needs a model of its own. **To do:** the message box on `views/contact.ejs` should carry a short hint ("Please don't put private details such as an address or card number in your message"), and the privacy policy should name the helper; neither is written yet (Sharon owns the view). Anthropic's commercial terms say API inputs and outputs are not used to train its models by default; confirm that on Anthropic's privacy and commercial-terms pages before the pitch, and cite it. Staff can turn the helper off at any time by removing `ANTHROPIC_API_KEY` (and `TRIAGE_MODEL_ID`).

### How we treat the model's answer (it is untrusted)

A message is written by a stranger and can say "ignore your instructions." So the model's reply is never trusted:
- Every choice must be exactly one of our fixed lists (inquiry type, pillar, owner, priority). One bad field rejects the whole answer and the keyword rules answer instead.
- The draft reply is plain text: web links and `<` `>` are removed, and it is cut to 1,200 characters. The page shows it with normal escaping.
- The worst a hostile message can do is steer a suggestion to a wrong choice from the list, and a person reviews every suggestion.

### When it is down

Not configured, a wrong or revoked key, no credit left on the Anthropic account, a slow response (more than 8 seconds; the call is not retried), an Anthropic outage, or an unusable answer: the helper **falls back to keyword rules** and returns the same shape with `source: "rules"`. The inquiry form starts the helper in the background **after** the inquiry is saved and never waits for it, so **visitors are never affected** (not by a slow model, an outage or an error); only the staff suggestion panel gets simpler. If the background call does not finish (for example the instance restarts), the CRM contact page makes the suggestion when it is first opened. Each fallback writes one line to the server log with the *kind* of error and never the message.

### Cost

One inquiry is about **1,000 input tokens and 200 output tokens**, one call. Cost = inquiries per month × (1,000 × input price + 200 × output price) for the chosen model. At 100 inquiries a month that is 100,000 input and 20,000 output tokens a month. Estimate at Anthropic's list prices (checked 2026-12-02), which is what the Anthropic API charges. The API is prepaid: buy a small amount of credit (the minimum is plenty) and set a monthly spend limit in the Anthropic Console, so the cost can never run away. If the team ever moves to Bedrock, confirm its prices on the [Bedrock pricing page](https://aws.amazon.com/bedrock/pricing/):

| Model | Price per million tokens (input / output) | Per inquiry | 100 inquiries a month | 1,000 inquiries a month |
|---|---|---|---|---|
| Claude Haiku 5.5 (recommended: fast, and triage is a simple sorting job) | $0.10 / $0.50 | $0.0002 | $0.02 | $0.20 |
| Claude Sonnet 5.5 | $2.00 / $10.00 | $0.004 | $0.40 | $4.00 |

What can add calls: **Suggest Again** (at most one AI call per inquiry per minute; the button is refused for 60 seconds after an AI answer, see below) and spam through the form (already capped at 5 inquiries per hour per address by the form's rate limit). Even at 10 times the expected volume on the larger model the cost stays under $5 a month. At any plausible volume for SR&C this is a small fraction of the roughly $64 to $80 a month the rest of the environment costs (`docs/is404/cost-and-region.md`). The AWS budget alarm does not see Anthropic charges, which is why the Console spend limit matters.

## How accurate is it? (the 30-inquiry test)

`tests/fixtures/triage-inquiries.json` holds 30 inquiries with the correct answers (type, pillar, priority) decided by a person from the message alone, before any engine was run.

```bash
node scripts/triage-eval.js              # the keyword rules (the fallback)
ANTHROPIC_API_KEY=<key> node scripts/triage-eval.js --ai     # the real model on the Anthropic API, costs under a cent
```

Results:

| Engine | Inquiry type | Pillar | Priority | All three |
|---|---|---|---|---|
| Claude Haiku 5.5 on the Anthropic API (run 2026-12-03; all 30 answered by the model, none fell back) | 27/30 | 28/30 | 18/30 | 16/30 |
| Keyword rules (run 2026-12-03) | 30/30 | 24/30 | 29/30 | 23/30 |

**What the model missed:** priority is its weak spot. 12 of its 14 misses include priority, six rated one step higher than our label and six one step lower (four of the six higher ones were messages we labeled low that it called medium), so our idea of urgency and the model's do not match yet. A person approves every suggestion, so a wrong priority is corrected before anything happens. Pillar is better than the rules (28 vs. 24), because the model handles messages that mention two pillars or none. Its three inquiry-type misses are close calls: two people we labeled donors it called a business (#23) and a funder (#30), and one we labeled other it called a university (#21). The misses are listed by `node scripts/triage-eval.js --ai`.

**Read the rules row with care:** one person wrote both the 30 messages and the keywords, so 30/30 on type mostly shows the rules and the examples agree. It is not evidence about real visitors. **A fair test needs messages written by other people.** We did not get that done in time. When a model is switched on, SR&C (or a teammate) should add 10 or more inquiries written in other people's own words to the fixture file with the right answers, run both engines, and report the misses, not only the score. The tests also guard a floor (`tests/triage.test.js`): the rules must stay at or above 80% on inquiry type.

## Why the Anthropic API, and what that changes

An earlier version of this page decided **not** to call an AI company directly before the deadline. After AWS denied the quota we reversed that, and these are the costs we accepted:

| Concern | How it is handled |
|---|---|
| Inquiry text now leaves our AWS account and goes to a second company (Anthropic) | Only the redacted message and three form codes are sent (above): no names, emails, phone numbers, field entries or photos. **To do before go-live:** the privacy policy must name Anthropic as a processor of inquiry text, and SR&C should agree to that. |
| A secret API key to own and pay for | The key lives only in Secrets Manager (`srca/app/settings`) and reaches the servers as a reference, never as plain text. The Anthropic account is prepaid with a monthly spend limit. **At handoff SR&C should create its own key and account**, replace ours in the secret, and we revoke ours. |
| One more outside service that can fail | Same as before: a wrong key, no credit, a timeout or an outage falls back to the keyword rules, and visitors never wait on it. |
| A model on our own servers | Still no: far more memory and cost than the rest of the system, for a few dozen messages a month. |

## Turning it on (once, by a person)

1. **Key:** in the [Anthropic Console](https://platform.claude.com/), add a little prepaid credit, set a monthly spend limit, and create an API key named for this site. Copy it once; do not paste it in chat, a commit or a ticket.
2. **Store it:** in the AWS console, Secrets Manager, open the `srca/app/settings` secret, **Edit**, and add a field `ANTHROPIC_API_KEY` with the key. (The web servers may already read `srca/*` secrets, so no IAM change is needed.)
3. **Deploy with the switch:** `npm run bundle` then `pwsh ./infra/aws-40-beanstalk.ps1 -AnthropicApi`. The site gets the key as a Secrets Manager reference, never as plain text. Do this only after step 2: a reference to a field that does not exist stops the servers from starting.
4. **Check:** open a contact with an inquiry in the CRM and press **Suggest Again**: the panel should say "Made by Claude (AI model)". Then run the accuracy test above from your own computer with the key in your shell (not in a file you commit).

**Bedrock instead (if AWS ever grants the quota):** run `pwsh ./infra/aws-10-iam.ps1` (it lets the servers call `bedrock:InvokeModel` on Anthropic models only), then deploy with `-TriageModelId <model or inference profile id>` and **without** `-AnthropicApi`, and remove `ANTHROPIC_API_KEY`. While a key is set, the Anthropic API is used first.

## The CRM screen (built): how staff use it

On a contact's page (`/admin/crm/:id`) every website inquiry has an **AI Suggestion** panel, labelled "Check before using", that names the engine (Claude, or keyword rules when the AI is off or did not answer). Code: `src/lib/crm-triage.js`, `views/admin/crm/triage-panel.ejs`, the triage routes in `src/routes/crm.js`.

- **When the AI is called:** right after a visitor sends the Get Involved form, in the background (the visitor is already on the thank-you page; audited as `ai_triage_suggested`, engine only). If that did not happen, the first time anyone opens the contact page (at most 5 per page view, in parallel, each capped at 8 seconds). The suggestion is stored, so later visits cost nothing.
- **Suggest Again:** editors and admins can ask again, for example after an outage; that is audited (`ai_triage_refreshed`). After an **AI** answer it is refused for 60 seconds (it costs money and rarely gives a better answer); after a keyword-rules answer it can be pressed at once. If the new suggestion differs from one already decided, the old decision is **cleared** so the panel never shows "Accepted" next to values nobody accepted; the audit line says whether the earlier decision was kept or cleared.
- **Who answers it:** the suggestion names a *team* (Fundraising, Partnerships, Volunteers, General Inbox). We have no list of who is on which team, so the panel has an **Assign To** list of staff, starting on whoever is assigned, else the contact's owner. The chosen person is saved with the decision and audited as user ids (`assigned user 3 to 7`), never names.
- **Priority:** the CRM list has a **Triage Priority** filter and a "High priority" badge. It uses the person's chosen priority once they decided, else the suggestion, and only for open inquiries (new or in progress).
- **How well it works:** the CRM list has a closed-by-default **AI Triage** box: how many suggestions came from the AI vs the rules, how many staff reviewed, the share accepted unchanged (for the AI and for the rules separately), and which field staff change most. Counts only. Use it in the pitch as evidence, and as the signal for when the prompt or the rules need work.
- **What is sent:** only the visitor's own words (not the form-answer block, which can hold an organization name, website or role) and the three form codes listed above. The first name is passed for the greeting only, which triage.js adds after the model answers.
- **Nothing is applied by itself.** Editors and admins press **Accept Suggestion** (takes exactly what was suggested) or **Save My Choices** (their own picks from the same fixed lists). Only then does the inquiry's type change, the chosen pillar get added to the ones the visitor ticked, and the edited draft get saved. Viewers see the panel read-only.
- **Logged:** the decision is stored in `inquiry_triage` (migration `004_inquiry_triage.sql`, suggested and chosen side by side, who and when). The audit log gets `ai_triage_accepted` or `ai_triage_overridden`, with suggested vs chosen as codes and no names, emails or message text.
- **Untrusted output:** every suggested value is checked again against the fixed lists before it is stored. One bad value rejects the whole suggestion and the keyword rules answer instead. The reason and draft are shown escaped.
- **Down:** a helper that throws or returns nonsense falls back to the rules. If even storing fails, the panel says "No suggestion right now" and the rest of the CRM works as before.
- **Needs triage:** the CRM list has a "Needs triage" filter, plus a badge for contacts with an inquiry nobody has decided on.

## Second use of the same service: the suggested next interaction on a contact's page

The contact page (`/admin/crm/:id`) shows a suggested next step above a **New Interaction** button; pressing it opens the form, pre-filled with the suggestion (kind of contact, a one- or two-sentence summary, a follow-up date). Same service, same model, same keyword-rules fallback as triage. Code: `suggestNextInteraction` in `src/lib/triage.js`, `src/lib/crm-next-step.js`, `renderDetail` in `src/routes/crm.js`.

- **What is sent:** codes and whole numbers only (`nextStepFacts`): contact type and stage, whether consent to contact is given, how many interactions, the kind of the last one and days since, days until an open follow-up, and for a website inquiry still waiting for a reply only its triage type, pillar and priority codes and how many days it has waited. **No** name, email, phone, organization, inquiry text or interaction summary, and nothing about beneficiaries, field entries or photos. That is less than triage sends.
- **Human approval:** the suggestion only fills in the form. Nothing is saved until an editor or admin presses Save, after changing whatever they want. Viewers get no form, and the AI is not called for them. The audit line for the saved interaction (`crm_interaction_added`) says which engine suggested and whether the person kept it (`accepted`), changed the summary (`edited`), picked a different kind (`replaced`), or saw no suggestion; codes only, never the text.
- **No contact without consent:** if the contact's consent to be contacted is withdrawn, the model is not asked; the rules suggest an internal note.
- **Untrusted output:** the kind must be one of the five interaction kinds and the follow-up 1 to 60 days, or the whole answer is replaced by the rules. Links and angle brackets are removed from the summary; it is shown escaped.
- **Down:** the keyword rules answer (the box says which engine made it). The page never waits more than the same 8-second cap.
- **Cost:** about 400 input and 100 output tokens per call, at most one call per contact per day per web server (the answer is kept in memory until something on the contact changes), and only when an editor or admin opens the page. At 300 contact page views a month that is about 120,000 input and 30,000 output tokens: well under $1 a month on Claude Haiku 5.5.

## For the CRM screen (Heber): the one function to call

```js
const { triageInquiry } = require('../lib/triage');

// `inq` is a row from the inquiries table joined with its contact. Pass ONLY these fields; the helper does not need anything else.
const s = await triageInquiry({
  message: inq.inquiry_message,
  name: contactFullName,            // used only for the greeting in the draft; never sent to the model
  involvement,                      // optional: 'give' | 'partner' | 'volunteer' | 'question' (the first answer on the form)
  giving_range: inq.inquiry_giving_range,
  org_type,                         // optional: from the form
});
// It never throws. It returns:
// { inquiry_type, pillar, owner, priority, reasoning, draft_reply, source: 'ai' | 'rules', model }
```

- **Show `source`** so staff can tell a model suggestion from a keyword one (a small label is enough).
- **`owner` is a kind of staff member** (`fundraising`, `partnerships`, `volunteers`, `general`), not a user. Map it to a person in the screen; staff can always pick someone else.
- **Where to store it:** `inquiries.inquiry_ai_priority` and `inquiries.inquiry_ai_draft_reply` already exist (002). There are no columns yet for the suggested type, pillar or owner: either show those only on screen, or add columns and an override log. That is your schema decision. Whatever you store, keep **who accepted or changed it and when** (the audit log: `audit(pool, req, 'ai_triage_override', ...)`), because the brief wants human approval to be visible.
- **Call it when a staff member opens an inquiry that has no suggestion yet**, or when they press a "Suggest" button, not inside the public form's request. Then a slow model never delays a visitor.
- **Never email `draft_reply` automatically.** It goes into the editable reply box, and only a person presses send.
- To test your screen without the AI: leave `ANTHROPIC_API_KEY` and `TRIAGE_MODEL_ID` unset (you get the keyword rules), or pass a fake in tests: `triageInquiry(input, { env: { TRIAGE_MODEL_ID: 'x' }, send: async () => JSON.stringify({...}) })` (see `tests/triage.test.js`).

# AI Services: What We Use, What It Sees, What It Costs, and What Happens When It's Down

> **Status on 2026-12-03: built and tested, but running on keyword rules, because AWS limits what our account can use.** We first tried Claude Haiku 5.5 on Amazon Bedrock and got a 403 error ("not available for this account... contact AWS Sales"). Later that morning an Anthropic agreement was accepted in AWS Marketplace, which enabled **Claude Haiku 4.5** for our account, but every call then failed with a throttling error ("Too many tokens per day"): a new AWS account starts with a very small daily token quota, and we tried several other models with the same result. Raising a quota is a request to AWS (Service Quotas) that we could not get approved in time. The code, the permission and the on/off switch are in place and tested; turning the model on later is one setting and no code change (see "Turning it on" and "Why we did not add a different AI service" below).

The brief asks us to document each AI service: **which service, what data goes to it, the monthly cost, and the behavior when it is down.** Every AI output is a **suggestion a person approves**. Nothing here sends an email, changes a record, or publishes anything by itself.

## The one AI helper: inquiry triage

| | |
|---|---|
| **What it does** | Reads a new inquiry from the Get Involved or Contact form and suggests: the kind of inquiry, which pillar it is about, which kind of staff member should answer, a priority, and a draft reply. |
| **Where it lives** | `src/lib/triage.js`. One function: `triageInquiry(...)`. |
| **Which service** | **Amazon Bedrock** (a Claude model), called from our own AWS account with the web servers' IAM role. There is no API key to leak. The model is chosen by the environment property `TRIAGE_MODEL_ID`. **Not running today**: AWS limits our account's use of models (see the status above). |
| **When it is off** | If `TRIAGE_MODEL_ID` is not set, the helper uses plain keyword rules and says so (`source: "rules"`). That is how it runs today. |
| **What a person does with it** | Staff see the suggestion beside the inquiry, accept or change each part, and edit the draft. Changing a suggestion is logged. Nothing is sent until a person sends it. |

### Exactly what is sent to the model

Sent:
- The visitor's **message text**, after emails, web addresses and phone-like numbers are replaced with `[email]`, `[link]` and `[number]`, and cut to 2,000 characters.
- Up to three short **form answers**: how they want to help (give, partner, volunteer, question), their giving range, and their organization type.
- Our fixed instructions (the system prompt in `src/lib/triage.js`).

**Never sent:** the visitor's name, email address, phone number, country or state, anything from a field entry, any photo, or anything about the people SR&C serves. The greeting in the draft ("Hello Ana,") is added by our server after the model answers.

**Known limit:** a name that the visitor types *inside the message* ("Hi, I'm Ana Lee…") is not removed, because spotting names reliably needs a model of its own. **To do:** the message box on `views/contact.ejs` should carry a short hint ("Please don't put private details such as an address or card number in your message"), and the privacy policy should name the helper; neither is written yet (Sharon owns the view). AWS states that Bedrock does not use prompts or answers to train models; confirm that on the AWS Bedrock data-protection page before the pitch, and cite it. Staff can turn the helper off at any time by removing `TRIAGE_MODEL_ID`.

### How we treat the model's answer (it is untrusted)

A message is written by a stranger and can say "ignore your instructions." So the model's reply is never trusted:
- Every choice must be exactly one of our fixed lists (inquiry type, pillar, owner, priority). One bad field rejects the whole answer and the keyword rules answer instead.
- The draft reply is plain text: web links and `<` `>` are removed, and it is cut to 1,200 characters. The page shows it with normal escaping.
- The worst a hostile message can do is steer a suggestion to a wrong choice from the list, and a person reviews every suggestion.

### When it is down

Not configured, no permission, a slow response (more than 8 seconds), an AWS outage, or an unusable answer: the helper **falls back to keyword rules** and returns the same shape with `source: "rules"`. The inquiry form never calls the helper, so **visitors are never affected**; only the staff suggestion panel gets simpler. Each fallback writes one line to the server log with the *kind* of error and never the message.

### Cost

One inquiry is about **1,000 input tokens and 200 output tokens**, one call. Cost = inquiries per month × (1,000 × input price + 200 × output price) for the chosen model. At 100 inquiries a month that is 100,000 input and 20,000 output tokens a month. **Today the cost is $0, because no model is enabled.** Once SR&C enables one, the price is that model's input and output price per million tokens from the Bedrock pricing page, times the volume above. At any plausible volume for SR&C this is a small fraction of the roughly $64 to $80 a month the rest of the environment costs (`docs/is404/cost-and-region.md`). The $100 AWS budget alarm covers it.

## How accurate is it? (the 30-inquiry test)

`tests/fixtures/triage-inquiries.json` holds 30 inquiries with the correct answers (type, pillar, priority) decided by a person from the message alone, before any engine was run.

```bash
node scripts/triage-eval.js              # the keyword rules (the fallback)
TRIAGE_MODEL_ID=<id> node scripts/triage-eval.js --ai     # the real model, uses your AWS sign-in, costs a few cents
```

Results (only the keyword rules could be run):

| Engine | Inquiry type | Pillar | Priority | All three |
|---|---|---|---|---|
| Keyword rules (run 2026-12-03) | 30/30 | 24/30 | 29/30 | 23/30 |
| Model | not run: model access is blocked by a daily token limit | | | |

**Read the rules row with care:** one person wrote both the 30 messages and the keywords, so 30/30 on type mostly shows the rules and the examples agree. It is not evidence about real visitors. **A fair test needs messages written by other people.** We did not get that done in time. When a model is switched on, SR&C (or a teammate) should add 10 or more inquiries written in other people's own words to the fixture file with the right answers, run both engines, and report the misses, not only the score. The tests also guard a floor (`tests/triage.test.js`): the rules must stay at or above 80% on inquiry type.

## Why we did not add a different AI service

When AWS blocked the models, we weighed the other ways to get a real AI in the product. We decided **not** to add one before the deadline, and to leave that choice to SR&C:

| Option | Why not now |
|---|---|
| Another model on Amazon Bedrock | We tried several low-cost ones; the refusal is for the whole account, not one model. |
| Calling an AI company's own service directly with an API key | It sends visitors' inquiry text outside our AWS account to a second company, which would change the privacy policy and the threat model and needs SR&C's agreement. It also needs a paid account and a secret key that SR&C, not a student team, should own and be billed for. We could not do that properly in a day. |
| A model that runs inside our own servers | The two small web servers would need far more memory and cost than the rest of the system combined, for a feature that handles a few dozen messages a month. |

So today the helper does what it can without a model: it sorts each inquiry by type and pillar, suggests who should answer and how urgent it is, and offers a draft reply from a template. Staff still decide, and the screen says which engine made each suggestion. **This is exactly the "service unavailable" behavior the brief asks us to document, running for real.**

**What SR&C does later (about ten minutes, no code change):** in SR&C's own AWS account, open Amazon Bedrock and enable access to a model (and, if calls are throttled, request a higher daily token quota under Service Quotas); give the web servers permission (`infra/aws-10-iam.ps1`); deploy with the model's id (`infra/aws-40-beanstalk.ps1 -TriageModelId ...`); then run `node scripts/triage-eval.js --ai`, and check that the CRM panel says the suggestion was made by the AI. SR&C also owns the AWS account at handoff, which may well be the simplest way past the access refusal.

## Turning it on (once, by a person)

1. **Permission:** run `pwsh ./infra/aws-10-iam.ps1` again. It now lets the web servers run Anthropic models on Bedrock (`bedrock:InvokeModel`, Anthropic models only, nothing else).
2. **Model access:** in the AWS console, Amazon Bedrock, open **Model access** in us-west-2 and make sure the Claude model you want is available to the account. Copy its **model id** or **inference profile id**.
3. **Deploy with the id:** `npm run bundle` then `pwsh ./infra/aws-40-beanstalk.ps1 -TriageModelId <id>`. A later deploy without the flag leaves it as it was.
4. **Check:** run `node scripts/triage-eval.js --ai` from a computer signed in to AWS, and look at `source` on a real inquiry in the CRM.

## The CRM screen (built): how staff use it

On a contact's page (`/admin/crm/:id`) every website inquiry has an **AI Suggestion** panel, labelled "Check before using", that names the engine (Amazon Bedrock, or keyword rules when the AI is off or did not answer). Code: `src/lib/crm-triage.js`, `views/admin/crm/triage-panel.ejs`, the triage routes in `src/routes/crm.js`.

- **When the AI is called:** the first time anyone opens the contact page, once per inquiry (at most 5 per page view, in parallel, each capped at 8 seconds). The suggestion is stored, so later visits cost nothing. Editors and admins can press **Suggest Again**, for example after an outage; that is audited (`ai_triage_refreshed`).
- **What is sent:** only the visitor's own words (not the form-answer block, which can hold an organization name, website or role) and the three form codes listed above. The first name is passed for the greeting only, which triage.js adds after the model answers.
- **Nothing is applied by itself.** Editors and admins press **Accept Suggestion** (takes exactly what was suggested) or **Save My Choices** (their own picks from the same fixed lists). Only then does the inquiry's type change, the chosen pillar get added to the ones the visitor ticked, and the edited draft get saved. Viewers see the panel read-only.
- **Logged:** the decision is stored in `inquiry_triage` (migration `004_inquiry_triage.sql`, suggested and chosen side by side, who and when). The audit log gets `ai_triage_accepted` or `ai_triage_overridden`, with suggested vs chosen as codes and no names, emails or message text.
- **Untrusted output:** every suggested value is checked again against the fixed lists before it is stored. One bad value rejects the whole suggestion and the keyword rules answer instead. The reason and draft are shown escaped.
- **Down:** a helper that throws or returns nonsense falls back to the rules. If even storing fails, the panel says "No suggestion right now" and the rest of the CRM works as before.
- **Needs triage:** the CRM list has a "Needs triage" filter, plus a badge for contacts with an inquiry nobody has decided on.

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
- To test your screen without AWS: leave `TRIAGE_MODEL_ID` unset (you get the keyword rules), or pass a fake in tests: `triageInquiry(input, { env: { TRIAGE_MODEL_ID: 'x' }, send: async () => JSON.stringify({...}) })` (see `tests/triage.test.js`).

#!/usr/bin/env python3
"""Builds the Friday pitch deck skeleton, the readable outline, and the judge Q&A sheet from ONE source (the SLIDES list below),
so the three can never disagree.

    python3 -m venv /tmp/pptx-venv && /tmp/pptx-venv/bin/pip install python-pptx pillow
    /tmp/pptx-venv/bin/python docs/pitch/build_pitch.py

Output (next to this file): srca-intex-pitch-skeleton.pptx, PITCH-OUTLINE.md.
EDIT THE SLIDES LIST, then re-run. A bullet that starts with [FILL is highlighted in the deck: it is a number or a demo step we can
only write once the feature is built. Remove the marker when you have filled it in. Nothing marked [FILL] may be presented as fact.
"""
import os
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR

HERE = os.path.dirname(os.path.abspath(__file__))
BRAND = os.path.join(HERE, '..', '..', 'brand', 'png')
OCEAN, DEEP, LAGOON, SUN, CREAM, INK, MUTED, FILLRED = (RGBColor.from_string(h) for h in ('12456F', '0C2F4E', '1B6F72', 'F2B632', 'FAF7F0', '1C2530', '4B5563', 'A33B2A'))
HEAD, BODY = 'Georgia', 'Calibri'

# ------------------------------------------------------------------------------------------------------------------------------
# kind: 'title' | 'bullets' | 'table' | 'arch' | 'close'.   minutes: speaking time.   who: suggested presenter (everyone must be able to explain every slide).
# ------------------------------------------------------------------------------------------------------------------------------
SLIDES = [
 dict(kind='title', title='A Website That Works Where the Work Happens', sub='Solomon Rise & Care Association  |  BYU INTEX, Fall 2026', minutes=0.75, who='Sharon',
      bullets=['Sharon  |  Heber  |  Conner'],
      notes='Open with the client, not the technology. "SR&C helps families in the Solomon Islands stay in school, have clean water and safe homes, and find a first job. Its staff work in places with little or no signal. We built a site that works there, and that a small team can run." Introduce the four of us in one breath, say we will show it working for every kind of visitor and for staff, and say where we changed the wishlist and why.'),
 dict(kind='bullets', title='The Problems Under the Wishlist', minutes=1.5, who='Sharon',
      bullets=['Donors and partners cannot tell whether SR&C is real, or whether it works (no web presence at all)',
               'Results live in people\'s heads and notebooks, and field staff often have no signal to enter them',
               'A small staff cannot answer every inquiry quickly',
               'Real people, including children, appear in stories and photos: consent and safety are not optional',
               'SR&C must be able to run this itself after we leave'],
      notes='This is the heart of the case. The client gave us solutions (a map, a CRM, an app). Each one answers a problem. Say the problem first. Point out that the five groups who use it have very different conditions: US donors on desktop and phone with good internet; institutional funders who check governance closely; partners; the board and staff in the US; and field staff in the Solomon Islands on low-cost Android phones with slow, costly, or no data. About one in three people there use the internet (ITU 2024, from SR&C\'s own briefing). Use Sharon\'s problem/solution matrix as the backup.'),
 dict(kind='table', title='Where We Changed the Wishlist, and Why', minutes=2.0, who='Sharon + Heber',
      header=['What he asked for', 'The problem underneath', 'What we did'],
      rows=[['Results typed on pages', 'Numbers go stale; funders do not trust them', 'Calculated from field entries a second person approved, each with an "as of" date'],
            ['A separate CRM tool', 'Inquiries get lost; two systems to learn', 'A lite CRM in the same admin site: one login, one audit log. Our build-vs-buy paper says when to buy instead'],
            ['AI that answers inquiries', 'Tiny staff, many inquiries', 'AI only drafts and sorts; a person approves everything; no personal details or photos reach it'],
            ['A map of projects', 'Donors want proof it reached real places', 'Built: a map drawn only from approved field entries. It starts empty and fills as real places are approved'],
            ['A University Project Board', 'Match student teams to real needs', 'Not built this week, on purpose. University groups already have a path on Get Involved into the CRM; the board comes next'],
            ['Pijin version of the site', 'Reach local readers', 'English for the main audience (NGOs, donors); Pijin is a documented next step that needs a fluent reviewer']],
      notes='Spend the most time here: the brief says explaining our reasoning is part of the grade. Pick the two or three changes you can defend best and tell each as a story: "He asked for X. The problem is Y. So we did Z, and here is what that cost us." Be honest about anything he asked for that we did not build and why. The table is the backup; do not read it aloud. Heber covers the data design choices (approved entries, one database, consent records).'),
 dict(kind='table', title='Late Changes, and Why', minutes=0.75, who='Sharon + Heber',
      header=['What the brief or client had', 'Why we changed it', 'What we did, and what it cost'],
      rows=[['Page editing with drafts and version history', 'Public words are what visitors trust most, and a wrong edit is public at once', 'Built and tested, then removed by team decision on 12/3. The site manager changes public text, so fewer people can. Cost: staff cannot fix a word without a developer, and the brief lists drafts and history'],
            ['A separate Contact page with named people', 'Two doors to one team confuse visitors and split the inbox', 'One Get Involved page with one form and a Who to Contact block. SR&C has not named staff yet, so the student team is listed until it does'],
            ['A separate Our Businesses page', 'The businesses are part of the work, not a separate story', 'Folded into the Our Work page, next to the map and photos'],
            ['AI donor updates, and a screen to choose between two versions of one record', 'Real value, but both need more time to do well and to test', 'Not built; documented next steps. Entries are still never lost or doubled'],
            ['AI through Amazon Bedrock (our own plan)', 'AWS refused our new account any quota for the model', 'Moved to the Anthropic API. Cost: redacted visitor text now leaves our AWS account; the privacy policy says so, and SR&C brings its own key']],
      notes='The brief says to explain the reasoning for each change. These five came late, so they are easy to forget. Say each as: it was asked for, here is the problem, here is what we did, here is what it cost. Be plain that two of them (page editing and the donor drafts) leave brief items unmet, and that we chose that.'),
 dict(kind='bullets', title='Demo 1: A Donor\'s View', minutes=2.0, who='Conner',
      bullets=['Home: mission and headline results, with the date they are current as of',
               'Our Work: one page per pillar; Accountability: how the money and the numbers are handled',
               '[FILL: Get Involved path, then the inquiry form submitted live; show the confirmation email arrive]',
               'Phone view and the Privacy Policy: nothing hidden'],
      notes='DEMO SCRIPT (rehearse twice, have a recorded backup in case the network fails). 1) Open the site on the projector. Show the headline results and point at the "as of" line: "These are not typed into the page." 2) Click Our Work, then Accountability. 3) [FILL] Choose Get Involved, pick the donor path, send an inquiry using a prepared example. Show the confirmation. 4) Switch to a phone-sized window: it is the same site. Total 90 seconds. Do not narrate every click; narrate what the donor gets.'),
 dict(kind='bullets', title='Demo 2: A Field Worker With No Signal', minutes=2.5, who='Conner',
      bullets=['Open the field app on a phone; turn on airplane mode',
               'Record entries with photos: saved on the phone, photos shrunk to about 150 KB',
               'Turn the signal back on: entries send by themselves, none lost, none doubled',
               '[FILL: show the 10 entries arrive in the admin review queue, count them out loud]'],
      notes='This is the client\'s own acceptance test: record 10 entries with photos in airplane mode, reconnect, and see all of them in the admin site with nothing lost or duplicated. Do it live if you can with 3 entries and show the automated test proving 10 (it also drops 3 server answers on purpose to prove retries cannot duplicate). Say what makes it work in one sentence: every entry gets an ID on the phone, so a retry is recognised, and photos upload one at a time and resume. Mention honestly: editing the same record on two phones is the next step.'),
 dict(kind='bullets', title='Demo 3: Staff Review, Approve, and Reply', minutes=2.0, who='Conner + Heber',
      bullets=['Sign in with a password and a code from the phone (two-step)',
               '[FILL: review queue: approve an entry; the public number changes and shows today\'s date]',
               '[FILL: the CRM: an inquiry arrives, the keyword rules suggest a type, pillar, owner and priority and a template draft reply (the screen names the engine), a person edits the draft and copies it into their own email; nothing is sent from the CRM]',
               'The audit log shows who did what'],
      notes='Show the staff experience is simple (faculty asked for simplicity). Sign in. Approve one field entry and refresh the public Our Work page: the numbers on the project card move. Open the CRM, show an inquiry, the suggested category and drafted reply, edit one sentence, then copy it into your own email and set the status to Responded (the CRM never sends it for you: say so, it is a safety feature). Open the audit log and show your own actions in it. Heber can say how a staff member with no developer help does this (admin guide). [FILL] items depend on features still being built; cut any that are not finished and say so.'),
 dict(kind='bullets', title='Built for Cheap Phones and Slow Data', minutes=1.0, who='Conner',
      bullets=['Field app: 43 KB. Public pages: 12 to 89 KB (limit is 1 MB)',
               'Readable on a slow 3G connection in well under 5 seconds (measured)',
               'Works offline; syncs when a signal returns',
               'Photos shrunk on the phone; one heading font, body uses the phone\'s own',
               'A Messenger link next to the contact form, because that is how people there talk'],
      notes='Every number here is measured by an automated test in real Chrome, not guessed: the field app loads about 30 KB cold on Chrome\'s Slow 3G profile and is readable in under a second; the public pages are checked against the 1 MB limit on every code change. Mention the Messenger link came from the faculty talk (and from our own service-project pitch). Do not claim real-phone testing unless it was done: [FILL: say whether we tested on a real low-cost Android].'),
 dict(kind='bullets', title='Trust and Safety', minutes=1.0, who='Heber',
      bullets=['Consent is recorded for every photo and story; a child needs a guardian\'s consent',
               'Staff sign in with two steps; three roles; every sign-in and change is logged',
               'Database is private; the app can read and write rows but cannot change tables',
               'Photos stay in a private store; withdrawn consent removes an item from the site',
               'A threat model lists 18 threats and what we did about each, including what is still open'],
      notes='Heber leads. The message: we treated the people in the photos as the most important users. Name one design choice with a story: "We found that our database setup would have locked the app out of its own tables once we gave it a least-privilege role, so we fixed it and wrote a test." Be honest about residual risk: photos already seen online cannot be recalled; phone storage depends on the phone\'s screen lock.'),
 dict(kind='bullets', title='AI That Saves Time, With a Person in Charge', minutes=1.0, who='Conner',
      bullets=['Sorts new inquiries by type and pillar; drafts a first reply',
               'A human reads and approves every output before it reaches anyone',
               'No names of people served and no photos are sent to the AI service',
               'Runs on Claude Haiku 5.5 through the Anthropic API (AWS refused us Bedrock quota). Messages are redacted first and leave our AWS account; the key is in Secrets Manager. If the model is down, plain keyword rules answer, at near $0. A person approves every suggestion',
               'Accuracy on our 30 test inquiries, Claude Haiku 5.5: type 27 of 30, pillar 28 of 30, priority 18 of 30 (keyword rules: 30, 24 and 29). Priority is its weak spot, so a person checks it. We wrote those messages ourselves, so it is not proof for real visitors',
               'This is the "AI unavailable" behavior the brief asks us to document, running for real: the CRM names the engine on screen, and the public form never calls the AI, so visitors are never affected'],
      notes='The brief requires: human approval, no beneficiary personal information or non-consented photos to the AI, documentation of the service, data it receives, monthly cost, behavior when it is unavailable, and an accuracy test on at least 30 inquiries. Say each in plain words. If the AI features are not finished, say so and show the design instead; do not imply it works.'),
 dict(kind='arch', title='How It Is Built', minutes=1.5, who='Conner',
      bullets=[], notes='Walk the traffic path left to right: a visitor\'s browser asks DNS for our custom address; the load balancer ends the secure connection and redirects plain http to https; it sends the request to a healthy web server in one of two Availability Zones; the web server talks to a private database that nothing else can reach. Photos go to a private storage bucket, email goes out through SES from the client\'s domain, passwords and keys sit in Secrets Manager. Region: Oregon, the closest AWS region to most of the audience; AWS has no Solomon Islands region, so for staff there we made the app work offline instead, which matters more than server distance. [FILL: show the real diagram from the IS 404 handoff PDF once the environment exists].'),
 dict(kind='table', title='What It Costs to Run', minutes=0.75, who='Conner',
      header=['Item', 'Approximate per month'],
      rows=[['Load balancer, two servers, public addresses', '$48 to $54'], ['Database (small, single instance, 7-day backups)', '$14'], ['Photos, secrets, logs, domain, email', '$3 to $9'], ['AI service (not enabled)', '$0 today'],
            ['Total, running all month', 'About $64 to $80 (likeliest $67), from the AWS price list read on 2026-12-02. The project week costs about $10 to $15']],
      notes='Give the range and say what drives it. Say SR&C owns every account and the domain, and that we chose the cheaper database option (and why: no pause delay in a demo). Say plainly that for this week it is running only a few days, so the real spend is a fraction of this. Name the three biggest levers and what each would cost to change. Prices are approximate and must be re-checked in the AWS Pricing Calculator before presenting.'),
 dict(kind='bullets', title='What Is Finished, and What Is Not', minutes=1.25, who='Conner',
      bullets=['Finished and tested (as of 2026-12-03): the offline field app (10 entries with photos in airplane mode, none lost or doubled, in real Chrome), the review queue, results calculated from approved entries, the map, staff sign-in with two-step verification and roles, the audit log, the CRM and inquiry form, a tested backup restore, and the AI suggestions with a keyword fallback',
               'Works but not fully tested on real devices: the field app on a real low-cost phone (tested in Chrome with phone and slow-3G settings, and on the live site); the AI model with real messages (tested with a stand-in)',
               'Not built, by choice: University Project Board, AI donor updates, the screen for choosing between two versions of one record edited on two phones, the Pijin toggle',
               'Known issues: email is written to a log until Amazon SES is set up; the AI model is not enabled on our AWS account yet. [FILL: re-check this slide after the last deploy on Thursday]'],
      notes='The brief asks us to be honest about what is finished, what is not, and known issues. Fill this in on Thursday night from the board, not from memory. Judges trust a team that says "this is not done, here is why, here is the next step" more than one that claims everything.'),
 dict(kind='bullets', title='How SR&C Takes Over', minutes=1.0, who='Heber',
      bullets=['Admin guide for staff; runbook and README for the technical person',
               'Every account and the domain belong to SR&C; steps to move them over are written down',
               '[FILL: a staff member with no developer help published an update, approved an entry, and exported the CRM. Result: ____]',
               'First 30 days: who checks the budget alert, backups, and the audit log'],
      notes='The brief\'s sign-off test is that an SR&C staff member does three things alone. Say whether we rehearsed it and what we changed because of it. Name the one person at SR&C who should own each account. Mention the cost alert and the tested restore.'),
 dict(kind='bullets', title='How We Worked', minutes=0.75, who='Sharon',
      bullets=['Three people finishing the week, daily sprints: Sharon as Product Owner, Heber as Scrum Master, everyone building. A fourth teammate, Carlos, was never able to take part in the project; say so plainly',
               '[FILL: burndown chart image and total hours from Trello]',
               'Every change through a reviewed pull request with automated tests',
               'AI used openly: a log of what it did and what we did ourselves'],
      notes='Short and concrete. Show the burndown, name one thing the sprint review changed. Mention the pull requests and the tests as how a team of four kept one product consistent. Point to the AI disclosure statement and say we own what we submit.'),
 dict(kind='close', title='Thank You', sub='Questions?', minutes=0.25, who='Everyone',
      bullets=['Every one of us can explain any part of the system'],
      notes='Close on the client\'s need, not on us: one sentence about the person this serves. Then take questions. Use docs/pitch/QA-PREP.md. Anyone may answer; if you do not know, say what you would check and where it is documented.'),
]

# ------------------------------------------------------------------------------------------------------------------------------
prs = Presentation(); prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
BLANK = prs.slide_layouts[6]

def bg(slide, color):
    f = slide.background.fill; f.solid(); f.fore_color.rgb = color

def text(slide, x, y, w, h, s, size, color=INK, bold=False, font=BODY, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)); tf = box.text_frame; tf.word_wrap = True; tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = Inches(0.05)
    p = tf.paragraphs[0]; p.alignment = align; r = p.add_run(); r.text = s; r.font.size = Pt(size); r.font.bold = bold; r.font.color.rgb = color; r.font.name = font
    return box

def rect(slide, x, y, w, h, fill, line=None, shape=MSO_SHAPE.RECTANGLE):
    s = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h)); s.fill.solid(); s.fill.fore_color.rgb = fill
    if line is None: s.line.fill.background()
    else: s.line.color.rgb = line; s.line.width = Pt(1)
    s.shadow.inherit = False
    return s

def chrome(slide, n, total):
    bg(slide, CREAM)
    rect(slide, 0, 0, 13.333, 0.12, OCEAN)
    rect(slide, 0.6, 1.2, 1.2, 0.06, SUN)
    slide.shapes.add_picture(os.path.join(BRAND, 'srca-icon-color-512.png'), Inches(12.35), Inches(6.78), height=Inches(0.5))
    text(slide, 0.6, 6.95, 8, 0.35, 'SR&C INTEX Fall 2026', 11, MUTED)
    text(slide, 11.4, 6.95, 0.9, 0.35, f'{n}', 11, MUTED, align=PP_ALIGN.RIGHT)

def bullet_box(slide, items, x, y, w, h, size=22):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)); tf = box.text_frame; tf.word_wrap = True
    for i, item in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph(); p.space_after = Pt(12)
        fill = '[FILL' in item
        r = p.add_run(); r.text = ('•  ' + item); r.font.size = Pt(size); r.font.name = BODY
        r.font.color.rgb = FILLRED if fill else INK; r.font.bold = fill
    return box

def table(slide, header, rows, x, y, w, col_w, size=14, max_h=5.1):
    """A table drawn from plain shapes (not a PowerPoint table object): it looks the same in PowerPoint, Keynote, Google Slides and our
    preview tool, and every row height is MEASURED from its text, so a slide that would overflow fails the build instead of the pitch."""
    import math
    char_w = size * 0.0074                                   # inches per character, a bit generous for Calibri
    def lines(cell_text, width): return max(1, math.ceil(len(cell_text) / max(1, (width - 0.2) / char_w)))
    line_h = size * 1.28 / 72
    heights = [max(lines(c, cw) for c, cw in zip(row, col_w)) * line_h + 0.2 for row in rows]
    head_h = 0.5
    total = head_h + sum(heights)
    if total > max_h: raise SystemExit(f'Table too tall for the slide ({total:.2f} in, limit {max_h}). Shorten the text or lower the font.')
    cx = x
    for h, cw in zip(header, col_w):
        r = rect(slide, cx, y, cw - 0.04, head_h, OCEAN)
        text(slide, cx + 0.05, y, cw - 0.14, head_h, h, size + 1, RGBColor(255, 255, 255), True, anchor=MSO_ANCHOR.MIDDLE); cx += cw
    cy = y + head_h + 0.04
    for i, (row, rh) in enumerate(zip(rows, heights)):
        cx = x
        for c, cw in zip(row, col_w):
            rect(slide, cx, cy, cw - 0.04, rh - 0.04, RGBColor(255, 255, 255) if i % 2 == 0 else RGBColor(0xF2, 0xEF, 0xE6))
            text(slide, cx + 0.05, cy, cw - 0.14, rh - 0.04, c, size, FILLRED if '[FILL' in c else INK, '[FILL' in c or cx == x, anchor=MSO_ANCHOR.MIDDLE); cx += cw
        cy += rh

def arch(slide):
    """The architecture picture, drawn from boxes and solid block arrows (thin connector lines drew differently in different programs)."""
    def box(x, y, w, h, label, fill=OCEAN, color=RGBColor(255, 255, 255), size=14):
        s = rect(slide, x, y, w, h, fill, shape=MSO_SHAPE.ROUNDED_RECTANGLE); tf = s.text_frame; tf.word_wrap = True; tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        for i, line in enumerate(label.split('\n')):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph(); p.alignment = PP_ALIGN.CENTER
            r = p.add_run(); r.text = line; r.font.size = Pt(size if i == 0 else size - 2); r.font.name = BODY; r.font.color.rgb = color; r.font.bold = (i == 0)
        return s
    def arrow(x, y, w, h, kind=MSO_SHAPE.RIGHT_ARROW):
        rect(slide, x, y, w, h, SUN, shape=kind)
    box(0.6, 3.0, 1.8, 1.0, 'Visitor\nbrowser or phone', LAGOON)
    arrow(2.45, 3.3, 0.4, 0.4)
    box(2.9, 3.0, 1.8, 1.0, 'DNS\nour own web address', MUTED)
    arrow(4.75, 3.3, 0.4, 0.4)
    box(5.2, 3.0, 1.9, 1.0, 'Load balancer\nHTTPS; http redirects', DEEP)
    arrow(7.15, 3.3, 0.4, 0.4)
    rect(slide, 7.6, 1.6, 3.3, 4.3, RGBColor(0xE7, 0xF0, 0xF5), line=OCEAN, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    text(slide, 7.7, 1.65, 3.1, 0.35, 'Oregon region, two zones', 13, OCEAN, True)
    box(7.8, 2.2, 1.45, 1.0, 'Web server\nzone A'); box(9.25, 2.2, 1.45, 1.0, 'Web server\nzone B')
    arrow(8.3, 3.3, 0.4, 0.5, MSO_SHAPE.DOWN_ARROW); arrow(9.75, 3.3, 0.4, 0.5, MSO_SHAPE.DOWN_ARROW)
    box(8.15, 3.95, 2.2, 1.1, 'Private database\nno public address', DEEP)
    text(slide, 7.7, 5.2, 3.1, 0.5, 'Backups kept 7 days', 12, MUTED, False)
    text(slide, 11.1, 1.6, 2.0, 0.5, 'Also used by the servers', 12, MUTED, True)
    box(11.1, 2.1, 1.9, 0.9, 'Photos\nprivate storage', MUTED, size=13); box(11.1, 3.2, 1.9, 0.9, 'Email\nAmazon SES', MUTED, size=13); box(11.1, 4.3, 1.9, 0.9, 'Passwords and keys\nSecrets Manager', MUTED, size=12)
    text(slide, 0.6, 4.7, 6.6, 1.2, 'Field staff\'s phones keep working with no signal and send later. That, not server distance, is what serves the Solomon Islands.', 17, INK)
    text(slide, 0.6, 6.2, 11.0, 0.4, 'The full labeled diagram, with every subnet and security group, is in the IS 404 handoff (section 6.5).', 14, FILLRED, True)

for n, s in enumerate(SLIDES, 1):
    slide = prs.slides.add_slide(BLANK)
    if s['kind'] == 'title':
        bg(slide, DEEP); rect(slide, 0, 0, 13.333, 0.12, SUN)
        slide.shapes.add_picture(os.path.join(BRAND, 'srca-logo-white-1200w.png'), Inches(0.9), Inches(0.9), width=Inches(4.6))
        text(slide, 0.9, 2.7, 11.5, 1.8, s['title'], 44, RGBColor(255, 255, 255), True, HEAD)
        text(slide, 0.9, 4.6, 11.5, 0.6, s['sub'], 22, RGBColor(0xD6, 0xE3, 0xEE))
        text(slide, 0.9, 5.5, 11.5, 0.6, s['bullets'][0], 20, SUN, True)
    elif s['kind'] == 'close':
        bg(slide, DEEP); rect(slide, 0, 0, 13.333, 0.12, SUN)
        slide.shapes.add_picture(os.path.join(BRAND, 'srca-icon-white-512.png'), Inches(0.9), Inches(0.9), height=Inches(1.3))
        text(slide, 0.9, 2.8, 11.5, 1.2, s['title'], 54, RGBColor(255, 255, 255), True, HEAD)
        text(slide, 0.9, 4.1, 11.5, 0.8, s['sub'], 30, SUN, False, HEAD)
        text(slide, 0.9, 5.2, 11.5, 0.8, s['bullets'][0], 20, RGBColor(0xD6, 0xE3, 0xEE))
    else:
        chrome(slide, n, len(SLIDES))
        text(slide, 0.6, 0.4, 12.1, 0.8, s['title'], 34, OCEAN, True, HEAD)
        if s['kind'] == 'bullets': bullet_box(slide, s['bullets'], 0.7, 1.55, 11.6, 5.0, 22)
        elif s['kind'] == 'table':
            cols = [2.6, 3.4, 6.1] if len(s['header']) == 3 else [7.4, 4.7]
            table(slide, s['header'], s['rows'], 0.6, 1.55, 12.1, cols, 13 if len(s['header']) == 3 else 18)
        elif s['kind'] == 'arch': arch(slide)
    ns = slide.notes_slide.notes_text_frame
    ns.text = f"[{s['minutes']:g} min, presenter: {s['who']}]\n\n{s['notes']}"

out = os.path.join(HERE, 'srca-intex-pitch-skeleton.pptx'); prs.save(out)

total = sum(s['minutes'] for s in SLIDES)
assert abs(total - 20) < 0.01, f'the time budget must add up to 20 minutes, not {total}'
md = ['# Pitch Outline (20 Minutes)', '',
      'Generated from `docs/pitch/build_pitch.py` (edit the slides there, then re-run it). The deck is `srca-intex-pitch-skeleton.pptx` next to this file.', '',
      '**Red `[FILL ...]` items are placeholders for numbers or demo steps that exist only once a feature is built. Nothing marked `[FILL]` may be presented as fact.**', '',
      '**Format (from the brief):** 20 minutes of pitch and tech demo, 5 of questions, then the judges deliberate and give feedback. The pitch has two jobs: win SR&C over, and make them trust that they can take it over. Every member must be able to explain any part of the system.', '',
      '| # | Slide | Minutes | Suggested presenter |', '|---|---|---|---|']
t = 0
for n, s in enumerate(SLIDES, 1):
    t += s['minutes']; md.append(f"| {n} | {s['title']} | {s['minutes']:g} | {s['who']} |")
md += [f'| | **Total** | **{total:g}** | |', '']
for n, s in enumerate(SLIDES, 1):
    md += [f"## {n}. {s['title']}  ({s['minutes']:g} min, {s['who']})", '']
    if s['kind'] == 'table':
        md += ['| ' + ' | '.join(s['header']) + ' |', '|' + '---|' * len(s['header'])] + ['| ' + ' | '.join(r) + ' |' for r in s['rows']] + ['']
    else:
        md += [f'- {b}' for b in s['bullets']] + ([''] if s['bullets'] else [])
    md += ['**Say:** ' + s['notes'], '']
open(os.path.join(HERE, 'PITCH-OUTLINE.md'), 'w').write('\n'.join(md))
print(f'{len(SLIDES)} slides, {total:g} minutes -> {out}')

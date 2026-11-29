# Prompt for Gemini — Build Ek Baar

> **How to use this file**: Copy-paste the **Initial Setup Prompt** below into
> Gemini first. Then follow up with each **Build Step Prompt** one at a time,
> in order, only after the previous step compiles and is committed.

---

## Initial Setup Prompt

Paste this first to give Gemini full context:

```
c
### Step 2 — API Skeleton

```
Read gemini.md Section 11, Build Step 2.

Implement all API endpoints from gemini.md Section 9 EXCEPT:
- POST /analyse
- POST /pack
- GET /escalation
- POST /speech

Use API Gateway HTTP API with a Cognito JWT authorizer on every route.
Every handler must check the case's ownerSub matches the caller's sub from the JWT.
Use zod for request body validation.
Create lib/db.ts with DynamoDB helpers using the item shapes from gemini.md Section 4.
Add unit tests for the ownership check (user A can't access user B's case).
```

### Step 3 — Document Reading (can run parallel with Step 2)

```
Read gemini.md Section 11, Build Step 3.

Create lib/bedrock.ts:
- Call Amazon Nova Lite through the Bedrock Converse API (NOT InvokeModel)
- Send image bytes from S3
- Use the extraction prompt from src/prompts/extract.md (create this file with the rules from gemini.md Section 5)
- Validate the response with the EXACT zod schema from gemini.md Section 5
- On invalid JSON: retry once, then return { status: "needs_review", raw: response }

Create lib/mask.ts:
- Scan extracted JSON as a string
- Any run of 6+ consecutive digits → replace all but last 4 with "X"
- Example: 123456789012 → XXXXXXXX9012
- Unit test this thoroughly

Write tests using the fixtures/ folder structure.
```

### Step 4 — Pipeline

```
Read gemini.md Section 11, Build Step 4.

Create the Step Functions state machine with these states:
1. LoadNewDocuments
2. Map(ExtractDocument, max concurrency 5)
3. MaskAndSave
4. MergeIntoAssets (group by institution + identifierLast4)
5. ApplyRules
6. SaveCaseSummary

Each state is its own Lambda in src/handlers/sfn-*.ts with retry config (2 retries, backoff 2x).

Wire up:
- POST /cases/{caseId}/analyse → starts the Step Functions execution
- GET /cases/{caseId}/analyse/{executionId} → polls status (running/done/failed)
```

### Step 5 — Rules Engine

```
Read gemini.md Section 11, Build Step 5.

Implement lib/rules.ts using the EXACT decision order from gemini.md Section 6:
1. Joint account with survivorship mandate → route: nominee (survivor path)
2. Nominee registered → route: nominee
3. No nominee, claim ≤ threshold (₹15L / ₹5L coop), no will, no dispute → route: simplified_no_nominee
4. Will exists, dispute, or above threshold → route: needs_legal_help
5. Nominee status unknown → ask the family

Read rules from src/rules/*.json. Create bank.json, epf.json, insurance.json, household.json.

IMPORTANT: Every rule MUST have source_url, clause, and quote. Add a test that FAILS the build if any rule is missing these fields.

Add tests for each bank route:
- Survivorship → nominee
- Nominee registered → nominee
- No nominee, under threshold → simplified_no_nominee
- Will or dispute → needs_legal_help
- Unknown nominee → returns question
```

### Step 6 — Frontend Screens 1–7

```
Read gemini.md Section 11, Build Step 6, and Section 12 for the design system.

Build screens 1-7 as a mobile-first React PWA with i18n (en.json, hi.json).

DESIGN SYSTEM (from gemini.md Section 12):
- CSS variables: --primary: #1e3a5f; --accent: #c9933a; --bg: #faf8f5; --text: #2d2d2d; --success: #5a8a6e; --warning: #d4953a; --error: #c05c4c
- Font: Inter (or system sans-serif stack)
- Calm, respectful visual style. NO celebratory animations.
- Large tap targets (min 44px), big buttons, short sentences

ANIMATIONS (subtle only):
- Screen transitions: CSS transition opacity 300ms + translateY
- Card reveals: fade-in with stagger (each card 50ms after previous)
- Document processing: gentle pulse on a progress bar, NOT a spinner
- Map cards: scale from 0.95 to 1.0 with opacity
- Accordion expand: max-height transition 250ms ease
- Button press: scale(0.97) for 100ms

Screen 1 (Welcome): "We're sorry for your loss. This takes about 15 minutes." Language toggle EN/HI. Privacy summary. Consent button.
Screen 2 (Basic Details): Deceased's name, date of death, relationship dropdown.
Screen 3 (Scan Papers): <input type="file" accept="image/* capture=environment" multiple>. Compress to max 1600px before upload. Page counter. Thumbnails. Tips.
Screen 4 (Check What We Read): Card per document. Institution, last 4 digits, nominee. Low-confidence fields highlighted in amber. Listen button.
Screen 5 (Your Map): Card per institution with route badge (Nominee / Simplified / Needs legal help / Checklist). Listen button.
Screen 6 (Enter Once): Claimant's name, address, payout bank (last 4 + IFSC), death certificate number.
Screen 7 (Claim Detail): Route explained in 3 sentences. Document checklist with tick boxes. Source link for each rule. Listen button.

Use Amplify Auth (Cognito) ONLY for sign-in, nothing else from Amplify.
```

### Step 7 — Claim Packs

```
Read gemini.md Section 11, Build Step 7.

Implement POST /cases/{caseId}/assets/{assetId}/pack using pdf-lib:
- Page 1: Cover letter to the institution (claimant name, deceased name, institution, last-4 identifier, list of enclosures)
- Page 2: Claim form fields from the rule's form definition
- Page 3: Document checklist with tick boxes and the rule's source URL + clause

English only in PDFs (no Devanagari font shaping needed).
Upload generated PDF to S3 and return a 10-minute presigned GET URL.
```

### Step 8 — Clocks and Escalation

```
Read gemini.md Section 11, Build Step 8.

When an asset is marked "submitted" (via PATCH /assets/{assetId}):
1. Create an EventBridge Scheduler one-time schedule at submittedAt + 16 days
2. It invokes timer-escalate.ts (src/handlers/timer-escalate.ts)
3. If asset status is NOT "settled": set status → "overdue", generate bank complaint draft

Bank complaint draft must include:
- Account holder's name and date of death
- Last 4 digits of account (NEVER full number)
- Date claim was submitted
- Days elapsed
- Citation: "As per RBI's Directions on Deceased Account Claims, 2025..."
- Compensation: Bank Rate + 4% per annum for delay

Second schedule for Ombudsman complaint if bank doesn't reply within RBI timeline.

Implement /demo/time-travel (enabled ONLY when DEMO_MODE=true env var):
- Shifts dates and runs escalation checks immediately
- For the live demo only

Unit-test every date calculation.
```

### Step 9 — Screens 8–9, Voice, Deploy

```
Read gemini.md Section 11, Build Step 9.

Build remaining screens:
- Screen 8 (Tracker): Every submitted claim with countdown ("Day 9 of 15"), status, next step. Calm countdown — NO red urgency unless overdue.
- Screen 9 (Escalation): Drafted complaint letter, RBI rule citation, where to send it. Download/Copy buttons.
- Legal Help screen: Explain why this claim needs a lawyer. Link to District Legal Services Authority.
- Find What's Missing screen: Links to official unclaimed-money portals (RBI UDGAM, IEPF, insurer pages).

Implement POST /speech:
- Text (≤1500 chars) + language → MP3 via Amazon Polly
- Hindi voice and Indian English voice (pick from available voices in ap-southeast-2)
- Return a presigned URL
- Add a Listen button on screens 4, 5, and 7

Deploy everything. Give me:
1. The live CloudFront URL
2. The API Gateway URL
3. Confirmation that the full journey works on a phone with fixtures
```

### Step 10 — Hardening

```
Read gemini.md Section 11, Build Step 10, and Section 13 for acceptance tests.

Run through ALL acceptance tests and fix every failure:
□ New user can sign up, create case, reach map in under 15 minutes on phone
□ All 9 fixtures classified correctly; #8 flagged for retake; #9 returns unknown
□ No API response, DB item, or log line contains more than 4 consecutive digits from a document
□ Passbook 2 routed to survivor path; passbook 1 to nominee
□ Setting "will exists" routes to Legal help with no claim pack
□ Every claim screen shows the rule's source link
□ Claim pack PDF opens on phone and lists right documents
□ Time-travel +16 days creates bank complaint draft citing RBI Directions
□ Listen plays Hindi audio on screens 4, 5, and 7
□ Uploaded images are gone from S3 after 24 hours
□ User B can't read user A's case (returns 403)
□ DELETE /cases removes all items and files

Add loading and error states to every screen.
Make sure no log line contains more than 4 consecutive digits.
Write README.md with the architecture image, setup instructions, and AWS services used + why.
Final deploy and give me the live URL.
```

---

## Tips for Working with Gemini

1. **One step at a time.** Don't paste all 10 steps at once. Paste Step 1, wait for it to finish, test it, commit, then paste Step 2.

2. **If Gemini hallucinates a rule or source URL**, say:
   ```
   Stop. That source URL / clause / quote is not from the official RBI Directions.
   Re-read gemini.md Section 14 (Anti-Hallucination Rules). Remove the
   fabricated rule and leave a TODO with a comment asking me for the real source.
   ```

3. **If Gemini uses a banned AWS service** (EC2, NAT, OpenSearch, RDS), say:
   ```
   Stop. Re-read gemini.md Section 1 Rule 4: Serverless only. Replace [service]
   with the serverless alternative specified in gemini.md Section 2.
   ```

4. **If Gemini adds celebration animations**, say:
   ```
   Stop. Re-read gemini.md Section 12. This app is for grieving families.
   Remove all celebratory animations. Use only: fade-in, slide, scale, accordion.
   ```

5. **If Gemini stores full account numbers**, say:
   ```
   Stop. Re-read gemini.md Section 1 Rule 5 and Section 5. Only the last 4
   digits may be stored. Run the mask.ts regex on this value.
   ```

6. **After every step**, ask Gemini:
   ```
   Run the tests for this step. Show me any failures. Don't proceed until all pass.
   ```

7. **Before submitting**, ask Gemini:
   ```
   Run through every acceptance test in gemini.md Section 13. For each test,
   show me PASS or FAIL with evidence. Fix all failures before we deploy.
   ```

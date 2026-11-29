# Ek Baar — Agent Build Instructions

> **This file is the single source of truth for the AI agent building this project.**
> Read it in full before writing any code. Re-read the relevant section before each task.

---

## How to Use This File

This is an **agent instruction file**. It tells you — the AI coding agent — exactly how to build Ek Baar from scratch, step by step, with zero hallucinations.

**Before every task:**

1. Read `SPEC.md` (the product specification, in this repo root).
2. Read the relevant section of this file for the current build step.
3. Build **only** what the current task asks. Do not jump ahead.
4. If anything in `SPEC.md` or this file is ambiguous, **ask** — do not guess.

**After every task:**

1. Run the relevant tests.
2. Make a small, focused commit.
3. Ensure `main` is deployable.

---

## Table of Contents

1. [Identity and Rules](#1-identity-and-rules)
2. [Architecture Reference](#2-architecture-reference)
3. [Repository Layout](#3-repository-layout)
4. [Data Model](#4-data-model)
5. [Document Reading Pipeline](#5-document-reading-pipeline)
6. [Rules Engine](#6-rules-engine)
7. [Escalation Logic](#7-escalation-logic)
8. [Screens](#8-screens)
9. [API Endpoints](#9-api-endpoints)
10. [Privacy and Security](#10-privacy-and-security)
11. [Build Steps](#11-build-steps)
12. [UI Design System](#12-ui-design-system)
13. [Acceptance Tests](#13-acceptance-tests)
14. [Anti-Hallucination Rules](#14-anti-hallucination-rules)

---

## 1. Identity and Rules

You are building **Ek Baar** ("once") — India's Tell Us Once.

**Team:** Intellecta
**Competition:** Campus to Cloud Hackathon, Techfest 2026-27, IIT Bombay (AWS mandatory)

### What It Does

A free, serverless web app that helps families after a death. The family photographs the deceased's financial papers. The app reads them with AI, identifies every bank account, policy, and fund, determines the correct claim route using official RBI/EPFO/insurer rules, fills claim forms from details entered once, tracks the bank's legal 15-day deadline, and drafts complaints if late.

### Non-Negotiable Rules

| # | Rule |
|---|------|
| 1 | Read `SPEC.md` before every task. |
| 2 | Build **only** what the current task asks. |
| 3 | **Stack:** TypeScript everywhere. React + Vite + Tailwind frontend. Node 20 Lambdas. AWS CDK v2. Region `ap-southeast-2`. |
| 4 | **Serverless only.** No EC2, no NAT Gateway, no OpenSearch, no RDS. |
| 5 | **Never store full identifiers.** No full account/policy/PAN/Aadhaar numbers anywhere — last 4 digits only. Enforce via `lib/mask.ts`. |
| 6 | **Uploaded images:** S3 with 24-hour lifecycle delete and KMS encryption. |
| 7 | Every rule in `src/rules/*.json` must have `source_url`, `clause`, and `quote`. No source = no rule. |
| 8 | The app **never** says "guaranteed", never gives legal advice. Wills, disputes, property → legal-aid screen. |
| 9 | Bedrock calls return strict JSON validated with `zod`. On invalid JSON, retry once, then mark `needs_review`. |
| 10 | All user-facing text goes through i18n (`en.json`, `hi.json`). |
| 11 | Small commits after each working step. Keep `main` deployable. |
| 12 | Write unit tests for `rules.ts`, `mask.ts`, and every escalation date calculation. |
| 13 | If something in `SPEC.md` is ambiguous, **ask** — do not guess. |

---

## 2. Architecture Reference

```
┌─────────────────────────────────────────────────────────────────────┐
│                         Client (Browser)                            │
│          React + Vite + TypeScript + Tailwind CSS (PWA)             │
└──────────────────────────┬──────────────────────────────────────────┘
                           │ HTTPS
┌──────────────────────────▼──────────────────────────────────────────┐
│              S3 (static hosting) + CloudFront (CDN)                 │
└──────────────────────────┬──────────────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────────────┐
│                   API Gateway (HTTP API)                             │
│                   + Cognito Authorizer                               │
└──────────────────────────┬──────────────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────────────┐
│                     Lambda (Node.js 20, TS)                         │
│         api-*.ts  │  sfn-*.ts  │  timer-*.ts handlers               │
└───┬──────────┬──────────┬──────────┬──────────┬─────────────────────┘
    │          │          │          │          │
    ▼          ▼          ▼          ▼          ▼
 DynamoDB   S3+KMS    Bedrock    Step Fns   EventBridge
 (single    (docs,    (Nova      (workflow)  Scheduler
  table,    24h TTL)   Lite/Pro)             (timers)
  on-demand)
    │
    ▼
  Polly (Hindi + Indian English TTS)
  pdf-lib (claim pack generation in Lambda)
```

### Component Table

| Layer | Technology | Purpose |
|-------|-----------|---------|
| Frontend | React + Vite + TypeScript + Tailwind CSS | PWA, mobile-first UI |
| Hosting | S3 + CloudFront | Static site delivery |
| Auth | Amazon Cognito (user pool) | Email + password signup/login |
| API | API Gateway HTTP API + Lambda (Node.js 20, TS) | All backend logic |
| Workflow | AWS Step Functions (Standard) | Document processing orchestration |
| AI — Vision | Amazon Bedrock → Amazon Nova Lite | Read document images |
| AI — Text | Amazon Bedrock → Amazon Nova Lite / Pro | Explain routes, generate letters |
| Rules | Curated JSON files in `src/rules/` | Official claim rules with citations |
| Voice | Amazon Polly | Hindi + Indian English TTS |
| Database | DynamoDB (single table, on-demand) | All application data |
| File Storage | S3 + KMS, 24-hour lifecycle | Uploaded document images |
| Timers | EventBridge Scheduler | Deadline tracking, escalation triggers |
| PDFs | pdf-lib (in Lambda) | Claim pack and complaint generation |
| IaC | AWS CDK v2 (TypeScript) | All infrastructure as code |
| Region | `ap-southeast-2` (Sydney) | Data hosted in Australia |

---

## 3. Repository Layout

```
ek-baar/
├── SPEC.md                          ← Product specification
├── gemini.md                        ← This file (agent instructions)
├── package.json                     ← Root workspace config
├── tsconfig.base.json               ← Shared TS config
│
├── infra/                           ← CDK app
│   ├── bin/app.ts                   ← CDK entry point
│   ├── lib/ek-baar-stack.ts         ← Single stack: EkBaarStack
│   ├── cdk.json
│   └── tsconfig.json
│
├── backend/
│   ├── src/
│   │   ├── handlers/                ← One file per Lambda
│   │   │   ├── api-cases.ts         ← CRUD for cases
│   │   │   ├── api-documents.ts     ← Upload + presigned URL
│   │   │   ├── api-assets.ts        ← Asset listing + status
│   │   │   ├── api-claim-pack.ts    ← PDF generation
│   │   │   ├── api-explain.ts       ← Bedrock explanation
│   │   │   ├── api-listen.ts        ← Polly TTS
│   │   │   ├── sfn-extract.ts       ← Step Function: read document
│   │   │   ├── sfn-route.ts         ← Step Function: apply rules
│   │   │   ├── sfn-merge.ts         ← Step Function: merge assets
│   │   │   └── timer-escalate.ts    ← EventBridge: check deadlines
│   │   │
│   │   ├── lib/                     ← Shared modules
│   │   │   ├── bedrock.ts           ← Bedrock client + retry + zod
│   │   │   ├── rules.ts            ← Rule engine (decision tree)
│   │   │   ├── pdf.ts              ← pdf-lib claim pack builder
│   │   │   ├── mask.ts             ← Strip digits to last 4
│   │   │   ├── db.ts               ← DynamoDB helpers
│   │   │   └── polly.ts            ← Polly TTS helper
│   │   │
│   │   ├── rules/                   ← Curated rule files
│   │   │   ├── bank.json
│   │   │   ├── epf.json
│   │   │   ├── insurance.json
│   │   │   └── household.json
│   │   │
│   │   ├── prompts/                 ← Bedrock prompt templates
│   │   │   ├── extract.md           ← Document extraction prompt
│   │   │   └── explain.md           ← Route explanation prompt
│   │   │
│   │   └── templates/               ← PDF and letter templates
│   │       ├── claim-pack.ts
│   │       └── complaint-letter.ts
│   │
│   ├── test/                        ← Backend unit + integration tests
│   │   ├── mask.test.ts
│   │   ├── rules.test.ts
│   │   ├── escalation.test.ts
│   │   └── extract.test.ts
│   │
│   ├── package.json
│   └── tsconfig.json
│
├── frontend/
│   ├── src/
│   │   ├── pages/                   ← One file per screen (9 screens)
│   │   ├── components/              ← Shared UI components
│   │   ├── hooks/                   ← Custom React hooks
│   │   ├── i18n/
│   │   │   ├── en.json
│   │   │   └── hi.json
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   └── api.ts                   ← API client
│   │
│   ├── public/
│   ├── index.html
│   ├── vite.config.ts
│   ├── tailwind.config.ts
│   ├── package.json
│   └── tsconfig.json
│
├── fixtures/                        ← Test documents and expected JSON
│   ├── 01-passbook-nominee.jpg
│   ├── 02-passbook-survivor.jpg
│   ├── 03-fd-receipt.jpg
│   ├── 04-lic-bond.jpg
│   ├── 05-epf-slip.jpg
│   ├── 06-death-certificate.jpg
│   ├── 07-ration-card.jpg
│   ├── 08-blurry-passbook.jpg       ← Should flag for retake
│   ├── 09-electricity-bill.jpg      ← Should return unknown
│   └── expected/                    ← Expected extraction JSON per fixture
│
└── scripts/
    ├── seed-demo.ts                 ← Populate demo data
    └── time-travel.ts               ← Shift dates for escalation testing
```

---

## 4. Data Model

### DynamoDB Table

- **Table name:** `EkBaar`
- **Billing mode:** On-demand (PAY_PER_REQUEST)
- **Primary key:** `PK` (String), `SK` (String)
- **TTL attribute:** `expiresAt` (Number, epoch seconds)
- **GSI1:** `GSI1PK` (String) → `GSI1SK` (String), projection ALL

### Item Types

#### Case

```
PK: CASE#<caseId>
SK: META
```

| Attribute | Type | Description |
|-----------|------|-------------|
| `ownerSub` | String | Cognito user sub |
| `language` | String | `en` or `hi` |
| `deceased.name` | String | Full name |
| `deceased.dateOfDeath` | String | `YYYY-MM-DD` |
| `deceased.deathCertNo` | String | Registration number |
| `claimant.name` | String | Full name |
| `claimant.relation` | String | Relationship to deceased |
| `claimant.address` | String | Postal address |
| `claimant.payoutBankLast4` | String | Last 4 of payout account |
| `claimant.payoutIfsc` | String | IFSC code |
| `consentAt` | String | ISO 8601 timestamp |
| `status` | String | `active`, `completed`, `deleted` |
| `createdAt` | String | ISO 8601 timestamp |
| `expiresAt` | Number | Epoch seconds (auto-TTL) |
| `GSI1PK` | String | `USER#<sub>` |
| `GSI1SK` | String | `CASE#<caseId>` |

#### Document

```
PK: CASE#<caseId>
SK: DOC#<docId>
```

| Attribute | Type | Description |
|-----------|------|-------------|
| `s3Key` | String | S3 object key |
| `docType` | String | See extraction schema |
| `extracted` | Map | Masked extraction JSON |
| `confidence` | Number | 0.0–1.0 |
| `status` | String | `uploaded`, `read`, `needs_review`, `confirmed` |

#### Asset

```
PK: CASE#<caseId>
SK: ASSET#<assetId>
```

| Attribute | Type | Description |
|-----------|------|-------------|
| `kind` | String | See `kind` enum below |
| `institution` | String | Bank/insurer/authority name |
| `branch` | String | Branch name |
| `idLast4` | String | Last 4 digits of identifier |
| `nomineeStatus` | String | `registered`, `not_registered`, `unknown` |
| `estimatedValue` | Number | Estimated value in INR |
| `route` | String | See `route` enum below |
| `ruleIds` | List<String> | Rule IDs that determined route |
| `status` | String | See asset status enum below |
| `submittedAt` | String | ISO 8601, when claim submitted |
| `dueAt` | String | ISO 8601, deadline (submittedAt + 15 days) |
| `escalationStage` | String | Current escalation stage |

#### Event

```
PK: CASE#<caseId>
SK: EVT#<isoTimestamp>
```

| Attribute | Type | Description |
|-----------|------|-------------|
| `type` | String | Event type (e.g., `doc_uploaded`, `route_determined`, `complaint_sent`) |
| `assetId` | String | Related asset ID |
| `details` | Map | Event-specific data |

#### GSI1 Access Pattern

```
GSI1PK: USER#<sub>
GSI1SK: CASE#<caseId>
```

Used to list all cases for a given user.

### Enums

**`kind`** (asset type):

```
bank_deposit | fixed_deposit | locker | epf | life_insurance |
pension | mutual_fund | shares | lpg | electricity |
ration_card | vehicle | other
```

**`route`** (claim route):

```
nominee | simplified_no_nominee | legal_heir_documents |
needs_legal_help | checklist_only
```

**Asset `status`**:

```
found | details_needed | pack_ready | submitted | settled |
overdue | escalated_bank | escalated_ombudsman | closed
```

---

## 5. Document Reading Pipeline

### Overview

1. User uploads a photo → S3 (KMS-encrypted, 24h lifecycle).
2. Step Function triggers `sfn-extract.ts`.
3. Lambda sends image bytes to Amazon Nova Lite via Bedrock Converse API.
4. Response validated against zod schema.
5. `lib/mask.ts` strips any run of 6+ consecutive digits to last 4.
6. Document saved with status `read` (or `needs_review` if confidence < 0.6).
7. `sfn-merge.ts` groups documents by institution + identifierLast4 → creates/updates assets.

### Bedrock Call Details

- **Model:** Amazon Nova Lite (`amazon.nova-lite-v1:0`)
- **API:** Bedrock Converse API (NOT InvokeModel)
- **Input:** Image bytes from S3, plus the extraction prompt
- **Output:** Strict JSON, validated with zod

### Extraction Schema

The model must return exactly this JSON structure:

```json
{
  "docType": "bank_passbook | bank_statement | fd_receipt | rd_receipt | locker_agreement | lic_bond | lic_premium_receipt | epf_slip | ppo | pension_slip | mutual_fund_statement | share_certificate | demat_statement | death_certificate | lpg_connection | electricity_bill | ration_card | vehicle_rc | pan_card | aadhaar_card | other | unknown",
  "confidence": 0.0,
  "language": "en | hi | mixed | other",
  "institution": {
    "name": "",
    "branch": "",
    "ifsc": ""
  },
  "holderNames": [""],
  "identifierLast4": "",
  "identifierKind": "account | policy | uan | ppo | folio | consumer | card | rc | certificate",
  "nominee": {
    "printed": "yes | no | unclear",
    "name": ""
  },
  "jointHolders": "yes | no | unclear",
  "amounts": [
    {
      "label": "",
      "value": 0,
      "currency": "INR"
    }
  ],
  "dates": [
    {
      "label": "",
      "value": "YYYY-MM-DD"
    }
  ],
  "deathCertificate": {
    "name": "",
    "dateOfDeath": "",
    "registrationNo": ""
  },
  "notes": "anything uncertain, in one line"
}
```

### Extraction Prompt Rules

Include these rules in `src/prompts/extract.md`:

1. Return **only** the JSON above. Use empty strings when a field is not visible; never guess.
2. Output **only the last 4 digits** of any account, policy, UAN, PAN, or Aadhaar number.
3. Set `confidence` below `0.6` if the photo is blurry, cut off, or not a financial document.
4. If the document is not a listed type, return `docType: "unknown"`.

### Post-Extraction Processing

1. **Masking** (`lib/mask.ts`): Scan the entire extracted JSON as a string. Any run of 6 or more consecutive digits → replace all but the last 4 with `X`. Example: `123456789012` → `XXXXXXXX9012`.
2. **Confidence gate**: If `confidence < 0.6`, set document status to `needs_review`. The user sees a prompt to retake the photo.
3. **Asset merging** (`sfn-merge.ts`): Group documents sharing the same `institution.name` + `identifierLast4`. Create one Asset per group, or update if it already exists.

### Zod Validation and Retry

```typescript
// Pseudocode for bedrock.ts
const result = await callBedrock(prompt, imageBytes);
const parsed = extractionSchema.safeParse(result);

if (!parsed.success) {
  // Retry once
  const retry = await callBedrock(prompt, imageBytes);
  const retryParsed = extractionSchema.safeParse(retry);
  if (!retryParsed.success) {
    return { status: "needs_review", raw: retry };
  }
  return retryParsed.data;
}
return parsed.data;
```

---

## 6. Rules Engine

### Decision Order for Bank Deposits

Source: [RBI Directions on Deceased Account Claims, 2025](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12901)

The rules engine evaluates in this exact order. First match wins.

```
1. Joint account with survivorship mandate
   ("either or survivor", "anyone or survivor", "former or survivor", "latter or survivor")
   → route: nominee (survivor path)
   Survivor gets immediate access. No claim form needed beyond death certificate + ID proof.

2. Nominee registered
   → route: nominee
   Bank pays nominee. Standard claim form + death certificate + ID proof.

3. No nominee, claim ≤ threshold, no will, no dispute
   → route: simplified_no_nominee
   Threshold: ₹15,00,000 (most scheduled commercial banks), ₹5,00,000 (cooperative banks).
   Simplified procedure per RBI Directions 2025.

4. Will exists, dispute, or claim above threshold
   → route: needs_legal_help
   Requires succession certificate or probate. App shows legal-aid referral.

5. Nominee status unknown
   → route: details_needed
   App asks the family: "Is there a nominee registered on this account?"
```

### Rule File Format

Every rule in `src/rules/*.json` must follow this structure:

```json
{
  "id": "bank.nominee.standard",
  "kind": "bank_deposit",
  "route": "nominee",
  "when": {
    "nominee": "registered",
    "jointAccount": false
  },
  "documents": [
    "Death certificate (original + photocopy)",
    "Nominee's ID proof (Aadhaar/PAN/Passport)",
    "Nominee's photograph",
    "Bank's claim form (or RBI standard claim form)",
    "Cancelled cheque / passbook copy of nominee's account"
  ],
  "form": "rbi-standard-claim-form-nominee",
  "source_url": "https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12901",
  "clause": "Para 4.1",
  "quote": "In the case of a deceased depositor where nomination is in force, the bank shall settle the claim of the nominee."
}
```

**Mandatory fields for every rule:**

| Field | Required | Description |
|-------|----------|-------------|
| `id` | Yes | Unique rule identifier |
| `kind` | Yes | Asset kind this rule applies to |
| `route` | Yes | Route this rule assigns |
| `when` | Yes | Conditions object |
| `documents` | Yes | List of documents required |
| `source_url` | Yes | Official URL |
| `clause` | Yes | Paragraph or section number |
| `quote` | Yes | Exact sentence from the source |

**No `source_url` = do not add the rule.** Leave a `TODO` comment and ask.

### Simplified No-Nominee Rule Example

```json
{
  "id": "bank.simplified.documents",
  "kind": "bank_deposit",
  "route": "simplified_no_nominee",
  "when": {
    "nominee": "not_registered",
    "maxAmountInr": 1500000,
    "will": false,
    "dispute": false
  },
  "documents": [
    "Death certificate (original + photocopy)",
    "Claimant's ID proof (Aadhaar/PAN/Passport)",
    "Claimant's photograph",
    "Indemnity bond (bank's format or RBI standard)",
    "Affidavit by claimant (on stamp paper)",
    "Letter of disclaimer from other legal heirs (if applicable)"
  ],
  "form": "rbi-standard-claim-form-simplified",
  "source_url": "https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12901",
  "clause": "Para 5.2",
  "quote": "For claims up to the threshold amount, where there is no nomination and no dispute among the legal heirs, the bank shall follow the simplified procedure."
}
```

### Other Asset Types

| Type | Rule Source | Route |
|------|-----------|-------|
| EPF | Composite Claim Form (Form 10-C/10-D/20) via employer | Nominee submits with death certificate. Checklist with EPFO URLs. |
| Life Insurance | Insurer's claim form | Checklist with claim-page URLs for each insurer. |
| Pension (PPO) | Pension authority rules | Checklist per pension authority. |
| Shares/Demat | Depository (NSDL/CDSL) transmission form | Checklist with depository URLs. |
| Mutual Funds | AMC-specific forms | Checklist with AMC claim-page URLs. |
| Household (LPG, electricity, ration, vehicle) | Respective authority | `checklist_only` — list of steps and office to visit. |

---

## 7. Escalation Logic

### Timeline

```
Day 0:  Claim submitted to bank (status → submitted)
        EventBridge Scheduler: one-time schedule at Day 0 + 16 days

Day 16: timer-escalate.ts fires
        If status is NOT settled:
          → status → overdue
          → Generate bank complaint draft
          → Cite: RBI Directions 2025, compensation = Bank Rate + 4%
          → Create EVT# record

Day 30+ (if bank doesn't reply within RBI timeline):
          → status → escalated_bank
          → Generate RBI Ombudsman complaint draft
          → Target: https://cms.rbi.org.in
          → Create EVT# record
```

### Bank Complaint Draft Content

The generated complaint must include:

1. Account holder's name and date of death
2. Last 4 digits of account number (never full number)
3. Date claim was submitted
4. Number of days elapsed since submission
5. Citation: "As per RBI's Directions on Deceased Account Claims, 2025, the bank is required to settle the claim within 15 days of receipt of all required documents."
6. Compensation demand: "The claimant is entitled to compensation at the Bank Rate plus 4% per annum for the delay period, as specified in [clause reference]."
7. Request for immediate settlement

### RBI Ombudsman Complaint Draft

If the bank complaint yields no response within the RBI-specified timeline:

1. All details from the bank complaint
2. Copy of original complaint to bank (date sent)
3. Statement that the bank has not responded
4. Filed via: https://cms.rbi.org.in

### EventBridge Scheduler Implementation

- Use **one-time schedules** (not rate-based).
- Schedule is created when an asset's status changes to `submitted`.
- Target: `timer-escalate.ts` Lambda.
- Payload: `{ caseId, assetId }`.
- Schedule name: `ek-baar-escalation-<caseId>-<assetId>`.

### Demo: Time Travel

`scripts/time-travel.ts` shifts `submittedAt` and `dueAt` backwards by N days for testing.

```bash
npx ts-node scripts/time-travel.ts --caseId <id> --assetId <id> --shiftDays 16
```

This allows testing escalation logic without waiting 16 real days.

---

## 8. Screens

### Design Principles (All Screens)

- **Mobile-first.** Works in any phone browser.
- **Calm, respectful tone.** This app is used during grief. No celebration animations.
- **Large tap targets** (minimum 44px). Big buttons. Short sentences.
- **i18n:** Every string from `en.json` / `hi.json`. Language toggle on every screen.
- **Listen button** (🔊) on screens 4, 5, and 7 — calls Amazon Polly for TTS.

---

### Screen 1: Welcome

| Property | Value |
|----------|-------|
| **Route** | `/` |
| **Purpose** | First impression. Explain what the app does in one sentence. |
| **Shows** | App name, one-line description, language toggle (EN / हिंदी) |
| **Main action** | "Start" button → screen 2 |
| **Notes** | No login required to see this screen. Clean, minimal. |

---

### Screen 2: Sign Up / Log In

| Property | Value |
|----------|-------|
| **Route** | `/auth` |
| **Purpose** | Cognito email + password authentication |
| **Shows** | Email field, password field, sign-up / log-in toggle |
| **Main action** | Authenticate → screen 3 |
| **Notes** | Email verification via Cognito. Simple form, no social logins. |

---

### Screen 3: New Case

| Property | Value |
|----------|-------|
| **Route** | `/case/new` |
| **Purpose** | Collect deceased and claimant basic details |
| **Shows** | Form fields: deceased name, date of death, death certificate number, claimant name, relation, language preference |
| **Main action** | "Next" → creates case in DynamoDB → screen 4 |
| **Notes** | Consent checkbox: "I confirm I am a legal heir or authorized representative." Timestamp stored as `consentAt`. |

---

### Screen 4: Upload Documents

| Property | Value |
|----------|-------|
| **Route** | `/case/:id/upload` |
| **Purpose** | Photograph or upload financial documents |
| **Shows** | Camera button, file picker, thumbnail grid of uploaded docs, processing status per doc |
| **Main action** | Upload triggers Step Function (extract → merge → route) |
| **Listen button** | Yes — reads: "Take a photo of each financial document — passbook, FD receipt, insurance bond, EPF slip. We will read them for you." |
| **Notes** | Show real-time status per document: uploading → reading → done / needs retake. Documents below 0.6 confidence show "Photo unclear — please retake." |

---

### Screen 5: Asset Map

| Property | Value |
|----------|-------|
| **Route** | `/case/:id/map` |
| **Purpose** | Show all discovered assets in a visual card layout |
| **Shows** | One card per asset: institution name, type icon, last 4 digits, nominee status, route determined, claim status |
| **Main action** | Tap a card → screen 6 (asset detail) |
| **Listen button** | Yes — reads a summary: "We found [N] accounts. [Name] at [Bank] is ready for claiming." |
| **Notes** | Cards animate in with gentle scale-in. Color-coded status badges. If any asset has `details_needed`, show a prompt to answer questions. |

---

### Screen 6: Asset Detail and Questions

| Property | Value |
|----------|-------|
| **Route** | `/case/:id/asset/:assetId` |
| **Purpose** | Show full details of one asset, ask clarifying questions, explain the route |
| **Shows** | All extracted details (masked). Route explanation with source citation. If `details_needed`: yes/no questions ("Is there a nominee?", "Is there a will?", "Is there a dispute among legal heirs?"). Document checklist for the determined route. |
| **Main action** | "Get Claim Pack" → screen 7 |
| **Notes** | Every route explanation shows the official source link (clickable). If route is `needs_legal_help`, show legal-aid referral instead of claim pack. |

---

### Screen 7: Claim Pack

| Property | Value |
|----------|-------|
| **Route** | `/case/:id/asset/:assetId/pack` |
| **Purpose** | Download the pre-filled claim pack PDF |
| **Shows** | PDF preview (or download link). Claim pack includes: cover page with checklist, pre-filled claim form, supporting document list, bank branch address. |
| **Main action** | "Download PDF" + "I have submitted this to the bank" button |
| **Listen button** | Yes — reads: "Your claim pack is ready. Print it, sign where marked, and submit to [bank name], [branch]. After you submit, tap the button so we can track the deadline." |
| **Notes** | When user taps "I have submitted", set `submittedAt = now`, `dueAt = now + 15 days`, create EventBridge schedule. |

---

### Screen 8: Tracker

| Property | Value |
|----------|-------|
| **Route** | `/case/:id/tracker` |
| **Purpose** | Track all submitted claims and their deadlines |
| **Shows** | List of submitted assets with: days remaining (countdown), status badge, "Bank must respond by [date]" per RBI Directions. If overdue: "This claim is overdue. The bank has not responded within 15 days." + "Download Complaint" button. |
| **Main action** | "Download Complaint" (when overdue) → generates bank complaint PDF |
| **Notes** | Calm countdown pulse animation (no urgency styling — just informational). Show timeline of events for each asset. |

---

### Screen 9: Legal Help

| Property | Value |
|----------|-------|
| **Route** | `/case/:id/legal-help` |
| **Purpose** | Referral screen for cases needing legal assistance |
| **Shows** | Explanation of why legal help is needed. Links to: District Legal Services Authority (DLSA), National Legal Services Authority (NALSA) — nalsa.gov.in, State-specific legal aid boards. General guidance (not legal advice). |
| **Main action** | External links to legal aid resources |
| **Notes** | Explicitly state: "This app does not provide legal advice. Please consult a legal professional or your nearest Legal Services Authority." |

---

## 9. API Endpoints

All endpoints require Cognito JWT authorization unless noted.

| # | Method | Path | Description | Auth |
|---|--------|------|-------------|------|
| 1 | `POST` | `/cases` | Create a new case | Yes |
| 2 | `GET` | `/cases` | List user's cases (via GSI1) | Yes |
| 3 | `GET` | `/cases/:id` | Get case details | Yes (owner only) |
| 4 | `DELETE` | `/cases/:id` | Delete case + all items + S3 files | Yes (owner only) |
| 5 | `POST` | `/cases/:id/documents` | Get presigned upload URL | Yes (owner only) |
| 6 | `GET` | `/cases/:id/documents` | List documents for case | Yes (owner only) |
| 7 | `PATCH` | `/cases/:id/documents/:docId` | Confirm or reject extraction | Yes (owner only) |
| 8 | `GET` | `/cases/:id/assets` | List assets for case | Yes (owner only) |
| 9 | `GET` | `/cases/:id/assets/:assetId` | Get asset detail + rules | Yes (owner only) |
| 10 | `PATCH` | `/cases/:id/assets/:assetId` | Update asset (answer questions, mark submitted) | Yes (owner only) |
| 11 | `GET` | `/cases/:id/assets/:assetId/pack` | Generate and return claim pack PDF | Yes (owner only) |
| 12 | `POST` | `/cases/:id/assets/:assetId/explain` | Get Bedrock explanation of route | Yes (owner only) |
| 13 | `POST` | `/cases/:id/listen` | Generate Polly TTS audio | Yes (owner only) |
| 14 | `GET` | `/health` | Health check | No |

### Authorization Model

- Every case has an `ownerSub` matching the Cognito user's `sub`.
- All case-scoped endpoints verify `ownerSub === requestContext.authorizer.jwt.claims.sub`.
- Mismatch → HTTP 403.
- `GET /cases` queries GSI1 with `USER#<sub>` — users can only see their own cases.

---

## 10. Privacy and Security

| # | Risk | Guardrail |
|---|------|-----------|
| 1 | Full account numbers stored | `lib/mask.ts` strips to last 4 everywhere: DB, logs, API responses. Unit tested. |
| 2 | Document images retained | S3 lifecycle: 24-hour expiry. KMS server-side encryption. |
| 3 | PAN/Aadhaar in extraction | Extraction prompt says "last 4 only". `mask.ts` double-checks. |
| 4 | Cross-user data access | Cognito JWT → `ownerSub` check on every endpoint. GSI1 scoped to user. |
| 5 | Bedrock prompt injection | Prompt is static template. User data inserted as clearly delimited values, not instructions. |
| 6 | Logs contain PII | Log only IDs and statuses. Never log extracted data or personal details. |
| 7 | Legal advice liability | App says "based on [official source]", never "guaranteed". Legal-aid screen for complex cases. |
| 8 | Stale data after case resolved | Cases have TTL (`expiresAt`). User can delete at any time. |
| 9 | S3 public access | Bucket policy: block all public access. Presigned URLs for upload only, 5-min expiry. |
| 10 | API abuse | API Gateway throttling. Cognito rate limits on sign-up. |
| 11 | Bedrock returns unexpected output | Zod validation. Retry once. If still invalid → `needs_review`. Never interpret invalid JSON. |
| 12 | Complaint contains PII | Complaint drafts use only last 4 digits + public information (bank name, branch, dates). |

---

## 11. Build Steps

Execute these steps in order. Each step should result in a working, deployable state.

---

### Step 1: Project Scaffolding

**Who:** Developer A
**Timing:** First
**Dependencies:** None

**Prompt:**

> Initialize the ek-baar monorepo. Create the directory structure from section 3 of gemini.md. Set up:
>
> - Root `package.json` with workspaces for `infra/`, `backend/`, `frontend/`.
> - `tsconfig.base.json` with strict mode, ES2022 target, Node16 module resolution.
> - `backend/package.json` with dependencies: `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `@aws-sdk/client-bedrock-runtime`, `@aws-sdk/client-polly`, `@aws-sdk/client-scheduler`, `zod`, `ulid`, `pdf-lib`. Dev deps: `vitest`, `typescript`, `esbuild`.
> - `frontend/package.json` with dependencies: `react`, `react-dom`, `react-router-dom`, `i18next`, `react-i18next`. Dev deps: `vite`, `@vitejs/plugin-react`, `tailwindcss`, `postcss`, `autoprefixer`, `typescript`.
> - `infra/package.json` with `aws-cdk-lib`, `constructs`.
> - Stub `en.json` and `hi.json` with app name and welcome text.
> - Empty handler files matching the repo layout.
> - Commit: "chore: scaffold monorepo"

---

### Step 2: CDK Infrastructure

**Who:** Developer A
**Timing:** After step 1
**Dependencies:** Step 1

**Prompt:**

> Build `infra/lib/ek-baar-stack.ts` using AWS CDK v2. Create ALL resources:
>
> - Cognito User Pool (email + password, self-signup enabled)
> - DynamoDB table `EkBaar` (PK, SK, TTL on expiresAt, GSI1 as defined in section 4)
> - S3 bucket for documents (KMS encryption, 24h lifecycle rule, block all public access)
> - S3 bucket for frontend (static website hosting)
> - CloudFront distribution pointing to frontend bucket
> - API Gateway HTTP API with Cognito JWT authorizer
> - Lambda functions for all handlers (Node.js 20 runtime, arm64, 256MB, 30s timeout)
> - Step Function (Standard) for document processing pipeline (extract → merge → route)
> - EventBridge Scheduler group `ek-baar-escalations`
> - IAM roles with least-privilege policies
> - All in `ap-southeast-2`
>
> Export: API URL, CloudFront URL, Cognito User Pool ID, Cognito Client ID.
> Commit: "feat: CDK stack with all AWS resources"

---

### Step 3: Core Backend Libraries

**Who:** Developer B
**Timing:** After step 1 (parallel with step 2)
**Dependencies:** Step 1

**Prompt:**

> Implement the core backend libraries in `backend/src/lib/`:
>
> - `mask.ts`: Function that takes any string and replaces any run of 6+ consecutive digits with Xs, keeping only the last 4. Export `maskDigits(input: string): string`. Must also handle nested objects/arrays (deep mask). Write thorough unit tests in `test/mask.test.ts`.
> - `db.ts`: DynamoDB DocumentClient helpers — `putItem`, `getItem`, `queryByPK`, `queryGSI1`, `deleteItem`, `updateItem`. Single table name from env var `TABLE_NAME`.
> - `bedrock.ts`: Bedrock Converse API wrapper. Takes prompt string + optional image bytes. Returns parsed JSON. Includes zod validation and retry-once logic as described in section 5. Model ID from env var `BEDROCK_MODEL_ID`.
> - `rules.ts`: Load rules from `src/rules/`. Function `determineRoute(asset)` implements the decision tree from section 6. Returns `{ route, ruleIds[], documents[] }`. Write unit tests in `test/rules.test.ts` covering all 5 bank decision paths.
> - `polly.ts`: Wrapper for Amazon Polly `SynthesizeSpeech`. Takes text + language (`en-IN` / `hi-IN`). Returns audio stream.
> - `pdf.ts`: Uses `pdf-lib` to generate claim pack PDFs. Takes case + asset + rules data. Returns PDF bytes.
>
> Commit: "feat: core backend libraries with tests"

---

### Step 4: Rule Files

**Who:** Developer B
**Timing:** After step 3
**Dependencies:** Step 3

**Prompt:**

> Create the rule files in `backend/src/rules/`:
>
> - `bank.json`: All bank deposit rules per RBI Directions 2025. Include survivor, nominee, simplified no-nominee, and needs-legal-help routes. Every rule must have `source_url`, `clause`, and `quote` from https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12901.
> - `epf.json`: EPF claim rules. Composite Claim Form. Source: EPFO circulars.
> - `insurance.json`: Life insurance claim checklist. Source: IRDAI guidelines.
> - `household.json`: LPG, electricity, ration card, vehicle transfer checklists. Source: respective authority websites.
>
> If you cannot find the exact clause or quote for a rule, add the rule with `"quote": "TODO: verify exact text"` and flag it. Do NOT invent quotes.
>
> Write tests in `test/rules.test.ts` that validate every rule file has required fields.
> Commit: "feat: curated rule files with citations"

---

### Step 5: Lambda Handlers — API

**Who:** Developer A
**Timing:** After steps 2 and 3
**Dependencies:** Steps 2, 3

**Prompt:**

> Implement all API Lambda handlers in `backend/src/handlers/`:
>
> - `api-cases.ts`: POST (create), GET (list via GSI1), GET by ID, DELETE (cascade: delete all DOC#, ASSET#, EVT# items + S3 objects).
> - `api-documents.ts`: POST (generate presigned upload URL, create DOC# item with status=uploaded, trigger Step Function), GET (list docs), PATCH (confirm/reject extraction).
> - `api-assets.ts`: GET (list), GET by ID (include matched rules), PATCH (answer questions → re-run route determination, or mark submitted → set dueAt, create EventBridge schedule).
> - `api-claim-pack.ts`: GET — generate PDF via `lib/pdf.ts`, return as base64 or presigned download URL.
> - `api-explain.ts`: POST — send route + rules to Bedrock, get plain-language explanation. Validate response with zod.
> - `api-listen.ts`: POST — send text to Polly, return audio as base64 or presigned URL.
>
> Every handler: extract `sub` from JWT claims, verify ownership, return 403 if mismatch.
> Commit: "feat: API Lambda handlers"

---

### Step 6: Step Function Handlers

**Who:** Developer B
**Timing:** After step 3
**Dependencies:** Step 3

**Prompt:**

> Implement Step Function Lambda handlers:
>
> - `sfn-extract.ts`: Receives `{ caseId, docId, s3Key }`. Fetches image from S3, calls Bedrock via `lib/bedrock.ts` with the extraction prompt from `src/prompts/extract.md`. Validates with zod. Masks with `lib/mask.ts`. Updates DOC# item with extracted data and status. Returns extraction result.
> - `sfn-merge.ts`: Receives `{ caseId, docId, extracted }`. Queries existing assets for the case. If an asset with matching institution + identifierLast4 exists, merge data. Otherwise, create new ASSET# item with status=found.
> - `sfn-route.ts`: Receives `{ caseId, assetId }`. Loads asset, calls `lib/rules.ts` → `determineRoute()`. Updates asset with route, ruleIds, status. Creates EVT# record.
>
> Write the extraction prompt in `src/prompts/extract.md` following the rules in section 5.
> Commit: "feat: Step Function handlers for document pipeline"

---

### Step 7: Escalation Timer

**Who:** Developer A
**Timing:** After step 5
**Dependencies:** Step 5

**Prompt:**

> Implement `timer-escalate.ts`:
>
> - Receives `{ caseId, assetId }` from EventBridge Scheduler.
> - Loads the asset. If status is `submitted` and current date > `dueAt`:
>   - Update status to `overdue`.
>   - Generate bank complaint draft using `lib/pdf.ts` or a text template.
>   - Complaint cites RBI Directions 2025, includes compensation calculation (Bank Rate + 4%).
>   - Store complaint as EVT# record with type `complaint_generated`.
> - If status is already `overdue` and sufficient additional time has passed:
>   - Update status to `escalated_bank`.
>   - Generate RBI Ombudsman complaint draft.
>   - Store as EVT# record.
>
> Implement `scripts/time-travel.ts` for testing.
> Write escalation date calculation tests in `test/escalation.test.ts`.
> Commit: "feat: escalation timer and complaint generation"

---

### Step 8: Frontend — Core Screens

**Who:** Developer C
**Timing:** After step 5 (needs API endpoints)
**Dependencies:** Steps 2, 5

**Prompt:**

> Build the React frontend with all 9 screens from section 8:
>
> - Set up React Router with routes matching section 8.
> - Implement `api.ts` — fetch wrapper that attaches Cognito JWT from localStorage.
> - Screen 1 (Welcome): App name, one-line description, language toggle, "Start" button.
> - Screen 2 (Auth): Cognito signup/login forms. Use `amazon-cognito-identity-js` or AWS Amplify Auth.
> - Screen 3 (New Case): Form for deceased + claimant details. POST to `/cases`.
> - Screen 4 (Upload): Camera/file input, upload to presigned URL, show processing status per doc. Listen button.
> - Screen 5 (Asset Map): Card grid of discovered assets. Status badges. Gentle scale-in animation. Listen button.
> - Screen 6 (Asset Detail): Show extracted data, route explanation with source link, clarifying questions. "Get Claim Pack" button.
> - Screen 7 (Claim Pack): PDF download. "I have submitted" button. Listen button.
> - Screen 8 (Tracker): Countdown timers, status badges, complaint download when overdue.
> - Screen 9 (Legal Help): Legal aid referrals with external links. Disclaimer text.
>
> Follow the design system from section 12. All text via i18n. Mobile-first.
> Commit: "feat: all 9 frontend screens"

---

### Step 9: i18n and Voice

**Who:** Developer C
**Timing:** After step 8
**Dependencies:** Step 8

**Prompt:**

> Complete internationalization and voice:
>
> - Fill `en.json` and `hi.json` with ALL user-facing strings. Every screen, every button, every status message, every error.
> - Hindi translations should be natural, not machine-translated. Use respectful language appropriate for bereavement context.
> - Implement Listen button component: calls POST `/cases/:id/listen` with the screen's summary text. Plays returned audio. Shows loading state while generating.
> - Language toggle persists to localStorage and is available on every screen.
>
> Commit: "feat: complete i18n (en + hi) and voice integration"

---

### Step 10: Integration Testing and Deploy

**Who:** Developer D
**Timing:** After all other steps
**Dependencies:** Steps 1–9

**Prompt:**

> Run all acceptance tests from section 13 of gemini.md:
>
> 1. Test the full user journey: sign up → create case → upload fixtures → verify map → get claim pack.
> 2. Run all 9 fixture documents through the extraction pipeline. Verify correct classification.
> 3. Verify masking: grep all DynamoDB items, API responses, and CloudWatch logs for runs of 5+ consecutive digits. Must find none.
> 4. Test routing: passbook 2 → survivor, passbook 1 → nominee, "will exists" → legal help.
> 5. Test escalation: use `time-travel.ts` to shift dates, verify complaint generation.
> 6. Test TTS on screens 4, 5, 7.
> 7. Test authorization: create two users, verify user B gets 403 on user A's case.
> 8. Test DELETE cascade.
> 9. Deploy with `cdk deploy`. Verify CloudFront serves the app.
> 10. Run a smoke test on the deployed URL.
>
> Fix any failures. Final commit: "test: all acceptance tests passing"
> Deploy: `cd infra && npx cdk deploy --require-approval never`

---

## 12. UI Design System

### Colour Palette

```css
:root {
  --color-primary:    #1e3a5f;  /* Deep indigo — trust, calm authority */
  --color-accent:     #c9933a;  /* Warm amber — gentle warmth */
  --color-bg:         #faf8f5;  /* Off-white — soft, non-clinical */
  --color-text:       #2d2d2d;  /* Charcoal — readable, not harsh */
  --color-success:    #5a8a6e;  /* Sage — quiet progress */
  --color-warning:    #d4953a;  /* Amber — attention without alarm */
  --color-error:      #c05c4c;  /* Terracotta — concern without panic */
  --color-muted:      #8a8a8a;  /* Grey — secondary text */
  --color-border:     #e2ddd5;  /* Warm grey — subtle boundaries */
  --color-card-bg:    #ffffff;  /* White — card backgrounds */
}
```

### Typography

- **Font family:** Inter (or system sans-serif fallback)
- **Base size:** 16px
- **Headings:** 600 weight, tight letter-spacing
- **Body:** 400 weight, 1.6 line-height
- **Small text:** 14px, `--color-muted`

### Spacing

- Base unit: 4px
- Component padding: 16px
- Section spacing: 32px
- Card padding: 20px

### Components

- **Buttons:** Rounded (8px), min-height 48px, min-width 48px (44px absolute minimum tap target). Primary: `--color-primary` bg, white text. Secondary: outlined.
- **Cards:** White background, 1px `--color-border`, 12px border-radius, subtle box-shadow.
- **Inputs:** 48px height, 1px border, 8px radius, clear labels above.
- **Status badges:** Pill-shaped, color-coded (success/warning/error).

### Animations — Strictly Appropriate

**Allowed:**

| Animation | Use | Duration |
|-----------|-----|----------|
| Fade-in | Card reveals, screen transitions | 200–300ms |
| Slide up | New content appearing | 250ms ease-out |
| Scale-in | Asset map cards appearing | 200ms ease-out |
| Accordion expand | Expanding claim details | 200ms ease |
| Progress pulse | Document processing indicator | 1.5s infinite, subtle |
| Countdown pulse | Tracker day counter | 2s infinite, very subtle opacity shift |

**Forbidden:**

- Confetti
- Fireworks
- Bouncing elements
- "Hurray" or celebration copy
- Shake or vibrate
- Any animation that feels celebratory or playful

### Responsive Breakpoints

```css
/* Mobile first */
/* sm: 640px  — small tablets */
/* md: 768px  — tablets */
/* lg: 1024px — desktop */
```

The app is designed mobile-first. Desktop is a nice-to-have, not a requirement.

---

## 13. Acceptance Tests

Every one of these must pass before the project is considered complete.

| # | Test | Expected Result |
|---|------|-----------------|
| 1 | New user signs up, creates case, uploads documents, reaches asset map | Complete flow in under 15 minutes on a phone browser |
| 2 | All 9 fixture documents processed through extraction pipeline | Fixtures 1–7 classified correctly by `docType` |
| 3 | Fixture 8 (blurry passbook) | Confidence < 0.6, flagged for retake (`needs_review`) |
| 4 | Fixture 9 (electricity bill) | Returns `docType: "unknown"` or `docType: "electricity_bill"` with `checklist_only` route |
| 5 | No API response, DB item, or log line contains more than 4 consecutive digits from a document | Grep all outputs — zero matches |
| 6 | Passbook 2 (joint account, survivor mandate) | Routed to survivor path (`route: nominee`, survivor) |
| 7 | Passbook 1 (sole holder, nominee registered) | Routed to `route: nominee` (standard nominee path) |
| 8 | Setting "will exists" on an asset | Routes to `needs_legal_help`, no claim pack generated, shows legal-aid screen |
| 9 | Every claim detail screen (screen 6) | Shows rule's `source_url` as a clickable link |
| 10 | Claim pack PDF | Opens on phone, lists correct required documents for the route |
| 11 | Time-travel +16 days on a submitted asset | Escalation fires, generates bank complaint draft citing RBI Directions |
| 12 | Complaint draft content | Contains "Bank Rate + 4%" compensation reference |
| 13 | Listen button on screens 4, 5, 7 | Plays Hindi audio (Polly `hi-IN`) when language is Hindi |
| 14 | User B tries to access user A's case | Returns HTTP 403 Forbidden |
| 15 | DELETE `/cases/:id` | Removes all items (CASE#, DOC#, ASSET#, EVT#) and S3 files |
| 16 | `cdk deploy` succeeds | Stack deploys without errors to `ap-southeast-2` |

---

## 14. Anti-Hallucination Rules

This section is **critical**. Violations here undermine the entire purpose of the app.

### What You Must Never Do

1. **Never invent RBI rules, EPFO procedures, or insurer requirements.** Every rule must come from an official source document linked in `src/rules/*.json`.

2. **Never make up source URLs or clause numbers.** If you cannot find the official source, write `"quote": "TODO: verify exact text"` and flag it. Do not fabricate a URL.

3. **Never fabricate document checklists.** If you do not know the exact documents required for a specific route, leave a `TODO` and ask. An incomplete but accurate list is better than a complete but wrong one.

4. **Every legal fact must come from the official source linked in `src/rules/*.json`.** Cross-check: does the linked URL actually contain the clause you are citing?

5. **When generating claim pack text, use only the data the family confirmed.** Do not infer, extrapolate, or fill in missing details.

6. **Never use these phrases in user-facing text:**
   - "guaranteed"
   - "you will receive"
   - "you are entitled to" (use "you may be eligible for" instead)
   - Any specific timeline the official source does not state
   - "our legal team" or "our experts" (there is no team — it is an app)

7. **If Bedrock returns unexpected JSON, do not try to interpret it.** Mark the document as `needs_review` and let the user decide.

8. **Never log personal data.** Log only: case IDs, document IDs, asset IDs, statuses, error codes. Never log: names, account numbers (even masked), addresses, dates of death.

9. **Never bypass `mask.ts`.** Every piece of extracted data passes through masking before it touches DynamoDB, an API response, a log line, or a PDF.

10. **Never give legal advice.** The app provides information based on official sources. For anything involving wills, disputes, property, or succession certificates, the answer is always: "Please consult a legal professional" → screen 9.

### When in Doubt

- If you are unsure whether a rule is accurate → `TODO` and ask.
- If you are unsure whether something is legal advice → it probably is. Use screen 9.
- If you are unsure whether data is sensitive → it probably is. Mask it.
- If you are unsure whether an animation is appropriate → it probably is not. Skip it.

---

## Appendix A: Environment Variables

| Variable | Lambda | Value |
|----------|--------|-------|
| `TABLE_NAME` | All | `EkBaar` |
| `DOCUMENTS_BUCKET` | api-documents, sfn-extract | S3 bucket name |
| `BEDROCK_MODEL_ID` | sfn-extract, api-explain | `amazon.nova-lite-v1:0` |
| `BEDROCK_TEXT_MODEL_ID` | api-explain | `amazon.nova-pro-v1:0` |
| `SCHEDULER_GROUP` | api-assets, timer-escalate | `ek-baar-escalations` |
| `COGNITO_USER_POOL_ID` | — (API Gateway config) | From CDK |
| `COGNITO_CLIENT_ID` | — (Frontend config) | From CDK |

## Appendix B: Useful Commands

```bash
# Install dependencies
npm install

# Build backend
cd backend && npx tsc

# Run backend tests
cd backend && npx vitest run

# Run specific test file
cd backend && npx vitest run test/mask.test.ts

# Start frontend dev server
cd frontend && npm run dev

# Build frontend
cd frontend && npm run build

# Deploy infrastructure
cd infra && npx cdk deploy --require-approval never

# Diff infrastructure changes
cd infra && npx cdk diff

# Seed demo data
npx ts-node scripts/seed-demo.ts

# Time-travel for escalation testing
npx ts-node scripts/time-travel.ts --caseId <id> --assetId <id> --shiftDays 16
```

## Appendix C: Key AWS SDK Imports

```typescript
// DynamoDB
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, GetCommand, QueryCommand, DeleteCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";

// S3
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// Bedrock
import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";

// Polly
import { PollyClient, SynthesizeSpeechCommand } from "@aws-sdk/client-polly";

// EventBridge Scheduler
import { SchedulerClient, CreateScheduleCommand, DeleteScheduleCommand } from "@aws-sdk/client-scheduler";

// Step Functions
import { SFNClient, StartExecutionCommand } from "@aws-sdk/client-sfn";
```

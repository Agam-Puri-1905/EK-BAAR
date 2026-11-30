<!-- badges -->
![AWS](https://img.shields.io/badge/AWS-Serverless-FF9900?logo=amazonaws&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![CDK](https://img.shields.io/badge/AWS_CDK-v2-FF9900?logo=awsorganizations&logoColor=white)
![Bedrock](https://img.shields.io/badge/Amazon_Bedrock-Nova-232F3E?logo=amazonaws)
![License](https://img.shields.io/badge/License-MIT-green)
![Techfest](https://img.shields.io/badge/Techfest_2026--27-IIT_Bombay-1e3a5f)

<div align="center">

# Ek Baar

**Tell us once. Every claim, ready.**

India's "Tell Us Once" for bereaved families — photograph the deceased's papers,<br>
and the app reads them, identifies every account and policy, determines the correct<br>
claim route from official rules, fills forms from details entered once, and tracks deadlines.

*₹1.84 lakh crore of financial assets lie unclaimed in India. Ek Baar exists to change that.*

**Team Intellecta** · Campus to Cloud Hackathon · Techfest 2026-27, IIT Bombay

**[Open the live app →](https://d1rw8bksivldix.cloudfront.net)**

</div>

---

## Table of Contents

- [Problem](#problem)
- [What Ek Baar Does](#what-ek-baar-does)
- [Architecture](#architecture)
- [Document Pipeline](#document-pipeline)
- [Data Model](#data-model)
- [Claim Lifecycle](#claim-lifecycle)
- [Screens](#screens)
- [API Reference](#api-reference)
- [Supported Documents & Asset Kinds](#supported-documents--asset-kinds)
- [Rules Engine](#rules-engine)
- [Privacy & Security](#privacy--security)
- [AWS Services & Why](#aws-services--why)
- [Quick Start](#quick-start)
- [Repo Layout](#repo-layout)
- [Design Language](#design-language)
- [Built for Techfest 2026-27](#built-for-techfest-2026-27)
- [License](#license)

---

## Problem

When someone dies in India, the family faces a wall of paperwork: bank claims, insurance, PF withdrawal, pension, utilities — each institution with its own forms, its own documents list, its own process. There is no single system that tells you what to do or tracks whether the bank met its legal deadline.

The UK solved this in 2010 with "Tell Us Once." India has nothing equivalent.

Meanwhile, **₹1.84 lakh crore** sits unclaimed across banks, insurers, and EPFO — money that belongs to families who didn't know how to claim it, or gave up trying.

## What Ek Baar Does

1. **Scan** — Family photographs the deceased's papers (passbooks, policies, PF slips).
2. **Read** — AI extracts institution names, account numbers, policy details, balances.
3. **Identify** — Each financial asset is matched to the correct institution and claim category.
4. **Route** — Official RBI/EPFO/insurer rules determine the claim route.
5. **Fill** — Claimant enters details once; forms are pre-filled for every claim.
6. **Track** — Countdown tracks the bank's legally mandated 15-day settlement window.
7. **Escalate** — If the deadline passes, a complaint letter citing the exact RBI circular is drafted.

Free. Serverless. Designed as public infrastructure.

---

## Architecture

Fully serverless on AWS, single CDK stack. The prototype runs in `ap-southeast-2` (Sydney) for the hackathon; production is planned for `ap-south-1` (Mumbai) so family data stays in India.

```mermaid
flowchart TB
    subgraph Client["Frontend — React PWA"]
        UI["React + Vite + TS + Tailwind"]
    end

    subgraph Edge["Hosting"]
        CF["CloudFront"]
        S3W["S3 (static assets)"]
    end

    subgraph Auth
        COG["Cognito User Pool"]
    end

    subgraph API["API Layer"]
        APIGW["API Gateway HTTP API"]
        LFN["Lambda Functions (Node.js 20, TS)"]
    end

    subgraph Pipeline["Document Pipeline"]
        SFN["Step Functions (Standard)"]
        BRK["Bedrock — Nova Lite / Pro"]
    end

    subgraph Storage
        DDB["DynamoDB (single table)"]
        S3D["S3 (documents, KMS, 24h lifecycle)"]
    end

    subgraph Scheduling
        EB["EventBridge Scheduler"]
    end

    subgraph Output
        POL["Polly (Hindi + EN-IN)"]
        PDF["pdf-lib (in Lambda)"]
    end

    UI -->|HTTPS| CF --> S3W
    UI -->|JWT| APIGW
    APIGW --> COG
    APIGW --> LFN
    LFN --> DDB
    LFN --> S3D
    LFN --> SFN
    SFN --> BRK
    SFN --> S3D
    SFN --> DDB
    LFN --> POL
    LFN --> PDF
    EB -->|"15-day deadline"| LFN
```

---

## Document Pipeline

Four-stage Step Functions workflow, triggered per case when the user taps "Analyse."

```mermaid
flowchart LR
    A["1 · LoadNewDocuments"] --> B["2 · Map — ExtractDocument\n(max 5 concurrent)"]
    B --> C["3 · MaskAndSave"]
    C --> D["4 · MergeIntoAssets"]
    D --> E["ApplyRules"]
    E --> F["SaveCaseSummary"]
```

| Stage | What it does |
|---|---|
| **LoadNewDocuments** | Reads upload metadata from DynamoDB, generates presigned S3 URLs for Bedrock. |
| **ExtractDocument** | Sends each image to Bedrock Nova Lite with `extract.md` prompt. Returns structured JSON: doc type, institution, fields, confidence. Up to 5 in parallel via Map. |
| **MaskAndSave** | Strips full account/PAN/Aadhaar numbers → last 4 only. Writes masked records to DynamoDB. Deletes raw images. |
| **MergeIntoAssets** | Groups documents by institution + account into distinct assets. Deduplicates across passbook, cheque book, and statement for the same account. |
| **ApplyRules** | Loads curated JSON rule files. Determines claim route, required documents, and governing regulation per asset. |
| **SaveCaseSummary** | Writes final asset list, routes, and status to DynamoDB. Case ready for user review. |

Budget cap: **max 25 Bedrock calls per case**.

---

## Data Model

Single DynamoDB table (`EkBaar`), on-demand billing.

```mermaid
erDiagram
    CASE ||--o{ DOCUMENT : contains
    CASE ||--o{ ASSET : identifies
    CASE ||--o{ EVENT : logs

    CASE {
        string PK "CASE#caseId"
        string SK "META"
        string ownerSub
        string deceasedName
        string dateOfDeath
        string status
    }
    DOCUMENT {
        string PK "CASE#caseId"
        string SK "DOC#docId"
        string docType
        string institution
        json fields
        float confidence
    }
    ASSET {
        string PK "CASE#caseId"
        string SK "ASSET#assetId"
        string kind
        string route
        string claimState
        json requiredDocs
    }
    EVENT {
        string PK "CASE#caseId"
        string SK "EVT#isoTime"
        string eventType
        string detail
    }
```

**Access patterns:**

| Pattern | Key |
|---|---|
| Get case metadata | `PK=CASE#<id>`, `SK=META` |
| List documents for case | `PK=CASE#<id>`, `SK begins_with DOC#` |
| List assets for case | `PK=CASE#<id>`, `SK begins_with ASSET#` |
| List events (timeline) | `PK=CASE#<id>`, `SK begins_with EVT#` |
| List cases by user | GSI1: `PK=USER#<sub>`, `SK=CASE#<id>` |

---

## Claim Lifecycle

Each asset moves through these states independently:

```mermaid
stateDiagram-v2
    [*] --> found
    found --> details_needed
    details_needed --> pack_ready
    pack_ready --> submitted
    submitted --> settled
    submitted --> overdue
    overdue --> escalated_bank
    escalated_bank --> escalated_ombudsman
    escalated_ombudsman --> closed
    settled --> [*]
    closed --> [*]
```

| State | Meaning |
|---|---|
| `found` | Asset identified from documents. |
| `details_needed` | Claimant must fill in missing info. |
| `pack_ready` | Claim pack (pre-filled forms + checklist) ready to download. |
| `submitted` | Marked as submitted to institution. 15-day timer starts. |
| `settled` | Institution has settled the claim. |
| `overdue` | 15 business days elapsed without settlement. |
| `escalated_bank` | Complaint letter sent to bank's grievance cell. |
| `escalated_ombudsman` | Escalated to RBI Ombudsman / IRDAI / EPFO. |
| `closed` | Terminal state. |

**Claim routes** (determined by rules engine per asset kind):

| Route | When |
|---|---|
| `nominee` | Nominee is registered. Simplest path. |
| `simplified_no_nominee` | No nominee, but claim is below the institution's threshold for simplified process. |
| `legal_heir_documents` | Succession certificate or legal heir certificate required. |
| `needs_legal_help` | Will dispute, missing persons, or complex estate. Referred to DLSA. |
| `checklist_only` | Non-financial assets (LPG, electricity) — just a transfer checklist. |

---

## Screens

A public landing page, then nine mobile-first screens for the claim journey. Built to work from 360px phones up to desktop — this is used at kitchen tables, not offices.

| Route | Screen | Purpose |
|---|---|---|
| `/` | **Landing** | Explains the problem, how it works, the 15-day clock and privacy. One call to action: start a case. |
| `/profile` | **Profile** | Initials avatar, name (saved to the Cognito account so it follows the user across devices), my cases (open / delete), language, sign out. |

The header shows a **Sign in** link when signed out, and an initials avatar with a menu (Profile, My cases, Sign out) when signed in.

| # | Screen | Purpose |
|---|---|---|
| 1 | **Welcome** (`/start`) | "We're sorry for your loss. This takes about 15 minutes." Language toggle (EN/HI). Consent. |
| 2 | **Basic Details** | Deceased's name, date of death, relationship to claimant. |
| 3 | **Scan Papers** | Camera capture with page counter, tips overlay, thumbnail strip. |
| 4 | **Check What We Read** | Card per document. Low-confidence fields highlighted in amber for manual correction. |
| 5 | **Your Map** | Card per institution showing asset kind, route badge, and current status. |
| 6 | **Enter Once** | Claimant's name, address, payout bank account, death certificate number. Entered once, applied to all claims. |
| 7 | **Claim Detail** | Per-asset view: route explanation, required document checklist with tick-off, source links to official circulars, Listen button (Polly). |
| 8 | **Tracker** | Countdown display ("Day 9 of 15"), next-step prompts, timeline of events. |
| 9 | **Escalation** | Pre-drafted complaint letter with RBI circular citation, addressee, and submission instructions. |

Additional screens: **Legal Help** (DLSA referral info), **Find What's Missing** (tips for locating undiscovered accounts).

---

## API Reference

All endpoints require a Cognito JWT in the `Authorization` header. Base path: `/`.

| Method | Path | Description |
|---|---|---|
| `POST` | `/cases` | Create a new case. |
| `GET` | `/cases` | List cases for the authenticated user. |
| `GET` | `/cases/{caseId}` | Get case details (metadata, documents, assets). |
| `PATCH` | `/cases/{caseId}` | Update case metadata (claimant details, status). |
| `DELETE` | `/cases/{caseId}` | Delete a case and all associated data. |
| `POST` | `/cases/{caseId}/uploads` | Get presigned S3 URLs for document image upload. |
| `POST` | `/cases/{caseId}/analyse` | Trigger the Step Functions document pipeline. |
| `GET` | `/cases/{caseId}/analyse/{executionId}` | Poll pipeline execution status. |
| `PATCH` | `/cases/{caseId}/documents/{docId}` | Correct extracted document fields. |
| `PATCH` | `/cases/{caseId}/assets/{assetId}` | Update asset status (e.g., mark as submitted). |
| `POST` | `/cases/{caseId}/assets/{assetId}/pack` | Generate claim pack PDF. |
| `GET` | `/cases/{caseId}/assets/{assetId}/escalation` | Generate escalation letter. |
| `POST` | `/speech` | Text-to-speech via Polly (Hindi or EN-IN). |
| `POST` | `/demo/time-travel` | Fast-forward timers for demo purposes. |

---

## Supported Documents & Asset Kinds

**Document types** (14):

`death_certificate` · `bank_passbook` · `cheque_book` · `fd_receipt` · `bank_statement` · `life_insurance_policy` · `premium_receipt` · `epf_slip_or_uan_card` · `pension_order` · `share_or_mf_statement` · `lpg_book` · `electricity_bill` · `ration_card` · `vehicle_rc`

**Asset kinds** (13):

`bank_deposit` · `fixed_deposit` · `locker` · `epf` · `life_insurance` · `pension` · `mutual_fund` · `shares` · `lpg` · `electricity` · `ration_card` · `vehicle` · `other`

---

## Rules Engine

Claim rules are **not** LLM-generated. They are curated JSON files in `backend/src/rules/`, each citing the exact regulation:

```json
{
  "source": "RBI Master Circular on Customer Service",
  "url": "https://rbi.org.in/Scripts/BS_ViewMasCirculardetails.aspx?id=12477",
  "clause": "Section 6.2",
  "quote": "Banks should settle the claims of deceased depositors and release payments to survivor(s)/nominee(s) within a period not exceeding 15 days...",
  "assetKind": "bank_deposit",
  "route": "nominee",
  "requiredDocs": ["death_certificate", "nominee_id_proof", "claim_form"]
}
```

Rule files: `bank.json`, `epf.json`, `insurance.json`, `household.json`.

The AI reads documents and extracts data. The rules are deterministic — no hallucinated legal advice.

---

## Privacy & Security

| Concern | Mitigation |
|---|---|
| Sensitive numbers | Full account, PAN, and Aadhaar numbers are **never stored**. Only last 4 digits retained after extraction. |
| Document images | Deleted after 24 hours via S3 lifecycle rule. Encrypted at rest with KMS. |
| Auth | Cognito user pool. Every DynamoDB query checks `ownerSub` matches the JWT. |
| Upload URLs | Presigned S3 URLs expire in 10 minutes. |
| Cost | Budget alert at \$10. Max 25 Bedrock calls per case. |
| Legal scope | Ek Baar is **not** legal advice. Wills, disputes, and complex estates are referred to the District Legal Services Authority (DLSA). |

---

## AWS Services & Why

| Service | Purpose | Free Tier coverage |
|---|---|---|
| **S3** | Static hosting + document storage (KMS, lifecycle) | 5 GB storage, 20k GET |
| **CloudFront** | HTTPS CDN for the PWA | 1 TB transfer/month |
| **Cognito** | Auth (email + password); stores the user's display name | 50k MAUs |
| **API Gateway** | HTTP API, JWT authorizer | 1M calls/month |
| **Lambda** | All backend logic (Node.js 20, TS) | 1M requests, 400k GB-s |
| **Step Functions** | Document pipeline orchestration (Standard) | 4,000 state transitions/month |
| **DynamoDB** | Single-table data store (on-demand) | 25 GB, 25 WCU/RCU |
| **Bedrock** | Nova Lite (image → JSON), Nova Pro (explanation text) | Pay-per-token (budget-capped) |
| **Polly** | Hindi + Indian English text-to-speech | 5M chars/month |
| **EventBridge Scheduler** | One-time schedules for 15-day deadline tracking | 14M invocations/month |
| **CDK** | Infrastructure as code (single stack) | Free (CloudFormation) |
| **KMS** | Encryption for document bucket | Free for AWS-managed keys |

---

## Quick Start

### Prerequisites

- Node.js ≥ 20
- AWS CLI v2, configured with credentials
- AWS CDK CLI (`npm i -g aws-cdk`)

### 1. Create an AWS Account

Sign up at [aws.amazon.com](https://aws.amazon.com). A new account gets 12 months of Free Tier.

### 2. Set a Budget Alert

```
AWS Console → Billing → Budgets → Create Budget
  → Cost budget, $10/month, email alert at 80%
```

### 3. Enable Bedrock Model Access

```
AWS Console → Amazon Bedrock → Model access → ap-southeast-2 (Sydney)
  → Request access to: Amazon Nova Lite, Amazon Nova Pro
```

Access is usually granted within minutes.

### 4. Bootstrap CDK

```bash
npx cdk bootstrap aws://ACCOUNT_ID/ap-southeast-2
```

### 5. Deploy

```bash
# Clone
git clone https://github.com/Agam-Puri-1905/EK-BAAR.git
cd EK-BAAR

# Backend dependencies
cd backend && npm ci && cd ..

# Frontend dependencies
cd frontend && npm ci && cd ..

# Deploy infrastructure + backend
cd infra && npm ci
npx cdk deploy --require-approval never

# The deploy output prints the API URL and CloudFront domain.
```

### 6. Build & Deploy Frontend

```bash
cd frontend
cat > .env.local <<EOF
VITE_API_URL=<ApiUrl from CDK output>
VITE_USER_POOL_ID=<UserPoolId from CDK output>
VITE_USER_POOL_CLIENT_ID=<UserPoolClientId from CDK output>
EOF
npm run build
aws s3 sync dist/ s3://<site bucket name, shown in the S3 console as ekbaarstack-sitebucket...> --delete
```

Or, once the values are filled in, run `scripts/deploy-frontend.sh` to build, upload and invalidate the CloudFront cache in one step.

### Run locally and test

```bash
npm run dev --workspace frontend     # http://localhost:3000
npm test --workspace backend         # 65 backend tests (Vitest)
npm test --workspace frontend        # 45 frontend tests (Vitest + Testing Library)
npm run lint                         # ESLint across the monorepo
```

### 7. Seed Demo Data (optional)

```bash
cd scripts
npx tsx seed-demo.ts
```

### 8. Time-Travel for Demo (optional)

Fast-forward the 15-day deadline to demonstrate escalation:

```bash
npx tsx time-travel.ts --case-id <caseId> --days 16
```

---

## Repo Layout

```
EK-BAAR/
├── Ek Baar — Build Spec (India's Tell Us Once).pdf   # Full product specification
├── README.md
│
├── infra/                         # CDK app (EkBaarStack)
│   ├── bin/
│   └── lib/
│
├── backend/
│   ├── src/
│   │   ├── handlers/              # One file per Lambda function
│   │   ├── lib/                   # bedrock.ts, rules.ts, pdf.ts, mask.ts, db.ts
│   │   ├── rules/                 # bank.json, epf.json, insurance.json, household.json
│   │   ├── prompts/               # extract.md, explain.md
│   │   └── templates/             # Claim pack PDFs, complaint letter templates
│   └── test/
│
├── frontend/
│   ├── src/
│   │   ├── pages/                 # Landing, Profile, Auth + 9 claim screens
│   │   ├── components/            # Layout, UserMenu, Avatar, landing/ animations
│   │   ├── context/               # AuthProvider (who is signed in)
│   │   ├── utils/                 # name validation, initials, image compression
│   │   └── i18n/                  # EN + HI translations
│   ├── test/                      # Vitest + Testing Library
│   └── public/                    # icons, Open Graph image, landing photos (WebP)
│
├── fixtures/                      # SPECIMEN test documents
└── scripts/                       # seed-demo.ts, time-travel.ts
```

---

## Design Language

Calm, respectful. This app is used during grief — no bright colours, no celebration UI.

| Token | Hex | Usage |
|---|---|---|
| Primary | `#1e3a5f` | Navigation, headers, primary buttons |
| Accent | `#c9933a` | Links, progress indicators, active states |
| Background | `#faf8f5` | Page background |
| Surface | `#ffffff` | Cards, modals (subtle shadow) |
| Text | `#2d2d2d` | Body text |
| Success | `#5a8a6e` | Completed claims, confirmations |
| Warning | `#d4953a` | Low-confidence fields, approaching deadlines |
| Error | `#c05c4c` | Overdue claims, validation errors |

Typography: `Inter` for UI, system fallbacks. Large touch targets (min 44–48px). Hindi text uses `Noto Sans Devanagari`. All text colours meet WCAG AA contrast (darker text-safe shades of the accent and success colours are used for small text).

Motion (Framer Motion) only explains something — papers sorting into a claim map, a rail filling as you read the steps, the 15-day bar filling — runs once, animates only `transform` and `opacity`, and is switched off for visitors who prefer reduced motion.

---

## Built for Techfest 2026-27

| | |
|---|---|
| **Event** | Campus to Cloud Hackathon |
| **Venue** | Techfest 2026-27, IIT Bombay |
| **Sponsor** | Amazon Web Services |
| **Team** | Intellecta |
| **Round 1 deadline** | 30 November 2026 |
| **Submission** | Live URL + public repo + demo video (< 3 min) + idea brief + build summary |
| **Constraint** | AWS Free Tier only |
| **Region** | `ap-southeast-2` (Sydney) |

---

## License

MIT — see [LICENSE](./LICENSE).

---

<div align="center">

**Ek Baar** · Built by Team Intellecta

*Because no family should have to fight paperwork while grieving.*

</div>

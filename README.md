# Blanket Run

**Winter Donation & Shelter Delivery Coordination Platform**  
Built for **WeMakeDevs Winter Hacks 2026 × AWS Builder Center**.

Blanket Run is a nonprofit logistics SaaS platform that coordinates donated blankets and jackets from collection centres to emergency shelters—with **atomic volunteer pickup locking**, **non-negative inventory invariants**, and **safe handling of changing shelter needs**.

---

## Key Features

- **Overview Dashboard:** 8 real-time operational KPIs, 4 interactive Recharts visualizations (Donation Trends, Stock Distribution, Shelter Demand vs. Inventory, Delivery Completion Pipeline), Urgent Shelter Requests, and Activity Feed.
- **Collection Centres:** Full hub CRUD, live on-hand capacity bars, per-hub available/reserved/delivered stock breakdowns, and quick donation logging.
- **Inventory Ledger:** Searchable/filterable blanket & jacket batches enforcing `total = available + reserved + delivered` with optimistic versioning and non-negative validation.
- **Shelter Requests:** Submit, prioritize (`Critical`, `High`, `Medium`, `Low`), match available hub stock into claimable bundles, and safely **update requirements mid-operation** with live operational impact previews (preserving delivered items and protecting active volunteer pickups).
- **Volunteer Pickups (Concurrency Showcase):** Claim donation bundles atomically and run the built-in **“Simulate 2-Volunteer Race”** test to watch two simultaneous claims resolve cleanly (`HTTP 200` lock acquired vs `HTTP 409 ConditionalCheckFailedException`).
- **Deliveries & Audit Trail:** Track every run across `Pickup Claimed → In Transit → Delivered`, inspect step-by-step timelines, and export CSV reports.
- **Impact Analytics:** Track estimated people warmed, shelter coverage rate, hub throughput, condition quality mix, volunteer leaderboard, and export JSON reports.
- **Dual-Mode Settings:** Switch seamlessly between the zero-credential **Local Demo Engine** (`localStorage` + serialized atomic locking) and **AWS Live Mode** (`VITE_API_MODE=aws` pointing to API Gateway).

---

## Architecture

```mermaid
flowchart LR
    UI["React + Vite + Tailwind\n(AWS Amplify)"] -->|HTTPS REST| APIGW["Amazon API Gateway\n(HTTP API)"]
    APIGW --> L1["Lambda: centres.mjs"]
    APIGW --> L2["Lambda: inventory.mjs"]
    APIGW --> L3["Lambda: shelters.mjs"]
    APIGW --> L4["Lambda: pickups.mjs\n(TransactWrite Lock)"]
    APIGW --> L5["Lambda: deliveries.mjs"]
    APIGW --> L6["Lambda: analytics.mjs"]
    L1 & L2 & L3 & L4 & L5 & L6 --> DDB[("Amazon DynamoDB\n6 Tables · GSIs · PITR")]
```

---

## Current Runtime Mode (Zero AWS Cost Required)

> **Important:** Blanket Run runs in **Local Demo Mode** (`LOCAL DEMO MODE` badge in the header) out of the box using persistent `localStorage` and serialized atomic locking — **no AWS account, credit card, UPI AutoPay, or paid cloud resources are required**.  
> The full production AWS serverless backend (**SAM template, 6 Lambda handlers, DynamoDB schemas, OpenAPI spec, idempotent seed script, and Amplify build config**) lives inside `aws/` and is verified locally with `sam validate`, `sam build`, and our automated Lambda test suite (`npm.cmd run test:backend`).

## Local Quickstart (No AWS Credentials Required)

```powershell
# Install dependencies
npm.cmd install

# Start development server
npm.cmd run dev

# Run automated tests (local mock engine + all 6 AWS Lambda handlers)
npm.cmd test

# Dry-run idempotent DynamoDB seed check
npm.cmd run seed:dry-run

# Production build
npm.cmd run build
```

The app runs in **Local Demo Engine** mode by default with realistic, mathematically consistent seed data. Use **Settings → Reset Sample State** anytime before a presentation.

---

## Environment Variables

Copy `.env.example` to `.env.local` to configure API mode (no secrets are ever placed in frontend code):

```env
VITE_API_MODE=mock          # "mock" or "aws"
VITE_API_BASE_URL=          # API Gateway Invoke URL when VITE_API_MODE=aws
VITE_AWS_REGION=ap-south-1
```

---

## Project Structure

```text
├── aws/
│   ├── template.yaml               # AWS SAM template (6 DynamoDB tables, HTTP API, Lambdas)
│   ├── lambda/                     # Node.js 20 AWS SDK v3 handlers
│   │   ├── lib/db.mjs
│   │   ├── centres.mjs
│   │   ├── inventory.mjs
│   │   ├── shelters.mjs
│   │   ├── pickups.mjs             # Atomic TransactWriteCommand lock
│   │   ├── deliveries.mjs
│   │   └── analytics.mjs
│   ├── dynamodb/
│   │   ├── schemas.json            # Table & GSI documentation
│   │   └── seed.mjs                # DynamoDB seed script
│   └── api-gateway/
│       └── openapi.yaml            # OpenAPI 3.0 REST spec
├── docs/
│   ├── AWS_DEPLOYMENT.md           # Step-by-step AWS deployment guide
│   ├── HACKATHON_WRITEUP.md        # WeMakeDevs submission write-up
│   └── DEMO_SCRIPT.md              # Under-3-minute demo video script
├── src/
│   ├── components/                 # AppShell, BrandLogo, Modal, ConfirmDialog, Badge, Toast
│   ├── context/AppContext.jsx      # Global state, mode switcher, notifications
│   ├── data/seedData.js            # Consistent initial demo dataset
│   ├── pages/                      # 8 full SaaS dashboard modules
│   └── services/                   # config.js, mockApi.js, awsApi.js, api.js
├── amplify.yml                     # AWS Amplify Hosting build spec
└── .env.example                    # Frontend environment template
```

---

## Documentation

- [API Reference](docs/API_REFERENCE.md)
- [AWS Console & CLI Readiness Guide (incl. cost & cleanup)](docs/AWS_CONSOLE_GUIDE.md)
- [AWS Deployment Guide](docs/AWS_DEPLOYMENT.md)
- [Hackathon Project Write-Up](docs/HACKATHON_WRITEUP.md)
- [Demo Video Script (< 3 min) & Screenshot Checklist](docs/DEMO_SCRIPT.md)
- [Submission Checklist](docs/SUBMISSION_CHECKLIST.md)

> **Deployment Disclosure:** AWS cloud deployment has **not** been performed from this repository because no AWS billing account is attached. All AWS services (API Gateway HTTP API, 6 AWS Lambda Node.js 20 handlers, 6 Amazon DynamoDB tables with GSIs & PITR, SAM template, and Amplify Hosting spec) are fully implemented, validated with `sam validate` / `sam build`, and tested locally via `npm.cmd test`. The live UI runs in clearly labeled **Local Demo Mode** (`LOCAL DEMO MODE` badge).

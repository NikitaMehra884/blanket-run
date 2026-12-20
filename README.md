<div align="center">

# Blanket Run

### Winter Donation & Shelter Delivery Coordination Platform

*Turning community generosity into reliable, race-condition-free warmth for emergency shelters.*

Built for **WeMakeDevs Winter Hacks 2026 × AWS Builder Center**

[![React](https://img.shields.io/badge/React-19-0B1F3A?style=for-the-badge&logo=react&logoColor=06B6D4)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8-102A43?style=for-the-badge&logo=vite&logoColor=38BDF8)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-0B1F3A?style=for-the-badge&logo=tailwindcss&logoColor=06B6D4)](https://tailwindcss.com/)
[![AWS SAM](https://img.shields.io/badge/AWS_SAM-Serverless-102A43?style=for-the-badge&logo=amazonaws&logoColor=F59E0B)](https://aws.amazon.com/serverless/sam/)
[![DynamoDB](https://img.shields.io/badge/DynamoDB-TransactWrite-0B1F3A?style=for-the-badge&logo=amazondynamodb&logoColor=38BDF8)](https://aws.amazon.com/dynamodb/)
[![Tests](https://img.shields.io/badge/Tests-Passing-10B981?style=for-the-badge)](scripts/)

[Overview](#-overview) · [Key Features](#-key-features) · [Architecture](#-aws-serverless-architecture) · [Atomic Locking](#-the-core-engineering-guarantee) · [Quickstart](#-local-quickstart-zero-aws-cost) · [API](#-rest-api-summary) · [Docs](#-documentation)

</div>

---

## Overview

Every winter, communities donate thousands of blankets and jackets — yet emergency shelters still run short because **coordination breaks down between drop-off hubs and volunteer drivers**. Spreadsheets, PDFs, and group chats cause three real-world failures:

| Real-World Problem | How Blanket Run Solves It |
|---|---|
| **Duplicate Volunteer Claims** — Two drivers claim the same bundle and waste trips | Atomic conditional locking (`ConditionExpression` + optimistic `version`) guarantees exactly **1 succeeds (`200 OK`)** and rivals are rejected (`409 Conflict`) |
| **Overselling & Stock Drift** — Inventory falls out of sync across hubs and deliveries | Every batch strictly enforces **`total = available + reserved + delivered`** with non-negative validation |
| **Changing Shelter Needs Mid-Run** — Cold snaps spike or lower demand while pickups are in flight | **Live Operational Impact Preview** blocks erasing already-delivered items, auto-releases unclaimed excess bundles, and protects active pickups behind explicit confirmation |

> **Honest Runtime Disclosure:** Out of the box, Blanket Run runs in clearly labeled **`LOCAL DEMO MODE`** using persistent `localStorage` with serialized atomic locking — **no AWS account, credit card, UPI AutoPay, or paid cloud resources are required**.  
> **AWS cloud deployment has not been performed** from this workspace. The complete AWS serverless backend (API Gateway, 6 Node.js 20 Lambda handlers, 6 DynamoDB tables with GSIs & PITR, SAM template, OpenAPI spec, idempotent seed script, and Amplify Hosting spec) is implemented in `aws/`, validated with `sam validate` / `sam build`, and verified end-to-end with automated tests (`npm.cmd test`).

---

## Key Features

### Operations Command Center (`/`)
- **8 Real-Time KPI Cards:** Total blankets & jackets collected, available stock, reserved stock, total/open shelter requests, pending & completed deliveries, and active volunteers.
- **4 Interactive Recharts Visualizations:** 7-day Donation & Delivery Trends, Stock Distribution donut, Shelter Demand vs. Available Inventory, and Delivery Completion Pipeline.
- **Urgent Shelter Requests & Activity Feed** with quick links directly into fulfillment.

### Collection Centres (`/centres`)
- Create and edit winter donation hubs with district, coordinator, phone, operating hours, capacity, and status (`Operational` / `Maintenance`).
- Live hub capacity utilization bars, per-hub `Available / Reserved / Delivered` breakdowns, and one-click **Log Donation** modal.

### Inventory Ledger (`/inventory`)
- Searchable, filterable table of blanket and jacket batches with condition badges (`New`, `Like New`, `Good`) and optimistic version numbers (`v1`, `v2`, …).
- Blocks negative quantities and blocks reducing total stock below `reserved + delivered`.
- Publish claimable donation bundles directly from available hub stock.

### Shelter Requests & Dynamic Updates (`/shelters`)
- Register shelters and submit prioritized requirements (`Critical`, `High`, `Medium`, `Low`).
- **Match Inventory** wizard to convert available hub stock into claimable pickup bundles.
- **Update Requirement** modal with a **Live Operational Impact Preview** showing delivered floors, excess reserved quantities, active pickup counts, and hub availability shortfalls.

### Volunteer Pickups — Concurrency Showcase (`/pickups`)
- Switch active volunteer profiles right from the top bar or pickups page to test multi-volunteer workflows.
- Claim available bundles atomically and transition through `Pickup Claimed → In Transit → Delivered` (or `Cancelled` with automatic stock release).
- **Built-in "Simulate 2-Volunteer Race" button** fires two simultaneous claims (`Promise.allSettled`) against the exact same bundle version so judges can watch **`HTTP 200 LOCK_ACQUIRED`** vs **`HTTP 409 ConditionalCheckFailedException`** live.

### Deliveries & Impact Analytics (`/deliveries`, `/analytics`)
- Immutable step-by-step audit trail modal (`Reserved → Pickup Claimed → In Transit → Delivered`) with CSV export.
- Impact dashboard tracking estimated people warmed, shelter coverage rate, average claim-to-drop time, hub throughput, donation condition mix, volunteer leaderboard, and JSON report export.

### Dual-Mode Settings (`/settings`)
- Toggle cleanly between **Local Demo Engine** and **AWS Production API** (`VITE_API_MODE=aws`) with zero AWS credentials or secrets ever stored in browser code.
- Built-in `/health` connection tester, DynamoDB table & API Gateway route reference, and **Reset Sample State** (safely disabled in AWS Live Mode).

---

## AWS Serverless Architecture

```mermaid
flowchart LR
    U["Volunteers & Coordinators\n(Desktop · Tablet · Mobile)"] --> FE["React + Vite + Tailwind\n(AWS Amplify Hosting)"]
    FE -- "HTTPS REST\n(No AWS keys in browser)" --> APIGW["Amazon API Gateway\n(HTTP API · CORS)"]

    APIGW --> L1["Lambda: centres.mjs\nCentre CRUD"]
    APIGW --> L2["Lambda: inventory.mjs\nDonations & Bundles"]
    APIGW --> L3["Lambda: shelters.mjs\nRequests & Preview"]
    APIGW --> L4["Lambda: pickups.mjs\nTransactWrite Lock"]
    APIGW --> L5["Lambda: deliveries.mjs\nAudit Trails"]
    APIGW --> L6["Lambda: analytics.mjs\nHealth & KPIs"]

    L1 & L2 & L3 & L4 & L5 & L6 --> DDB[("Amazon DynamoDB (ap-south-1)\n6 Tables · GSIs · PITR · SSE")]
```

### DynamoDB Data Model (6 On-Demand Tables)

| Table | Partition Key | Global Secondary Indexes | Purpose |
|---|---|---|---|
| `BlanketRun-CollectionCentres-{env}` | `id (S)` | `status-index` | Hub profiles & capacities |
| `BlanketRun-Inventory-{env}` | `id (S)` | `centreId-itemType-index` | Batches with optimistic `version` |
| `BlanketRun-Shelters-{env}` | `id (S)` | — | Shelter profiles & contacts |
| `BlanketRun-ShelterRequests-{env}` | `id (S)` | `status-priority-index` | Dynamic winter requirements |
| `BlanketRun-PickupClaims-{env}` | `id (S)` | `status-index`, `requestId-index` | Bundles & atomic claim locks |
| `BlanketRun-Deliveries-{env}` | `id (S)` | `bundleId-index` | Immutable delivery timelines |

---

## The Core Engineering Guarantee

In `aws/lambda/pickups.mjs`, every volunteer claim executes inside a single **DynamoDB `TransactWriteCommand`**:

```text
1. Update PickupClaims     IF #status = 'Available' AND version = :expectedVersion
2. Update Inventory        IF availableQty >= :qty   (availableQty -= qty, reservedQty += qty)
3. Update ShelterRequests  IF version = :reqV AND #status <> 'Cancelled'
4. Put    Deliveries       IF attribute_not_exists(id)
```

If **any** condition fails, DynamoDB rolls back the entire transaction atomically and returns **`HTTP 409 ConditionalCheckFailedException`** — guaranteeing zero double-claims, zero partial writes, and zero negative inventory.

---

## Tech Stack

- **Frontend:** React 19, Vite 8, Tailwind CSS v4, React Router, Lucide React, Recharts
- **Cloud / Backend (IaC in `aws/`):** AWS SAM, Amazon API Gateway (HTTP API), AWS Lambda (Node.js 20, AWS SDK v3), Amazon DynamoDB (`ap-south-1`), AWS Amplify Hosting (`amplify.yml`)
- **Testing & Tooling:** Node.js automated test suites (local mock engine + in-memory atomic DynamoDB double), ESLint, AWS SAM CLI (`sam validate`, `sam build`)

---

## Local Quickstart (Zero AWS Cost)

```powershell
# 1. Install frontend dependencies
npm.cmd install

# 2. Run the app in Local Demo Mode (http://localhost:5173)
npm.cmd run dev

# 3. Run all automated E2E & invariant tests (mock engine + all 6 Lambda handlers)
npm.cmd test

# 4. Lint & build production bundle
npm.cmd run lint
npm.cmd run build

# 5. Dry-run DynamoDB seed validation (no AWS calls)
npm.cmd run seed:dry-run
```

### Validate & Build the AWS SAM Backend Locally

```powershell
cd aws
sam validate
# Uses a temp build directory to avoid OneDrive locks on aws\.aws-sam\build
sam build --build-dir "$env:TEMP\blanket-run-sam-build"
```

---

## Environment Variables

Copy `.env.example` to `.env.local` to customize runtime settings (**never** place AWS access keys or secrets in `VITE_*` variables):

```env
VITE_API_MODE=mock          # "mock" (Local Demo Mode) or "aws" (Live API Gateway)
VITE_API_BASE_URL=          # API Gateway base URL when VITE_API_MODE=aws
VITE_AWS_REGION=ap-south-1  # AWS region (default: ap-south-1)
```

---

## REST API Summary

Full reference: [docs/API_REFERENCE.md](docs/API_REFERENCE.md) · OpenAPI 3.0 spec: [aws/api-gateway/openapi.yaml](aws/api-gateway/openapi.yaml)

| Method | Endpoint | Handler | Summary |
|---|---|---|---|
| `GET` | `/health` | `analytics.mjs` | Service health & active region |
| `GET` | `/analytics/dashboard` | `analytics.mjs` | KPIs, charts, urgent requests & activity |
| `GET / POST / PUT` | `/centres`, `/centres/{id}` | `centres.mjs` | Collection centre CRUD |
| `GET / POST / PUT` | `/inventory`, `/inventory/{id}` | `inventory.mjs` | Donations & non-negative stock updates |
| `POST` | `/bundles` | `inventory.mjs` | Publish claimable bundle from hub stock |
| `GET / POST / PUT` | `/shelters`, `/shelters/{id}` | `shelters.mjs` | Shelter CRUD |
| `GET / POST / PUT` | `/requests`, `/requests/{id}` | `shelters.mjs` | Requests & safe dynamic updates |
| `GET` | `/requests/{id}/preview` | `shelters.mjs` | Live impact preview before editing |
| `GET` | `/bundles` | `pickups.mjs` | List all donation bundles |
| `POST` | `/pickups/{id}/claim` | `pickups.mjs` | Atomic conditional claim (`TransactWriteCommand`) |
| `PUT` | `/pickups/{id}/status` | `pickups.mjs` | `In Transit`, `Delivered`, or `Cancelled` |
| `GET` | `/deliveries` | `deliveries.mjs` | Delivery records & audit timelines |

---

## Project Structure

```text
├── aws/
│   ├── template.yaml               # AWS SAM IaC (6 DynamoDB tables, HTTP API, 6 Lambdas)
│   ├── lambda/                     # Node.js 20 AWS SDK v3 handlers
│   │   ├── lib/db.mjs              # Shared DynamoDB client, CORS, stage-prefix helper, validators
│   │   ├── centres.mjs
│   │   ├── inventory.mjs
│   │   ├── shelters.mjs
│   │   ├── pickups.mjs             # Atomic TransactWriteCommand lock
│   │   ├── deliveries.mjs
│   │   └── analytics.mjs
│   ├── dynamodb/
│   │   ├── schemas.json            # Table & GSI specification
│   │   └── seed.mjs                # Idempotent seed script (--dry-run supported)
│   └── api-gateway/openapi.yaml    # OpenAPI 3.0 REST specification
├── docs/
│   ├── API_REFERENCE.md            # Detailed endpoint & error contract reference
│   ├── AWS_CONSOLE_GUIDE.md        # Step-by-step AWS setup, cost awareness & cleanup
│   ├── AWS_DEPLOYMENT.md           # SAM & Amplify deployment guide
│   ├── HACKATHON_WRITEUP.md        # WeMakeDevs submission write-up
│   ├── DEMO_SCRIPT.md              # Under-3-min recording plan & screenshot checklist
│   └── SUBMISSION_CHECKLIST.md     # Final submission verification checklist
├── scripts/
│   ├── test-mock.mjs               # Local Demo Mode E2E & invariant tests
│   ├── test-backend.mjs            # All 6 Lambda handlers E2E tests (atomic DynamoDB double)
│   ├── deploy-aws.ps1              # Safe SAM deploy helper (-DryRun supported)
│   └── cleanup-aws.ps1             # Safe CloudFormation delete helper (-DryRun supported)
├── src/
│   ├── components/                 # AppShell, BrandLogo, Badge, Modal, ConfirmDialog, Toast
│   ├── context/AppContext.jsx      # Global state, mode switcher, notifications
│   ├── data/seedData.js            # Mathematically consistent demo seed dataset
│   ├── pages/                      # 8 full SaaS dashboard modules
│   └── services/                   # config.js, mockApi.js, awsApi.js, api.js
├── amplify.yml                     # AWS Amplify Hosting build spec
└── .env.example                    # Frontend environment variable template
```

---

## Documentation

- [API Reference](docs/API_REFERENCE.md)
- [AWS Console & CLI Readiness Guide (cost awareness & cleanup)](docs/AWS_CONSOLE_GUIDE.md)
- [AWS Deployment Guide](docs/AWS_DEPLOYMENT.md)
- [Hackathon Project Write-Up](docs/HACKATHON_WRITEUP.md)
- [Demo Video Script (< 3 min) & Screenshot Checklist](docs/DEMO_SCRIPT.md)
- [Final Submission Checklist](docs/SUBMISSION_CHECKLIST.md)

---

## Future AWS Deployment (Optional)

When you have an AWS account ready in `ap-south-1`:

```powershell
aws login
aws configure set region ap-south-1
powershell -ExecutionPolicy Bypass -File .\scripts\deploy-aws.ps1 -Region ap-south-1 -StackName blanket-run-prod -EnvironmentName prod -Seed
```

To remove all cloud resources afterward:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\cleanup-aws.ps1 -StackName blanket-run-prod -Region ap-south-1
```

---

## Roadmap

- Amazon Cognito authentication with role-based access (Hub Coordinator, Shelter Manager, Volunteer Driver).
- Amazon SNS SMS/email alerts for sub-zero `Critical` shelter requests.
- Multi-stop route optimization powered by Amazon Location Service.

<div align="center">
  <br />
  <sub>Built for <strong>WeMakeDevs Winter Hacks 2026 × AWS Builder Center</strong> · Zero secrets in frontend · Zero accidental overselling</sub>
</div>

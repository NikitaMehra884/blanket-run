# Blanket Run — Hackathon Project Write-Up

**Event:** WeMakeDevs Winter Hacks 2026 × AWS Builder Center  
**Track:** Social Impact / Cloud Logistics  
**Stack:** React + Vite + Tailwind CSS · AWS Amplify · API Gateway (HTTP API) · AWS Lambda (Node.js 20) · Amazon DynamoDB (`ap-south-1`)  
**Deployment Status:** Runs out of the box in **Local Demo Mode** (zero AWS billing required). Complete AWS SAM serverless backend is implemented, validated with `sam validate` & `sam build`, and verified with automated tests (`npm.cmd test`). *No live AWS cloud resources have been deployed.*

---

## 1. Inspiration & Problem Statement

Every winter, generous communities donate thousands of blankets and jackets—yet shelters still face sudden shortages while collection hubs sit on unorganized boxes. The problem isn't generosity; it's **coordination and data integrity**:

1. **Duplicate Volunteer Claims:** Two drivers see the same donation bundle in a spreadsheet or group chat and both drive to pick it up—wasting fuel, time, and leaving another shelter waiting.
2. **Overselling & Drift:** Stock totals aren't updated atomically across collection, reservation, pickup, and delivery.
3. **Dynamic Shelter Needs:** Overnight cold snaps spike demand—or intake changes reduce it—while volunteer runs are already in progress.

---

## 2. What Blanket Run Does

**Blanket Run** is an end-to-end winter donation-to-delivery coordination SaaS platform engineered with strict inventory correctness:

- **Collection Centres & Inventory Ledger:** Manage hubs, log blanket/jacket donations, track exact `available + reserved + delivered = total` counts, and block negative stock.
- **Shelter Requests & Dynamic Updates:** Shelters submit prioritized requests (`Critical`, `High`, `Medium`, `Low`). When requirements change mid-operation, Blanket Run shows a **live operational impact preview**, preserves completed deliveries, releases unclaimed excess bundles automatically, and protects active volunteer pickups behind explicit confirmation.
- **Volunteer Pickups with Atomic Conditional Locking:** Volunteers view claimable bundles and claim them atomically. Includes a built-in **“Simulate 2-Volunteer Race”** button that fires two simultaneous claims to prove only **one** succeeds (`HTTP 200`) and the rival is rejected (`HTTP 409 · ConditionalCheckFailedException`).
- **Delivery Tracking & Impact Analytics:** Complete audit timeline (`Reserved → Pickup Claimed → In Transit → Delivered`), CSV/JSON exports, and 4 real-time dashboard charts.

---

## 3. Meaningful AWS Architecture

- **AWS Amplify:** Hosts the Vite + React production bundle with automatic CI/CD via `amplify.yml`.
- **Amazon API Gateway (HTTP API):** Low-latency REST API layer with CORS rules and clean route mapping (`aws/api-gateway/openapi.yaml`).
- **AWS Lambda (Node.js 20, AWS SDK v3):** Purpose-built domain handlers (`centres.mjs`, `inventory.mjs`, `shelters.mjs`, `pickups.mjs`, `deliveries.mjs`, `analytics.mjs`).
- **Amazon DynamoDB (6 Tables + GSIs + PITR):** On-demand serverless tables with point-in-time recovery and encryption at rest.

### The Core Engineering Guarantee (`aws/lambda/pickups.mjs`)

Every volunteer claim runs inside a single DynamoDB **`TransactWriteCommand`**:

1. **Bundle Lock:** `ConditionExpression: '#s = :avail AND version = :expectedVersion'`
2. **Inventory Reservation:** Decrements `availableQty` and increments `reservedQty` only if `ConditionExpression: 'availableQty >= :qty'`
3. **Shelter Reservation:** Updates `reservedBlankets` / `reservedJackets` on the linked request.
4. **Audit Record:** Writes an immutable delivery tracking item with `ConditionExpression: 'attribute_not_exists(id)'`.

If **any** step fails, the entire transaction rolls back cleanly—zero partial writes, zero duplicate pickups, zero negative stock.

---

## 4. Dual-Mode Demo Reliability

Blanket Run cleanly separates **Local Demo Engine** (zero-credential `localStorage` engine with promise-serialized atomic locking mirroring DynamoDB) from **AWS Live Mode** (`VITE_API_MODE=aws` pointing to API Gateway). Teams and judges can test the full workflow instantaneously offline or connected to live AWS infrastructure.

---

## 5. Social Impact

- Faster dispatch of warm winter gear to high-priority emergency shelters.
- Zero wasted volunteer trips caused by double-claimed pickups.
- Transparent, auditable reporting for donors, nonprofits, and city agencies.

---

## 6. What's Next

- Amazon Cognito authentication with role-based access (Hub Coordinator, Shelter Manager, Volunteer Driver).
- Amazon SNS SMS/email alerts for sub-zero Critical shelter requests.
- Route batching optimization with Amazon Location Service.

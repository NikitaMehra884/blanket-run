# AWS Deployment Guide — Blanket Run

This guide walks you through deploying the complete **Blanket Run** serverless architecture on AWS using **SAM**, **DynamoDB**, **Lambda**, **API Gateway**, and **AWS Amplify**.

> **Zero Secrets in Frontend:** Never put AWS access keys, secret keys, or IAM credentials into `.env`, `VITE_*` variables, or React source code. The frontend only needs the public API Gateway URL (`VITE_API_BASE_URL`).

---

## Architecture Overview

```
React + Vite Frontend (AWS Amplify Hosting)
          │  HTTPS REST (no credentials in browser)
          ▼
Amazon API Gateway (HTTP API, CORS enabled)
          │
          ▼
AWS Lambda (Node.js 20 · AWS SDK v3)
  ├── centres.mjs
  ├── inventory.mjs
  ├── shelters.mjs
  ├── pickups.mjs      ← Atomic TransactWriteCommand lock
  ├── deliveries.mjs
  └── analytics.mjs
          │
          ▼
Amazon DynamoDB (6 PAY_PER_REQUEST tables + PITR + GSIs)
  ├── BlanketRun-CollectionCentres-{env}
  ├── BlanketRun-Inventory-{env}
  ├── BlanketRun-Shelters-{env}
  ├── BlanketRun-ShelterRequests-{env}
  ├── BlanketRun-PickupClaims-{env}
  └── BlanketRun-Deliveries-{env}
```

---

## Prerequisites

1. **AWS Account** (Free Tier covers DynamoDB on-demand, Lambda, HTTP API Gateway, and Amplify Hosting for hackathon demos).
2. **AWS CLI v2** (`2.44+` installed). Authenticate via browser sign-in — **never** paste credentials into chat or code:
   ```powershell
   aws login
   aws sts get-caller-identity
   ```
3. **AWS SAM CLI** (`1.175+` installed).
4. **Node.js 20+**.
5. Configured default region in `~/.aws/config`: `ap-south-1` (you may deploy to any region, just keep `VITE_AWS_REGION` and `AWS_REGION` matching!).

---

## Step 1: Install Lambda Dependencies

```powershell
cd aws/lambda
npm.cmd install
cd ../..
```

---

## Step 2: Deploy Backend with AWS SAM

```powershell
cd aws
sam build
sam deploy --guided
```

Suggested answers during `--guided`:
- **Stack Name:** `blanket-run-prod`
- **AWS Region:** `ap-south-1` (matches your configured AWS CLI region)
- **Parameter EnvironmentName:** `prod`
- **Parameter AllowedOrigin:** `*` (update to your Amplify URL once deployed!)
- **Confirm changes before deploy:** `Y`
- **Allow SAM CLI IAM role creation:** `Y`

At the end of the deployment, copy the `ApiBaseUrl` output value, e.g.:
```
https://abc123def4.execute-api.ap-south-1.amazonaws.com/prod
```

---

## Step 3: Seed DynamoDB Safely (Idempotent)

First dry-run locally to verify all seed records and invariants without touching AWS:

```powershell
node aws/dynamodb/seed.mjs --dry-run
```

Then seed DynamoDB (`ConditionExpression: 'attribute_not_exists(id)'` ensures existing production records are **never** overwritten):

```powershell
$env:ENV_NAME="prod"
$env:AWS_REGION="ap-south-1"
node aws/dynamodb/seed.mjs
```

You should see inserted vs skipped counts for all 6 tables.

---

## Step 4: Verify the Live API

Open `<ApiBaseUrl>/health` in a browser or run:

```powershell
Invoke-RestMethod "<ApiBaseUrl>/health"
```

Expected response:
```json
{
  "status": "ok",
  "service": "blanket-run-api",
  "timestamp": "...",
  "region": "ap-south-1"
}
```

---

## Step 5: Connect Frontend Locally (or in Amplify)

Create `.env.local` (never commit `.env.local`):

```env
VITE_API_MODE=aws
VITE_API_BASE_URL=https://YOUR_API_ID.execute-api.ap-south-1.amazonaws.com/prod
VITE_AWS_REGION=ap-south-1
```

You can also switch modes dynamically inside the **Settings** page in Blanket Run and click **Test API Connection**.

---

## Step 6: Host Frontend on AWS Amplify

1. Push your repository to GitHub / GitLab.
2. Open **AWS Amplify Console** → **Create new app** → **Host web app**.
3. Select your repository and branch (`main`).
4. Amplify auto-detects `amplify.yml` in the root directory.
5. Under **Environment variables**, add:
   - `VITE_API_MODE` = `aws`
   - `VITE_API_BASE_URL` = `<your ApiBaseUrl>`
   - `VITE_AWS_REGION` = `ap-south-1`
6. Click **Save and deploy**.
7. Copy the deployed Amplify URL (e.g., `https://main.d12345.amplifyapp.com`) and re-run `sam deploy --parameter-overrides AllowedOrigin=https://main.d12345.amplifyapp.com` to lock down CORS.

---

## Cleanup (After Hackathon)

To avoid any unexpected AWS resources remaining active:
```powershell
aws cloudformation delete-stack --stack-name blanket-run-prod
```

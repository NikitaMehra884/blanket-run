# Blanket Run — Step-by-Step AWS Console & CLI Readiness Guide

> **Disclosure:** No AWS cloud resources have been deployed from this workspace. Use this guide **only later** when you have an AWS account ready and want to move from **Local Demo Mode** to **AWS Live Mode**.

---

## 1. Cost Awareness (Free Tier Friendly)

Blanket Run's `aws/template.yaml` is designed for near-zero hackathon cost:
- **Amazon DynamoDB:** `PAY_PER_REQUEST` (on-demand) — no idle hourly charges. *Note:* Point-in-Time Recovery (PITR) is enabled for production safety; turn it off in dev/demo if you want minimal storage usage.
- **AWS Lambda:** 256 MB memory, 15s timeout — generously covered by the AWS Lambda Always-Free Tier (1M requests/month).
- **Amazon API Gateway (HTTP API):** Cheaper than REST API and covered by Free Tier for the first 12 months.
- **AWS Amplify Hosting:** Static Vite build hosted via `amplify.yml` (covered by Free Tier for small apps).
- **Tip:** Set an **AWS Budget Alert ($1 or $5)** in **Billing & Cost Management → Budgets** before deploying.

---

## 2. AWS Account & CLI Setup (No Secrets in Code!)

1. Sign in to your AWS account.
2. In your terminal, authenticate via browser-based login:
   ```powershell
   aws login
   aws configure set region ap-south-1
   aws sts get-caller-identity
   ```
3. Confirm `region` is **`ap-south-1`** so your CLI, SAM stack, DynamoDB tables, and frontend match consistently.

---

## 3. Validate & Build SAM (OneDrive-Safe)

Because OneDrive can lock `aws\.aws-sam\build`, build into your Windows temp directory:

```powershell
cd "C:\Users\nikit\OneDrive\Desktop\Blanket Run\aws"
sam validate
sam build --build-dir "$env:TEMP\blanket-run-sam-build"
```

---

## 4. Deploy SAM (Creates API Gateway, 6 Lambdas & 6 DynamoDB Tables)

Either use the helper script:
```powershell
.\scripts\deploy-aws.ps1 -Region ap-south-1 -StackName blanket-run-prod -EnvironmentName prod -Seed
```
Or run SAM directly:
```powershell
sam deploy `
  --template-file "$env:TEMP\blanket-run-sam-build\template.yaml" `
  --stack-name blanket-run-prod `
  --region ap-south-1 `
  --capabilities CAPABILITY_IAM `
  --resolve-s3 `
  --parameter-overrides EnvironmentName=prod AllowedOrigin=*
```

Copy the **`ApiBaseUrl`** output (e.g., `https://abc123.execute-api.ap-south-1.amazonaws.com/prod`).

---

## 5. Verify DynamoDB Tables & Seed Data

In **AWS Console → DynamoDB → Tables (`ap-south-1`)**, confirm all 6 tables exist:
- `BlanketRun-CollectionCentres-prod`
- `BlanketRun-Inventory-prod`
- `BlanketRun-Shelters-prod`
- `BlanketRun-ShelterRequests-prod`
- `BlanketRun-PickupClaims-prod`
- `BlanketRun-Deliveries-prod`

If you didn't pass `-Seed`, run the idempotent seed script (never overwrites existing records):
```powershell
node aws/dynamodb/seed.mjs --dry-run
$env:ENV_NAME="prod"; $env:AWS_REGION="ap-south-1"
node aws/dynamodb/seed.mjs
```

---

## 6. Connect Frontend to Live AWS API

1. Open Blanket Run locally (`npm.cmd run dev`) → **Settings**.
2. Paste `ApiBaseUrl` into **API Gateway Base URL** and verify region is `ap-south-1`.
3. Click **Test API Connection** (hits `GET /health`).
4. Select **AWS Production API** → **Save Configuration**. The header badge turns green: **`AWS LIVE`**.
5. For **AWS Amplify Hosting**: push to GitHub, connect repo in **Amplify Console** (auto-detects `amplify.yml`), and add environment variables `VITE_API_MODE=aws`, `VITE_API_BASE_URL=<ApiBaseUrl>`, and `VITE_AWS_REGION=ap-south-1`.
6. Lock down CORS by re-running deploy with `AllowedOrigin=https://<your-amplify-url>`.

---

## 7. Verify Live API

```powershell
Invoke-RestMethod "<ApiBaseUrl>/health"
Invoke-RestMethod "<ApiBaseUrl>/analytics/dashboard"
```

---

## 8. Rollback & Cleanup (Remove All Cloud Resources)

```powershell
.\scripts\cleanup-aws.ps1 -StackName blanket-run-prod -Region ap-south-1
```
Or via AWS CLI:
```powershell
aws cloudformation delete-stack --stack-name blanket-run-prod --region ap-south-1
aws cloudformation wait stack-delete-complete --stack-name blanket-run-prod --region ap-south-1
```
If you also created an Amplify app, delete it in **AWS Amplify Console → App settings → Delete app**.

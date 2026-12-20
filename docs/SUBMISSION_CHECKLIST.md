# Blanket Run — Hackathon Submission Checklist

Use this checklist right before submitting **Blanket Run** to **WeMakeDevs Winter Hacks 2026 × AWS Builder Center**.

---

## 1. Repository Checklist (Public GitHub)
- [ ] Initialize Git repository and push to a **public** GitHub repo
- [ ] Confirm `.gitignore` excludes `.env`, `.env.local`, `.aws-sam/`, `aws/samconfig.toml`, `node_modules/`, and `dist/`
- [ ] Confirm **zero** AWS access keys, secret keys, session tokens, passwords, or private endpoints are committed
- [ ] Confirm `README.md` renders the Mermaid architecture diagram and links to all docs cleanly
- [ ] Add repo description & topics: `aws`, `serverless`, `dynamodb`, `lambda`, `react`, `hackathon`, `social-impact`

---

## 2. Screenshot Checklist (Save at 1920×1080, 100% zoom)
Capture crisp screenshots for your README and hackathon submission gallery:
- [ ] **Overview Dashboard (`/`)** — 8 KPIs + 4 live winter-themed charts + Urgent Requests
- [ ] **Volunteer Pickups Race Test (`/pickups`)** — showing the **Simultaneous Claim Test** card with `HTTP 200 LOCK_ACQUIRED` vs `HTTP 409 ConditionalCheckFailedException`
- [ ] **Shelter Requests Dynamic Update (`/shelters`)** — open the **Update Requirement** modal showing the **Live Operational Impact Preview**
- [ ] **Collection Centres (`/centres`)** — hub cards with capacity bars and stock breakdown
- [ ] **Inventory Ledger (`/inventory`)** — batches showing `Total / Available / Reserved / Delivered` + version numbers
- [ ] **Deliveries Audit Trail (`/deliveries`)** — open the **Trail** timeline modal on a delivered bundle
- [ ] **Impact Analytics (`/analytics`)** — people warmed, coverage %, hub throughput, and volunteer leaderboard
- [ ] **Settings & AWS Integration (`/settings`)** — showing the 6 DynamoDB tables & API Gateway routes (plus live `/health` check if deployed)

---

## 3. Public Demo Video Checklist (< 3 Minutes)
Follow [DEMO_SCRIPT.md](DEMO_SCRIPT.md) (~2:40):
- [ ] Reset sample data first (**Settings → Reset Sample State** in Demo Mode)
- [ ] Audio clear, minimal background noise, 1080p screen capture
- [ ] Show the **Simulate 2-Volunteer Race** button live and pause 3 seconds on `200` vs `409`
- [ ] Show dynamic **Update Requirement** live impact preview
- [ ] Show delivery completion updating shelter fulfillment & audit trail
- [ ] Briefly show `aws/template.yaml` or Settings AWS blueprint (and live AWS endpoint if deployed)
- [ ] Upload as **Public** or **Unlisted** (accessible without login) on YouTube / Loom and verify link in an incognito window

---

## 4. Final Submission Checklist
- [ ] Project title: **Blanket Run**
- [ ] Tagline: *Winter donation-to-delivery coordination platform with atomic volunteer locking on AWS Serverless*
- [ ] Public GitHub repository link verified
- [ ] Live hosted frontend link (AWS Amplify) OR clearly noted Demo Mode instructions
- [ ] Public demo video link (< 3 minutes) verified
- [ ] Copy/adapt write-up from [HACKATHON_WRITEUP.md](HACKATHON_WRITEUP.md)
- [ ] Attach 4–6 screenshots from the checklist above
- [ ] Explicitly highlight AWS services used: **AWS Amplify, API Gateway HTTP API, AWS Lambda (Node.js 20), Amazon DynamoDB (`TransactWriteCommand`)**
- [ ] Run `npm.cmd run lint`, `npm.cmd test`, and `npm.cmd run build` one last time before final push

# Blanket Run — Under-3-Minute Demo Video Recording Plan & Screenshot Checklist

**Target Duration:** ~2 minutes 40 seconds  
**Format:** 1920×1080 MP4, 100% browser zoom, clear voiceover  
**Mode:** **LOCAL DEMO MODE** (zero AWS account or billing required!)

---

## Pre-Recording Prep (1 Minute)
1. Start the app with `npm.cmd run dev` and open it in Chrome/Edge at **1920×1080** (`F11` full screen or hide bookmarks bar).
2. Click **Settings → Reset Sample State** so `BR-201`, `BR-202`, and `BR-203` are fresh and `Available`.
3. Open a second tab to `aws/template.yaml` or `aws/lambda/pickups.mjs` so you can quickly show the real AWS serverless architecture in source code.
4. Close distracting notifications.

## Exact Recording Instructions (Windows 11 — Free Built-In Tools)
- **Option A — Windows Snipping Tool:** Press `Win + Shift + R` → drag to select the browser window → click **Start** → record (~2:40) → click **Stop** → save `.mp4`.
- **Option B — Xbox Game Bar:** Press `Win + G` → click **Capture → Start recording** (or `Win + Alt + R`).
- **Option C — OBS Studio / Loom:** Record the browser window at 1080p / 30fps with mic audio.
- Upload the `.mp4` to **YouTube (Unlisted or Public)** or **Loom (Public link)** and test the URL in an **incognito window** before submitting.

---

## Scene-by-Scene Script (2:40 Total)

| Time | Screen | Action | Narration |
|---|---|---|---|
| **0:00 – 0:25** | Overview Dashboard (`/`) | Slowly pan over the 8 KPIs, 4 live Recharts graphs, and the `LOCAL DEMO MODE` badge | “Every winter, communities donate thousands of blankets and jackets—yet shelters still face shortages because coordination breaks down. Spreadsheet claims cause duplicate trips and drifting stock counts. This is **Blanket Run**—a winter donation-to-delivery platform with a full AWS serverless backend in `aws/` and a zero-cost Local Demo Mode running right here.” |
| **0:25 – 0:50** | Collection Centres → Inventory | Show hub capacity bars, then click **Add Donation** (`20` New Blankets at *Central Civic Hall Hub*). Show counters update live. | “Hubs track donated blankets and jackets with a strict invariant: `total = available + reserved + delivered`. Invalid or negative quantities are blocked automatically.” |
| **0:50 – 1:30** | Volunteer Pickups (`/pickups`) | Point to **BR-201 (`v1`)**. Click **Simulate 2-Volunteer Race**. **Pause 3 seconds on the result card!** | “Here’s our core engineering problem: preventing two volunteers from claiming the same bundle simultaneously. Clicking **Simulate 2-Volunteer Race** fires two concurrent claims against version `v1`. Only one wins with **HTTP 200 `LOCK_ACQUIRED`**. The second is blocked with **HTTP 409 `ConditionalCheckFailedException`**—mirroring our DynamoDB `TransactWriteCommand` in `aws/lambda/pickups.mjs`.” |
| **1:30 – 2:00** | Shelter Requests (`/shelters`) | Open **Update Requirement** on **REQ-101**. Change Blankets to `20` to show the **delivered-floor guard**, then change to `65` to show **active pickup protection**. | “Real shelter needs change mid-operation. Our live impact preview blocks erasing already-delivered items, releases unclaimed excess bundles, and protects active volunteer pickups behind explicit confirmation.” |
| **2:00 – 2:25** | Volunteer Pickups → Deliveries (`/deliveries`) | Click **Mark Delivered** on an active pickup in *My Pickups*. Switch to **Deliveries**, open **Trail** modal. Briefly show **Settings** AWS table/API blueprint. | “Marking delivery confirmed moves reserved stock to delivered, updates shelter fulfillment, and records an immutable audit trail. In Settings, the app clearly distinguishes Local Demo Mode from AWS Live Mode, with zero secrets in frontend code.” |
| **2:25 – 2:40** | Impact Analytics (`/analytics`) / Code Editor | Flash `aws/lambda/pickups.mjs` (`TransactWriteCommand`) and end on **Impact Analytics**. | “All 6 DynamoDB tables, API Gateway routes, and Lambda handlers are validated with AWS SAM and covered by automated end-to-end tests. Blanket Run turns winter generosity into reliable, race-free warmth. Thanks for watching!” |

---

## Screenshot Checklist (Save at 1920×1080)
1. `01-dashboard.png` — Overview Dashboard (`/`) with `LOCAL DEMO MODE` badge, 8 KPIs & 4 charts
2. `02-race-condition.png` — Volunteer Pickups (`/pickups`) showing `HTTP 200` vs `HTTP 409` Race Test card
3. `03-dynamic-request.png` — Shelter Requests (`/shelters`) with **Live Operational Impact Preview** modal open
4. `04-collection-centres.png` — Collection Centres (`/centres`) with capacity & stock breakdown bars
5. `05-inventory-ledger.png` — Inventory (`/inventory`) showing `Total / Available / Reserved / Delivered` + version numbers
6. `06-delivery-audit-trail.png` — Deliveries (`/deliveries`) with the **Trail** timeline modal open
7. `07-impact-analytics.png` — Impact Analytics (`/analytics`) charts & metrics
8. `08-aws-blueprint.png` — Settings (`/settings`) showing DynamoDB table & API Gateway endpoint architecture

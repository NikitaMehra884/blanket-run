# Blanket Run — REST API Reference

Base URL (after deployment):
```text
https://<API_ID>.execute-api.ap-south-1.amazonaws.com/prod
```

Machine-readable specification: [openapi.yaml](../aws/api-gateway/openapi.yaml).  
All endpoints return `application/json` with CORS headers configured via `ALLOWED_ORIGIN`.

---

## Health & Analytics (`analytics.mjs`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Returns `{ status: "ok", service: "blanket-run-api", timestamp, region }` |
| `GET` | `/analytics/dashboard` | Real-time KPIs, 7-day trends, stock distribution, demand vs. available, delivery pipeline, urgent requests, activities, notifications, and volunteer roster computed strictly from DynamoDB |

## Collection Centres (`centres.mjs`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/centres` | List all collection centres (sorted newest first) |
| `POST` | `/centres` | Create centre (`name`, `address`, `capacity > 0`, optional `city`, `coordinator`, `phone`, `hours`, `status`) |
| `PUT` | `/centres/{id}` | Update centre details with `attribute_exists(id)` guard |

## Inventory & Bundles (`inventory.mjs`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/inventory` | List all blanket/jacket batches |
| `POST` | `/inventory` | Log a new donation batch (`centreId`, `itemType`: `Blanket` \| `Jacket`, `quantity > 0`, `condition`) |
| `PUT` | `/inventory/{id}` | Adjust batch quantity with optimistic locking (`version`) and invariant `quantity >= reservedQty + deliveredQty` (`409` on violation) |
| `POST` | `/bundles` | Publish a claimable donation bundle from available stock at a hub (`409 InsufficientStock` if unavailable) |

## Shelters & Requests (`shelters.mjs`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/shelters` | List all shelters |
| `POST` | `/shelters` | Register shelter (`name`, `location`, `bedCapacity > 0`, contact info) |
| `PUT` | `/shelters/{id}` | Update shelter profile |
| `GET` | `/requests` | List all shelter requests |
| `POST` | `/requests` | Submit winter requirement (`shelterId`, `requiredBlankets`, `requiredJackets`, `priority`, `notes`) |
| `GET` | `/requests/{id}/preview?blankets=N&jackets=M` | Live operational impact preview before changing requirements (checks delivered floor, excess reserved, active pickups, available stock shortfall) |
| `PUT` | `/requests/{id}` | Update requirement safely inside a `TransactWriteCommand` (blocks reducing below delivered items, auto-releases unclaimed excess bundles, protects active volunteer pickups unless `options.releaseActivePickups: true`) |

## Volunteer Pickups (`pickups.mjs`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/bundles` | List all bundles (`Available`, `Pickup Claimed`, `In Transit`, `Delivered`, `Cancelled`) |
| `POST` | `/pickups/{id}/claim` | **Atomic conditional claim** (`ConditionExpression: #s = :avail AND version = :expectedVersion`). Reserves inventory and updates shelter request + delivery audit trail in one DynamoDB `TransactWriteCommand`. Returns `409 Conflict` if already claimed. |
| `PUT` | `/pickups/{id}/status` | Transition status to `In Transit`, `Delivered`, or `Cancelled`. Moves reserved stock atomically (`→ delivered` or `→ available`). |

## Deliveries (`deliveries.mjs`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/deliveries` | List delivery records and immutable timelines sorted by latest event |

---

## Error Responses

| HTTP Status | Meaning |
|---|---|
| `400` | Invalid JSON or validation failure (negative quantity, missing required fields) |
| `404` | Resource not found |
| `409` | Conditional conflict (`ConditionalCheckFailedException`, `StockInvariantViolation`, `DeliveredPreserved`, `ActivePickupProtection`, `InsufficientStock`) |
| `500` | Unexpected server error |

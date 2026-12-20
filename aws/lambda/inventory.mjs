import { GetCommand, PutCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import {
  docClient,
  getMethod,
  getRoutePath,
  handleAwsError,
  json,
  parseBody,
  TABLES,
  toNonNegativeInt,
  toPositiveInt,
  uid,
} from './lib/db.mjs'

const VALID_CONDITIONS = new Set(['New', 'Like New', 'Good'])
const VALID_PRIORITIES = new Set(['Critical', 'High', 'Medium', 'Low'])

export const handler = async (event) => {
  try {
    const method = getMethod(event)
    const path = getRoutePath(event)
    const id = event.pathParameters?.id

    if (method === 'OPTIONS') return json(200, {})

    if (method === 'GET' && path === '/inventory') {
      const result = await docClient.send(new ScanCommand({ TableName: TABLES.INVENTORY }))
      const items = (result.Items || []).sort((a, b) =>
        String(b.donationDate || '').localeCompare(String(a.donationDate || ''))
      )
      return json(200, { items })
    }

    const body = parseBody(event)
    if (!body) return json(400, { message: 'Invalid JSON request body.' })

    // POST /inventory — Add a new blanket or jacket donation batch
    if (method === 'POST' && path === '/inventory') {
      const quantity = toPositiveInt(body.quantity)
      if (!Number.isFinite(quantity)) {
        return json(400, { message: 'Donation quantity must be a positive whole number.' })
      }
      if (!body.centreId) return json(400, { message: 'centreId is required.' })

      const centreRes = await docClient.send(
        new GetCommand({ TableName: TABLES.CENTRES, Key: { id: body.centreId } })
      )
      if (!centreRes.Item) {
        return json(404, { message: 'Selected collection centre does not exist.' })
      }

      if (body.itemType && body.itemType !== 'Blanket' && body.itemType !== 'Jacket') {
        return json(400, { message: 'itemType must be Blanket or Jacket.' })
      }
      const itemType = body.itemType === 'Jacket' ? 'Jacket' : 'Blanket'
      const condition = VALID_CONDITIONS.has(body.condition) ? body.condition : 'Good'

      const batch = {
        id: uid('inv'),
        itemType,
        label: String(body.label || `${itemType} Donation Batch`).trim(),
        quantity,
        availableQty: quantity,
        reservedQty: 0,
        deliveredQty: 0,
        condition,
        centreId: body.centreId,
        donationDate: body.donationDate ? new Date(body.donationDate).toISOString() : new Date().toISOString(),
        status: 'Active',
        version: 1,
      }

      await docClient.send(
        new PutCommand({
          TableName: TABLES.INVENTORY,
          Item: batch,
          ConditionExpression: 'attribute_not_exists(id)',
        })
      )
      return json(201, batch)
    }

    // PUT /inventory/{id} — Adjust batch with optimistic lock & non-negative invariant
    if (method === 'PUT' && path.startsWith('/inventory/') && id) {
      const existingRes = await docClient.send(
        new GetCommand({ TableName: TABLES.INVENTORY, Key: { id } })
      )
      const existing = existingRes.Item
      if (!existing) return json(404, { message: 'Inventory batch not found.' })

      const nextQty = toNonNegativeInt(body.quantity ?? existing.quantity)
      if (!Number.isFinite(nextQty)) {
        return json(400, { message: 'Quantity must be a non-negative whole number.' })
      }

      const reservedQty = existing.reservedQty || 0
      const deliveredQty = existing.deliveredQty || 0
      const minAllowed = reservedQty + deliveredQty
      if (nextQty < minAllowed) {
        return json(409, {
          code: 'StockInvariantViolation',
          message: `Cannot reduce total quantity below ${minAllowed} (${reservedQty} reserved + ${deliveredQty} delivered). Release reservations first.`,
        })
      }

      const nextCondition = VALID_CONDITIONS.has(body.condition) ? body.condition : existing.condition
      const expectedVersion = existing.version || 1

      const updated = await docClient.send(
        new UpdateCommand({
          TableName: TABLES.INVENTORY,
          Key: { id },
          UpdateExpression:
            'SET quantity = :qty, availableQty = :avail, #l = :label, #c = :cond, #s = :status, version = :nextVersion',
          ConditionExpression: 'attribute_exists(id) AND version = :expectedVersion',
          ExpressionAttributeNames: { '#l': 'label', '#c': 'condition', '#s': 'status' },
          ExpressionAttributeValues: {
            ':qty': nextQty,
            ':avail': nextQty - minAllowed,
            ':label': String(body.label ?? existing.label).trim() || existing.label,
            ':cond': nextCondition,
            ':status': body.status ?? existing.status,
            ':expectedVersion': expectedVersion,
            ':nextVersion': expectedVersion + 1,
          },
          ReturnValues: 'ALL_NEW',
        })
      )
      return json(200, updated.Attributes)
    }

    // POST /bundles — Publish a claimable donation bundle from available stock
    if (method === 'POST' && path === '/bundles') {
      const blankets = toNonNegativeInt(body.blankets ?? 0)
      const jackets = toNonNegativeInt(body.jackets ?? 0)
      if (!Number.isFinite(blankets) || !Number.isFinite(jackets)) {
        return json(400, { message: 'Bundle quantities must be non-negative whole numbers.' })
      }
      if (blankets === 0 && jackets === 0) {
        return json(400, { message: 'Bundle must include at least 1 blanket or jacket.' })
      }
      if (!body.centreId || !body.shelterId) {
        return json(400, { message: 'centreId and shelterId are required.' })
      }

      const [centreRes, shelterRes, invScan] = await Promise.all([
        docClient.send(new GetCommand({ TableName: TABLES.CENTRES, Key: { id: body.centreId } })),
        docClient.send(new GetCommand({ TableName: TABLES.SHELTERS, Key: { id: body.shelterId } })),
        docClient.send(new ScanCommand({ TableName: TABLES.INVENTORY })),
      ])

      if (!centreRes.Item) return json(404, { message: 'Collection centre not found.' })
      if (!shelterRes.Item) return json(404, { message: 'Destination shelter not found.' })

      let requestRecord = null
      if (body.requestId) {
        const reqRes = await docClient.send(
          new GetCommand({ TableName: TABLES.REQUESTS, Key: { id: body.requestId } })
        )
        if (!reqRes.Item) return json(404, { message: 'Linked shelter request not found.' })
        if (reqRes.Item.status === 'Cancelled') {
          return json(409, { message: 'Cannot create a bundle for a cancelled shelter request.' })
        }
        requestRecord = reqRes.Item
      }

      const invList = invScan.Items || []
      const items = []

      if (blankets > 0) {
        const match =
          (body.blanketInventoryId &&
            invList.find((i) => i.id === body.blanketInventoryId && (i.availableQty || 0) >= blankets)) ||
          invList.find(
            (i) => i.centreId === body.centreId && i.itemType === 'Blanket' && (i.availableQty || 0) >= blankets
          )
        if (!match) {
          return json(409, {
            code: 'InsufficientStock',
            message: `Insufficient available blankets at ${centreRes.Item.name} for this bundle.`,
          })
        }
        items.push({ inventoryId: match.id, itemType: 'Blanket', quantity: blankets })
      }
      if (jackets > 0) {
        const match =
          (body.jacketInventoryId &&
            invList.find((i) => i.id === body.jacketInventoryId && (i.availableQty || 0) >= jackets)) ||
          invList.find(
            (i) => i.centreId === body.centreId && i.itemType === 'Jacket' && (i.availableQty || 0) >= jackets
          )
        if (!match) {
          return json(409, {
            code: 'InsufficientStock',
            message: `Insufficient available jackets at ${centreRes.Item.name} for this bundle.`,
          })
        }
        items.push({ inventoryId: match.id, itemType: 'Jacket', quantity: jackets })
      }

      const priority = VALID_PRIORITIES.has(body.priority)
        ? body.priority
        : requestRecord?.priority || 'Medium'

      const bundle = {
        id: uid('bnd'),
        code: `BR-${Math.floor(210 + Math.random() * 780)}`,
        centreId: body.centreId,
        shelterId: body.shelterId,
        requestId: requestRecord?.id || null,
        items,
        totalBlankets: blankets,
        totalJackets: jackets,
        priority,
        pickupWindow: String(body.pickupWindow || 'Today · Next available slot').trim(),
        distanceKm: Number((2.5 + Math.random() * 5).toFixed(1)),
        status: 'Available',
        stockReserved: false,
        assignedVolunteerId: null,
        assignedVolunteerName: null,
        claimedAt: null,
        createdAt: new Date().toISOString(),
        version: 1,
      }

      await docClient.send(
        new PutCommand({
          TableName: TABLES.PICKUPS,
          Item: bundle,
          ConditionExpression: 'attribute_not_exists(id)',
        })
      )
      return json(201, bundle)
    }

    return json(405, { message: 'Method not allowed.' })
  } catch (err) {
    return handleAwsError(err)
  }
}

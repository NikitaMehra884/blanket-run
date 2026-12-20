import {
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb'
import {
  aggregateBundleItems,
  docClient,
  getMethod,
  getRoutePath,
  handleAwsError,
  json,
  parseBody,
  recalcRequestStatus,
  TABLES,
  toNonNegativeInt,
  toPositiveInt,
  uid,
} from './lib/db.mjs'

const VALID_PRIORITIES = new Set(['Critical', 'High', 'Medium', 'Low'])

async function appendReleaseActiveBundleTx(transactItems, bundle, now, reason, invAdjustMap) {
  const bVer = bundle.version || 1
  transactItems.push({
    Update: {
      TableName: TABLES.PICKUPS,
      Key: { id: bundle.id },
      UpdateExpression:
        'SET #s = :avail, stockReserved = :false, assignedVolunteerId = :null, assignedVolunteerName = :null, claimedAt = :null, version = :nextV',
      ConditionExpression: '#s = :claimed AND version = :expectedV',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: {
        ':avail': 'Available',
        ':claimed': 'Pickup Claimed',
        ':false': false,
        ':null': null,
        ':expectedV': bVer,
        ':nextV': bVer + 1,
      },
    },
  })

  for (const agg of aggregateBundleItems(bundle.items)) {
    invAdjustMap.set(agg.inventoryId, (invAdjustMap.get(agg.inventoryId) || 0) + agg.quantity)
  }

  const delRes = await docClient.send(
    new QueryCommand({
      TableName: TABLES.DELIVERIES,
      IndexName: 'bundleId-index',
      KeyConditionExpression: 'bundleId = :bid',
      ExpressionAttributeValues: { ':bid': bundle.id },
    })
  )
  const activeDelivery = (delRes.Items || []).find((d) => d.status !== 'Cancelled')
  if (activeDelivery) {
    transactItems.push({
      Update: {
        TableName: TABLES.DELIVERIES,
        Key: { id: activeDelivery.id },
        UpdateExpression: 'SET #s = :c, eta = :eta, timeline = list_append(timeline, :evt)',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: {
          ':c': 'Cancelled',
          ':eta': 'Cancelled',
          ':evt': [{ status: 'Cancelled', at: now, note: reason }],
        },
      },
    })
  }
}

export const handler = async (event) => {
  try {
    const method = getMethod(event)
    const path = getRoutePath(event)
    const id = event.pathParameters?.id

    if (method === 'OPTIONS') return json(200, {})

    // ---------- Shelters ----------
    if (path === '/shelters' || path.startsWith('/shelters/')) {
      if (method === 'GET') {
        const res = await docClient.send(new ScanCommand({ TableName: TABLES.SHELTERS }))
        return json(200, { items: res.Items || [] })
      }
      const body = parseBody(event)
      if (!body) return json(400, { message: 'Invalid JSON body.' })
      if (method === 'POST') {
        const name = String(body.name || '').trim()
        const location = String(body.location || '').trim()
        if (!name || !location) {
          return json(400, { message: 'Shelter name and location are required.' })
        }
        const bedCapacity = toPositiveInt(body.bedCapacity ?? 50)
        if (!Number.isFinite(bedCapacity)) {
          return json(400, { message: 'Bed capacity must be a positive whole number.' })
        }
        const shelter = {
          id: uid('shl'),
          name,
          location,
          contactName: String(body.contactName || 'Coordinator').trim(),
          contactPhone: String(body.contactPhone || '—').trim(),
          contactEmail: String(body.contactEmail || '—').trim(),
          bedCapacity,
        }
        await docClient.send(
          new PutCommand({
            TableName: TABLES.SHELTERS,
            Item: shelter,
            ConditionExpression: 'attribute_not_exists(id)',
          })
        )
        return json(201, shelter)
      }
      if (method === 'PUT' && id) {
        const existingRes = await docClient.send(
          new GetCommand({ TableName: TABLES.SHELTERS, Key: { id } })
        )
        const existing = existingRes.Item
        if (!existing) return json(404, { message: 'Shelter not found.' })

        const bedCapacity = toPositiveInt(body.bedCapacity ?? existing.bedCapacity ?? 50)
        if (!Number.isFinite(bedCapacity)) {
          return json(400, { message: 'Bed capacity must be a positive whole number.' })
        }
        const res = await docClient.send(
          new UpdateCommand({
            TableName: TABLES.SHELTERS,
            Key: { id },
            UpdateExpression:
              'SET #n = :name, #l = :loc, contactName = :cn, contactPhone = :cp, contactEmail = :ce, bedCapacity = :cap',
            ConditionExpression: 'attribute_exists(id)',
            ExpressionAttributeNames: { '#n': 'name', '#l': 'location' },
            ExpressionAttributeValues: {
              ':name': String(body.name ?? existing.name).trim(),
              ':loc': String(body.location ?? existing.location).trim(),
              ':cn': String(body.contactName ?? existing.contactName ?? 'Coordinator').trim(),
              ':cp': String(body.contactPhone ?? existing.contactPhone ?? '—').trim(),
              ':ce': String(body.contactEmail ?? existing.contactEmail ?? '—').trim(),
              ':cap': bedCapacity,
            },
            ReturnValues: 'ALL_NEW',
          })
        )
        return json(200, res.Attributes)
      }
    }

    // ---------- Shelter Requests ----------
    if (path === '/requests' || path.startsWith('/requests/')) {
      if (method === 'GET' && path.endsWith('/preview') && id) {
        const targetB = toNonNegativeInt(event.queryStringParameters?.blankets ?? 0)
        const targetJ = toNonNegativeInt(event.queryStringParameters?.jackets ?? 0)
        if (!Number.isFinite(targetB) || !Number.isFinite(targetJ)) {
          return json(400, { message: 'blankets and jackets query params must be non-negative integers.' })
        }
        const reqRes = await docClient.send(new GetCommand({ TableName: TABLES.REQUESTS, Key: { id } }))
        const req = reqRes.Item
        if (!req) return json(404, { message: 'Request not found.' })

        const [invRes, bundleRes] = await Promise.all([
          docClient.send(new ScanCommand({ TableName: TABLES.INVENTORY })),
          docClient.send(
            new QueryCommand({
              TableName: TABLES.PICKUPS,
              IndexName: 'requestId-index',
              KeyConditionExpression: 'requestId = :rid',
              ExpressionAttributeValues: { ':rid': id },
            })
          ),
        ])

        const inv = invRes.Items || []
        const linked = bundleRes.Items || []
        const availB = inv.filter((i) => i.itemType === 'Blanket').reduce((s, i) => s + (i.availableQty || 0), 0)
        const availJ = inv.filter((i) => i.itemType === 'Jacket').reduce((s, i) => s + (i.availableQty || 0), 0)
        const unclaimed = linked.filter((b) => b.status === 'Available')
        const activePickups = linked.filter((b) => b.status === 'Pickup Claimed' || b.status === 'In Transit')

        const fulfilledB = req.fulfilledBlankets || 0
        const fulfilledJ = req.fulfilledJackets || 0
        const reservedB = req.reservedBlankets || 0
        const reservedJ = req.reservedJackets || 0
        const remB = Math.max(0, targetB - fulfilledB)
        const remJ = Math.max(0, targetJ - fulfilledJ)
        const shortfallB = Math.max(0, remB - reservedB)
        const shortfallJ = Math.max(0, remJ - reservedJ)

        return json(200, {
          requestId: id,
          current: { requiredBlankets: req.requiredBlankets || 0, requiredJackets: req.requiredJackets || 0 },
          next: { requiredBlankets: targetB, requiredJackets: targetJ },
          delivered: { blankets: fulfilledB, jackets: fulfilledJ },
          reserved: { blankets: reservedB, jackets: reservedJ },
          belowDelivered: targetB < fulfilledB || targetJ < fulfilledJ,
          excessReserved: {
            blankets: Math.max(0, reservedB - remB),
            jackets: Math.max(0, reservedJ - remJ),
          },
          unclaimedBundlesCount: unclaimed.length,
          activePickupsCount: activePickups.length,
          activePickups: activePickups.map((b) => ({
            id: b.id,
            code: b.code,
            status: b.status,
            volunteerName: b.assignedVolunteerName,
            blankets: b.totalBlankets || 0,
            jackets: b.totalJackets || 0,
          })),
          shortfall: { blankets: shortfallB, jackets: shortfallJ },
          availableStock: { blankets: availB, jackets: availJ },
          canCoverShortfall: availB >= shortfallB && availJ >= shortfallJ,
          additionalNeeded: {
            blankets: Math.max(0, targetB - (req.requiredBlankets || 0)),
            jackets: Math.max(0, targetJ - (req.requiredJackets || 0)),
          },
        })
      }

      if (method === 'GET' && path === '/requests') {
        const res = await docClient.send(new ScanCommand({ TableName: TABLES.REQUESTS }))
        const items = (res.Items || []).sort((a, b) =>
          String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))
        )
        return json(200, { items })
      }

      const body = parseBody(event)
      if (!body) return json(400, { message: 'Invalid JSON body.' })

      if (method === 'POST' && path === '/requests') {
        if (!body.shelterId) return json(400, { message: 'shelterId is required.' })
        const shelterRes = await docClient.send(
          new GetCommand({ TableName: TABLES.SHELTERS, Key: { id: body.shelterId } })
        )
        if (!shelterRes.Item) return json(404, { message: 'Selected shelter does not exist.' })

        const requiredBlankets = toNonNegativeInt(body.requiredBlankets ?? 0)
        const requiredJackets = toNonNegativeInt(body.requiredJackets ?? 0)
        if (!Number.isFinite(requiredBlankets) || !Number.isFinite(requiredJackets)) {
          return json(400, { message: 'Requested quantities must be non-negative whole numbers.' })
        }
        if (requiredBlankets === 0 && requiredJackets === 0) {
          return json(400, { message: 'Request at least 1 blanket or jacket.' })
        }
        const now = new Date().toISOString()
        const req = {
          id: uid('req'),
          shelterId: body.shelterId,
          requiredBlankets,
          requiredJackets,
          fulfilledBlankets: 0,
          fulfilledJackets: 0,
          reservedBlankets: 0,
          reservedJackets: 0,
          priority: VALID_PRIORITIES.has(body.priority) ? body.priority : 'Medium',
          status: 'Pending',
          notes: String(body.notes || '').trim(),
          createdAt: now,
          updatedAt: now,
          version: 1,
        }
        await docClient.send(
          new PutCommand({
            TableName: TABLES.REQUESTS,
            Item: req,
            ConditionExpression: 'attribute_not_exists(id)',
          })
        )
        return json(201, req)
      }

      if (method === 'PUT' && path.startsWith('/requests/') && id) {
        const existingRes = await docClient.send(new GetCommand({ TableName: TABLES.REQUESTS, Key: { id } }))
        const req = existingRes.Item
        if (!req) return json(404, { message: 'Shelter request not found.' })

        const options = body.options || {}
        const reqVersion = req.version || 1
        const now = new Date().toISOString()

        const linkedRes = await docClient.send(
          new QueryCommand({
            TableName: TABLES.PICKUPS,
            IndexName: 'requestId-index',
            KeyConditionExpression: 'requestId = :rid',
            ExpressionAttributeValues: { ':rid': id },
          })
        )
        const linked = linkedRes.Items || []
        const releasedUnclaimed = []
        const releasedActive = []
        const transactItems = []
        const invAdjustMap = new Map()
        let nextReservedB = req.reservedBlankets || 0
        let nextReservedJ = req.reservedJackets || 0

        if (body.status === 'Cancelled') {
          const active = linked.filter((b) => b.status === 'Pickup Claimed' || b.status === 'In Transit')
          if (active.length > 0 && !options.confirmActiveCancellation) {
            return json(409, {
              code: 'ActivePickupProtection',
              message: `${active.length} active volunteer pickup(s) exist. Explicit confirmation required.`,
              meta: { activePickups: active.length },
            })
          }
          for (const b of linked.filter((x) => x.status === 'Available')) {
            transactItems.push({
              Update: {
                TableName: TABLES.PICKUPS,
                Key: { id: b.id },
                UpdateExpression: 'SET #s = :c, version = :nextV',
                ConditionExpression: '#s = :avail AND version = :expectedV',
                ExpressionAttributeNames: { '#s': 'status' },
                ExpressionAttributeValues: {
                  ':c': 'Cancelled',
                  ':avail': 'Available',
                  ':expectedV': b.version || 1,
                  ':nextV': (b.version || 1) + 1,
                },
              },
            })
            releasedUnclaimed.push(b.code)
          }
          if (options.confirmActiveCancellation) {
            for (const b of linked.filter((x) => x.status === 'Pickup Claimed')) {
              await appendReleaseActiveBundleTx(
                transactItems,
                b,
                now,
                'Shelter request cancelled by coordinator.',
                invAdjustMap
              )
              nextReservedB = Math.max(0, nextReservedB - (b.totalBlankets || 0))
              nextReservedJ = Math.max(0, nextReservedJ - (b.totalJackets || 0))
              releasedActive.push(b.code)
            }
          }
          for (const [inventoryId, qty] of invAdjustMap.entries()) {
            transactItems.push({
              Update: {
                TableName: TABLES.INVENTORY,
                Key: { id: inventoryId },
                UpdateExpression:
                  'SET reservedQty = reservedQty - :qty, availableQty = availableQty + :qty, version = version + :one',
                ConditionExpression: 'reservedQty >= :qty',
                ExpressionAttributeValues: { ':qty': qty, ':one': 1 },
              },
            })
          }
          transactItems.push({
            Update: {
              TableName: TABLES.REQUESTS,
              Key: { id },
              UpdateExpression:
                'SET #s = :c, reservedBlankets = :rb, reservedJackets = :rj, updatedAt = :now, version = :nextV',
              ConditionExpression: 'version = :v',
              ExpressionAttributeNames: { '#s': 'status' },
              ExpressionAttributeValues: {
                ':c': 'Cancelled',
                ':rb': nextReservedB,
                ':rj': nextReservedJ,
                ':now': now,
                ':v': reqVersion,
                ':nextV': reqVersion + 1,
              },
            },
          })
          await docClient.send(new TransactWriteCommand({ TransactItems: transactItems }))
          return json(200, {
            request: { ...req, status: 'Cancelled', reservedBlankets: nextReservedB, reservedJackets: nextReservedJ, version: reqVersion + 1 },
            releasedUnclaimed,
            releasedActive,
          })
        }

        const nextB = toNonNegativeInt(body.requiredBlankets ?? req.requiredBlankets)
        const nextJ = toNonNegativeInt(body.requiredJackets ?? req.requiredJackets)
        if (!Number.isFinite(nextB) || !Number.isFinite(nextJ)) {
          return json(400, { message: 'Required quantities must be non-negative whole numbers.' })
        }

        if (nextB < (req.fulfilledBlankets || 0) || nextJ < (req.fulfilledJackets || 0)) {
          return json(409, {
            code: 'DeliveredPreserved',
            message: `Cannot reduce below delivered quantities (${req.fulfilledBlankets || 0} blankets, ${req.fulfilledJackets || 0} jackets delivered).`,
          })
        }

        // 1. Release excess unclaimed bundles automatically when reducing requirement
        const needAfterDeliveredB = Math.max(0, nextB - (req.fulfilledBlankets || 0))
        const needAfterDeliveredJ = Math.max(0, nextJ - (req.fulfilledJackets || 0))
        if (nextB < (req.requiredBlankets || 0) || nextJ < (req.requiredJackets || 0)) {
          const unclaimed = linked.filter((b) => b.status === 'Available')
          let projB = unclaimed.reduce((s, b) => s + (b.totalBlankets || 0), 0)
          let projJ = unclaimed.reduce((s, b) => s + (b.totalJackets || 0), 0)
          const allowedB = Math.max(0, needAfterDeliveredB - nextReservedB)
          const allowedJ = Math.max(0, needAfterDeliveredJ - nextReservedJ)

          for (const b of unclaimed) {
            if (projB > allowedB || projJ > allowedJ) {
              transactItems.push({
                Update: {
                  TableName: TABLES.PICKUPS,
                  Key: { id: b.id },
                  UpdateExpression: 'SET #s = :c, version = :nextV',
                  ConditionExpression: '#s = :avail AND version = :expectedV',
                  ExpressionAttributeNames: { '#s': 'status' },
                  ExpressionAttributeValues: {
                    ':c': 'Cancelled',
                    ':avail': 'Available',
                    ':expectedV': b.version || 1,
                    ':nextV': (b.version || 1) + 1,
                  },
                },
              })
              projB -= b.totalBlankets || 0
              projJ -= b.totalJackets || 0
              releasedUnclaimed.push(b.code)
            }
          }
        }

        // 2. Release excess active Pickup Claimed bundles ONLY with explicit confirmation
        if (
          (nextReservedB > needAfterDeliveredB || nextReservedJ > needAfterDeliveredJ) &&
          options.releaseActivePickups
        ) {
          for (const b of linked.filter((x) => x.status === 'Pickup Claimed')) {
            if (nextReservedB > needAfterDeliveredB || nextReservedJ > needAfterDeliveredJ) {
              await appendReleaseActiveBundleTx(
                transactItems,
                b,
                now,
                'Released after confirmed shelter requirement reduction.',
                invAdjustMap
              )
              nextReservedB = Math.max(0, nextReservedB - (b.totalBlankets || 0))
              nextReservedJ = Math.max(0, nextReservedJ - (b.totalJackets || 0))
              releasedActive.push(b.code)
            }
          }
        }

        for (const [inventoryId, qty] of invAdjustMap.entries()) {
          transactItems.push({
            Update: {
              TableName: TABLES.INVENTORY,
              Key: { id: inventoryId },
              UpdateExpression:
                'SET reservedQty = reservedQty - :qty, availableQty = availableQty + :qty, version = version + :one',
              ConditionExpression: 'reservedQty >= :qty',
              ExpressionAttributeValues: { ':qty': qty, ':one': 1 },
            },
          })
        }

        const nextPriority = VALID_PRIORITIES.has(body.priority) ? body.priority : req.priority
        const nextNotes = body.notes !== undefined ? String(body.notes).trim() : req.notes || ''
        const nextStatus = recalcRequestStatus({
          ...req,
          requiredBlankets: nextB,
          requiredJackets: nextJ,
          reservedBlankets: nextReservedB,
          reservedJackets: nextReservedJ,
        })

        transactItems.push({
          Update: {
            TableName: TABLES.REQUESTS,
            Key: { id },
            UpdateExpression:
              'SET requiredBlankets = :rb, requiredJackets = :rj, reservedBlankets = :resB, reservedJackets = :resJ, priority = :p, notes = :n, #s = :s, updatedAt = :now, version = :nextV',
            ConditionExpression: 'version = :v',
            ExpressionAttributeNames: { '#s': 'status' },
            ExpressionAttributeValues: {
              ':rb': nextB,
              ':rj': nextJ,
              ':resB': nextReservedB,
              ':resJ': nextReservedJ,
              ':p': nextPriority,
              ':n': nextNotes,
              ':s': nextStatus,
              ':now': now,
              ':v': reqVersion,
              ':nextV': reqVersion + 1,
            },
          },
        })

        await docClient.send(new TransactWriteCommand({ TransactItems: transactItems }))
        return json(200, {
          request: {
            ...req,
            requiredBlankets: nextB,
            requiredJackets: nextJ,
            reservedBlankets: nextReservedB,
            reservedJackets: nextReservedJ,
            priority: nextPriority,
            notes: nextNotes,
            status: nextStatus,
            updatedAt: now,
            version: reqVersion + 1,
          },
          releasedUnclaimed,
          releasedActive,
        })
      }
    }

    return json(405, { message: 'Method not allowed.' })
  } catch (err) {
    return handleAwsError(err)
  }
}

import {
  GetCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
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
  uid,
} from './lib/db.mjs'

/**
 * Volunteer Pickup Management Handler.
 * CRITICAL GUARANTEE: Uses DynamoDB TransactWriteCommand with strict ConditionExpressions
 * so two concurrent volunteer claims on the same bundle can NEVER both succeed,
 * inventory availableQty can NEVER become negative, and shelter request statuses stay synchronized.
 */
export const handler = async (event) => {
  try {
    const method = getMethod(event)
    const path = getRoutePath(event)
    const bundleId = event.pathParameters?.id

    if (method === 'OPTIONS') return json(200, {})

    // GET /bundles — List all bundles (claimable + active + completed)
    if (method === 'GET' && path === '/bundles') {
      const res = await docClient.send(new ScanCommand({ TableName: TABLES.PICKUPS }))
      const items = (res.Items || []).sort((a, b) =>
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      )
      return json(200, { items })
    }

    const body = parseBody(event)
    if (!body) return json(400, { message: 'Invalid JSON request body.' })

    // ===============================================================
    // POST /pickups/{id}/claim — ATOMIC CONDITIONAL LOCK & RESERVATION
    // ===============================================================
    if (method === 'POST' && path.endsWith('/claim') && bundleId) {
      const volunteerId = String(body.volunteerId || '').trim()
      const volunteerName = String(body.volunteerName || '').trim()
      const expectedVersion = body.expectedVersion
      if (!volunteerId || !volunteerName) {
        return json(400, { message: 'volunteerId and volunteerName are required.' })
      }

      const bundleRes = await docClient.send(
        new GetCommand({ TableName: TABLES.PICKUPS, Key: { id: bundleId } })
      )
      const bundle = bundleRes.Item
      if (!bundle) return json(404, { message: 'Donation bundle not found.' })

      if (bundle.status !== 'Available') {
        return json(409, {
          code: 'ConditionalCheckFailedException',
          message: `Bundle ${bundle.code} is already ${bundle.status}${
            bundle.assignedVolunteerName ? ` by ${bundle.assignedVolunteerName}` : ''
          }. Duplicate claim blocked by conditional lock.`,
          meta: {
            currentStatus: bundle.status,
            heldBy: bundle.assignedVolunteerName || null,
            version: bundle.version || 1,
          },
        })
      }

      const now = new Date().toISOString()
      const currentVersion = bundle.version || 1
      const targetVersion =
        expectedVersion !== undefined && expectedVersion !== null
          ? Number(expectedVersion)
          : currentVersion

      if (targetVersion !== currentVersion) {
        return json(409, {
          code: 'ConditionalCheckFailedException',
          message: `Bundle ${bundle.code} was modified by another request (expected v${targetVersion}, found v${currentVersion}). Please refresh.`,
        })
      }

      const deliveryId = uid('del')
      const transactItems = [
        // 1. Conditionally lock the bundle (fails atomically if status != Available OR version changed)
        {
          Update: {
            TableName: TABLES.PICKUPS,
            Key: { id: bundleId },
            UpdateExpression:
              'SET #s = :claimed, stockReserved = :true, assignedVolunteerId = :vid, assignedVolunteerName = :vname, claimedAt = :now, version = :nextVersion',
            ConditionExpression: '#s = :avail AND version = :expectedVersion',
            ExpressionAttributeNames: { '#s': 'status' },
            ExpressionAttributeValues: {
              ':claimed': 'Pickup Claimed',
              ':avail': 'Available',
              ':true': true,
              ':vid': volunteerId,
              ':vname': volunteerName,
              ':now': now,
              ':expectedVersion': targetVersion,
              ':nextVersion': targetVersion + 1,
            },
          },
        },
      ]

      // 2. Atomically move each aggregated inventory batch: availableQty -= q, reservedQty += q
      for (const item of aggregateBundleItems(bundle.items)) {
        transactItems.push({
          Update: {
            TableName: TABLES.INVENTORY,
            Key: { id: item.inventoryId },
            UpdateExpression:
              'SET availableQty = availableQty - :qty, reservedQty = reservedQty + :qty, version = version + :one',
            ConditionExpression: 'availableQty >= :qty',
            ExpressionAttributeValues: {
              ':qty': item.quantity,
              ':one': 1,
            },
          },
        })
      }

      // 3. Increment reserved counters & recalculate status on linked shelter request
      if (bundle.requestId) {
        const reqRes = await docClient.send(
          new GetCommand({ TableName: TABLES.REQUESTS, Key: { id: bundle.requestId } })
        )
        const req = reqRes.Item
        if (req) {
          const nextReqStatus = recalcRequestStatus({
            ...req,
            reservedBlankets: (req.reservedBlankets || 0) + (bundle.totalBlankets || 0),
            reservedJackets: (req.reservedJackets || 0) + (bundle.totalJackets || 0),
          })
          transactItems.push({
            Update: {
              TableName: TABLES.REQUESTS,
              Key: { id: bundle.requestId },
              UpdateExpression:
                'SET reservedBlankets = reservedBlankets + :b, reservedJackets = reservedJackets + :j, #rs = :rs, updatedAt = :now, version = version + :one',
              ConditionExpression: 'version = :reqV AND #rs <> :cancelled',
              ExpressionAttributeNames: { '#rs': 'status' },
              ExpressionAttributeValues: {
                ':b': bundle.totalBlankets || 0,
                ':j': bundle.totalJackets || 0,
                ':rs': nextReqStatus,
                ':cancelled': 'Cancelled',
                ':reqV': req.version || 1,
                ':now': now,
                ':one': 1,
              },
            },
          })
        }
      }

      // 4. Create delivery audit trail row atomically
      const delivery = {
        id: deliveryId,
        bundleId: bundle.id,
        bundleCode: bundle.code,
        centreId: bundle.centreId,
        shelterId: bundle.shelterId,
        requestId: bundle.requestId || null,
        volunteerId,
        volunteerName,
        blankets: bundle.totalBlankets || 0,
        jackets: bundle.totalJackets || 0,
        status: 'Pickup Claimed',
        eta: 'Today, ~2 hrs',
        notes: `Atomically claimed by ${volunteerName}. Stock locked in reserved pool.`,
        timeline: [
          { status: 'Reserved', at: now, note: `DynamoDB TransactWrite verified (v${targetVersion + 1})` },
          { status: 'Pickup Claimed', at: now, note: `Claimed by ${volunteerName}` },
        ],
      }
      transactItems.push({
        Put: {
          TableName: TABLES.DELIVERIES,
          Item: delivery,
          ConditionExpression: 'attribute_not_exists(id)',
        },
      })

      await docClient.send(new TransactWriteCommand({ TransactItems: transactItems }))

      return json(200, {
        bundle: {
          ...bundle,
          status: 'Pickup Claimed',
          stockReserved: true,
          assignedVolunteerId: volunteerId,
          assignedVolunteerName: volunteerName,
          claimedAt: now,
          version: targetVersion + 1,
        },
        delivery,
      })
    }

    // ===============================================================
    // PUT /pickups/{id}/status — TRANSIT / DELIVERED / CANCELLED
    // ===============================================================
    if (method === 'PUT' && path.endsWith('/status') && bundleId) {
      const nextStatus = body.status
      const note = String(body.note || '').trim()
      const bundleRes = await docClient.send(
        new GetCommand({ TableName: TABLES.PICKUPS, Key: { id: bundleId } })
      )
      const bundle = bundleRes.Item
      if (!bundle) return json(404, { message: 'Bundle not found.' })

      const delQuery = await docClient.send(
        new QueryCommand({
          TableName: TABLES.DELIVERIES,
          IndexName: 'bundleId-index',
          KeyConditionExpression: 'bundleId = :bid',
          ExpressionAttributeValues: { ':bid': bundleId },
        })
      )
      const activeDelivery = (delQuery.Items || []).find((d) => d.status !== 'Cancelled')
      const now = new Date().toISOString()
      const bundleVersion = bundle.version || 1

      if (nextStatus === 'In Transit') {
        if (bundle.status !== 'Pickup Claimed') {
          return json(409, { message: `Cannot move bundle from ${bundle.status} to In Transit.` })
        }
        const tx = [
          {
            Update: {
              TableName: TABLES.PICKUPS,
              Key: { id: bundleId },
              UpdateExpression: 'SET #s = :transit, version = :nextV',
              ConditionExpression: '#s = :claimed AND version = :expectedV',
              ExpressionAttributeNames: { '#s': 'status' },
              ExpressionAttributeValues: {
                ':transit': 'In Transit',
                ':claimed': 'Pickup Claimed',
                ':expectedV': bundleVersion,
                ':nextV': bundleVersion + 1,
              },
            },
          },
        ]
        if (activeDelivery) {
          tx.push({
            Update: {
              TableName: TABLES.DELIVERIES,
              Key: { id: activeDelivery.id },
              UpdateExpression: 'SET #s = :transit, eta = :eta, timeline = list_append(timeline, :evt)',
              ExpressionAttributeNames: { '#s': 'status' },
              ExpressionAttributeValues: {
                ':transit': 'In Transit',
                ':eta': 'Arriving in ~35 mins',
                ':evt': [{ status: 'In Transit', at: now, note: note || `${bundle.assignedVolunteerName} departed collection hub.` }],
              },
            },
          })
        }
        await docClient.send(new TransactWriteCommand({ TransactItems: tx }))
        return json(200, { bundle: { ...bundle, status: 'In Transit', version: bundleVersion + 1 } })
      }

      if (nextStatus === 'Delivered') {
        if (bundle.status !== 'Pickup Claimed' && bundle.status !== 'In Transit') {
          return json(409, { message: `Cannot complete delivery from status ${bundle.status}.` })
        }
        const tx = [
          {
            Update: {
              TableName: TABLES.PICKUPS,
              Key: { id: bundleId },
              UpdateExpression: 'SET #s = :del, stockReserved = :false, deliveredAt = :now, version = :nextV',
              ConditionExpression: '#s IN (:claimed, :transit) AND version = :expectedV',
              ExpressionAttributeNames: { '#s': 'status' },
              ExpressionAttributeValues: {
                ':del': 'Delivered',
                ':claimed': 'Pickup Claimed',
                ':transit': 'In Transit',
                ':false': false,
                ':now': now,
                ':expectedV': bundleVersion,
                ':nextV': bundleVersion + 1,
              },
            },
          },
        ]

        for (const item of aggregateBundleItems(bundle.items)) {
          tx.push({
            Update: {
              TableName: TABLES.INVENTORY,
              Key: { id: item.inventoryId },
              UpdateExpression:
                'SET reservedQty = reservedQty - :qty, deliveredQty = deliveredQty + :qty, version = version + :one',
              ConditionExpression: 'reservedQty >= :qty',
              ExpressionAttributeValues: { ':qty': item.quantity, ':one': 1 },
            },
          })
        }

        if (bundle.requestId) {
          const reqRes = await docClient.send(
            new GetCommand({ TableName: TABLES.REQUESTS, Key: { id: bundle.requestId } })
          )
          const req = reqRes.Item
          if (req) {
            const nextResB = Math.max(0, (req.reservedBlankets || 0) - (bundle.totalBlankets || 0))
            const nextResJ = Math.max(0, (req.reservedJackets || 0) - (bundle.totalJackets || 0))
            const nextFulB = (req.fulfilledBlankets || 0) + (bundle.totalBlankets || 0)
            const nextFulJ = (req.fulfilledJackets || 0) + (bundle.totalJackets || 0)
            const nextReqStatus = recalcRequestStatus({
              ...req,
              reservedBlankets: nextResB,
              reservedJackets: nextResJ,
              fulfilledBlankets: nextFulB,
              fulfilledJackets: nextFulJ,
            })

            tx.push({
              Update: {
                TableName: TABLES.REQUESTS,
                Key: { id: bundle.requestId },
                UpdateExpression:
                  'SET reservedBlankets = reservedBlankets - :b, reservedJackets = reservedJackets - :j, fulfilledBlankets = fulfilledBlankets + :b, fulfilledJackets = fulfilledJackets + :j, #rs = :rs, updatedAt = :now, version = version + :one',
                ConditionExpression: 'reservedBlankets >= :b AND reservedJackets >= :j AND version = :reqV',
                ExpressionAttributeNames: { '#rs': 'status' },
                ExpressionAttributeValues: {
                  ':b': bundle.totalBlankets || 0,
                  ':j': bundle.totalJackets || 0,
                  ':rs': nextReqStatus,
                  ':reqV': req.version || 1,
                  ':now': now,
                  ':one': 1,
                },
              },
            })
          }
        }

        if (activeDelivery) {
          tx.push({
            Update: {
              TableName: TABLES.DELIVERIES,
              Key: { id: activeDelivery.id },
              UpdateExpression: 'SET #s = :del, eta = :eta, notes = :n, timeline = list_append(timeline, :evt)',
              ExpressionAttributeNames: { '#s': 'status' },
              ExpressionAttributeValues: {
                ':del': 'Delivered',
                ':eta': 'Delivered',
                ':n': note || 'Receipt confirmed by shelter intake.',
                ':evt': [{ status: 'Delivered', at: now, note: note || 'Receipt confirmed by shelter intake.' }],
              },
            },
          })
        }

        await docClient.send(new TransactWriteCommand({ TransactItems: tx }))
        return json(200, {
          bundle: { ...bundle, status: 'Delivered', stockReserved: false, deliveredAt: now, version: bundleVersion + 1 },
        })
      }

      if (nextStatus === 'Cancelled') {
        if (bundle.status === 'Available') {
          await docClient.send(
            new TransactWriteCommand({
              TransactItems: [
                {
                  Update: {
                    TableName: TABLES.PICKUPS,
                    Key: { id: bundleId },
                    UpdateExpression: 'SET #s = :c, version = :nextV',
                    ConditionExpression: '#s = :avail AND version = :expectedV',
                    ExpressionAttributeNames: { '#s': 'status' },
                    ExpressionAttributeValues: {
                      ':c': 'Cancelled',
                      ':avail': 'Available',
                      ':expectedV': bundleVersion,
                      ':nextV': bundleVersion + 1,
                    },
                  },
                },
              ],
            })
          )
          return json(200, { bundle: { ...bundle, status: 'Cancelled', version: bundleVersion + 1 } })
        }

        if (bundle.status !== 'Pickup Claimed') {
          return json(409, {
            message: 'Only unclaimed or claimed (not yet in-transit) pickups can be cancelled.',
          })
        }

        const tx = [
          {
            Update: {
              TableName: TABLES.PICKUPS,
              Key: { id: bundleId },
              UpdateExpression:
                'SET #s = :avail, stockReserved = :false, assignedVolunteerId = :null, assignedVolunteerName = :null, claimedAt = :null, version = :nextV',
              ConditionExpression: '#s = :claimed AND version = :expectedV',
              ExpressionAttributeNames: { '#s': 'status' },
              ExpressionAttributeValues: {
                ':avail': 'Available',
                ':claimed': 'Pickup Claimed',
                ':false': false,
                ':null': null,
                ':expectedV': bundleVersion,
                ':nextV': bundleVersion + 1,
              },
            },
          },
        ]

        for (const item of aggregateBundleItems(bundle.items)) {
          tx.push({
            Update: {
              TableName: TABLES.INVENTORY,
              Key: { id: item.inventoryId },
              UpdateExpression:
                'SET reservedQty = reservedQty - :qty, availableQty = availableQty + :qty, version = version + :one',
              ConditionExpression: 'reservedQty >= :qty',
              ExpressionAttributeValues: { ':qty': item.quantity, ':one': 1 },
            },
          })
        }

        if (bundle.requestId) {
          const reqRes = await docClient.send(
            new GetCommand({ TableName: TABLES.REQUESTS, Key: { id: bundle.requestId } })
          )
          const req = reqRes.Item
          if (req) {
            const nextResB = Math.max(0, (req.reservedBlankets || 0) - (bundle.totalBlankets || 0))
            const nextResJ = Math.max(0, (req.reservedJackets || 0) - (bundle.totalJackets || 0))
            const nextReqStatus = recalcRequestStatus({
              ...req,
              reservedBlankets: nextResB,
              reservedJackets: nextResJ,
            })
            tx.push({
              Update: {
                TableName: TABLES.REQUESTS,
                Key: { id: bundle.requestId },
                UpdateExpression:
                  'SET reservedBlankets = reservedBlankets - :b, reservedJackets = reservedJackets - :j, #rs = :rs, updatedAt = :now, version = version + :one',
                ConditionExpression: 'reservedBlankets >= :b AND reservedJackets >= :j AND version = :reqV',
                ExpressionAttributeNames: { '#rs': 'status' },
                ExpressionAttributeValues: {
                  ':b': bundle.totalBlankets || 0,
                  ':j': bundle.totalJackets || 0,
                  ':rs': nextReqStatus,
                  ':reqV': req.version || 1,
                  ':now': now,
                  ':one': 1,
                },
              },
            })
          }
        }

        if (activeDelivery) {
          tx.push({
            Update: {
              TableName: TABLES.DELIVERIES,
              Key: { id: activeDelivery.id },
              UpdateExpression: 'SET #s = :c, eta = :eta, timeline = list_append(timeline, :evt)',
              ExpressionAttributeNames: { '#s': 'status' },
              ExpressionAttributeValues: {
                ':c': 'Cancelled',
                ':eta': 'Cancelled',
                ':evt': [{ status: 'Cancelled', at: now, note: note || 'Released back to available stock.' }],
              },
            },
          })
        }

        await docClient.send(new TransactWriteCommand({ TransactItems: tx }))
        return json(200, {
          bundle: { ...bundle, status: 'Available', stockReserved: false, assignedVolunteerId: null, assignedVolunteerName: null, claimedAt: null, version: bundleVersion + 1 },
        })
      }

      return json(400, { message: `Unsupported status transition: ${nextStatus}` })
    }

    return json(405, { message: 'Method not allowed.' })
  } catch (err) {
    return handleAwsError(err)
  }
}

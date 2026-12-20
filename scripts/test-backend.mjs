// Automated end-to-end test suite for all 6 AWS Lambda handlers.
// Uses a strict in-memory DynamoDB double with atomic TransactWrite rollback
// and real ConditionExpression evaluation (zero AWS credentials required).
import assert from 'node:assert/strict'
import { __setDocClient } from '../aws/lambda/lib/db.mjs'
import { handler as centresHandler } from '../aws/lambda/centres.mjs'
import { handler as inventoryHandler } from '../aws/lambda/inventory.mjs'
import { handler as sheltersHandler } from '../aws/lambda/shelters.mjs'
import { handler as pickupsHandler } from '../aws/lambda/pickups.mjs'
import { handler as deliveriesHandler } from '../aws/lambda/deliveries.mjs'
import { handler as analyticsHandler } from '../aws/lambda/analytics.mjs'

process.env.CENTRES_TABLE = 'BlanketRun-CollectionCentres-test'
process.env.INVENTORY_TABLE = 'BlanketRun-Inventory-test'
process.env.SHELTERS_TABLE = 'BlanketRun-Shelters-test'
process.env.REQUESTS_TABLE = 'BlanketRun-ShelterRequests-test'
process.env.PICKUPS_TABLE = 'BlanketRun-PickupClaims-test'
process.env.DELIVERIES_TABLE = 'BlanketRun-Deliveries-test'
process.env.AWS_REGION = 'ap-south-1'

function createInMemoryDynamo() {
  const tables = new Map()
  const getTable = (name) => {
    if (!tables.has(name)) tables.set(name, new Map())
    return tables.get(name)
  }
  const clone = (v) => (v === undefined ? undefined : structuredClone(v))

  function resolveVal(token, values) {
    if (token in values) return values[token]
    return token
  }
  function resolveName(token, names) {
    return names?.[token] || token
  }

  function evalSingle(clause, item, names = {}, values = {}) {
    clause = clause.trim()
    let m
    if ((m = clause.match(/^attribute_not_exists\((\w+)\)$/))) {
      return !item || !(resolveName(m[1], names) in item)
    }
    if ((m = clause.match(/^attribute_exists\((\w+)\)$/))) {
      return Boolean(item) && resolveName(m[1], names) in item
    }
    if ((m = clause.match(/^([#\w]+)\s+IN\s*\(([^)]+)\)$/))) {
      if (!item) return false
      const left = item[resolveName(m[1], names)]
      const list = m[2].split(',').map((t) => resolveVal(t.trim(), values))
      return list.includes(left)
    }
    if ((m = clause.match(/^([#\w]+)\s*(=|<>|>=|<=|>|<)\s*([:\w]+)$/))) {
      if (!item) return false
      const left = item[resolveName(m[1], names)]
      const right = resolveVal(m[3], values)
      switch (m[2]) {
        case '=': return left === right
        case '<>': return left !== right
        case '>=': return left >= right
        case '<=': return left <= right
        case '>': return left > right
        case '<': return left < right
      }
    }
    throw new Error(`Unsupported ConditionExpression clause in test double: ${clause}`)
  }

  function evalCondition(expr, item, names, values) {
    if (!expr) return true
    return expr.split(/\s+AND\s+/i).every((clause) => evalSingle(clause, item, names, values))
  }

  function applyUpdate(item, expr, names = {}, values = {}) {
    const body = expr.replace(/^\s*SET\s+/i, '')
    const assignments = []
    let cur = ''
    let depth = 0
    for (const ch of body) {
      if (ch === '(') depth += 1
      if (ch === ')') depth -= 1
      if (ch === ',' && depth === 0) {
        assignments.push(cur.trim())
        cur = ''
      } else {
        cur += ch
      }
    }
    if (cur.trim()) assignments.push(cur.trim())

    const next = clone(item) || {}
    for (const a of assignments) {
      const idx = a.indexOf('=')
      const attr = resolveName(a.slice(0, idx).trim(), names)
      const rhs = a.slice(idx + 1).trim()
      let m
      if ((m = rhs.match(/^list_append\(([#\w]+),\s*([:\w]+)\)$/))) {
        const arr = clone(next[resolveName(m[1], names)] || [])
        next[attr] = [...arr, ...clone(values[m[2]])]
      } else if ((m = rhs.match(/^([#\w]+)\s*\+\s*([:\w]+)$/))) {
        next[attr] = (next[resolveName(m[1], names)] || 0) + values[m[2]]
      } else if ((m = rhs.match(/^([#\w]+)\s*-\s*([:\w]+)$/))) {
        next[attr] = (next[resolveName(m[1], names)] || 0) - values[m[2]]
      } else {
        next[attr] = clone(values[rhs])
      }
    }
    return next
  }

  function failConditional() {
    const err = new Error('ConditionalCheckFailedException')
    err.name = 'ConditionalCheckFailedException'
    return err
  }

  return {
    async send(cmd) {
      const name = cmd.constructor?.name
      const inp = cmd.input

      if (name === 'ScanCommand') {
        return { Items: Array.from(getTable(inp.TableName).values()).map(clone) }
      }
      if (name === 'GetCommand') {
        return { Item: clone(getTable(inp.TableName).get(inp.Key.id)) }
      }
      if (name === 'QueryCommand') {
        const all = Array.from(getTable(inp.TableName).values())
        const m = inp.KeyConditionExpression.match(/^(\w+)\s*=\s*(:\w+)$/)
        const key = m[1]
        const val = inp.ExpressionAttributeValues[m[2]]
        return { Items: all.filter((i) => i[key] === val).map(clone) }
      }
      if (name === 'PutCommand') {
        const tbl = getTable(inp.TableName)
        const existing = tbl.get(inp.Item.id)
        if (!evalCondition(inp.ConditionExpression, existing, inp.ExpressionAttributeNames, inp.ExpressionAttributeValues)) {
          throw failConditional()
        }
        tbl.set(inp.Item.id, clone(inp.Item))
        return {}
      }
      if (name === 'UpdateCommand') {
        const tbl = getTable(inp.TableName)
        const existing = tbl.get(inp.Key.id)
        if (!evalCondition(inp.ConditionExpression, existing, inp.ExpressionAttributeNames, inp.ExpressionAttributeValues)) {
          throw failConditional()
        }
        const next = applyUpdate(existing, inp.UpdateExpression, inp.ExpressionAttributeNames, inp.ExpressionAttributeValues)
        next.id = inp.Key.id
        tbl.set(inp.Key.id, next)
        return { Attributes: clone(next) }
      }
      if (name === 'TransactWriteCommand') {
        // Atomic snapshot + commit/rollback
        const staged = new Map()
        const keyOf = (t, id) => `${t}::${id}`
        const readCurrent = (t, id) => {
          const k = keyOf(t, id)
          return staged.has(k) ? staged.get(k) : getTable(t).get(id)
        }

        for (const op of inp.TransactItems) {
          if (op.Put) {
            const { TableName, Item, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues } = op.Put
            const cur = readCurrent(TableName, Item.id)
            if (!evalCondition(ConditionExpression, cur, ExpressionAttributeNames, ExpressionAttributeValues)) {
              const err = new Error('TransactionCanceledException')
              err.name = 'TransactionCanceledException'
              throw err
            }
            staged.set(keyOf(TableName, Item.id), clone(Item))
          } else if (op.Update) {
            const { TableName, Key, UpdateExpression, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues } = op.Update
            const cur = readCurrent(TableName, Key.id)
            if (!evalCondition(ConditionExpression, cur, ExpressionAttributeNames, ExpressionAttributeValues)) {
              const err = new Error('TransactionCanceledException')
              err.name = 'TransactionCanceledException'
              throw err
            }
            const next = applyUpdate(cur, UpdateExpression, ExpressionAttributeNames, ExpressionAttributeValues)
            next.id = Key.id
            staged.set(keyOf(TableName, Key.id), next)
          }
        }
        for (const [k, v] of staged.entries()) {
          const [t, id] = k.split('::')
          getTable(t).set(id, v)
        }
        return {}
      }
      throw new Error(`Unsupported command in test double: ${name}`)
    },
  }
}

function makeEvent(method, path, body = null, pathParameters = {}, queryStringParameters = {}, stage = 'prod') {
  return {
    rawPath: `/${stage}${path}`,
    requestContext: { http: { method }, stage },
    pathParameters,
    queryStringParameters,
    body: body ? JSON.stringify(body) : undefined,
  }
}

async function call(handler, method, path, body = null, pathParameters = {}, query = {}) {
  const res = await handler(makeEvent(method, path, body, pathParameters, query))
  return { status: res.statusCode, data: JSON.parse(res.body || '{}') }
}

async function main() {
  __setDocClient(createInMemoryDynamo())
  console.log('Testing AWS Lambda handlers end-to-end (with stage prefix /prod)...')

  // 1. Health & Empty Analytics (must report 0 active volunteers, NO fake data!)
  const health = await call(analyticsHandler, 'GET', '/health')
  assert.equal(health.status, 200)
  assert.equal(health.data.service, 'blanket-run-api')
  assert.equal(health.data.region, 'ap-south-1')
  console.log('  OK GET /health (stage prefix stripped)')

  const emptyDash = await call(analyticsHandler, 'GET', '/analytics/dashboard')
  assert.equal(emptyDash.status, 200)
  assert.equal(emptyDash.data.kpis.activeVolunteers, 0)
  assert.equal(emptyDash.data.volunteers.length, 0)
  console.log('  OK Empty DynamoDB returns 0 fake volunteers')

  // 2. Collection Centre CRUD
  const cRes = await call(centresHandler, 'POST', '/centres', {
    name: 'Central Hub',
    address: '100 Main St',
    city: 'Mumbai',
    capacity: 200,
  })
  assert.equal(cRes.status, 201)
  const centreId = cRes.data.id

  const cUpdate = await call(centresHandler, 'PUT', `/centres/${centreId}`, { capacity: 350 }, { id: centreId })
  assert.equal(cUpdate.status, 200)
  assert.equal(cUpdate.data.capacity, 350)
  console.log('  OK Collection Centre POST & PUT')

  // 3. Inventory CRUD & validation
  const badQty = await call(inventoryHandler, 'POST', '/inventory', {
    centreId,
    itemType: 'Blanket',
    quantity: -5,
  })
  assert.equal(badQty.status, 400)

  const bInv = await call(inventoryHandler, 'POST', '/inventory', {
    centreId,
    itemType: 'Blanket',
    label: 'Wool Blankets',
    quantity: 50,
    condition: 'New',
  })
  assert.equal(bInv.status, 201)

  const jInv = await call(inventoryHandler, 'POST', '/inventory', {
    centreId,
    itemType: 'Jacket',
    label: 'Winter Parkas',
    quantity: 30,
    condition: 'Good',
  })
  assert.equal(jInv.status, 201)
  console.log('  OK Inventory validation & donation logging')

  // 4. Shelter & Request CRUD
  const shRes = await call(sheltersHandler, 'POST', '/shelters', {
    name: 'Harborview Shelter',
    location: '19 Pier Rd',
    bedCapacity: 100,
  })
  assert.equal(shRes.status, 201)
  const shelterId = shRes.data.id

  const shUpd = await call(sheltersHandler, 'PUT', `/shelters/${shelterId}`, { bedCapacity: 120 }, { id: shelterId })
  assert.equal(shUpd.status, 200)
  assert.equal(shUpd.data.bedCapacity, 120)

  const reqRes = await call(sheltersHandler, 'POST', '/requests', {
    shelterId,
    requiredBlankets: 40,
    requiredJackets: 20,
    priority: 'Critical',
    notes: 'Cold snap alert',
  })
  assert.equal(reqRes.status, 201)
  const requestId = reqRes.data.id
  console.log('  OK Shelter & Request creation')

  // 5. Publish Bundle
  const bndRes = await call(inventoryHandler, 'POST', '/bundles', {
    centreId,
    shelterId,
    requestId,
    blankets: 25,
    jackets: 15,
    priority: 'Critical',
  })
  assert.equal(bndRes.status, 201)
  const bundleId = bndRes.data.id
  console.log('  OK Bundle created from available stock')

  // 6. Race Condition Test (two simultaneous claims on exact same version!)
  const [r1, r2] = await Promise.all([
    call(pickupsHandler, 'POST', `/pickups/${bundleId}/claim`, {
      volunteerId: 'vol-a',
      volunteerName: 'Maya Patel',
      expectedVersion: 1,
    }, { id: bundleId }),
    call(pickupsHandler, 'POST', `/pickups/${bundleId}/claim`, {
      volunteerId: 'vol-b',
      volunteerName: 'Devon Brooks',
      expectedVersion: 1,
    }, { id: bundleId }),
  ])
  const statuses = [r1.status, r2.status].sort()
  assert.deepEqual(statuses, [200, 409])
  console.log('  OK Concurrent pickup race test: exactly 1×200 OK, 1×409 Conflict')

  // Verify request status updated to Partially Fulfilled after claim
  const reqsAfterClaim = await call(sheltersHandler, 'GET', '/requests')
  assert.equal(reqsAfterClaim.data.items[0].status, 'Partially Fulfilled')
  assert.equal(reqsAfterClaim.data.items[0].reservedBlankets, 25)
  console.log('  OK Shelter request synchronized to Partially Fulfilled on claim')

  // Verify inventory cannot be reduced below reservedQty
  const invGuard = await call(inventoryHandler, 'PUT', `/inventory/${bInv.data.id}`, { quantity: 10 }, { id: bInv.data.id })
  assert.equal(invGuard.status, 409)
  console.log('  OK Blocked reducing inventory below reserved stock (409)')

  // 7. Shelter Requirement Preview & Safe Active Pickup Release
  const prev = await call(sheltersHandler, 'GET', `/requests/${requestId}/preview`, null, { id: requestId }, { blankets: '10', jackets: '5' })
  assert.equal(prev.status, 200)
  assert.equal(prev.data.activePickupsCount, 1)
  assert.equal(prev.data.excessReserved.blankets, 15)

  const reduced = await call(
    sheltersHandler,
    'PUT',
    `/requests/${requestId}`,
    { requiredBlankets: 10, requiredJackets: 5, options: { releaseActivePickups: true } },
    { id: requestId }
  )
  assert.equal(reduced.status, 200)
  assert.equal(reduced.data.releasedActive.length, 1)
  console.log('  OK Requirement reduction with confirmed release restored stock cleanly')

  // Restore requirement, re-claim, transit, and deliver!
  await call(sheltersHandler, 'PUT', `/requests/${requestId}`, { requiredBlankets: 25, requiredJackets: 15 }, { id: requestId })
  const reclaim = await call(pickupsHandler, 'POST', `/pickups/${bundleId}/claim`, {
    volunteerId: 'vol-a',
    volunteerName: 'Maya Patel',
    expectedVersion: 3,
  }, { id: bundleId })
  assert.equal(reclaim.status, 200)

  const transit = await call(pickupsHandler, 'PUT', `/pickups/${bundleId}/status`, { status: 'In Transit' }, { id: bundleId })
  assert.equal(transit.status, 200)

  const delivered = await call(pickupsHandler, 'PUT', `/pickups/${bundleId}/status`, { status: 'Delivered' }, { id: bundleId })
  assert.equal(delivered.status, 200)

  // Verify final request is Fulfilled, inventory invariant holds, and analytics matches!
  const finalReqs = await call(sheltersHandler, 'GET', '/requests')
  assert.equal(finalReqs.data.items[0].status, 'Fulfilled')
  assert.equal(finalReqs.data.items[0].fulfilledBlankets, 25)
  assert.equal(finalReqs.data.items[0].fulfilledJackets, 15)

  const finalInv = await call(inventoryHandler, 'GET', '/inventory')
  for (const item of finalInv.data.items) {
    assert.equal(item.quantity, item.availableQty + item.reservedQty + item.deliveredQty)
  }

  const dels = await call(deliveriesHandler, 'GET', '/deliveries')
  assert.ok(dels.data.items.some((d) => d.status === 'Delivered'))

  const finalDash = await call(analyticsHandler, 'GET', '/analytics/dashboard')
  assert.equal(finalDash.data.kpis.completedDeliveries, 1)
  assert.equal(finalDash.data.kpis.deliveredStock, 40)
  assert.equal(finalDash.data.kpis.activeVolunteers, 1)
  assert.equal(finalDash.data.volunteers[0].name, 'Maya Patel')
  assert.equal(finalDash.data.charts.trends.length, 7)
  console.log('  OK Full flow Centre -> Inventory -> Request -> Claim -> Transit -> Delivered -> Analytics')

  console.log('ALL AWS LAMBDA END-TO-END TESTS PASSED!')
}

main().catch((err) => {
  console.error('LAMBDA TEST FAILED:', err)
  process.exit(1)
})

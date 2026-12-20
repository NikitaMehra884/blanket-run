import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import crypto from 'node:crypto'

const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-south-1'
const client = new DynamoDBClient({ region })

let activeDocClient = DynamoDBDocumentClient.from(client, {
  marshallOptions: {
    removeUndefinedValues: true,
    convertEmptyValues: false,
  },
})

// Allows automated unit tests to inject a deterministic in-memory DynamoDB double.
export function __setDocClient(mockClient) {
  activeDocClient = mockClient
}

export function getDocClient() {
  return activeDocClient
}

export const docClient = {
  send(command) {
    return activeDocClient.send(command)
  },
}

export function getTables() {
  return {
    CENTRES: process.env.CENTRES_TABLE,
    INVENTORY: process.env.INVENTORY_TABLE,
    SHELTERS: process.env.SHELTERS_TABLE,
    REQUESTS: process.env.REQUESTS_TABLE,
    PICKUPS: process.env.PICKUPS_TABLE,
    DELIVERIES: process.env.DELIVERIES_TABLE,
  }
}

export const TABLES = new Proxy(
  {},
  {
    get(_target, prop) {
      return getTables()[prop]
    },
  }
)

export function getCorsHeaders() {
  const allowedOrigin = process.env.ALLOWED_ORIGIN || '*'
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Amz-Date',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  }
}

export function json(statusCode, body) {
  return {
    statusCode,
    headers: getCorsHeaders(),
    body: JSON.stringify(body),
  }
}

export function getMethod(event) {
  return (event?.requestContext?.http?.method || event?.httpMethod || '').toUpperCase()
}

// Strips API Gateway HTTP API stage prefix (e.g. /prod/bundles -> /bundles) cleanly.
export function getRoutePath(event) {
  let raw = event?.rawPath || event?.path || '/'
  const stage = event?.requestContext?.stage
  if (stage && stage !== '$default' && raw.startsWith(`/${stage}/`)) {
    raw = raw.slice(stage.length + 1)
  } else if (stage && stage !== '$default' && raw === `/${stage}`) {
    raw = '/'
  }
  return raw.replace(/\/+$/, '') || '/'
}

export function parseBody(event) {
  if (!event?.body) return {}
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body
    return typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    return null
  }
}

export function uid(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`
}

export function toNonNegativeInt(value, fallback = NaN) {
  if (value === undefined || value === null || value === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) return NaN
  return n
}

export function toPositiveInt(value) {
  const n = toNonNegativeInt(value)
  return Number.isInteger(n) && n > 0 ? n : NaN
}

export function recalcRequestStatus(req) {
  if (req.status === 'Cancelled') return 'Cancelled'
  const bMet = (req.fulfilledBlankets || 0) >= (req.requiredBlankets || 0)
  const jMet = (req.fulfilledJackets || 0) >= (req.requiredJackets || 0)
  if (bMet && jMet && ((req.requiredBlankets || 0) > 0 || (req.requiredJackets || 0) > 0)) {
    return 'Fulfilled'
  }
  if (
    (req.fulfilledBlankets || 0) > 0 ||
    (req.fulfilledJackets || 0) > 0 ||
    (req.reservedBlankets || 0) > 0 ||
    (req.reservedJackets || 0) > 0
  ) {
    return 'Partially Fulfilled'
  }
  return 'Pending'
}

export function aggregateBundleItems(items = []) {
  const map = new Map()
  for (const item of items) {
    if (!item?.inventoryId) continue
    const qty = Number(item.quantity || 0)
    if (qty <= 0) continue
    map.set(item.inventoryId, (map.get(item.inventoryId) || 0) + qty)
  }
  return Array.from(map.entries()).map(([inventoryId, quantity]) => ({ inventoryId, quantity }))
}

export function handleAwsError(err) {
  console.error('Lambda error:', err?.name, err?.message)
  if (
    err?.name === 'TransactionCanceledException' ||
    err?.name === 'ConditionalCheckFailedException'
  ) {
    return json(409, {
      code: 'ConditionalCheckFailedException',
      message:
        'Conflict: this record was already claimed or modified concurrently, or insufficient available stock remained. Please refresh and try again.',
    })
  }
  if (err?.name === 'ValidationException') {
    return json(400, {
      code: 'ValidationException',
      message: err?.message || 'Invalid request parameters.',
    })
  }
  return json(500, {
    code: err?.name || 'InternalServerError',
    message: err?.message || 'Unexpected server error.',
  })
}

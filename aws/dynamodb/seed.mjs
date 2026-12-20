// Idempotent, non-destructive DynamoDB seed script for Blanket Run.
// Safe to run multiple times: uses ConditionExpression: 'attribute_not_exists(id)'
// so existing production records are NEVER overwritten.
//
// Usage:
//   node aws/dynamodb/seed.mjs --dry-run
//   $env:ENV_NAME="prod"; $env:AWS_REGION="ap-south-1"; node aws/dynamodb/seed.mjs
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createSeedData } from '../../src/data/seedData.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '../..')

const args = new Set(process.argv.slice(2))
const dryRun = args.has('--dry-run')
const env = process.env.ENV_NAME || 'prod'
const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-south-1'

const seed = createSeedData()

// Ensure every inventory seed item passes the strict non-negative stock invariant before writing.
for (const item of seed.inventory) {
  const sum = item.availableQty + item.reservedQty + item.deliveredQty
  if (item.quantity !== sum || item.availableQty < 0 || item.reservedQty < 0 || item.deliveredQty < 0) {
    throw new Error(`Seed integrity failed for ${item.id}: ${item.quantity} !== ${sum}`)
  }
}

const tableMap = [
  [`BlanketRun-CollectionCentres-${env}`, seed.collectionCentres],
  [`BlanketRun-Inventory-${env}`, seed.inventory],
  [`BlanketRun-Shelters-${env}`, seed.shelters],
  [`BlanketRun-ShelterRequests-${env}`, seed.shelterRequests],
  [`BlanketRun-PickupClaims-${env}`, seed.bundles],
  [`BlanketRun-Deliveries-${env}`, seed.deliveries],
]

async function loadAwsSdk() {
  const searchRoots = [
    rootDir,
    path.join(rootDir, 'aws/lambda'),
    path.join(rootDir, 'aws/.aws-sam/build/PickupsFunction'),
  ]
  for (const base of searchRoots) {
    const req = createRequire(path.join(base, 'package.json'))
    try {
      const clientPath = req.resolve('@aws-sdk/client-dynamodb')
      const libPath = req.resolve('@aws-sdk/lib-dynamodb')
      if (existsSync(clientPath) && existsSync(libPath)) {
        const [{ DynamoDBClient }, { DynamoDBDocumentClient, PutCommand }] = await Promise.all([
          import(pathToFileURL(clientPath).href),
          import(pathToFileURL(libPath).href),
        ])
        return { DynamoDBClient, DynamoDBDocumentClient, PutCommand }
      }
    } catch {
      // try next search root
    }
  }
  throw new Error(
    'Could not locate @aws-sdk/client-dynamodb. Run `cd aws/lambda; npm.cmd install` or `sam build` first.'
  )
}

async function run() {
  if (dryRun) {
    console.log(`[DRY RUN] Validated Blanket Run seed data for region=${region}, env=${env}:`)
    for (const [tableName, items] of tableMap) {
      console.log(`  • ${tableName}: ${items.length} records (idempotent PUT, attribute_not_exists(id))`)
    }
    console.log('[DRY RUN] Zero AWS calls made. Stock invariants verified.')
    return
  }

  const { DynamoDBClient, DynamoDBDocumentClient, PutCommand } = await loadAwsSdk()
  const docClient = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
    marshallOptions: { removeUndefinedValues: true },
  })

  console.log(`Seeding Blanket Run DynamoDB tables in ${region} (env: ${env})...`)
  console.log('Mode: idempotent (existing items are preserved and skipped).')

  for (const [tableName, items] of tableMap) {
    let inserted = 0
    let skipped = 0
    for (const item of items) {
      try {
        await docClient.send(
          new PutCommand({
            TableName: tableName,
            Item: item,
            ConditionExpression: 'attribute_not_exists(id)',
          })
        )
        inserted += 1
      } catch (err) {
        if (err?.name === 'ConditionalCheckFailedException') {
          skipped += 1
        } else {
          throw err
        }
      }
    }
    console.log(`  ✓ ${tableName}: ${inserted} inserted, ${skipped} skipped (already existed)`)
  }
  console.log('Seeding complete.')
}

run().catch((err) => {
  console.error('Seed failed:', err.message || err)
  process.exit(1)
})

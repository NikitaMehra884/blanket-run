import { GetCommand, PutCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import {
  docClient,
  getMethod,
  handleAwsError,
  json,
  parseBody,
  TABLES,
  toPositiveInt,
  uid,
} from './lib/db.mjs'

export const handler = async (event) => {
  try {
    const method = getMethod(event)
    const id = event.pathParameters?.id

    if (method === 'OPTIONS') return json(200, {})

    if (method === 'GET') {
      const result = await docClient.send(new ScanCommand({ TableName: TABLES.CENTRES }))
      const items = (result.Items || []).sort((a, b) =>
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      )
      return json(200, { items })
    }

    const body = parseBody(event)
    if (!body) return json(400, { message: 'Invalid JSON request body.' })

    if (method === 'POST') {
      const name = String(body.name || '').trim()
      const address = String(body.address || '').trim()
      const capacity = toPositiveInt(body.capacity ?? 300)
      if (!name || !address) return json(400, { message: 'Centre name and address are required.' })
      if (!Number.isFinite(capacity)) {
        return json(400, { message: 'Capacity must be a positive whole number.' })
      }

      const item = {
        id: uid('ctr'),
        name,
        address,
        city: String(body.city || 'Metro Area').trim(),
        coordinator: String(body.coordinator || 'Unassigned').trim(),
        phone: String(body.phone || '—').trim(),
        hours: String(body.hours || 'Mon–Sun · 9:00 AM – 6:00 PM').trim(),
        capacity,
        status: body.status === 'Maintenance' ? 'Maintenance' : 'Operational',
        createdAt: new Date().toISOString(),
      }

      await docClient.send(
        new PutCommand({
          TableName: TABLES.CENTRES,
          Item: item,
          ConditionExpression: 'attribute_not_exists(id)',
        })
      )
      return json(201, item)
    }

    if (method === 'PUT' && id) {
      const existing = await docClient.send(
        new GetCommand({ TableName: TABLES.CENTRES, Key: { id } })
      )
      if (!existing.Item) return json(404, { message: 'Collection centre not found.' })

      const capacity = toPositiveInt(body.capacity ?? existing.Item.capacity)
      if (!Number.isFinite(capacity)) {
        return json(400, { message: 'Capacity must be a positive whole number.' })
      }
      const name = String(body.name ?? existing.Item.name).trim()
      const address = String(body.address ?? existing.Item.address).trim()
      if (!name || !address) return json(400, { message: 'Centre name and address cannot be empty.' })

      const updated = await docClient.send(
        new UpdateCommand({
          TableName: TABLES.CENTRES,
          Key: { id },
          UpdateExpression:
            'SET #n = :name, address = :address, city = :city, coordinator = :coordinator, phone = :phone, hours = :hours, capacity = :capacity, #s = :status',
          ConditionExpression: 'attribute_exists(id)',
          ExpressionAttributeNames: { '#n': 'name', '#s': 'status' },
          ExpressionAttributeValues: {
            ':name': name,
            ':address': address,
            ':city': String(body.city ?? existing.Item.city).trim(),
            ':coordinator': String(body.coordinator ?? existing.Item.coordinator).trim(),
            ':phone': String(body.phone ?? existing.Item.phone).trim(),
            ':hours': String(body.hours ?? existing.Item.hours).trim(),
            ':capacity': capacity,
            ':status': body.status === 'Maintenance' ? 'Maintenance' : body.status === 'Operational' ? 'Operational' : existing.Item.status,
          },
          ReturnValues: 'ALL_NEW',
        })
      )
      return json(200, updated.Attributes)
    }

    return json(405, { message: 'Method not allowed.' })
  } catch (err) {
    return handleAwsError(err)
  }
}

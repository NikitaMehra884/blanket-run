import { ScanCommand } from '@aws-sdk/lib-dynamodb'
import { docClient, getMethod, handleAwsError, json, TABLES } from './lib/db.mjs'

export const handler = async (event) => {
  try {
    const method = getMethod(event)
    if (method === 'OPTIONS') return json(200, {})
    if (method !== 'GET') return json(405, { message: 'Method not allowed.' })

    const res = await docClient.send(new ScanCommand({ TableName: TABLES.DELIVERIES }))
    const items = (res.Items || []).sort((a, b) => {
      const aTime = a.timeline?.[a.timeline.length - 1]?.at || ''
      const bTime = b.timeline?.[b.timeline.length - 1]?.at || ''
      return String(bTime).localeCompare(String(aTime))
    })
    return json(200, { items })
  } catch (err) {
    return handleAwsError(err)
  }
}

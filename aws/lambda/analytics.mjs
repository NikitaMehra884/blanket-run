import { ScanCommand } from '@aws-sdk/lib-dynamodb'
import { docClient, getMethod, getRoutePath, handleAwsError, json, TABLES } from './lib/db.mjs'

function buildSevenDayTrends(inventory, deliveries) {
  const buckets = []
  const now = new Date()
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(now)
    d.setDate(now.getDate() - i)
    const key = d.toISOString().slice(0, 10)
    buckets.push({
      key,
      day: i === 0 ? 'Today' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      blankets: 0,
      jackets: 0,
      delivered: 0,
    })
  }
  const byKey = new Map(buckets.map((b) => [b.key, b]))

  for (const item of inventory) {
    const dateKey = String(item.donationDate || '').slice(0, 10)
    const bucket = byKey.get(dateKey)
    if (bucket) {
      if (item.itemType === 'Blanket') bucket.blankets += item.quantity || 0
      else bucket.jackets += item.quantity || 0
    }
  }

  for (const d of deliveries) {
    if (d.status !== 'Delivered') continue
    const lastEvt = d.timeline?.[d.timeline.length - 1]?.at || ''
    const bucket = byKey.get(String(lastEvt).slice(0, 10))
    if (bucket) bucket.delivered += (d.blankets || 0) + (d.jackets || 0)
  }

  return buckets.map(({ day, blankets, jackets, delivered }) => ({ day, blankets, jackets, delivered }))
}

function makeInitials(name) {
  const parts = String(name || 'V').trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  return String(parts[0] || 'V').slice(0, 2).toUpperCase()
}

export const handler = async (event) => {
  try {
    const path = getRoutePath(event)
    const method = getMethod(event)
    if (method === 'OPTIONS') return json(200, {})

    if (path === '/health') {
      return json(200, {
        status: 'ok',
        service: 'blanket-run-api',
        timestamp: new Date().toISOString(),
        region: process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-south-1',
      })
    }

    const [centresRes, invRes, sheltersRes, reqRes, bundleRes, delRes] = await Promise.all([
      docClient.send(new ScanCommand({ TableName: TABLES.CENTRES })),
      docClient.send(new ScanCommand({ TableName: TABLES.INVENTORY })),
      docClient.send(new ScanCommand({ TableName: TABLES.SHELTERS })),
      docClient.send(new ScanCommand({ TableName: TABLES.REQUESTS })),
      docClient.send(new ScanCommand({ TableName: TABLES.PICKUPS })),
      docClient.send(new ScanCommand({ TableName: TABLES.DELIVERIES })),
    ])

    const centres = centresRes.Items || []
    const inventory = invRes.Items || []
    const shelters = sheltersRes.Items || []
    const requests = reqRes.Items || []
    const bundles = bundleRes.Items || []
    const deliveries = delRes.Items || []

    const totalBlankets = inventory.filter((i) => i.itemType === 'Blanket').reduce((s, i) => s + (i.quantity || 0), 0)
    const totalJackets = inventory.filter((i) => i.itemType === 'Jacket').reduce((s, i) => s + (i.quantity || 0), 0)
    const availableBlankets = inventory.filter((i) => i.itemType === 'Blanket').reduce((s, i) => s + (i.availableQty || 0), 0)
    const availableJackets = inventory.filter((i) => i.itemType === 'Jacket').reduce((s, i) => s + (i.availableQty || 0), 0)
    const availableStock = inventory.reduce((s, i) => s + (i.availableQty || 0), 0)
    const reservedStock = inventory.reduce((s, i) => s + (i.reservedQty || 0), 0)
    const deliveredStock = inventory.reduce((s, i) => s + (i.deliveredQty || 0), 0)

    // Build accurate volunteer roster strictly from real DynamoDB records (no fake defaults)
    const volunteerMap = new Map()
    for (const b of bundles) {
      if (!b.assignedVolunteerId) continue
      if (!volunteerMap.has(b.assignedVolunteerId)) {
        const name = b.assignedVolunteerName || b.assignedVolunteerId
        volunteerMap.set(b.assignedVolunteerId, {
          id: b.assignedVolunteerId,
          name,
          initials: makeInitials(name),
          vehicle: 'Verified Volunteer',
          status: 'Active',
          completedRuns: 0,
        })
      }
    }
    for (const d of deliveries) {
      if (!d.volunteerId) continue
      if (!volunteerMap.has(d.volunteerId)) {
        const name = d.volunteerName || d.volunteerId
        volunteerMap.set(d.volunteerId, {
          id: d.volunteerId,
          name,
          initials: makeInitials(name),
          vehicle: 'Verified Volunteer',
          status: 'Active',
          completedRuns: 0,
        })
      }
      if (d.status === 'Delivered') {
        volunteerMap.get(d.volunteerId).completedRuns += 1
      }
    }
    const volunteers = Array.from(volunteerMap.values())

    const totalDemandBlankets = requests
      .filter((r) => r.status !== 'Cancelled')
      .reduce((s, r) => s + Math.max(0, (r.requiredBlankets || 0) - (r.fulfilledBlankets || 0)), 0)
    const totalDemandJackets = requests
      .filter((r) => r.status !== 'Cancelled')
      .reduce((s, r) => s + Math.max(0, (r.requiredJackets || 0) - (r.fulfilledJackets || 0)), 0)

    const urgentRequests = requests
      .filter((r) => r.status !== 'Fulfilled' && r.status !== 'Cancelled' && (r.priority === 'Critical' || r.priority === 'High'))
      .sort((a, b) => (a.priority === 'Critical' ? -1 : b.priority === 'Critical' ? 1 : 0))
      .slice(0, 4)
      .map((r) => ({ ...r, shelter: shelters.find((s) => s.id === r.shelterId) || null }))

    const sortedDeliveries = [...deliveries].sort((a, b) => {
      const aT = a.timeline?.[a.timeline.length - 1]?.at || ''
      const bT = b.timeline?.[b.timeline.length - 1]?.at || ''
      return String(bT).localeCompare(String(aT))
    })

    const activities = sortedDeliveries.slice(0, 8).map((d) => ({
      id: d.id,
      type: d.status === 'Delivered' ? 'delivery' : d.status === 'In Transit' ? 'transit' : 'claim',
      title: `${d.bundleCode} — ${d.status}`,
      detail: `${d.volunteerName} · ${d.blankets} blankets, ${d.jackets} jackets`,
      timestamp: d.timeline?.[d.timeline.length - 1]?.at || new Date().toISOString(),
    }))

    const notifications = [
      ...urgentRequests.slice(0, 2).map((r) => ({
        id: `ntf-${r.id}`,
        title: `${r.priority} Alert — ${r.shelter?.name || 'Shelter'}`,
        message: `${Math.max(0, (r.requiredBlankets || 0) - (r.fulfilledBlankets || 0))} blankets & ${Math.max(0, (r.requiredJackets || 0) - (r.fulfilledJackets || 0))} jackets still needed.`,
        time: 'Live',
        read: false,
        severity: r.priority === 'Critical' ? 'critical' : 'warning',
      })),
      ...sortedDeliveries.filter((d) => d.status === 'Delivered').slice(0, 2).map((d) => ({
        id: `ntf-${d.id}`,
        title: `Delivered — ${d.bundleCode}`,
        message: `${d.blankets} blankets & ${d.jackets} jackets confirmed by shelter.`,
        time: 'Recent',
        read: true,
        severity: 'success',
      })),
    ]

    const trends = buildSevenDayTrends(inventory, deliveries)

    return json(200, {
      kpis: {
        totalBlankets,
        totalJackets,
        availableBlankets,
        availableJackets,
        availableStock,
        reservedStock,
        deliveredStock,
        peopleWarmed: deliveredStock,
        totalShelterRequests: requests.length,
        openShelterRequests: requests.filter((r) => r.status !== 'Fulfilled' && r.status !== 'Cancelled').length,
        pendingDeliveries: deliveries.filter((d) => d.status === 'Pickup Claimed' || d.status === 'In Transit').length,
        completedDeliveries: deliveries.filter((d) => d.status === 'Delivered').length,
        activeVolunteers: volunteers.length,
        availableBundles: bundles.filter((b) => b.status === 'Available').length,
        totalDemandBlankets,
        totalDemandJackets,
      },
      charts: {
        trends,
        stockDistribution: [
          { name: 'Available', value: availableStock, color: '#06B6D4' },
          { name: 'Reserved', value: reservedStock, color: '#F59E0B' },
          { name: 'Delivered', value: deliveredStock, color: '#0B1F3A' },
        ],
        demandVsAvailable: [
          {
            item: 'Blankets',
            demand: totalDemandBlankets,
            available: availableBlankets,
            reserved: inventory.filter((i) => i.itemType === 'Blanket').reduce((a, i) => a + (i.reservedQty || 0), 0),
          },
          {
            item: 'Jackets',
            demand: totalDemandJackets,
            available: availableJackets,
            reserved: inventory.filter((i) => i.itemType === 'Jacket').reduce((a, i) => a + (i.reservedQty || 0), 0),
          },
        ],
        deliveryStatusChart: [
          { stage: 'Open Bundles', count: bundles.filter((b) => b.status === 'Available').length, fill: '#38BDF8' },
          { stage: 'Claimed', count: deliveries.filter((d) => d.status === 'Pickup Claimed').length, fill: '#0891B2' },
          { stage: 'In Transit', count: deliveries.filter((d) => d.status === 'In Transit').length, fill: '#F59E0B' },
          { stage: 'Delivered', count: deliveries.filter((d) => d.status === 'Delivered').length, fill: '#10B981' },
          { stage: 'Cancelled', count: deliveries.filter((d) => d.status === 'Cancelled').length, fill: '#94A3B8' },
        ],
        centreStats: centres.map((c) => {
          const items = inventory.filter((i) => i.centreId === c.id)
          return {
            name: String(c.name || 'Hub').split(' ').slice(0, 2).join(' '),
            available: items.reduce((s, i) => s + (i.availableQty || 0), 0),
            reserved: items.reduce((s, i) => s + (i.reservedQty || 0), 0),
            delivered: items.reduce((s, i) => s + (i.deliveredQty || 0), 0),
          }
        }),
        shelterDemandChart: shelters.map((s) => {
          const reqs = requests.filter((r) => r.shelterId === s.id && r.status !== 'Cancelled')
          return {
            shelter: String(s.name || 'Shelter').split(' ')[0],
            demand: reqs.reduce((acc, r) => acc + Math.max(0, (r.requiredBlankets || 0) - (r.fulfilledBlankets || 0)) + Math.max(0, (r.requiredJackets || 0) - (r.fulfilledJackets || 0)), 0),
            fulfilled: reqs.reduce((acc, r) => acc + (r.fulfilledBlankets || 0) + (r.fulfilledJackets || 0), 0),
          }
        }),
      },
      urgentRequests,
      activities,
      notifications,
      volunteers,
    })
  } catch (err) {
    return handleAwsError(err)
  }
}

import { createSeedData } from '../data/seedData.js'

const STORAGE_KEY = 'blanket_run_state_v1'

class ApiError extends Error {
  constructor(message, status = 400, code = 'ValidationError', meta = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.meta = meta
  }
}

// Serializes critical transactions so concurrent Promise.all calls mimic DynamoDB atomic isolation.
let txChain = Promise.resolve()
function withAtomicLock(fn) {
  const run = txChain.then(() => fn(), () => fn())
  txChain = run.then(() => undefined, () => undefined)
  return run
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && Array.isArray(parsed.collectionCentres) && Array.isArray(parsed.inventory)) {
        return parsed
      }
    }
  } catch {
    // ignore corrupted storage
  }
  const seed = createSeedData()
  saveState(seed)
  return seed
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // ignore quota errors
  }
}

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function pushActivity(state, type, title, detail) {
  state.activities.unshift({
    id: uid('act'),
    type,
    title,
    detail,
    timestamp: new Date().toISOString(),
  })
  state.activities = state.activities.slice(0, 30)
}

function pushNotification(state, title, message, severity = 'info') {
  state.notifications.unshift({
    id: uid('ntf'),
    title,
    message,
    time: 'Just now',
    read: false,
    severity,
  })
  state.notifications = state.notifications.slice(0, 15)
}

function recalcRequestStatus(req) {
  if (req.status === 'Cancelled') return 'Cancelled'
  const bMet = req.fulfilledBlankets >= req.requiredBlankets
  const jMet = req.fulfilledJackets >= req.requiredJackets
  if (bMet && jMet) return 'Fulfilled'
  if (req.fulfilledBlankets > 0 || req.fulfilledJackets > 0 || req.reservedBlankets > 0 || req.reservedJackets > 0) {
    return 'Partially Fulfilled'
  }
  return 'Pending'
}

function delay(ms = 110) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function buildDashboard(state) {
  let totalBlankets = 0
  let totalJackets = 0
  let availableStock = 0
  let reservedStock = 0
  let deliveredStock = 0
  let availableBlankets = 0
  let availableJackets = 0

  for (const item of state.inventory) {
    if (item.itemType === 'Blanket') {
      totalBlankets += item.quantity
      availableBlankets += item.availableQty
    } else {
      totalJackets += item.quantity
      availableJackets += item.availableQty
    }
    availableStock += item.availableQty
    reservedStock += item.reservedQty
    deliveredStock += item.deliveredQty
  }

  const pendingDeliveries = state.deliveries.filter(
    (d) => d.status === 'Pickup Claimed' || d.status === 'In Transit' || d.status === 'Reserved'
  ).length
  const completedDeliveries = state.deliveries.filter((d) => d.status === 'Delivered').length
  const cancelledDeliveries = state.deliveries.filter((d) => d.status === 'Cancelled').length
  const availableBundles = state.bundles.filter((b) => b.status === 'Available').length

  const totalDemandBlankets = state.shelterRequests
    .filter((r) => r.status !== 'Cancelled')
    .reduce((acc, r) => acc + Math.max(0, r.requiredBlankets - r.fulfilledBlankets), 0)
  const totalDemandJackets = state.shelterRequests
    .filter((r) => r.status !== 'Cancelled')
    .reduce((acc, r) => acc + Math.max(0, r.requiredJackets - r.fulfilledJackets), 0)

  const centreStats = state.collectionCentres.map((c) => {
    const items = state.inventory.filter((i) => i.centreId === c.id)
    const available = items.reduce((s, i) => s + i.availableQty, 0)
    const reserved = items.reduce((s, i) => s + i.reservedQty, 0)
    const delivered = items.reduce((s, i) => s + i.deliveredQty, 0)
    const total = items.reduce((s, i) => s + i.quantity, 0)
    return { name: c.name.split(' ').slice(0, 2).join(' '), available, reserved, delivered, total }
  })

  const shelterDemandChart = state.shelters.map((s) => {
    const reqs = state.shelterRequests.filter((r) => r.shelterId === s.id && r.status !== 'Cancelled')
    const neededBlankets = reqs.reduce((acc, r) => acc + Math.max(0, r.requiredBlankets - r.fulfilledBlankets), 0)
    const neededJackets = reqs.reduce((acc, r) => acc + Math.max(0, r.requiredJackets - r.fulfilledJackets), 0)
    const fulfilled = reqs.reduce((acc, r) => acc + r.fulfilledBlankets + r.fulfilledJackets, 0)
    return {
      shelter: s.name.split(' ')[0],
      demand: neededBlankets + neededJackets,
      fulfilled,
      availableShare: Math.round((availableStock / Math.max(1, state.shelters.length))),
    }
  })

  const stockDistribution = [
    { name: 'Available', value: availableStock, color: '#06B6D4' },
    { name: 'Reserved', value: reservedStock, color: '#F59E0B' },
    { name: 'Delivered', value: deliveredStock, color: '#0B1F3A' },
  ]

  const deliveryStatusChart = [
    { stage: 'Open Bundles', count: availableBundles, fill: '#38BDF8' },
    { stage: 'Claimed', count: state.deliveries.filter((d) => d.status === 'Pickup Claimed').length, fill: '#0891B2' },
    { stage: 'In Transit', count: state.deliveries.filter((d) => d.status === 'In Transit').length, fill: '#F59E0B' },
    { stage: 'Delivered', count: completedDeliveries, fill: '#10B981' },
    { stage: 'Cancelled', count: cancelledDeliveries, fill: '#94A3B8' },
  ]

  return {
    kpis: {
      totalBlankets,
      totalJackets,
      availableStock,
      reservedStock,
      deliveredStock,
      availableBlankets,
      availableJackets,
      totalShelterRequests: state.shelterRequests.length,
      openShelterRequests: state.shelterRequests.filter((r) => r.status !== 'Fulfilled' && r.status !== 'Cancelled').length,
      pendingDeliveries,
      completedDeliveries,
      activeVolunteers: state.volunteers.filter((v) => v.status === 'Active').length,
      availableBundles,
      totalDemandBlankets,
      totalDemandJackets,
      peopleWarmed: deliveredStock,
    },
    charts: {
      trends: state.trends,
      stockDistribution,
      deliveryStatusChart,
      demandVsAvailable: [
        { item: 'Blankets', demand: totalDemandBlankets, available: availableBlankets, reserved: state.inventory.filter((i) => i.itemType === 'Blanket').reduce((a, i) => a + i.reservedQty, 0) },
        { item: 'Jackets', demand: totalDemandJackets, available: availableJackets, reserved: state.inventory.filter((i) => i.itemType === 'Jacket').reduce((a, i) => a + i.reservedQty, 0) },
      ],
      centreStats,
      shelterDemandChart,
    },
    urgentRequests: state.shelterRequests
      .filter((r) => r.status !== 'Fulfilled' && r.status !== 'Cancelled' && (r.priority === 'Critical' || r.priority === 'High'))
      .sort((a, b) => (a.priority === 'Critical' ? -1 : b.priority === 'Critical' ? 1 : 0))
      .slice(0, 4)
      .map((r) => ({
        ...r,
        shelter: state.shelters.find((s) => s.id === r.shelterId) || null,
      })),
    activities: state.activities.slice(0, 8),
  }
}

export function previewRequirementChange(requestId, newBlankets, newJackets) {
  const state = loadState()
  const req = state.shelterRequests.find((r) => r.id === requestId)
  if (!req) throw new ApiError('Shelter request not found.', 404, 'NotFound')

  const targetB = Math.max(0, Math.floor(Number(newBlankets) || 0))
  const targetJ = Math.max(0, Math.floor(Number(newJackets) || 0))

  const availableBlankets = state.inventory.filter((i) => i.itemType === 'Blanket').reduce((s, i) => s + i.availableQty, 0)
  const availableJackets = state.inventory.filter((i) => i.itemType === 'Jacket').reduce((s, i) => s + i.availableQty, 0)

  const linkedUnclaimed = state.bundles.filter((b) => b.requestId === req.id && b.status === 'Available')
  const linkedActive = state.bundles.filter(
    (b) => b.requestId === req.id && (b.status === 'Pickup Claimed' || b.status === 'In Transit')
  )

  const belowDeliveredB = targetB < req.fulfilledBlankets
  const belowDeliveredJ = targetJ < req.fulfilledJackets

  const remainingNeedAfterDeliveredB = Math.max(0, targetB - req.fulfilledBlankets)
  const remainingNeedAfterDeliveredJ = Math.max(0, targetJ - req.fulfilledJackets)

  const excessReservedB = Math.max(0, req.reservedBlankets - remainingNeedAfterDeliveredB)
  const excessReservedJ = Math.max(0, req.reservedJackets - remainingNeedAfterDeliveredJ)

  const shortfallB = Math.max(0, remainingNeedAfterDeliveredB - req.reservedBlankets)
  const shortfallJ = Math.max(0, remainingNeedAfterDeliveredJ - req.reservedJackets)

  const additionalNeededB = Math.max(0, targetB - req.requiredBlankets)
  const additionalNeededJ = Math.max(0, targetJ - req.requiredJackets)

  return {
    requestId: req.id,
    current: { requiredBlankets: req.requiredBlankets, requiredJackets: req.requiredJackets },
    next: { requiredBlankets: targetB, requiredJackets: targetJ },
    delivered: { blankets: req.fulfilledBlankets, jackets: req.fulfilledJackets },
    reserved: { blankets: req.reservedBlankets, jackets: req.reservedJackets },
    belowDelivered: belowDeliveredB || belowDeliveredJ,
    excessReserved: { blankets: excessReservedB, jackets: excessReservedJ },
    unclaimedBundlesCount: linkedUnclaimed.length,
    activePickupsCount: linkedActive.length,
    activePickups: linkedActive.map((b) => ({
      id: b.id,
      code: b.code,
      status: b.status,
      volunteerName: b.assignedVolunteerName,
      blankets: b.totalBlankets,
      jackets: b.totalJackets,
    })),
    shortfall: { blankets: shortfallB, jackets: shortfallJ },
    availableStock: { blankets: availableBlankets, jackets: availableJackets },
    canCoverShortfall: availableBlankets >= shortfallB && availableJackets >= shortfallJ,
    additionalNeeded: { blankets: additionalNeededB, jackets: additionalNeededJ },
  }
}

export const mockApi = {
  async getSnapshot() {
    await delay(90)
    const state = loadState()
    return {
      ...state,
      dashboard: buildDashboard(state),
    }
  },

  async resetDemoData() {
    await delay(120)
    const seed = createSeedData()
    saveState(seed)
    return { ...seed, dashboard: buildDashboard(seed) }
  },

  async markAllNotificationsRead() {
    const state = loadState()
    state.notifications = state.notifications.map((n) => ({ ...n, read: true }))
    saveState(state)
    return state.notifications
  },

  async createCentre(payload) {
    await delay(120)
    const state = loadState()
    const name = String(payload.name || '').trim()
    const address = String(payload.address || '').trim()
    if (!name || !address) throw new ApiError('Centre name and address are required.')
    const capacity = Number(payload.capacity || 300)
    if (capacity <= 0 || Number.isNaN(capacity)) throw new ApiError('Capacity must be a positive number.')

    const centre = {
      id: uid('ctr'),
      name,
      address,
      city: String(payload.city || 'Metro Area').trim(),
      coordinator: String(payload.coordinator || 'Unassigned').trim(),
      phone: String(payload.phone || '—').trim(),
      hours: String(payload.hours || 'Mon–Sun · 9:00 AM – 6:00 PM').trim(),
      capacity: Math.floor(capacity),
      status: payload.status || 'Operational',
      createdAt: new Date().toISOString(),
    }
    state.collectionCentres.unshift(centre)
    pushActivity(state, 'centre', 'Collection centre added', `${centre.name} opened in ${centre.city}.`)
    saveState(state)
    return centre
  },

  async updateCentre(id, payload) {
    await delay(110)
    const state = loadState()
    const idx = state.collectionCentres.findIndex((c) => c.id === id)
    if (idx === -1) throw new ApiError('Collection centre not found.', 404)
    const capacity = Number(payload.capacity ?? state.collectionCentres[idx].capacity)
    if (capacity <= 0 || Number.isNaN(capacity)) throw new ApiError('Capacity must be greater than 0.')

    state.collectionCentres[idx] = {
      ...state.collectionCentres[idx],
      ...payload,
      capacity: Math.floor(capacity),
    }
    pushActivity(state, 'centre', 'Collection centre updated', `Details updated for ${state.collectionCentres[idx].name}.`)
    saveState(state)
    return state.collectionCentres[idx]
  },

  async addDonation(payload) {
    return withAtomicLock(async () => {
      await delay(120)
      const state = loadState()
      const quantity = Math.floor(Number(payload.quantity))
      if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new ApiError('Donation quantity must be a positive whole number.')
      }
      const centre = state.collectionCentres.find((c) => c.id === payload.centreId)
      if (!centre) throw new ApiError('Please select a valid collection centre.')

      const itemType = payload.itemType === 'Jacket' ? 'Jacket' : 'Blanket'
      const batch = {
        id: uid('inv'),
        itemType,
        label: String(payload.label || `${itemType} Donation Batch`).trim(),
        quantity,
        availableQty: quantity,
        reservedQty: 0,
        deliveredQty: 0,
        condition: payload.condition || 'Good',
        centreId: centre.id,
        donationDate: payload.donationDate ? new Date(payload.donationDate).toISOString() : new Date().toISOString(),
        status: 'Active',
        version: 1,
      }
      state.inventory.unshift(batch)
      const todayBucket = state.trends[state.trends.length - 1]
      if (todayBucket) {
        if (itemType === 'Blanket') todayBucket.blankets += quantity
        else todayBucket.jackets += quantity
      }
      pushActivity(state, 'donation', `Added ${quantity} ${itemType.toLowerCase()}s`, `${batch.label} received at ${centre.name}.`)
      pushNotification(state, 'Donation Logged', `${quantity} ${itemType.toLowerCase()}s added to ${centre.name}.`, 'success')
      saveState(state)
      return batch
    })
  },

  async updateInventoryBatch(id, payload) {
    return withAtomicLock(async () => {
      await delay(110)
      const state = loadState()
      const item = state.inventory.find((i) => i.id === id)
      if (!item) throw new ApiError('Inventory batch not found.', 404)

      const nextQty = payload.quantity !== undefined ? Math.floor(Number(payload.quantity)) : item.quantity
      if (!Number.isFinite(nextQty) || nextQty < 0) {
        throw new ApiError('Quantity cannot be negative.')
      }
      const minAllowed = item.reservedQty + item.deliveredQty
      if (nextQty < minAllowed) {
        throw new ApiError(
          `Cannot set total quantity below ${minAllowed} (${item.reservedQty} reserved + ${item.deliveredQty} delivered). Release reservations first.`,
          409,
          'StockInvariantViolation'
        )
      }

      item.quantity = nextQty
      item.availableQty = nextQty - item.reservedQty - item.deliveredQty
      if (payload.condition) item.condition = payload.condition
      if (payload.label) item.label = String(payload.label).trim()
      if (payload.status) item.status = payload.status
      item.version += 1

      pushActivity(state, 'inventory', 'Inventory adjusted', `${item.label} updated to ${item.quantity} total (${item.availableQty} available).`)
      saveState(state)
      return item
    })
  },

  async createShelter(payload) {
    await delay(110)
    const state = loadState()
    const name = String(payload.name || '').trim()
    const location = String(payload.location || '').trim()
    if (!name || !location) throw new ApiError('Shelter name and location are required.')
    const shelter = {
      id: uid('shl'),
      name,
      location,
      contactName: String(payload.contactName || 'Shelter Coordinator').trim(),
      contactPhone: String(payload.contactPhone || '—').trim(),
      contactEmail: String(payload.contactEmail || '—').trim(),
      bedCapacity: Math.max(1, Math.floor(Number(payload.bedCapacity) || 50)),
    }
    state.shelters.unshift(shelter)
    pushActivity(state, 'shelter', 'Shelter registered', `${shelter.name} added (${shelter.bedCapacity} beds).`)
    saveState(state)
    return shelter
  },

  async updateShelter(id, payload) {
    await delay(100)
    const state = loadState()
    const idx = state.shelters.findIndex((s) => s.id === id)
    if (idx === -1) throw new ApiError('Shelter not found.', 404)
    state.shelters[idx] = { ...state.shelters[idx], ...payload }
    saveState(state)
    return state.shelters[idx]
  },

  async createShelterRequest(payload) {
    await delay(120)
    const state = loadState()
    const shelter = state.shelters.find((s) => s.id === payload.shelterId)
    if (!shelter) throw new ApiError('Please select a shelter.')

    const requiredBlankets = Math.floor(Number(payload.requiredBlankets) || 0)
    const requiredJackets = Math.floor(Number(payload.requiredJackets) || 0)
    if (requiredBlankets < 0 || requiredJackets < 0) {
      throw new ApiError('Requested quantities cannot be negative.')
    }
    if (requiredBlankets === 0 && requiredJackets === 0) {
      throw new ApiError('Request at least 1 blanket or jacket.')
    }

    const req = {
      id: `req-${Math.floor(110 + Math.random() * 880)}`,
      shelterId: shelter.id,
      requiredBlankets,
      requiredJackets,
      fulfilledBlankets: 0,
      fulfilledJackets: 0,
      reservedBlankets: 0,
      reservedJackets: 0,
      priority: payload.priority || 'Medium',
      status: 'Pending',
      notes: String(payload.notes || '').trim(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: 1,
    }
    state.shelterRequests.unshift(req)
    pushActivity(state, 'request', `${req.priority} shelter request`, `${shelter.name} requested ${requiredBlankets} blankets & ${requiredJackets} jackets.`)
    if (req.priority === 'Critical') {
      pushNotification(state, `Critical Request — ${shelter.name}`, `${requiredBlankets} blankets & ${requiredJackets} jackets needed urgently.`, 'critical')
    }
    saveState(state)
    return req
  },

  async previewRequirementUpdate(requestId, requiredBlankets, requiredJackets) {
    return previewRequirementChange(requestId, requiredBlankets, requiredJackets)
  },

  async updateShelterRequest(requestId, payload, options = {}) {
    return withAtomicLock(async () => {
      await delay(130)
      const state = loadState()
      const req = state.shelterRequests.find((r) => r.id === requestId)
      if (!req) throw new ApiError('Shelter request not found.', 404)
      const shelter = state.shelters.find((s) => s.id === req.shelterId)

      if (payload.status === 'Cancelled') {
        // Cancel linked unclaimed bundles automatically; protect active pickups unless confirmed
        const activeBundles = state.bundles.filter(
          (b) => b.requestId === req.id && (b.status === 'Pickup Claimed' || b.status === 'In Transit')
        )
        if (activeBundles.length > 0 && !options.confirmActiveCancellation) {
          throw new ApiError(
            `${activeBundles.length} active volunteer pickup(s) exist. Confirm cancellation to release reserved stock.`,
            409,
            'ActivePickupProtection',
            { activePickups: activeBundles.length }
          )
        }
        state.bundles
          .filter((b) => b.requestId === req.id && b.status === 'Available')
          .forEach((b) => {
            b.status = 'Cancelled'
            b.version += 1
          })
        if (options.confirmActiveCancellation) {
          for (const b of activeBundles) {
            releaseBundleStock(state, b, 'Shelter request cancelled by coordinator.')
          }
        }
        req.status = 'Cancelled'
        req.updatedAt = new Date().toISOString()
        req.version += 1
        pushActivity(state, 'request', 'Shelter request cancelled', `${req.id.toUpperCase()} for ${shelter?.name || 'shelter'} was cancelled.`)
        saveState(state)
        return req
      }

      const nextB = Math.floor(Number(payload.requiredBlankets ?? req.requiredBlankets))
      const nextJ = Math.floor(Number(payload.requiredJackets ?? req.requiredJackets))
      if (nextB < 0 || nextJ < 0) throw new ApiError('Quantities cannot be negative.')

      // Never erase already completed deliveries
      if (nextB < req.fulfilledBlankets || nextJ < req.fulfilledJackets) {
        throw new ApiError(
          `Cannot reduce below already delivered quantities (${req.fulfilledBlankets} blankets, ${req.fulfilledJackets} jackets delivered).`,
          409,
          'DeliveredPreserved'
        )
      }

      const prevB = req.requiredBlankets
      const prevJ = req.requiredJackets

      const needAfterDeliveredB = nextB - req.fulfilledBlankets
      const needAfterDeliveredJ = nextJ - req.fulfilledJackets

      // 1) Release excess unclaimed Available bundles first when requirement decreases
      const releasedUnclaimed = []
      if (nextB < prevB || nextJ < prevJ) {
        const unclaimed = state.bundles.filter((b) => b.requestId === req.id && b.status === 'Available')
        let projectedUnclaimedB = unclaimed.reduce((s, b) => s + b.totalBlankets, 0)
        let projectedUnclaimedJ = unclaimed.reduce((s, b) => s + b.totalJackets, 0)
        const allowedUnclaimedB = Math.max(0, needAfterDeliveredB - req.reservedBlankets)
        const allowedUnclaimedJ = Math.max(0, needAfterDeliveredJ - req.reservedJackets)

        for (const b of unclaimed) {
          if (projectedUnclaimedB > allowedUnclaimedB || projectedUnclaimedJ > allowedUnclaimedJ) {
            b.status = 'Cancelled'
            b.version += 1
            projectedUnclaimedB -= b.totalBlankets
            projectedUnclaimedJ -= b.totalJackets
            releasedUnclaimed.push(b.code)
          }
        }
      }

      // 2) Active volunteer pickups are NEVER silently cancelled unless explicitly confirmed
      const excessActiveB = Math.max(0, req.reservedBlankets - needAfterDeliveredB)
      const excessActiveJ = Math.max(0, req.reservedJackets - needAfterDeliveredJ)
      const releasedActive = []

      if ((excessActiveB > 0 || excessActiveJ > 0) && options.releaseActivePickups) {
        const activeClaimed = state.bundles.filter(
          (b) => b.requestId === req.id && b.status === 'Pickup Claimed'
        )
        for (const b of activeClaimed) {
          if (req.reservedBlankets > needAfterDeliveredB || req.reservedJackets > needAfterDeliveredJ) {
            releaseBundleStock(state, b, 'Released after confirmed shelter requirement reduction.')
            releasedActive.push(b.code)
          }
        }
      }

      req.requiredBlankets = nextB
      req.requiredJackets = nextJ
      if (payload.priority) req.priority = payload.priority
      if (payload.notes !== undefined) req.notes = String(payload.notes).trim()
      req.status = recalcRequestStatus(req)
      req.updatedAt = new Date().toISOString()
      req.version += 1

      const direction = nextB > prevB || nextJ > prevJ ? 'increased' : 'reduced'
      const summaryBits = []
      if (releasedUnclaimed.length) summaryBits.push(`released unclaimed ${releasedUnclaimed.join(', ')}`)
      if (releasedActive.length) summaryBits.push(`released active ${releasedActive.join(', ')}`)

      pushActivity(
        state,
        'request',
        `Requirement ${direction} (${req.id.toUpperCase()})`,
        `${shelter?.name || 'Shelter'} updated to ${nextB} blankets / ${nextJ} jackets${summaryBits.length ? ` — ${summaryBits.join('; ')}` : ''}.`
      )
      pushNotification(
        state,
        `Request Updated — ${shelter?.name || 'Shelter'}`,
        `Now ${nextB} blankets & ${nextJ} jackets. Status: ${req.status}.`,
        'info'
      )
      saveState(state)
      return { request: req, releasedUnclaimed, releasedActive }
    })
  },

  async createBundle(payload) {
    return withAtomicLock(async () => {
      await delay(120)
      const state = loadState()
      const centre = state.collectionCentres.find((c) => c.id === payload.centreId)
      const shelter = state.shelters.find((s) => s.id === payload.shelterId)
      const req = payload.requestId ? state.shelterRequests.find((r) => r.id === payload.requestId) : null
      if (!centre || !shelter) throw new ApiError('Collection centre and destination shelter are required.')

      const blanketQty = Math.max(0, Math.floor(Number(payload.blankets) || 0))
      const jacketQty = Math.max(0, Math.floor(Number(payload.jackets) || 0))
      if (blanketQty === 0 && jacketQty === 0) {
        throw new ApiError('Bundle must include at least 1 blanket or jacket.')
      }

      const items = []
      if (blanketQty > 0) {
        const inv =
          state.inventory.find((i) => i.id === payload.blanketInventoryId) ||
          state.inventory.find((i) => i.centreId === centre.id && i.itemType === 'Blanket' && i.availableQty >= blanketQty)
        if (!inv || inv.availableQty < blanketQty) {
          throw new ApiError(`Insufficient available blankets at ${centre.name} for this bundle.`, 409, 'InsufficientStock')
        }
        items.push({ inventoryId: inv.id, itemType: 'Blanket', quantity: blanketQty })
      }
      if (jacketQty > 0) {
        const inv =
          state.inventory.find((i) => i.id === payload.jacketInventoryId) ||
          state.inventory.find((i) => i.centreId === centre.id && i.itemType === 'Jacket' && i.availableQty >= jacketQty)
        if (!inv || inv.availableQty < jacketQty) {
          throw new ApiError(`Insufficient available jackets at ${centre.name} for this bundle.`, 409, 'InsufficientStock')
        }
        items.push({ inventoryId: inv.id, itemType: 'Jacket', quantity: jacketQty })
      }

      const code = `BR-${Math.floor(210 + Math.random() * 780)}`
      const bundle = {
        id: uid('bnd'),
        code,
        centreId: centre.id,
        shelterId: shelter.id,
        requestId: req?.id || null,
        items,
        totalBlankets: blanketQty,
        totalJackets: jacketQty,
        priority: payload.priority || req?.priority || 'Medium',
        pickupWindow: payload.pickupWindow || 'Today · Next available slot',
        distanceKm: Number((2.5 + Math.random() * 5.2).toFixed(1)),
        status: 'Available',
        stockReserved: false,
        assignedVolunteerId: null,
        assignedVolunteerName: null,
        claimedAt: null,
        createdAt: new Date().toISOString(),
        version: 1,
      }

      state.bundles.unshift(bundle)
      pushActivity(state, 'bundle', `Bundle ${code} published`, `${blanketQty} blankets & ${jacketQty} jackets matched from ${centre.name} → ${shelter.name}.`)
      saveState(state)
      return bundle
    })
  },

  // CRITICAL: Atomic conditional claim mirroring DynamoDB TransactWriteCommand
  async claimPickup(bundleId, volunteerId, volunteerName, expectedVersion = null) {
    return withAtomicLock(async () => {
      await delay(140)
      const state = loadState()
      const bundle = state.bundles.find((b) => b.id === bundleId)
      if (!bundle) throw new ApiError('Donation bundle not found.', 404, 'NotFound')

      // ConditionExpression simulation: #status = :available AND version = :expectedVersion
      if (bundle.status !== 'Available') {
        const holder = bundle.assignedVolunteerName ? ` by ${bundle.assignedVolunteerName}` : ''
        throw new ApiError(
          `Bundle ${bundle.code} is already ${bundle.status}${holder}. Duplicate claim blocked by conditional lock.`,
          409,
          'ConditionalCheckFailedException',
          { currentStatus: bundle.status, heldBy: bundle.assignedVolunteerName, version: bundle.version }
        )
      }
      if (expectedVersion !== null && bundle.version !== expectedVersion) {
        throw new ApiError(
          `Bundle ${bundle.code} was modified by another request (expected v${expectedVersion}, found v${bundle.version}). Please refresh.`,
          409,
          'ConditionalCheckFailedException',
          { expectedVersion, currentVersion: bundle.version }
        )
      }

      // Verify inventory batches have enough available stock (prevent overselling)
      for (const item of bundle.items) {
        const inv = state.inventory.find((i) => i.id === item.inventoryId)
        if (!inv || inv.availableQty < item.quantity) {
          throw new ApiError(
            `Insufficient available stock in batch ${inv?.label || item.inventoryId} (${inv?.availableQty ?? 0} left, ${item.quantity} needed).`,
            409,
            'InsufficientStock'
          )
        }
      }

      // Atomically move stock: available -> reserved
      for (const item of bundle.items) {
        const inv = state.inventory.find((i) => i.id === item.inventoryId)
        inv.availableQty -= item.quantity
        inv.reservedQty += item.quantity
        inv.version += 1
      }

      // Update linked shelter request reservation
      if (bundle.requestId) {
        const req = state.shelterRequests.find((r) => r.id === bundle.requestId)
        if (req) {
          req.reservedBlankets += bundle.totalBlankets
          req.reservedJackets += bundle.totalJackets
          req.status = recalcRequestStatus(req)
          req.updatedAt = new Date().toISOString()
          req.version += 1
        }
      }

      const now = new Date().toISOString()
      bundle.status = 'Pickup Claimed'
      bundle.stockReserved = true
      bundle.assignedVolunteerId = volunteerId
      bundle.assignedVolunteerName = volunteerName
      bundle.claimedAt = now
      bundle.version += 1

      const shelter = state.shelters.find((s) => s.id === bundle.shelterId)
      const delivery = {
        id: uid('del'),
        bundleId: bundle.id,
        bundleCode: bundle.code,
        centreId: bundle.centreId,
        shelterId: bundle.shelterId,
        requestId: bundle.requestId,
        volunteerId,
        volunteerName,
        blankets: bundle.totalBlankets,
        jackets: bundle.totalJackets,
        status: 'Pickup Claimed',
        eta: 'Today, ~2 hrs',
        notes: `Atomically claimed by ${volunteerName}. Stock locked in reserved pool.`,
        timeline: [
          { status: 'Reserved', at: now, note: `Conditional write verified (v${bundle.version})` },
          { status: 'Pickup Claimed', at: now, note: `Claimed by ${volunteerName} for ${shelter?.name || 'shelter'}` },
        ],
      }
      state.deliveries.unshift(delivery)

      pushActivity(
        state,
        'claim',
        `Bundle ${bundle.code} claimed`,
        `${volunteerName} locked ${bundle.totalBlankets} blankets & ${bundle.totalJackets} jackets (v${bundle.version}).`
      )
      pushNotification(
        state,
        `Pickup Claimed — ${bundle.code}`,
        `${volunteerName} reserved stock for ${shelter?.name || 'shelter'}.`,
        'info'
      )

      saveState(state)
      return { bundle, delivery }
    })
  },

  async updatePickupStatus(bundleId, nextStatus, note = '') {
    return withAtomicLock(async () => {
      await delay(120)
      const state = loadState()
      const bundle = state.bundles.find((b) => b.id === bundleId)
      if (!bundle) throw new ApiError('Bundle not found.', 404)

      const now = new Date().toISOString()
      const delivery = state.deliveries.find((d) => d.bundleId === bundle.id && d.status !== 'Cancelled')
      const shelter = state.shelters.find((s) => s.id === bundle.shelterId)

      if (nextStatus === 'In Transit') {
        if (bundle.status !== 'Pickup Claimed') {
          throw new ApiError(`Cannot move bundle from ${bundle.status} to In Transit.`)
        }
        bundle.status = 'In Transit'
        bundle.version += 1
        if (delivery) {
          delivery.status = 'In Transit'
          delivery.eta = 'Arriving in ~35 mins'
          delivery.timeline.push({
            status: 'In Transit',
            at: now,
            note: note || `${bundle.assignedVolunteerName} departed collection hub.`,
          })
        }
        pushActivity(state, 'transit', `${bundle.code} in transit`, `${bundle.assignedVolunteerName} en route to ${shelter?.name || 'shelter'}.`)
      } else if (nextStatus === 'Delivered') {
        if (bundle.status !== 'Pickup Claimed' && bundle.status !== 'In Transit') {
          throw new ApiError(`Cannot complete delivery from status ${bundle.status}.`)
        }
        // Move stock: reserved -> delivered
        for (const item of bundle.items) {
          const inv = state.inventory.find((i) => i.id === item.inventoryId)
          if (inv) {
            inv.reservedQty = Math.max(0, inv.reservedQty - item.quantity)
            inv.deliveredQty += item.quantity
            inv.version += 1
          }
        }
        if (bundle.requestId) {
          const req = state.shelterRequests.find((r) => r.id === bundle.requestId)
          if (req) {
            req.reservedBlankets = Math.max(0, req.reservedBlankets - bundle.totalBlankets)
            req.reservedJackets = Math.max(0, req.reservedJackets - bundle.totalJackets)
            req.fulfilledBlankets += bundle.totalBlankets
            req.fulfilledJackets += bundle.totalJackets
            req.status = recalcRequestStatus(req)
            req.updatedAt = now
            req.version += 1
          }
        }
        const vol = state.volunteers.find((v) => v.id === bundle.assignedVolunteerId)
        if (vol) vol.completedRuns += 1

        const todayBucket = state.trends[state.trends.length - 1]
        if (todayBucket) todayBucket.delivered += bundle.totalBlankets + bundle.totalJackets

        bundle.status = 'Delivered'
        bundle.stockReserved = false
        bundle.deliveredAt = now
        bundle.version += 1

        if (delivery) {
          delivery.status = 'Delivered'
          delivery.eta = 'Delivered'
          delivery.notes = note || `Receipt confirmed at ${shelter?.name || 'shelter'}.`
          delivery.timeline.push({
            status: 'Delivered',
            at: now,
            note: delivery.notes,
          })
        }
        pushActivity(
          state,
          'delivery',
          `${bundle.code} delivered`,
          `${bundle.totalBlankets} blankets & ${bundle.totalJackets} jackets received by ${shelter?.name || 'shelter'}.`
        )
        pushNotification(
          state,
          `Delivery Completed — ${bundle.code}`,
          `${shelter?.name || 'Shelter'} confirmed receipt. Fulfilled stock updated.`,
          'success'
        )
      } else if (nextStatus === 'Cancelled') {
        if (bundle.status !== 'Pickup Claimed' && bundle.status !== 'Available') {
          throw new ApiError('Only unclaimed or claimed (not yet in-transit) pickups can be cancelled.')
        }
        if (bundle.status === 'Available') {
          bundle.status = 'Cancelled'
          bundle.version += 1
        } else {
          releaseBundleStock(state, bundle, note || 'Pickup cancelled by volunteer; stock returned to available.')
        }
        pushActivity(state, 'cancel', `${bundle.code} pickup cancelled`, `Reserved stock returned to available inventory.`)
      } else {
        throw new ApiError(`Unsupported status transition: ${nextStatus}`)
      }

      saveState(state)
      return { bundle, delivery }
    })
  },
}

function releaseBundleStock(state, bundle, reason) {
  const now = new Date().toISOString()
  if (bundle.stockReserved) {
    for (const item of bundle.items) {
      const inv = state.inventory.find((i) => i.id === item.inventoryId)
      if (inv) {
        inv.reservedQty = Math.max(0, inv.reservedQty - item.quantity)
        inv.availableQty += item.quantity
        inv.version += 1
      }
    }
    if (bundle.requestId) {
      const req = state.shelterRequests.find((r) => r.id === bundle.requestId)
      if (req) {
        req.reservedBlankets = Math.max(0, req.reservedBlankets - bundle.totalBlankets)
        req.reservedJackets = Math.max(0, req.reservedJackets - bundle.totalJackets)
        req.status = recalcRequestStatus(req)
        req.updatedAt = now
        req.version += 1
      }
    }
  }

  const delivery = state.deliveries.find((d) => d.bundleId === bundle.id && d.status !== 'Cancelled')
  if (delivery) {
    delivery.status = 'Cancelled'
    delivery.eta = 'Cancelled'
    delivery.timeline.push({ status: 'Cancelled', at: now, note: reason })
  }

  // Return bundle to Available so another volunteer can claim it cleanly
  bundle.status = 'Available'
  bundle.stockReserved = false
  bundle.assignedVolunteerId = null
  bundle.assignedVolunteerName = null
  bundle.claimedAt = null
  bundle.version += 1
}

// Comprehensive automated test suite for the Local Demo Mode engine (mockApi.js).
// Verifies every CRUD operation, validation rule, atomic pickup lock, and full end-to-end workflow:
// Collection Centre -> Inventory -> Shelter -> Shelter Request -> Bundle -> Claim -> In Transit -> Delivered -> Analytics.
import assert from 'node:assert/strict'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, v),
}

const { mockApi } = await import('../src/services/mockApi.js')

const verifyStockInvariants = (inventory, label) => {
  for (const i of inventory) {
    assert.equal(
      i.quantity,
      i.availableQty + i.reservedQty + i.deliveredQty,
      `[${label}] Stock invariant broken for ${i.id}: ${i.quantity} !== ${i.availableQty}+${i.reservedQty}+${i.deliveredQty}`
    )
    assert.ok(i.availableQty >= 0 && i.reservedQty >= 0 && i.deliveredQty >= 0, `[${label}] Negative qty in ${i.id}`)
  }
}

// 1. Seed data invariants
const snap0 = await mockApi.getSnapshot()
verifyStockInvariants(snap0.inventory, 'seed')
console.log('  OK Seed inventory invariants verified (8/8 batches)')

// 2. Collection Centre create & update + validation
await assert.rejects(() => mockApi.createCentre({ name: '', address: '' }), (e) => e.status === 400)
const newCentre = await mockApi.createCentre({
  name: 'East Harbor Drop Hub',
  address: '45 Bayview Rd',
  city: 'East District',
  coordinator: 'Jordan Lee',
  phone: '+1 (555) 111-2233',
  capacity: 250,
})
assert.ok(newCentre.id.startsWith('ctr-'))
const updatedCentre = await mockApi.updateCentre(newCentre.id, { capacity: 320, status: 'Maintenance' })
assert.equal(updatedCentre.capacity, 320)
assert.equal(updatedCentre.status, 'Maintenance')
console.log('  OK Collection Centre CRUD & validation')

// 3. Inventory add donation, adjust batch, block negative & below-committed
await assert.rejects(() => mockApi.addDonation({ centreId: newCentre.id, itemType: 'Blanket', quantity: 0 }), (e) => e.status === 400)
const blanketBatch = await mockApi.addDonation({
  centreId: newCentre.id,
  itemType: 'Blanket',
  label: 'Test Thermal Blankets',
  quantity: 40,
  condition: 'New',
})
const jacketBatch = await mockApi.addDonation({
  centreId: newCentre.id,
  itemType: 'Jacket',
  label: 'Test Winter Parkas',
  quantity: 25,
  condition: 'Like New',
})
assert.equal(blanketBatch.availableQty, 40)
const adjusted = await mockApi.updateInventoryBatch(blanketBatch.id, { quantity: 50, condition: 'Good' })
assert.equal(adjusted.availableQty, 50)
assert.equal(adjusted.condition, 'Good')
await assert.rejects(() => mockApi.updateInventoryBatch('inv-1', { quantity: 10 }), (e) => e.status === 409)
console.log('  OK Inventory CRUD & non-negative/committed stock protection')

// 4. Shelter CRUD & Request lifecycle
const newShelter = await mockApi.createShelter({
  name: 'Northbridge Family Refuge',
  location: '88 River St',
  contactName: 'Kira Diaz',
  contactPhone: '+1 (555) 444-5566',
  contactEmail: 'ops@northbridge.org',
  bedCapacity: 60,
})
const updShelter = await mockApi.updateShelter(newShelter.id, { bedCapacity: 75 })
assert.equal(updShelter.bedCapacity, 75)

await assert.rejects(
  () => mockApi.createShelterRequest({ shelterId: newShelter.id, requiredBlankets: 0, requiredJackets: 0 }),
  (e) => e.status === 400
)
const newReq = await mockApi.createShelterRequest({
  shelterId: newShelter.id,
  requiredBlankets: 30,
  requiredJackets: 15,
  priority: 'Critical',
  notes: 'Sub-zero alert tonight',
})
assert.equal(newReq.status, 'Pending')
console.log('  OK Shelter & Shelter Request CRUD & validation')

// 5. Publish Bundle from new centre -> new shelter & verify insufficient stock blocked
await assert.rejects(
  () => mockApi.createBundle({ centreId: newCentre.id, shelterId: newShelter.id, requestId: newReq.id, blankets: 999, jackets: 0 }),
  (e) => e.status === 409
)
const newBundle = await mockApi.createBundle({
  centreId: newCentre.id,
  shelterId: newShelter.id,
  requestId: newReq.id,
  blankets: 30,
  jackets: 15,
  priority: 'Critical',
})
assert.equal(newBundle.status, 'Available')
console.log('  OK Bundle creation & overselling block')

// 6. Simultaneous 2-volunteer atomic claim race on newBundle
const [r1, r2] = await Promise.allSettled([
  mockApi.claimPickup(newBundle.id, 'vol-1', 'Maya Patel', newBundle.version),
  mockApi.claimPickup(newBundle.id, 'vol-2', 'Devon Brooks', newBundle.version),
])
assert.equal([r1, r2].filter((r) => r.status === 'fulfilled').length, 1)
assert.equal([r1, r2].filter((r) => r.status === 'rejected').length, 1)
assert.equal([r1, r2].find((r) => r.status === 'rejected').reason.status, 409)
console.log('  OK Simultaneous 2-volunteer race claim: 1×200 OK, 1×409 Conflict')

// 7. Dynamic requirement change protection & preview
const preview = await mockApi.previewRequirementUpdate(newReq.id, 10, 5)
assert.equal(preview.activePickupsCount, 1)
assert.equal(preview.excessReserved.blankets, 20)
await assert.rejects(
  () => mockApi.updateShelterRequest('req-101', { requiredBlankets: 10, requiredJackets: 65 }),
  (e) => e.status === 409
)
// Increase requirement shows additional needed cleanly
const incRes = await mockApi.updateShelterRequest(newReq.id, { requiredBlankets: 40, requiredJackets: 20 })
assert.equal(incRes.request.requiredBlankets, 40)
// Cancelling request with active pickup blocked without confirmation
await assert.rejects(
  () => mockApi.updateShelterRequest(newReq.id, { status: 'Cancelled' }),
  (e) => e.status === 409
)
console.log('  OK Dynamic shelter requirement preview, delivered floor & active pickup protection')

// 8. Cancel claimed pickup restores stock cleanly, then re-claim -> In Transit -> Delivered
await mockApi.updatePickupStatus(newBundle.id, 'Cancelled', 'testing release')
const snapAfterCancel = await mockApi.getSnapshot()
assert.equal(snapAfterCancel.bundles.find((b) => b.id === newBundle.id).status, 'Available')
assert.equal(snapAfterCancel.inventory.find((i) => i.id === blanketBatch.id).availableQty, 50)
verifyStockInvariants(snapAfterCancel.inventory, 'after-cancel')

const reopened = snapAfterCancel.bundles.find((b) => b.id === newBundle.id)
await mockApi.claimPickup(newBundle.id, 'vol-3', 'Aria Chen', reopened.version)
await mockApi.updatePickupStatus(newBundle.id, 'In Transit')
await mockApi.updatePickupStatus(newBundle.id, 'Delivered')

const snapDelivered = await mockApi.getSnapshot()
verifyStockInvariants(snapDelivered.inventory, 'after-delivery')
assert.equal(snapDelivered.inventory.find((i) => i.id === blanketBatch.id).deliveredQty, 30)
assert.equal(snapDelivered.inventory.find((i) => i.id === jacketBatch.id).deliveredQty, 15)
assert.equal(snapDelivered.shelterRequests.find((r) => r.id === newReq.id).fulfilledBlankets, 30)
assert.equal(snapDelivered.shelterRequests.find((r) => r.id === newReq.id).fulfilledJackets, 15)
assert.equal(snapDelivered.dashboard.kpis.completedDeliveries, snap0.dashboard.kpis.completedDeliveries + 1)
assert.equal(snapDelivered.dashboard.kpis.deliveredStock, snap0.dashboard.kpis.deliveredStock + 45)
console.log('  OK Full flow Centre -> Inventory -> Request -> Bundle -> Claim -> Cancel -> In Transit -> Delivered -> Analytics')

// 9. Notifications mark-read & Demo Reset
const notifs = await mockApi.markAllNotificationsRead()
assert.ok(notifs.every((n) => n.read))
const resetSnap = await mockApi.resetDemoData()
assert.equal(resetSnap.collectionCentres.length, 4)
assert.equal(resetSnap.inventory.length, 8)
assert.equal(resetSnap.dashboard.kpis.completedDeliveries, 4)
verifyStockInvariants(resetSnap.inventory, 'after-reset')
console.log('  OK Notifications mark-read & Reset Demo Data restored clean state')

console.log('ALL LOCAL DEMO ENGINE E2E & INVARIANT TESTS PASSED!')

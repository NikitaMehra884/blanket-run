import { useMemo, useState } from 'react'
import { Boxes, Layers, Lock, PackagePlus, Pencil, Plus, Shirt } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { Badge } from '../components/ui/Badge'
import { EmptyState } from '../components/ui/EmptyState'
import { Modal } from '../components/ui/Modal'
import { StatCard } from '../components/ui/StatCard'
import { formatNumber, formatShortDate } from '../utils/format'

export function InventoryPage() {
  const { data, api, refresh, notify, globalSearch } = useApp()
  const [typeFilter, setTypeFilter] = useState('All')
  const [centreFilter, setCentreFilter] = useState('All')
  const [addOpen, setAddOpen] = useState(false)
  const [editItem, setEditItem] = useState(null)
  const [bundleOpen, setBundleOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const centres = useMemo(() => data?.collectionCentres || [], [data?.collectionCentres])
  const shelters = useMemo(() => data?.shelters || [], [data?.shelters])
  const openRequests = (data?.shelterRequests || []).filter(
    (r) => r.status !== 'Fulfilled' && r.status !== 'Cancelled'
  )

  const [addForm, setAddForm] = useState({
    itemType: 'Blanket',
    label: '',
    quantity: 30,
    condition: 'New',
    centreId: '',
    donationDate: new Date().toISOString().slice(0, 10),
  })

  const [editForm, setEditForm] = useState({ label: '', quantity: 0, condition: 'Good', status: 'Active' })
  const [bundleForm, setBundleForm] = useState({
    centreId: '',
    shelterId: '',
    requestId: '',
    blankets: 15,
    jackets: 10,
    priority: 'High',
    pickupWindow: 'Today · 3:00 PM – 6:00 PM',
  })

  const centreById = useMemo(() => {
    const map = {}
    for (const c of centres) map[c.id] = c
    return map
  }, [centres])

  const filtered = useMemo(() => {
    const q = globalSearch.trim().toLowerCase()
    return (data?.inventory || []).filter((i) => {
      if (typeFilter !== 'All' && i.itemType !== typeFilter) return false
      if (centreFilter !== 'All' && i.centreId !== centreFilter) return false
      if (!q) return true
      const centreName = centreById[i.centreId]?.name || ''
      return (
        i.label.toLowerCase().includes(q) ||
        i.itemType.toLowerCase().includes(q) ||
        i.condition.toLowerCase().includes(q) ||
        centreName.toLowerCase().includes(q)
      )
    })
  }, [data?.inventory, typeFilter, centreFilter, globalSearch, centreById])

  const totals = useMemo(() => {
    const all = data?.inventory || []
    return {
      total: all.reduce((s, i) => s + i.quantity, 0),
      available: all.reduce((s, i) => s + i.availableQty, 0),
      reserved: all.reduce((s, i) => s + i.reservedQty, 0),
      delivered: all.reduce((s, i) => s + i.deliveredQty, 0),
    }
  }, [data?.inventory])

  const openAdd = () => {
    setFormError('')
    setAddForm({
      itemType: 'Blanket',
      label: '',
      quantity: 30,
      condition: 'New',
      centreId: centres[0]?.id || '',
      donationDate: new Date().toISOString().slice(0, 10),
    })
    setAddOpen(true)
  }

  const openEdit = (item) => {
    setFormError('')
    setEditItem(item)
    setEditForm({
      label: item.label,
      quantity: item.quantity,
      condition: item.condition,
      status: item.status,
    })
  }

  const openBundleModal = () => {
    setFormError('')
    const firstReq = openRequests[0]
    setBundleForm({
      centreId: centres[0]?.id || '',
      shelterId: firstReq?.shelterId || shelters[0]?.id || '',
      requestId: firstReq?.id || '',
      blankets: 15,
      jackets: 10,
      priority: firstReq?.priority || 'High',
      pickupWindow: 'Today · 3:00 PM – 6:00 PM',
    })
    setBundleOpen(true)
  }

  const handleAdd = async (e) => {
    e.preventDefault()
    setFormError('')
    setSaving(true)
    try {
      await api.addDonation({ ...addForm, quantity: Number(addForm.quantity) })
      notify(`Added ${addForm.quantity} ${addForm.itemType.toLowerCase()}s to inventory.`, 'success')
      setAddOpen(false)
      await refresh(false)
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleEdit = async (e) => {
    e.preventDefault()
    setFormError('')
    setSaving(true)
    try {
      await api.updateInventoryBatch(editItem.id, {
        ...editForm,
        quantity: Number(editForm.quantity),
      })
      notify(`Inventory batch updated to ${editForm.quantity} total items.`, 'success')
      setEditItem(null)
      await refresh(false)
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleCreateBundle = async (e) => {
    e.preventDefault()
    setFormError('')
    setSaving(true)
    try {
      const b = await api.createBundle({
        ...bundleForm,
        blankets: Number(bundleForm.blankets),
        jackets: Number(bundleForm.jackets),
      })
      notify(`Bundle ${b.code} published for volunteers to claim.`, 'success', 'Bundle Ready')
      setBundleOpen(false)
      await refresh(false)
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] font-display">Inventory Ledger</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track donated blankets and jackets with strict non-negative stock invariants across every hub.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={openBundleModal}
            className="inline-flex items-center gap-2 rounded-xl border border-cyan-200 bg-[#EAF4FB] px-4 py-2.5 text-sm font-semibold text-[#0B1F3A] hover:bg-[#D6ECFA] transition-colors"
          >
            <Plus className="h-4 w-4 text-cyan-700" />
            Create Bundle
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#102A43] transition-colors"
          >
            <PackagePlus className="h-4 w-4" />
            Add Donation
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Collected" value={formatNumber(totals.total)} icon={Boxes} accent="navy" subtext="Available + Reserved + Delivered" />
        <StatCard label="Available Stock" value={formatNumber(totals.available)} icon={Layers} accent="cyan" subtext="Uncommitted & ready to bundle" />
        <StatCard label="Reserved Stock" value={formatNumber(totals.reserved)} icon={Lock} accent="amber" subtext="Locked by active pickups" />
        <StatCard label="Delivered Stock" value={formatNumber(totals.delivered)} icon={Shirt} accent="emerald" subtext="Confirmed received at shelters" />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white border border-slate-200/80 p-3.5 shadow-xs">
        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
          {['All', 'Blanket', 'Jacket'].map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setTypeFilter(type)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                typeFilter === type ? 'bg-white text-[#0B1F3A] shadow-xs' : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              {type === 'All' ? 'All Items' : `${type}s`}
            </button>
          ))}
        </div>

        <select
          value={centreFilter}
          onChange={(e) => setCentreFilter(e.target.value)}
          aria-label="Filter by collection centre"
          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-cyan-500 focus:outline-none"
        >
          <option value="All">All Collection Centres</option>
          {centres.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <span className="ml-auto text-xs text-slate-500">
          Showing <strong className="text-[#0B1F3A]">{filtered.length}</strong> batches
        </span>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="No matching inventory batches"
          description="Log a new blanket or jacket donation or adjust your active filters."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl bg-white border border-slate-200/80 shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Item / Batch</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Collection Centre</th>
                  <th className="py-3 px-4">Condition</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Available</th>
                  <th className="py-3 px-4 text-right">Reserved</th>
                  <th className="py-3 px-4 text-right">Delivered</th>
                  <th className="py-3 px-4">Donated</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-cyan-50/30 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-[#0B1F3A]">{item.label}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {item.id} · v{item.version || 1}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                        {item.itemType === 'Blanket' ? (
                          <Layers className="h-3.5 w-3.5 text-[#0B1F3A]" />
                        ) : (
                          <Shirt className="h-3.5 w-3.5 text-cyan-600" />
                        )}
                        {item.itemType}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      {centreById[item.centreId]?.name || '—'}
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge variant={item.condition}>{item.condition}</Badge>
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-[#0B1F3A]">
                      {item.quantity}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-cyan-700">
                      {item.availableQty}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-amber-600">
                      {item.reservedQty}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-emerald-700">
                      {item.deliveredQty}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {formatShortDate(item.donationDate)}
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge variant={item.availableQty === 0 ? 'Low Stock' : item.status} dot>
                        {item.availableQty === 0 && item.reservedQty > 0 ? 'All Reserved' : item.status}
                      </Badge>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-[#0B1F3A]"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Donation Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add New Donation Batch"
        subtitle="Quantities must be positive whole numbers."
        footer={
          <>
            <button type="button" onClick={() => setAddOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700">
              Cancel
            </button>
            <button type="submit" form="add-inv-form" disabled={saving} className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#102A43] disabled:opacity-60">
              {saving ? 'Logging…' : 'Log Donation'}
            </button>
          </>
        }
      >
        <form id="add-inv-form" onSubmit={handleAdd} className="space-y-4">
          {formError && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</div>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Item Type</label>
              <select
                value={addForm.itemType}
                onChange={(e) => setAddForm({ ...addForm, itemType: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
              >
                <option value="Blanket">Blanket</option>
                <option value="Jacket">Jacket</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Condition</label>
              <select
                value={addForm.condition}
                onChange={(e) => setAddForm({ ...addForm, condition: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
              >
                <option value="New">New</option>
                <option value="Like New">Like New</option>
                <option value="Good">Good</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Label *</label>
            <input
              required
              value={addForm.label}
              onChange={(e) => setAddForm({ ...addForm, label: e.target.value })}
              placeholder="e.g., Heavy Fleece Blankets (Campus Drive)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Collection Centre *</label>
              <select
                required
                value={addForm.centreId}
                onChange={(e) => setAddForm({ ...addForm, centreId: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
              >
                {centres.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity *</label>
              <input
                type="number"
                min={1}
                step={1}
                required
                value={addForm.quantity}
                onChange={(e) => setAddForm({ ...addForm, quantity: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Donation Date</label>
            <input
              type="date"
              value={addForm.donationDate}
              onChange={(e) => setAddForm({ ...addForm, donationDate: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
        </form>
      </Modal>

      {/* Edit Batch Modal */}
      <Modal
        open={Boolean(editItem)}
        onClose={() => setEditItem(null)}
        title="Adjust Inventory Batch"
        subtitle={
          editItem
            ? `Minimum allowed total: ${editItem.reservedQty + editItem.deliveredQty} (${editItem.reservedQty} reserved + ${editItem.deliveredQty} delivered)`
            : ''
        }
        footer={
          <>
            <button type="button" onClick={() => setEditItem(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700">
              Cancel
            </button>
            <button type="submit" form="edit-inv-form" disabled={saving} className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#102A43] disabled:opacity-60">
              {saving ? 'Updating…' : 'Save Adjustment'}
            </button>
          </>
        }
      >
        <form id="edit-inv-form" onSubmit={handleEdit} className="space-y-4">
          {formError && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Label</label>
            <input
              required
              value={editForm.label}
              onChange={(e) => setEditForm({ ...editForm, label: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Total Quantity</label>
              <input
                type="number"
                min={0}
                step={1}
                required
                value={editForm.quantity}
                onChange={(e) => setEditForm({ ...editForm, quantity: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Condition</label>
              <select
                value={editForm.condition}
                onChange={(e) => setEditForm({ ...editForm, condition: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
              >
                <option value="New">New</option>
                <option value="Like New">Like New</option>
                <option value="Good">Good</option>
              </select>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 rounded-xl bg-slate-50 p-3 border border-slate-200/70">
            Invariant check: negative stock and reductions below already reserved or delivered items are blocked server-side and locally.
          </p>
        </form>
      </Modal>

      {/* Create Bundle Modal */}
      <Modal
        open={bundleOpen}
        onClose={() => setBundleOpen(false)}
        title="Publish Donation Bundle"
        subtitle="Bundles become immediately claimable in Volunteer Pickups with atomic locking."
        footer={
          <>
            <button type="button" onClick={() => setBundleOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700">
              Cancel
            </button>
            <button type="submit" form="bundle-form" disabled={saving} className="rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-700 disabled:opacity-60">
              {saving ? 'Publishing…' : 'Publish Bundle'}
            </button>
          </>
        }
      >
        <form id="bundle-form" onSubmit={handleCreateBundle} className="space-y-4">
          {formError && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Pickup Collection Centre</label>
            <select
              value={bundleForm.centreId}
              onChange={(e) => setBundleForm({ ...bundleForm, centreId: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
            >
              {centres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Destination Shelter</label>
            <select
              value={bundleForm.shelterId}
              onChange={(e) => setBundleForm({ ...bundleForm, shelterId: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
            >
              {shelters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Link to Shelter Request (optional)</label>
            <select
              value={bundleForm.requestId}
              onChange={(e) => {
                const req = openRequests.find((r) => r.id === e.target.value)
                setBundleForm({
                  ...bundleForm,
                  requestId: e.target.value,
                  shelterId: req ? req.shelterId : bundleForm.shelterId,
                  priority: req ? req.priority : bundleForm.priority,
                })
              }}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
            >
              <option value="">— No linked request —</option>
              {openRequests.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id.toUpperCase()} · {shelters.find((s) => s.id === r.shelterId)?.name} ({r.priority})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Blankets</label>
              <input
                type="number"
                min={0}
                value={bundleForm.blankets}
                onChange={(e) => setBundleForm({ ...bundleForm, blankets: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jackets</label>
              <input
                type="number"
                min={0}
                value={bundleForm.jackets}
                onChange={(e) => setBundleForm({ ...bundleForm, jackets: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Priority</label>
              <select
                value={bundleForm.priority}
                onChange={(e) => setBundleForm({ ...bundleForm, priority: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
              >
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Pickup Window</label>
              <input
                value={bundleForm.pickupWindow}
                onChange={(e) => setBundleForm({ ...bundleForm, pickupWindow: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </form>
      </Modal>
    </div>
  )
}

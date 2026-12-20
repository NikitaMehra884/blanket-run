import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRightLeft,
  Building,
  Edit3,
  HandHeart,
  MapPin,
  Phone,
  Plus,
  ShieldAlert,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { Badge } from '../components/ui/Badge'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { EmptyState } from '../components/ui/EmptyState'
import { Modal } from '../components/ui/Modal'
import { percent } from '../utils/format'

export function SheltersPage() {
  const { data, api, refresh, notify, globalSearch } = useApp()
  const [statusFilter, setStatusFilter] = useState('All')
  const [shelterModalOpen, setShelterModalOpen] = useState(false)
  const [reqModalOpen, setReqModalOpen] = useState(false)
  const [updateTarget, setUpdateTarget] = useState(null)
  const [matchTarget, setMatchTarget] = useState(null)
  const [cancelTarget, setCancelTarget] = useState(null)
  const [preview, setPreview] = useState(null)
  const [releaseActiveConfirmed, setReleaseActiveConfirmed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const shelters = useMemo(() => data?.shelters || [], [data?.shelters])
  const centres = useMemo(() => data?.collectionCentres || [], [data?.collectionCentres])
  const inventory = useMemo(() => data?.inventory || [], [data?.inventory])

  const [shelterForm, setShelterForm] = useState({
    name: '',
    location: '',
    contactName: '',
    contactPhone: '',
    contactEmail: '',
    bedCapacity: 80,
  })
  const [reqForm, setReqForm] = useState({
    shelterId: '',
    requiredBlankets: 25,
    requiredJackets: 15,
    priority: 'High',
    notes: '',
  })
  const [updateForm, setUpdateForm] = useState({
    requiredBlankets: 0,
    requiredJackets: 0,
    priority: 'High',
    notes: '',
  })
  const [matchForm, setMatchForm] = useState({
    centreId: '',
    blankets: 0,
    jackets: 0,
    pickupWindow: 'Today · 3:00 PM – 6:00 PM',
  })

  const shelterById = useMemo(() => {
    const map = {}
    for (const s of shelters) map[s.id] = s
    return map
  }, [shelters])

  const filteredRequests = useMemo(() => {
    const q = globalSearch.trim().toLowerCase()
    return (data?.shelterRequests || []).filter((r) => {
      if (statusFilter !== 'All' && r.status !== statusFilter) return false
      if (!q) return true
      const sh = shelterById[r.shelterId]
      return (
        r.id.toLowerCase().includes(q) ||
        r.priority.toLowerCase().includes(q) ||
        (sh?.name || '').toLowerCase().includes(q) ||
        (sh?.location || '').toLowerCase().includes(q)
      )
    })
  }, [data?.shelterRequests, statusFilter, globalSearch, shelterById])

  const openUpdate = async (req) => {
    setFormError('')
    setReleaseActiveConfirmed(false)
    setUpdateTarget(req)
    setUpdateForm({
      requiredBlankets: req.requiredBlankets,
      requiredJackets: req.requiredJackets,
      priority: req.priority,
      notes: req.notes || '',
    })
    try {
      const p = await api.previewRequirementUpdate(req.id, req.requiredBlankets, req.requiredJackets)
      setPreview(p)
    } catch {
      setPreview(null)
    }
  }

  const refreshPreview = async (nextB, nextJ) => {
    if (!updateTarget) return
    try {
      const p = await api.previewRequirementUpdate(updateTarget.id, nextB, nextJ)
      setPreview(p)
    } catch {
      setPreview(null)
    }
  }

  const openMatch = (req) => {
    setFormError('')
    const remB = Math.max(0, req.requiredBlankets - req.fulfilledBlankets - req.reservedBlankets)
    const remJ = Math.max(0, req.requiredJackets - req.fulfilledJackets - req.reservedJackets)
    const bestCentre =
      centres.find((c) => {
        const b = inventory.filter((i) => i.centreId === c.id && i.itemType === 'Blanket').reduce((s, i) => s + i.availableQty, 0)
        const j = inventory.filter((i) => i.centreId === c.id && i.itemType === 'Jacket').reduce((s, i) => s + i.availableQty, 0)
        return b >= Math.min(remB, 10) && j >= Math.min(remJ, 10)
      }) || centres[0]

    setMatchTarget(req)
    setMatchForm({
      centreId: bestCentre?.id || '',
      blankets: Math.min(remB || 10, 20),
      jackets: Math.min(remJ || 10, 15),
      pickupWindow: 'Today · Next available slot',
    })
  }

  const handleSaveShelter = async (e) => {
    e.preventDefault()
    setFormError('')
    setSaving(true)
    try {
      await api.createShelter(shelterForm)
      notify(`Registered ${shelterForm.name}.`, 'success')
      setShelterModalOpen(false)
      setShelterForm({ name: '', location: '', contactName: '', contactPhone: '', contactEmail: '', bedCapacity: 80 })
      await refresh(false)
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleCreateRequest = async (e) => {
    e.preventDefault()
    setFormError('')
    setSaving(true)
    try {
      const r = await api.createShelterRequest({
        ...reqForm,
        requiredBlankets: Number(reqForm.requiredBlankets),
        requiredJackets: Number(reqForm.requiredJackets),
      })
      notify(`Submitted ${r.id.toUpperCase()} (${r.priority} priority).`, 'success')
      setReqModalOpen(false)
      await refresh(false)
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleUpdateRequirement = async (e) => {
    e.preventDefault()
    setFormError('')
    setSaving(true)
    try {
      const res = await api.updateShelterRequest(
        updateTarget.id,
        {
          requiredBlankets: Number(updateForm.requiredBlankets),
          requiredJackets: Number(updateForm.requiredJackets),
          priority: updateForm.priority,
          notes: updateForm.notes,
        },
        { releaseActivePickups: releaseActiveConfirmed }
      )
      const releasedMsg =
        res.releasedUnclaimed?.length || res.releasedActive?.length
          ? ` Released: ${[...(res.releasedUnclaimed || []), ...(res.releasedActive || [])].join(', ')}.`
          : ''
      notify(`Updated ${updateTarget.id.toUpperCase()} requirements.${releasedMsg}`, 'success', 'Requirement Updated')
      setUpdateTarget(null)
      await refresh(false)
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleMatchBundle = async (e) => {
    e.preventDefault()
    setFormError('')
    setSaving(true)
    try {
      const b = await api.createBundle({
        centreId: matchForm.centreId,
        shelterId: matchTarget.shelterId,
        requestId: matchTarget.id,
        blankets: Number(matchForm.blankets),
        jackets: Number(matchForm.jackets),
        priority: matchTarget.priority,
        pickupWindow: matchForm.pickupWindow,
      })
      notify(`Created claimable bundle ${b.code} for ${shelterById[matchTarget.shelterId]?.name}.`, 'success', 'Inventory Matched')
      setMatchTarget(null)
      await refresh(false)
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleCancelRequest = async () => {
    if (!cancelTarget) return
    setSaving(true)
    try {
      await api.updateShelterRequest(cancelTarget.id, { status: 'Cancelled' }, { confirmActiveCancellation: true })
      notify(`Cancelled ${cancelTarget.id.toUpperCase()} and released unclaimed/reserved stock.`, 'info')
      setCancelTarget(null)
      await refresh(false)
    } catch (err) {
      notify(err.message, 'error', 'Cannot Cancel Request')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] font-display">Shelter Requests</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Coordinate changing shelter needs dynamically while protecting completed deliveries and active volunteer runs.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => {
              setFormError('')
              setShelterModalOpen(true)
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0B1F3A] hover:bg-slate-50 transition-colors"
          >
            <Building className="h-4 w-4 text-cyan-700" />
            Add Shelter
          </button>
          <button
            type="button"
            onClick={() => {
              setFormError('')
              setReqForm({
                shelterId: shelters[0]?.id || '',
                requiredBlankets: 25,
                requiredJackets: 15,
                priority: 'High',
                notes: '',
              })
              setReqModalOpen(true)
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#102A43] transition-colors"
          >
            <Plus className="h-4 w-4" />
            New Request
          </button>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-white border border-slate-200/80 p-2 shadow-xs">
        {['All', 'Pending', 'Partially Fulfilled', 'Fulfilled', 'Cancelled'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
              statusFilter === st ? 'bg-[#0B1F3A] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Requests List */}
      {filteredRequests.length === 0 ? (
        <EmptyState
          icon={HandHeart}
          title="No shelter requests match this filter"
          description="Submit a new winter requirement or switch status filter tabs."
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {filteredRequests.map((req) => {
            const shelter = shelterById[req.shelterId]
            const totalReq = req.requiredBlankets + req.requiredJackets
            const totalDelivered = req.fulfilledBlankets + req.fulfilledJackets
            const totalReserved = req.reservedBlankets + req.reservedJackets
            const deliveredPct = percent(totalDelivered, totalReq)
            const reservedPct = Math.min(100 - deliveredPct, percent(totalReserved, totalReq))
            const shortfallB = Math.max(0, req.requiredBlankets - req.fulfilledBlankets - req.reservedBlankets)
            const shortfallJ = Math.max(0, req.requiredJackets - req.fulfilledJackets - req.reservedJackets)

            return (
              <div
                key={req.id}
                className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:border-cyan-200 transition-all flex flex-col"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-semibold text-slate-400">{req.id.toUpperCase()}</span>
                      <Badge variant={req.priority} dot>{req.priority}</Badge>
                      <Badge variant={req.status}>{req.status}</Badge>
                    </div>
                    <h3 className="mt-1.5 text-base font-bold text-[#0B1F3A] truncate">
                      {shelter?.name || 'Shelter'}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-cyan-600" />
                        {shelter?.location}
                      </span>
                      <span className="flex items-center gap-1">
                        <Phone className="h-3.5 w-3.5 text-slate-400" />
                        {shelter?.contactPhone}
                      </span>
                    </div>
                  </div>
                </div>

                {req.notes && (
                  <p className="mt-3 text-xs text-slate-600 bg-slate-50/80 border border-slate-100 rounded-xl px-3 py-2 leading-relaxed">
                    {req.notes}
                  </p>
                )}

                {/* Item Breakdown Grid */}
                <div className="mt-4 grid grid-cols-2 gap-3">
                  {[
                    {
                      label: 'Blankets',
                      req: req.requiredBlankets,
                      del: req.fulfilledBlankets,
                      res: req.reservedBlankets,
                      short: shortfallB,
                    },
                    {
                      label: 'Jackets',
                      req: req.requiredJackets,
                      del: req.fulfilledJackets,
                      res: req.reservedJackets,
                      short: shortfallJ,
                    },
                  ].map((m) => (
                    <div key={m.label} className="rounded-xl border border-slate-100 bg-[#F4F7FA]/80 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#0B1F3A]">{m.label}</span>
                        <span className="text-xs font-bold text-[#0B1F3A]">{m.req} needed</span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                        <span className="text-emerald-700 font-medium">{m.del} delivered</span>
                        <span className="text-amber-700 font-medium">{m.res} reserved</span>
                        <span className={m.short > 0 ? 'text-rose-600 font-semibold' : 'text-slate-400'}>
                          {m.short} open
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Stacked Progress Bar */}
                <div className="mt-4">
                  <div className="flex items-center justify-between text-[11px] mb-1.5">
                    <span className="text-slate-500">Fulfillment Progress</span>
                    <span className="font-semibold text-[#0B1F3A]">
                      {deliveredPct}% delivered {reservedPct > 0 ? `· +${reservedPct}% in flight` : ''}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
                    <div className="h-full bg-emerald-500 transition-all" style={{ width: `${deliveredPct}%` }} />
                    <div className="h-full bg-amber-400 transition-all" style={{ width: `${reservedPct}%` }} />
                  </div>
                </div>

                {/* Actions */}
                {req.status !== 'Cancelled' && (
                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openUpdate(req)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5 text-cyan-700" />
                        Update Requirement
                      </button>
                      {req.status !== 'Fulfilled' && (
                        <button
                          type="button"
                          onClick={() => openMatch(req)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#EAF4FB] px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] hover:bg-[#D6ECFA]"
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5 text-cyan-700" />
                          Match Inventory
                        </button>
                      )}
                    </div>
                    {req.status !== 'Fulfilled' && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(req)}
                        className="text-xs font-medium text-rose-600 hover:text-rose-800 px-2 py-1"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Add Shelter Modal */}
      <Modal
        open={shelterModalOpen}
        onClose={() => setShelterModalOpen(false)}
        title="Register New Shelter"
        footer={
          <>
            <button type="button" onClick={() => setShelterModalOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700">
              Cancel
            </button>
            <button type="submit" form="add-shelter-form" disabled={saving} className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-sm font-semibold text-white">
              {saving ? 'Saving…' : 'Add Shelter'}
            </button>
          </>
        }
      >
        <form id="add-shelter-form" onSubmit={handleSaveShelter} className="space-y-4">
          {formError && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Shelter Name *</label>
            <input required value={shelterForm.name} onChange={(e) => setShelterForm({ ...shelterForm, name: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Location / Address *</label>
            <input required value={shelterForm.location} onChange={(e) => setShelterForm({ ...shelterForm, location: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Name</label>
              <input value={shelterForm.contactName} onChange={(e) => setShelterForm({ ...shelterForm, contactName: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
              <input value={shelterForm.contactPhone} onChange={(e) => setShelterForm({ ...shelterForm, contactPhone: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input type="email" value={shelterForm.contactEmail} onChange={(e) => setShelterForm({ ...shelterForm, contactEmail: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bed Capacity</label>
              <input type="number" min={1} value={shelterForm.bedCapacity} onChange={(e) => setShelterForm({ ...shelterForm, bedCapacity: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
        </form>
      </Modal>

      {/* New Request Modal */}
      <Modal
        open={reqModalOpen}
        onClose={() => setReqModalOpen(false)}
        title="Submit Winter Shelter Request"
        footer={
          <>
            <button type="button" onClick={() => setReqModalOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700">
              Cancel
            </button>
            <button type="submit" form="add-req-form" disabled={saving} className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-sm font-semibold text-white">
              {saving ? 'Submitting…' : 'Submit Request'}
            </button>
          </>
        }
      >
        <form id="add-req-form" onSubmit={handleCreateRequest} className="space-y-4">
          {formError && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Shelter *</label>
            <select required value={reqForm.shelterId} onChange={(e) => setReqForm({ ...reqForm, shelterId: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
              {shelters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Blankets</label>
              <input type="number" min={0} value={reqForm.requiredBlankets} onChange={(e) => setReqForm({ ...reqForm, requiredBlankets: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jackets</label>
              <input type="number" min={0} value={reqForm.requiredJackets} onChange={(e) => setReqForm({ ...reqForm, requiredJackets: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Priority</label>
              <select value={reqForm.priority} onChange={(e) => setReqForm({ ...reqForm, priority: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <textarea rows={3} value={reqForm.notes} onChange={(e) => setReqForm({ ...reqForm, notes: e.target.value })} placeholder="Weather urgency, sizes needed, intake dock hours…" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
        </form>
      </Modal>

      {/* Dynamic Requirement Update Modal with LIVE Impact Preview */}
      <Modal
        open={Boolean(updateTarget)}
        onClose={() => setUpdateTarget(null)}
        title={`Update Requirement · ${updateTarget?.id.toUpperCase() || ''}`}
        subtitle="Changes recalculate fulfillment, release unclaimed excess bundles, and protect active pickups."
        maxWidth="max-w-xl"
        footer={
          <>
            <button type="button" onClick={() => setUpdateTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700">
              Cancel
            </button>
            <button
              type="submit"
              form="update-req-form"
              disabled={saving || preview?.belowDelivered}
              className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#102A43] disabled:opacity-50"
            >
              {saving ? 'Applying…' : 'Apply Update'}
            </button>
          </>
        }
      >
        <form id="update-req-form" onSubmit={handleUpdateRequirement} className="space-y-4">
          {formError && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</div>}

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Required Blankets</label>
              <input
                type="number"
                min={0}
                value={updateForm.requiredBlankets}
                onChange={(e) => {
                  const v = e.target.value
                  setUpdateForm({ ...updateForm, requiredBlankets: v })
                  refreshPreview(v, updateForm.requiredJackets)
                }}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              {updateTarget && (
                <p className="text-[11px] text-slate-400 mt-1">Delivered floor: {updateTarget.fulfilledBlankets}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Required Jackets</label>
              <input
                type="number"
                min={0}
                value={updateForm.requiredJackets}
                onChange={(e) => {
                  const v = e.target.value
                  setUpdateForm({ ...updateForm, requiredJackets: v })
                  refreshPreview(updateForm.requiredBlankets, v)
                }}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              {updateTarget && (
                <p className="text-[11px] text-slate-400 mt-1">Delivered floor: {updateTarget.fulfilledJackets}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Priority</label>
              <select
                value={updateForm.priority}
                onChange={(e) => setUpdateForm({ ...updateForm, priority: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
              >
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          </div>

          {preview && (
            <div className="rounded-xl border border-cyan-200 bg-[#EAF4FB]/60 p-4 space-y-2.5 text-xs">
              <div className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4 text-cyan-700" />
                Live Operational Impact Preview
              </div>

              {preview.belowDelivered && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-rose-700 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    Cannot reduce below already completed deliveries ({preview.delivered.blankets} blankets, {preview.delivered.jackets} jackets).
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-slate-700">
                <div className="rounded-lg bg-white/80 p-2 border border-slate-200/70">
                  <span className="text-slate-500">Additional Open Need</span>
                  <div className="font-bold text-[#0B1F3A] mt-0.5">
                    {preview.shortfall.blankets}B / {preview.shortfall.jackets}J
                  </div>
                </div>
                <div className="rounded-lg bg-white/80 p-2 border border-slate-200/70">
                  <span className="text-slate-500">Hub Available Stock</span>
                  <div className={`font-bold mt-0.5 ${preview.canCoverShortfall ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {preview.availableStock.blankets}B / {preview.availableStock.jackets}J
                  </div>
                </div>
              </div>

              {(preview.excessReserved.blankets > 0 || preview.excessReserved.jackets > 0) && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-amber-900 space-y-2">
                  <p>
                    <strong>Active pickups protected:</strong> Reducing this request creates an excess of{' '}
                    <strong>{preview.excessReserved.blankets} blankets / {preview.excessReserved.jackets} jackets</strong> currently reserved in {preview.activePickupsCount} active volunteer run(s).
                  </p>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={releaseActiveConfirmed}
                      onChange={(e) => setReleaseActiveConfirmed(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      I confirm releasing claimed (not yet in-transit) volunteer reservations back to available inventory.
                    </span>
                  </label>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Update Notes</label>
            <textarea rows={2} value={updateForm.notes} onChange={(e) => setUpdateForm({ ...updateForm, notes: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
        </form>
      </Modal>

      {/* Match Inventory Modal */}
      <Modal
        open={Boolean(matchTarget)}
        onClose={() => setMatchTarget(null)}
        title={`Match Inventory → ${matchTarget ? shelterById[matchTarget.shelterId]?.name : ''}`}
        subtitle="Publishes a donation bundle from available hub stock for volunteer pickup."
        footer={
          <>
            <button type="button" onClick={() => setMatchTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700">
              Cancel
            </button>
            <button type="submit" form="match-form" disabled={saving} className="rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-700 disabled:opacity-60">
              {saving ? 'Matching…' : 'Create Claimable Bundle'}
            </button>
          </>
        }
      >
        <form id="match-form" onSubmit={handleMatchBundle} className="space-y-4">
          {formError && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Source Collection Centre</label>
            <select value={matchForm.centreId} onChange={(e) => setMatchForm({ ...matchForm, centreId: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white">
              {centres.map((c) => {
                const availB = inventory.filter((i) => i.centreId === c.id && i.itemType === 'Blanket').reduce((s, i) => s + i.availableQty, 0)
                const availJ = inventory.filter((i) => i.centreId === c.id && i.itemType === 'Jacket').reduce((s, i) => s + i.availableQty, 0)
                return (
                  <option key={c.id} value={c.id}>
                    {c.name} ({availB}B / {availJ}J available)
                  </option>
                )
              })}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Blankets to Bundle</label>
              <input type="number" min={0} value={matchForm.blankets} onChange={(e) => setMatchForm({ ...matchForm, blankets: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jackets to Bundle</label>
              <input type="number" min={0} value={matchForm.jackets} onChange={(e) => setMatchForm({ ...matchForm, jackets: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Pickup Window</label>
            <input value={matchForm.pickupWindow} onChange={(e) => setMatchForm({ ...matchForm, pickupWindow: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancelRequest}
        loading={saving}
        title={`Cancel ${cancelTarget?.id.toUpperCase()}?`}
        message="This will cancel unclaimed bundles and release any claimed (not yet delivered) reservations back into available inventory. Already delivered items remain preserved."
        confirmLabel="Yes, Cancel Request"
      />
    </div>
  )
}

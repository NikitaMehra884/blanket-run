import { useMemo, useState } from 'react'
import { Building2, Clock, MapPin, PackagePlus, Pencil, Phone, Plus, User } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { Badge } from '../components/ui/Badge'
import { EmptyState } from '../components/ui/EmptyState'
import { Modal } from '../components/ui/Modal'
import { formatNumber, percent } from '../utils/format'

const EMPTY_CENTRE = {
  name: '',
  address: '',
  city: 'Metro North',
  coordinator: '',
  phone: '',
  hours: 'Mon–Sun · 9:00 AM – 6:00 PM',
  capacity: 400,
  status: 'Operational',
}

export function CentresPage() {
  const { data, api, refresh, notify, globalSearch } = useApp()
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_CENTRE)
  const [donationCentre, setDonationCentre] = useState(null)
  const [donationForm, setDonationForm] = useState({
    itemType: 'Blanket',
    label: '',
    quantity: 25,
    condition: 'New',
  })
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const centres = useMemo(() => {
    const list = data?.collectionCentres || []
    const q = globalSearch.trim().toLowerCase()
    if (!q) return list
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.coordinator.toLowerCase().includes(q)
    )
  }, [data?.collectionCentres, globalSearch])

  const getCentreStock = (centreId) => {
    const items = (data?.inventory || []).filter((i) => i.centreId === centreId)
    return {
      batches: items.length,
      total: items.reduce((s, i) => s + i.quantity, 0),
      available: items.reduce((s, i) => s + i.availableQty, 0),
      reserved: items.reduce((s, i) => s + i.reservedQty, 0),
      delivered: items.reduce((s, i) => s + i.deliveredQty, 0),
    }
  }

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_CENTRE)
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (centre) => {
    setEditing(centre)
    setForm({
      name: centre.name,
      address: centre.address,
      city: centre.city,
      coordinator: centre.coordinator,
      phone: centre.phone,
      hours: centre.hours,
      capacity: centre.capacity,
      status: centre.status,
    })
    setFormError('')
    setModalOpen(true)
  }

  const handleSaveCentre = async (e) => {
    e.preventDefault()
    setFormError('')
    setSaving(true)
    try {
      if (editing) {
        await api.updateCentre(editing.id, form)
        notify(`Updated ${form.name}.`, 'success', 'Centre Saved')
      } else {
        await api.createCentre(form)
        notify(`Added ${form.name} to collection network.`, 'success', 'Centre Created')
      }
      setModalOpen(false)
      await refresh(false)
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleLogDonation = async (e) => {
    e.preventDefault()
    setFormError('')
    setSaving(true)
    try {
      await api.addDonation({
        centreId: donationCentre.id,
        itemType: donationForm.itemType,
        label: donationForm.label || `${donationForm.itemType} Batch — ${donationCentre.name.split(' ')[0]}`,
        quantity: Number(donationForm.quantity),
        condition: donationForm.condition,
      })
      notify(
        `Logged ${donationForm.quantity} ${donationForm.itemType.toLowerCase()}s at ${donationCentre.name}.`,
        'success',
        'Donation Added'
      )
      setDonationCentre(null)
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
          <h1 className="text-2xl font-bold text-[#0B1F3A] font-display">Collection Centres</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Manage winter donation hubs, monitor capacity, and log incoming blankets &amp; jackets.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B1F3A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#102A43] transition-colors shadow-xs"
        >
          <Plus className="h-4 w-4" />
          Add Collection Centre
        </button>
      </div>

      {centres.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No collection centres found"
          description="Try clearing your search filter or add a new donation drop-off hub."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="rounded-xl bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white"
            >
              Add Centre
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {centres.map((centre) => {
            const stock = getCentreStock(centre.id)
            const util = percent(stock.available + stock.reserved, centre.capacity)
            return (
              <div
                key={centre.id}
                className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:border-cyan-200 transition-all flex flex-col"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="rounded-xl bg-[#EAF4FB] border border-[#D6ECFA] p-2.5 text-[#0B1F3A] shrink-0">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-bold text-[#0B1F3A] truncate">{centre.name}</h3>
                        <Badge variant={centre.status} dot>
                          {centre.status}
                        </Badge>
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-cyan-600" />
                        <span>{centre.address}, {centre.city}</span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEdit(centre)}
                    aria-label={`Edit ${centre.name}`}
                    className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 hover:text-[#0B1F3A]"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs text-slate-600">
                  <div className="flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5 text-slate-400" />
                    <span className="truncate">{centre.coordinator}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    <span className="truncate">{centre.phone}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    <span className="truncate">{centre.hours}</span>
                  </div>
                </div>

                {/* Live Stock Breakdown */}
                <div className="mt-4 grid grid-cols-3 gap-3 rounded-xl bg-slate-50/80 border border-slate-100 p-3">
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">Available</div>
                    <div className="text-lg font-bold text-cyan-700 font-display">{formatNumber(stock.available)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">Reserved</div>
                    <div className="text-lg font-bold text-amber-600 font-display">{formatNumber(stock.reserved)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">Delivered</div>
                    <div className="text-lg font-bold text-[#0B1F3A] font-display">{formatNumber(stock.delivered)}</div>
                  </div>
                </div>

                {/* Capacity Bar */}
                <div className="mt-3.5">
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-slate-500 font-medium">On-hand Hub Capacity</span>
                    <span className="font-semibold text-[#0B1F3A]">
                      {stock.available + stock.reserved} / {centre.capacity} items ({util}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${util > 85 ? 'bg-amber-500' : 'bg-gradient-to-r from-[#0B1F3A] to-cyan-500'}`}
                      style={{ width: `${util}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500">{stock.batches} inventory batches tracked</span>
                  <button
                    type="button"
                    onClick={() => {
                      setDonationCentre(centre)
                      setDonationForm({ itemType: 'Blanket', label: '', quantity: 25, condition: 'New' })
                      setFormError('')
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#EAF4FB] px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] hover:bg-[#D6ECFA] transition-colors"
                  >
                    <PackagePlus className="h-3.5 w-3.5 text-cyan-700" />
                    Log Donation
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Add/Edit Centre Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Collection Centre' : 'Add Collection Centre'}
        subtitle="Hubs store donated items before volunteers deliver them to shelters."
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="centre-form"
              disabled={saving}
              className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#102A43] disabled:opacity-60"
            >
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Centre'}
            </button>
          </>
        }
      >
        <form id="centre-form" onSubmit={handleSaveCentre} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {formError}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Centre Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g., Midtown Community Armory"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Street Address *</label>
              <input
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="225 Pine Street"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">District / City</label>
              <input
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Coordinator</label>
              <input
                value={form.coordinator}
                onChange={(e) => setForm({ ...form, coordinator: e.target.value })}
                placeholder="Full name"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+1 (555) 000-0000"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Capacity</label>
              <input
                type="number"
                min={1}
                required
                value={form.capacity}
                onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Operating Hours</label>
              <input
                value={form.hours}
                onChange={(e) => setForm({ ...form, hours: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
            >
              <option value="Operational">Operational</option>
              <option value="Maintenance">Maintenance</option>
            </select>
          </div>
        </form>
      </Modal>

      {/* Quick Log Donation Modal */}
      <Modal
        open={Boolean(donationCentre)}
        onClose={() => setDonationCentre(null)}
        title={`Log Donation · ${donationCentre?.name || ''}`}
        subtitle="Adds verified blankets or jackets directly into available stock."
        footer={
          <>
            <button
              type="button"
              onClick={() => setDonationCentre(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="quick-donation-form"
              disabled={saving}
              className="rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-700 disabled:opacity-60"
            >
              {saving ? 'Logging…' : 'Add to Inventory'}
            </button>
          </>
        }
      >
        <form id="quick-donation-form" onSubmit={handleLogDonation} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Item Type</label>
              <select
                value={donationForm.itemType}
                onChange={(e) => setDonationForm({ ...donationForm, itemType: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-cyan-500 focus:outline-none"
              >
                <option value="Blanket">Blanket</option>
                <option value="Jacket">Jacket</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Condition</label>
              <select
                value={donationForm.condition}
                onChange={(e) => setDonationForm({ ...donationForm, condition: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-cyan-500 focus:outline-none"
              >
                <option value="New">New</option>
                <option value="Like New">Like New</option>
                <option value="Good">Good</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Description</label>
            <input
              value={donationForm.label}
              onChange={(e) => setDonationForm({ ...donationForm, label: e.target.value })}
              placeholder="e.g., Wool Winter Blankets (Corporate Drive)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity *</label>
            <input
              type="number"
              min={1}
              step={1}
              required
              value={donationForm.quantity}
              onChange={(e) => setDonationForm({ ...donationForm, quantity: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </form>
      </Modal>
    </div>
  )
}

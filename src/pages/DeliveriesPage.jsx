import { useMemo, useState } from 'react'
import { CheckCircle2, Download, Eye, Truck } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { Badge } from '../components/ui/Badge'
import { EmptyState } from '../components/ui/EmptyState'
import { Modal } from '../components/ui/Modal'
import { csvEscape, downloadFile, formatDateTime } from '../utils/format'

export function DeliveriesPage() {
  const { data, globalSearch, notify } = useApp()
  const [statusFilter, setStatusFilter] = useState('All')
  const [selected, setSelected] = useState(null)

  const centreById = useMemo(
    () => Object.fromEntries((data?.collectionCentres || []).map((c) => [c.id, c])),
    [data?.collectionCentres]
  )
  const shelterById = useMemo(
    () => Object.fromEntries((data?.shelters || []).map((s) => [s.id, s])),
    [data?.shelters]
  )

  const filtered = useMemo(() => {
    const q = globalSearch.trim().toLowerCase()
    return (data?.deliveries || []).filter((d) => {
      if (statusFilter !== 'All' && d.status !== statusFilter) return false
      if (!q) return true
      return (
        d.bundleCode.toLowerCase().includes(q) ||
        (d.volunteerName || '').toLowerCase().includes(q) ||
        (centreById[d.centreId]?.name || '').toLowerCase().includes(q) ||
        (shelterById[d.shelterId]?.name || '').toLowerCase().includes(q)
      )
    })
  }, [data?.deliveries, statusFilter, globalSearch, centreById, shelterById])

  const handleExportCsv = () => {
    const header = ['Bundle', 'Volunteer', 'Origin Centre', 'Destination Shelter', 'Blankets', 'Jackets', 'Status', 'ETA']
    const rows = filtered.map((d) =>
      [
        d.bundleCode,
        d.volunteerName,
        centreById[d.centreId]?.name || '',
        shelterById[d.shelterId]?.name || '',
        d.blankets,
        d.jackets,
        d.status,
        d.eta,
      ]
        .map(csvEscape)
        .join(',')
    )
    downloadFile('blanket-run-deliveries.csv', [header.join(','), ...rows].join('\n'))
    notify('Exported deliveries CSV report.', 'success')
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] font-display">Deliveries &amp; Audit Trail</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track every bundle from atomic reservation through shelter drop-off confirmation.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0B1F3A] hover:bg-slate-50 transition-colors"
        >
          <Download className="h-4 w-4 text-cyan-700" />
          Export CSV
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl bg-white border border-slate-200/80 p-2 shadow-xs">
        {['All', 'Pickup Claimed', 'In Transit', 'Delivered', 'Cancelled'].map((st) => (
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

      {filtered.length === 0 ? (
        <EmptyState
          icon={Truck}
          title="No deliveries found"
          description="Claim a bundle in Volunteer Pickups or change your status filter."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl bg-white border border-slate-200/80 shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Bundle</th>
                  <th className="py-3 px-4">Volunteer</th>
                  <th className="py-3 px-4">Origin → Shelter</th>
                  <th className="py-3 px-4 text-right">Blankets</th>
                  <th className="py-3 px-4 text-right">Jackets</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">ETA / Outcome</th>
                  <th className="py-3 px-4 text-right">Timeline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((d) => (
                  <tr key={d.id} className="hover:bg-cyan-50/30 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-xs font-bold text-[#0B1F3A]">{d.bundleCode}</td>
                    <td className="py-3.5 px-4 text-xs font-semibold text-slate-800">{d.volunteerName}</td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      <span className="font-medium text-slate-800">{centreById[d.centreId]?.name || 'Hub'}</span>
                      <span className="mx-1.5 text-cyan-600">→</span>
                      <span>{shelterById[d.shelterId]?.name || 'Shelter'}</span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-[#0B1F3A]">{d.blankets}</td>
                    <td className="py-3.5 px-4 text-right font-semibold text-cyan-700">{d.jackets}</td>
                    <td className="py-3.5 px-4">
                      <Badge variant={d.status} dot>{d.status}</Badge>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500">{d.eta}</td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelected(d)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-[#0B1F3A]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Trail
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Delivery Timeline Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Delivery Audit Trail · ${selected?.bundleCode || ''}`}
        subtitle={
          selected
            ? `${centreById[selected.centreId]?.name || 'Hub'} → ${shelterById[selected.shelterId]?.name || 'Shelter'}`
            : ''
        }
      >
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2.5 rounded-xl bg-slate-50 border border-slate-100 p-3 text-center">
              <div>
                <div className="text-[11px] text-slate-500">Blankets</div>
                <div className="text-lg font-bold text-[#0B1F3A]">{selected.blankets}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Jackets</div>
                <div className="text-lg font-bold text-cyan-700">{selected.jackets}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Driver</div>
                <div className="text-xs font-bold text-[#0B1F3A] mt-1.5">{selected.volunteerName}</div>
              </div>
            </div>

            <ol className="relative border-l-2 border-cyan-200 ml-2.5 space-y-5 pl-5">
              {(selected.timeline || []).map((step, idx) => (
                <li key={idx} className="relative">
                  <span className="absolute -left-[27px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-cyan-500 text-white">
                    <CheckCircle2 className="h-3 w-3" />
                  </span>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0B1F3A]">{step.status}</span>
                    <span className="text-[11px] text-slate-400">{formatDateTime(step.at)}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{step.note}</p>
                </li>
              ))}
            </ol>

            {selected.notes && (
              <div className="rounded-xl border border-slate-200/80 bg-[#EAF4FB]/50 p-3 text-xs text-slate-700">
                <strong>Delivery Notes:</strong> {selected.notes}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}

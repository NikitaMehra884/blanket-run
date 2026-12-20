const STYLES = {
  // Statuses
  Available: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  Reserved: 'bg-amber-50 text-amber-800 border-amber-200',
  'Pickup Claimed': 'bg-sky-50 text-sky-800 border-sky-200',
  'In Transit': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  Delivered: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Fulfilled: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Partially Fulfilled': 'bg-amber-50 text-amber-800 border-amber-200',
  Pending: 'bg-slate-100 text-slate-700 border-slate-200',
  Cancelled: 'bg-slate-100 text-slate-500 border-slate-200 line-through',
  Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Operational: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Low Stock': 'bg-amber-50 text-amber-800 border-amber-200',
  'Maintenance': 'bg-slate-100 text-slate-600 border-slate-200',
  // Priorities
  Critical: 'bg-rose-50 text-rose-700 border-rose-200',
  High: 'bg-orange-50 text-orange-700 border-orange-200',
  Medium: 'bg-sky-50 text-sky-700 border-sky-200',
  Low: 'bg-slate-100 text-slate-600 border-slate-200',
  // Conditions
  New: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  'Like New': 'bg-teal-50 text-teal-800 border-teal-200',
  Good: 'bg-slate-100 text-slate-700 border-slate-200',
}

const DOT_COLORS = {
  Critical: 'bg-rose-500',
  High: 'bg-orange-500',
  Available: 'bg-cyan-500',
  'Pickup Claimed': 'bg-sky-500',
  'In Transit': 'bg-indigo-500',
  Delivered: 'bg-emerald-500',
  Fulfilled: 'bg-emerald-500',
  Operational: 'bg-emerald-500',
  Active: 'bg-emerald-500',
}

export function Badge({ children, variant, dot = false, className = '' }) {
  const key = variant || String(children)
  const style = STYLES[key] || 'bg-slate-100 text-slate-700 border-slate-200'
  const dotColor = DOT_COLORS[key] || 'bg-slate-400'

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${style} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />}
      {children}
    </span>
  )
}

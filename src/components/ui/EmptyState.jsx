import { Inbox } from 'lucide-react'

export function EmptyState({ icon: Icon = Inbox, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/70 px-6 py-12 text-center">
      <div className="mb-3 rounded-2xl bg-[#EAF4FB] p-3 text-cyan-700">
        <Icon className="h-6 w-6" />
      </div>
      <h4 className="text-sm font-semibold text-[#0B1F3A]">{title}</h4>
      {description && <p className="mt-1 max-w-sm text-xs text-slate-500 leading-relaxed">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function LoadingGrid({ count = 4 }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200/80 p-5 animate-pulse">
          <div className="h-3 w-24 rounded bg-slate-200 mb-4" />
          <div className="h-7 w-16 rounded bg-slate-200 mb-2" />
          <div className="h-2.5 w-32 rounded bg-slate-100" />
        </div>
      ))}
    </div>
  )
}

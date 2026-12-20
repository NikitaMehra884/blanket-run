export function StatCard({ label, value, subtext, icon: Icon, accent = 'cyan', badge }) {
  const accentMap = {
    cyan: 'bg-cyan-50 text-cyan-700 border-cyan-100',
    navy: 'bg-[#EAF4FB] text-[#0B1F3A] border-[#D6ECFA]',
    amber: 'bg-amber-50 text-amber-700 border-amber-100',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    rose: 'bg-rose-50 text-rose-700 border-rose-100',
    indigo: 'bg-indigo-50 text-indigo-700 border-indigo-100',
  }

  return (
    <div className="group rounded-2xl bg-white border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(11,31,58,0.04)] hover:shadow-md hover:border-cyan-200/80 transition-all duration-200">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 truncate">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-[#0B1F3A] font-display">{value}</p>
        </div>
        {Icon && (
          <div className={`shrink-0 rounded-xl border p-2.5 transition-transform duration-200 group-hover:scale-105 ${accentMap[accent] || accentMap.cyan}`}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
      {(subtext || badge) && (
        <div className="mt-3 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 truncate">{subtext}</span>
          {badge}
        </div>
      )}
    </div>
  )
}

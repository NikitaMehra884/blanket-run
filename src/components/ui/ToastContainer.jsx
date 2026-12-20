import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { useApp } from '../../context/AppContext'

export function ToastContainer() {
  const { toasts, dismissToast } = useApp()
  if (!toasts.length) return null

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2.5 w-[min(380px,calc(100vw-2rem))] no-print">
      {toasts.map((t) => {
        const isErr = t.type === 'error'
        const isWarn = t.type === 'warning'
        const isInfo = t.type === 'info'
        const Icon = isErr || isWarn ? AlertCircle : isInfo ? Info : CheckCircle2
        const style = isErr
          ? 'border-rose-200 bg-white text-slate-900'
          : isWarn
          ? 'border-amber-200 bg-white text-slate-900'
          : isInfo
          ? 'border-cyan-200 bg-white text-slate-900'
          : 'border-emerald-200 bg-white text-slate-900'
        const iconStyle = isErr
          ? 'text-rose-600'
          : isWarn
          ? 'text-amber-600'
          : isInfo
          ? 'text-cyan-600'
          : 'text-emerald-600'

        return (
          <div
            key={t.id}
            role="status"
            className={`animate-slide-in flex items-start gap-3 rounded-xl border p-3.5 shadow-lg ${style}`}
          >
            <Icon className={`h-5 w-5 shrink-0 mt-0.5 ${iconStyle}`} />
            <div className="flex-1 min-w-0">
              {t.title && <p className="text-xs font-bold text-[#0B1F3A]">{t.title}</p>}
              <p className="text-xs text-slate-600 leading-snug mt-0.5">{t.message}</p>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )
      })}
    </div>
  )
}

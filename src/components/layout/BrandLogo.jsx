export function BrandLogo({ compact = false, dark = true }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-sky-600 shadow-sm shadow-cyan-950/30">
        <svg viewBox="0 0 36 36" className="h-5 w-5" fill="none" aria-hidden="true">
          <path
            d="M8 21C8 15.477 12.477 11 18 11H28L24.5 16.5H18C15.515 16.5 13.5 18.515 13.5 21C13.5 23.485 15.515 25.5 18 25.5H29L25.5 30H18C12.477 30 8 25.523 8 21Z"
            fill="#0B1F3A"
          />
          <path d="M12 6.5H28.5L26 10H9.5L12 6.5Z" fill="#EAF4FB" />
        </svg>
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className={`font-display text-sm font-extrabold tracking-tight ${dark ? 'text-white' : 'text-[#0B1F3A]'}`}>
            Blanket <span className={dark ? 'text-cyan-400' : 'text-cyan-600'}>Run</span>
          </div>
          <div className={`text-[10px] font-medium tracking-wide uppercase ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
            Winter Logistics
          </div>
        </div>
      )}
    </div>
  )
}

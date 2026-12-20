import { useEffect, useRef, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  BarChart3,
  Bell,
  Boxes,
  Building2,
  ChevronDown,
  Cloud,
  Database,
  HandHeart,
  LayoutDashboard,
  Menu,
  RefreshCw,
  Search,
  Settings,
  Truck,
  Users,
  X,
} from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { BrandLogo } from './BrandLogo'

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/centres', label: 'Collection Centres', icon: Building2 },
  { to: '/inventory', label: 'Inventory', icon: Boxes },
  { to: '/shelters', label: 'Shelter Requests', icon: HandHeart },
  { to: '/pickups', label: 'Volunteer Pickups', icon: Users, badgeKey: 'availableBundles' },
  { to: '/deliveries', label: 'Deliveries', icon: Truck, badgeKey: 'pendingDeliveries' },
  { to: '/analytics', label: 'Impact Analytics', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export function AppShell({ children }) {
  const {
    data,
    awsLive,
    refreshing,
    refresh,
    globalSearch,
    setGlobalSearch,
    activeVolunteer,
    updateSettings,
    api,
    notify,
  } = useApp()

  const [mobileOpen, setMobileOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const navigate = useNavigate()
  const notifRef = useRef(null)
  const profileRef = useRef(null)

  useEffect(() => {
    const onDocClick = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false)
      if (profileRef.current && !profileRef.current.contains(e.target)) setProfileOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const notifications = data?.notifications || []
  const unreadCount = notifications.filter((n) => !n.read).length
  const kpis = data?.dashboard?.kpis || {}

  const handleMarkRead = async () => {
    await api.markAllNotificationsRead()
    refresh(false)
    notify('All notifications marked as read.', 'info')
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0B1F3A] text-slate-200">
      <div className="flex h-16 items-center justify-between px-5 border-b border-white/10">
        <BrandLogo dark />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-3 pt-4 pb-2 flex-1 overflow-y-auto sidebar-scroll">
        <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400/90">
          Operations
        </p>
        <nav className="space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end, badgeKey }) => {
            const count = badgeKey ? kpis[badgeKey] : 0
            return (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `group flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-[#EAF4FB] text-[#0B1F3A] shadow-sm'
                      : 'text-slate-300 hover:bg-white/8 hover:text-white'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`h-[18px] w-[18px] shrink-0 ${
                          isActive ? 'text-cyan-700' : 'text-slate-400 group-hover:text-cyan-300'
                        }`}
                      />
                      <span className="truncate">{label}</span>
                    </span>
                    {count > 0 && (
                      <span
                        className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          isActive ? 'bg-[#0B1F3A] text-white' : 'bg-cyan-500/20 text-cyan-200'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            )
          })}
        </nav>
      </div>

      {/* Mode Indicator Card */}
      <div className="p-3 border-t border-white/10">
        <button
          type="button"
          onClick={() => navigate('/settings')}
          className="w-full rounded-xl bg-white/6 hover:bg-white/10 border border-white/10 p-3 text-left transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
              {awsLive ? (
                <Cloud className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Database className="h-3.5 w-3.5 text-cyan-400" />
              )}
              {awsLive ? 'AWS Live Mode' : 'Local Demo Engine'}
            </span>
            <span
              className={`h-2 w-2 rounded-full ${awsLive ? 'bg-emerald-400' : 'bg-cyan-400'} animate-pulse`}
            />
          </div>
          <p className="mt-1 text-[11px] text-slate-400 leading-snug">
            {awsLive
              ? 'API Gateway · Lambda · DynamoDB'
              : 'Not connected to AWS · localStorage demo'}
          </p>
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-[#F4F7FA]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col border-r border-slate-200/40">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 sm:px-6 backdrop-blur-md">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search shelters, hubs, bundles, volunteers…"
                aria-label="Global search"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/80 py-2 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500/20 transition-all"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Unmistakable Data Mode Pill */}
            <button
              type="button"
              onClick={() => navigate('/settings')}
              title={awsLive ? 'Connected to live AWS API Gateway' : 'Running locally in Demo Mode — NOT connected to AWS'}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] sm:text-[11px] font-bold tracking-wide whitespace-nowrap transition-colors ${
                awsLive
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-cyan-200 bg-[#EAF4FB] text-[#0B1F3A] hover:bg-[#D6ECFA]'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${awsLive ? 'bg-emerald-500' : 'bg-cyan-500'}`} />
              <span className="hidden sm:inline">{awsLive ? 'AWS LIVE' : 'LOCAL DEMO MODE'}</span>
              <span className="sm:hidden">{awsLive ? 'AWS' : 'DEMO'}</span>
            </button>

            {/* Refresh button */}
            <button
              type="button"
              onClick={() => refresh(false)}
              title="Refresh operational data"
              className="hidden sm:inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-[#0B1F3A] transition-colors"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin text-cyan-600' : ''}`} />
            </button>

            {/* Notifications */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-[#0B1F3A] transition-colors"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden animate-fade-in">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/70">
                    <span className="text-xs font-bold text-[#0B1F3A]">Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkRead}
                        className="text-xs font-medium text-cyan-700 hover:text-cyan-900"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-slate-500">All caught up.</div>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className={`px-4 py-3 ${n.read ? 'bg-white' : 'bg-[#EAF4FB]/40'}`}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#0B1F3A]">{n.title}</span>
                            <span className="text-[11px] text-slate-400 shrink-0">{n.time}</span>
                          </div>
                          <p className="mt-1 text-xs text-slate-600 leading-snug">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Active Volunteer Profile / Switcher */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white pl-1.5 pr-2.5 py-1 hover:bg-slate-50 transition-colors"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0B1F3A] text-xs font-bold text-cyan-300">
                  {activeVolunteer.initials || 'BR'}
                </div>
                <div className="hidden md:block text-left leading-tight">
                  <div className="text-xs font-semibold text-[#0B1F3A]">{activeVolunteer.name}</div>
                  <div className="text-[10px] text-slate-500">Active Volunteer</div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400 hidden md:block" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden animate-fade-in">
                  <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Switch Active Volunteer
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Great for testing multi-volunteer pickups
                    </p>
                  </div>
                  <div className="p-1.5">
                    {(data?.volunteers || []).map((v) => {
                      const active = v.id === activeVolunteer.id
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            updateSettings({ activeVolunteerId: v.id })
                            setProfileOpen(false)
                            notify(`Switched active volunteer to ${v.name}.`, 'info')
                          }}
                          className={`w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                            active ? 'bg-[#EAF4FB] text-[#0B1F3A] font-semibold' : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0B1F3A]/90 text-[11px] font-bold text-white">
                            {v.initials}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate">{v.name}</div>
                            <div className="text-[10px] text-slate-500 truncate">{v.vehicle}</div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  )
}

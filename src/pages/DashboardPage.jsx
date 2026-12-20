import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Layers,
  Lock,
  ShieldCheck,
  Shirt,
  Truck,
  Users,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useApp } from '../context/AppContext'
import { Badge } from '../components/ui/Badge'
import { LoadingGrid } from '../components/ui/EmptyState'
import { StatCard } from '../components/ui/StatCard'
import { formatNumber, formatRelativeTime, percent } from '../utils/format'

export function DashboardPage() {
  const { data, loading, error, refresh, awsLive } = useApp()

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-64 rounded-lg bg-slate-200 animate-pulse" />
        <LoadingGrid count={8} />
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        <h2 className="text-base font-bold">Unable to load dashboard</h2>
        <p className="mt-1 text-sm text-rose-700">{error}</p>
        <button
          type="button"
          onClick={() => refresh(true)}
          className="mt-4 rounded-xl bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800"
        >
          Retry
        </button>
      </div>
    )
  }

  const { kpis, charts, urgentRequests, activities } = data.dashboard

  const kpiCards = [
    {
      label: 'Total Blankets Collected',
      value: formatNumber(kpis.totalBlankets),
      subtext: `${formatNumber(kpis.availableBlankets)} currently available`,
      icon: Layers,
      accent: 'navy',
    },
    {
      label: 'Total Jackets Collected',
      value: formatNumber(kpis.totalJackets),
      subtext: `${formatNumber(kpis.availableJackets)} currently available`,
      icon: Shirt,
      accent: 'cyan',
    },
    {
      label: 'Available Stock',
      value: formatNumber(kpis.availableStock),
      subtext: 'Ready to bundle & dispatch',
      icon: Boxes,
      accent: 'cyan',
    },
    {
      label: 'Reserved Stock',
      value: formatNumber(kpis.reservedStock),
      subtext: 'Locked by active volunteer pickups',
      icon: Lock,
      accent: 'amber',
    },
    {
      label: 'Total Shelter Requests',
      value: formatNumber(kpis.totalShelterRequests),
      subtext: `${kpis.openShelterRequests} open requests needing items`,
      icon: ClipboardList,
      accent: 'indigo',
    },
    {
      label: 'Pending Deliveries',
      value: formatNumber(kpis.pendingDeliveries),
      subtext: `${kpis.availableBundles} open bundles waiting`,
      icon: Truck,
      accent: 'amber',
    },
    {
      label: 'Completed Deliveries',
      value: formatNumber(kpis.completedDeliveries),
      subtext: `${formatNumber(kpis.deliveredStock)} items delivered`,
      icon: CheckCircle2,
      accent: 'emerald',
    },
    {
      label: 'Active Volunteers',
      value: formatNumber(kpis.activeVolunteers),
      subtext: 'Verified drivers on winter standby',
      icon: Users,
      accent: 'navy',
    },
  ]

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0B1F3A] via-[#102A43] to-[#123859] p-6 text-white shadow-md">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-cyan-400/15 border border-cyan-300/30 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200 mb-2">
              <ShieldCheck className="h-3.5 w-3.5" />
              {awsLive ? 'Connected to Live AWS API Gateway' : 'Local Demo Mode · Atomic Stock Integrity Active'}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight font-display">
              Winter Operations Overview
            </h1>
            <p className="mt-1 text-sm text-slate-300 max-w-2xl">
              Live visibility from donation collection to shelter confirmation. Stock updates and
              volunteer bundle claims execute atomically to eliminate double-claims and overselling.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <Link
              to="/pickups"
              className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-[#071426] hover:bg-cyan-400 transition-colors shadow-sm"
            >
              Volunteer Pickups
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/shelters"
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/15 transition-colors"
            >
              Shelter Requests
            </Link>
          </div>
        </div>
      </div>

      {/* 8 Operational KPI Cards */}
      <section aria-label="Key operational statistics">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {kpiCards.map((card) => (
            <StatCard key={card.label} {...card} />
          ))}
        </div>
      </section>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Donation Trends */}
        <div className="lg:col-span-2 rounded-2xl bg-white border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-[#0B1F3A]">Donation &amp; Delivery Trends</h2>
              <p className="text-xs text-slate-500">7-day flow of collected blankets, jackets, and completed deliveries</p>
            </div>
            <Badge variant="Available">Live 7-Day</Badge>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.trends} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="blanketGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0B1F3A" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#0B1F3A" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="jacketGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#06B6D4" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                    boxShadow: '0 8px 24px rgba(11,31,58,0.1)',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area type="monotone" dataKey="blankets" name="Blankets" stroke="#0B1F3A" strokeWidth={2.2} fill="url(#blanketGrad)" />
                <Area type="monotone" dataKey="jackets" name="Jackets" stroke="#06B6D4" strokeWidth={2.2} fill="url(#jacketGrad)" />
                <Area type="monotone" dataKey="delivered" name="Delivered Items" stroke="#10B981" strokeWidth={2} fillOpacity={0} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Stock Distribution */}
        <div className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-xs flex flex-col">
          <div className="mb-2">
            <h2 className="text-sm font-bold text-[#0B1F3A]">Stock Distribution</h2>
            <p className="text-xs text-slate-500">Available vs. reserved vs. delivered</p>
          </div>
          <div className="h-56 w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={charts.stockDistribution}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={82}
                  paddingAngle={4}
                >
                  {charts.stockDistribution.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} stroke="none" />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
            {charts.stockDistribution.map((s) => (
              <div key={s.name} className="text-center">
                <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-500">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                  {s.name}
                </div>
                <div className="text-sm font-bold text-[#0B1F3A] mt-0.5">{formatNumber(s.value)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Secondary Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Shelter Demand vs Available Inventory */}
        <div className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-xs">
          <div className="mb-4">
            <h2 className="text-sm font-bold text-[#0B1F3A]">Shelter Demand vs. Available Inventory</h2>
            <p className="text-xs text-slate-500">Open unfulfilled need compared to unreserved hub stock &amp; active reservations</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.demandVsAvailable} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="item" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="demand" name="Open Demand" fill="#E11D48" radius={[6, 6, 0, 0]} />
                <Bar dataKey="reserved" name="Reserved In Flight" fill="#F59E0B" radius={[6, 6, 0, 0]} />
                <Bar dataKey="available" name="Available Stock" fill="#06B6D4" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Delivery Completion Pipeline */}
        <div className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-xs">
          <div className="mb-4">
            <h2 className="text-sm font-bold text-[#0B1F3A]">Delivery Completion Pipeline</h2>
            <p className="text-xs text-slate-500">Bundle counts across every fulfillment stage</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.deliveryStatusChart} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }} />
                <Bar dataKey="count" name="Bundles" radius={[6, 6, 0, 0]}>
                  {charts.deliveryStatusChart.map((d) => (
                    <Cell key={d.stage} fill={d.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Urgent Shelter Requests & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-500" />
              <h2 className="text-sm font-bold text-[#0B1F3A]">Urgent Shelter Requests</h2>
            </div>
            <Link to="/shelters" className="text-xs font-semibold text-cyan-700 hover:text-cyan-900">
              View all →
            </Link>
          </div>

          <div className="space-y-3">
            {urgentRequests.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No urgent open requests right now.</p>
            ) : (
              urgentRequests.map((req) => {
                const totalReq = req.requiredBlankets + req.requiredJackets
                const totalDone = req.fulfilledBlankets + req.fulfilledJackets
                const pct = percent(totalDone, totalReq)
                return (
                  <div
                    key={req.id}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 hover:border-cyan-200 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-[#0B1F3A] truncate">
                            {req.shelter?.name || 'Unknown Shelter'}
                          </span>
                          <Badge variant={req.priority} dot>
                            {req.priority}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {req.requiredBlankets} blankets · {req.requiredJackets} jackets requested
                          {' '}({Math.max(0, req.requiredBlankets - req.fulfilledBlankets)}B / {Math.max(0, req.requiredJackets - req.fulfilledJackets)}J remaining)
                        </p>
                      </div>
                      <Badge variant={req.status}>{req.status}</Badge>
                    </div>
                    <div className="mt-2.5 flex items-center gap-3">
                      <div className="h-1.5 flex-1 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#0B1F3A] to-cyan-500 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-semibold text-slate-600 w-9 text-right">{pct}%</span>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-cyan-600" />
              <h2 className="text-sm font-bold text-[#0B1F3A]">Recent Operational Activity</h2>
            </div>
            <Link to="/deliveries" className="text-xs font-semibold text-cyan-700 hover:text-cyan-900">
              Audit log →
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {activities.map((act) => (
              <div key={act.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-cyan-500" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#0B1F3A] truncate">{act.title}</p>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {formatRelativeTime(act.timestamp)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 leading-snug">{act.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

import { Download, HeartHandshake, ShieldCheck, Timer, TrendingUp } from 'lucide-react'
import {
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
import { StatCard } from '../components/ui/StatCard'
import { downloadFile, formatNumber, percent } from '../utils/format'

export function AnalyticsPage() {
  const { data, notify } = useApp()

  const kpis = data?.dashboard?.kpis || {}
  const charts = data?.dashboard?.charts || {}
  const inventory = data?.inventory || []
  const requests = data?.shelterRequests || []

  const totalRequested = requests
    .filter((r) => r.status !== 'Cancelled')
    .reduce((s, r) => s + r.requiredBlankets + r.requiredJackets, 0)
  const totalFulfilled = requests
    .filter((r) => r.status !== 'Cancelled')
    .reduce((s, r) => s + r.fulfilledBlankets + r.fulfilledJackets, 0)
  const coveragePct = percent(totalFulfilled, totalRequested)

  // Compute real avg claim-to-delivery duration strictly from delivery timeline timestamps
  const deliveredTimings = (data?.deliveries || [])
    .filter((d) => d.status === 'Delivered' && Array.isArray(d.timeline) && d.timeline.length >= 2)
    .map((d) => {
      const start = d.timeline.find((e) => e.status === 'Pickup Claimed') || d.timeline[0]
      const end = d.timeline.find((e) => e.status === 'Delivered') || d.timeline[d.timeline.length - 1]
      const diffHrs = (new Date(end.at).getTime() - new Date(start.at).getTime()) / 3600000
      return Number.isFinite(diffHrs) && diffHrs >= 0 ? diffHrs : null
    })
    .filter((h) => h !== null)
  const avgClaimToDrop = deliveredTimings.length
    ? `${(deliveredTimings.reduce((s, h) => s + h, 0) / deliveredTimings.length).toFixed(1)} hrs`
    : 'No deliveries'

  const conditionBreakdown = ['New', 'Like New', 'Good'].map((cond, idx) => ({
    name: cond,
    value: inventory.filter((i) => i.condition === cond).reduce((s, i) => s + i.quantity, 0),
    color: ['#0B1F3A', '#06B6D4', '#64748B'][idx],
  }))

  const volunteerLeaderboard = [...(data?.volunteers || [])]
    .sort((a, b) => b.completedRuns - a.completedRuns)
    .map((v) => ({ name: v.name.split(' ')[0], runs: v.completedRuns }))

  const handleExportReport = () => {
    const report = {
      generatedAt: new Date().toISOString(),
      project: 'Blanket Run — Winter Logistics Impact Report',
      kpis,
      coveragePct,
      centreBreakdown: charts.centreStats,
      conditionBreakdown,
    }
    downloadFile('blanket-run-impact-report.json', JSON.stringify(report, null, 2), 'application/json')
    notify('Downloaded impact analytics JSON report.', 'success')
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] font-display">Impact Analytics</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Measure real-world winter warmth impact, hub throughput, and volunteer delivery efficiency.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportReport}
          className="inline-flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#102A43]"
        >
          <Download className="h-4 w-4 text-cyan-300" />
          Export Report (JSON)
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Estimated People Warmed"
          value={formatNumber(kpis.deliveredStock)}
          subtext="1 delivered coat or blanket = 1 recipient"
          icon={HeartHandshake}
          accent="emerald"
        />
        <StatCard
          label="Shelter Coverage Rate"
          value={`${coveragePct}%`}
          subtext={`${totalFulfilled} / ${totalRequested} requested items delivered`}
          icon={TrendingUp}
          accent="cyan"
        />
        <StatCard
          label="Avg. Claim-to-Drop Time"
          value={avgClaimToDrop}
          subtext={deliveredTimings.length ? `From ${deliveredTimings.length} completed deliveries` : 'Complete a delivery to measure'}
          icon={Timer}
          accent="navy"
        />
        <StatCard
          label="Duplicate-Claim Guard"
          value="Atomic"
          subtext={data?.volunteers?.[0]?.email ? 'Local serialized lock (mirrors DynamoDB)' : 'DynamoDB TransactWrite ConditionExpression'}
          icon={ShieldCheck}
          accent="indigo"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-[#0B1F3A]">Collection Centre Stock Throughput</h2>
          <p className="text-xs text-slate-500 mb-4">Stacked breakdown across hubs</p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.centreStats || []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="available" name="Available" stackId="a" fill="#06B6D4" />
                <Bar dataKey="reserved" name="Reserved" stackId="a" fill="#F59E0B" />
                <Bar dataKey="delivered" name="Delivered" stackId="a" fill="#0B1F3A" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-[#0B1F3A]">Donation Condition Quality Mix</h2>
          <p className="text-xs text-slate-500 mb-4">Verified quality of collected winter gear</p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={conditionBreakdown} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={52} outerRadius={84} paddingAngle={4}>
                  {conditionBreakdown.map((c) => <Cell key={c.name} fill={c.color} stroke="none" />)}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
            {conditionBreakdown.map((c) => (
              <div key={c.name} className="text-center">
                <div className="text-[11px] font-medium text-slate-500">{c.name}</div>
                <div className="text-sm font-bold text-[#0B1F3A]">{formatNumber(c.value)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-xs">
        <h2 className="text-sm font-bold text-[#0B1F3A]">Top Volunteer Run Completions</h2>
        <p className="text-xs text-slate-500 mb-4">Completed shelter deliveries per verified volunteer driver</p>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={volunteerLeaderboard} layout="vertical" margin={{ top: 4, right: 20, left: 16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <YAxis dataKey="name" type="category" tick={{ fontSize: 12, fill: '#0B1F3A', fontWeight: 600 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }} />
              <Bar dataKey="runs" name="Completed Runs" fill="#0891B2" radius={[0, 6, 6, 0]} barSize={24} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}

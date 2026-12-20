import { useState } from 'react'
import { CheckCircle2, Cloud, Database, RotateCcw, Server, ShieldCheck } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { API_ENDPOINTS } from '../services/config'
import { awsApi } from '../services/awsApi'

const DYNAMODB_TABLES = [
  { name: 'CollectionCentres', pk: 'id (S)', gsi: 'status-index', purpose: 'Donation hubs & capacity' },
  { name: 'Inventory', pk: 'id (S)', gsi: 'centreId-itemType-index', purpose: 'Blanket/jacket batches & locks' },
  { name: 'Shelters', pk: 'id (S)', gsi: '—', purpose: 'Shelter profiles & contacts' },
  { name: 'ShelterRequests', pk: 'id (S)', gsi: 'status-priority-index', purpose: 'Dynamic winter requirements' },
  { name: 'PickupClaims', pk: 'id (S)', gsi: 'status-index, requestId-index', purpose: 'Bundles & conditional locks' },
  { name: 'Deliveries', pk: 'id (S)', gsi: 'bundleId-index', purpose: 'Full audit trail & outcomes' },
]

export function SettingsPage() {
  const { settings, updateSettings, awsLive, api, refresh, notify } = useApp()
  const [urlInput, setUrlInput] = useState(settings.apiBaseUrl || '')
  const [regionInput, setRegionInput] = useState(settings.awsRegion || 'ap-south-1')
  const [modeInput, setModeInput] = useState(settings.mode || 'mock')
  const [testing, setTesting] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [resetting, setResetting] = useState(false)

  const handleSave = (e) => {
    e.preventDefault()
    if (modeInput === 'aws' && !urlInput.trim()) {
      notify('Enter a valid API Gateway base URL before enabling AWS Live Mode.', 'warning')
      return
    }
    updateSettings({
      mode: modeInput,
      apiBaseUrl: urlInput.trim().replace(/\/+$/, ''),
      awsRegion: regionInput.trim() || 'ap-south-1',
    })
    notify(
      modeInput === 'aws'
        ? 'Switched to AWS Live API Gateway mode.'
        : 'Switched to Local Demo Engine (no AWS credentials required).',
      'success',
      'Configuration Saved'
    )
  }

  const handleTestHealth = async () => {
    if (!urlInput.trim()) {
      notify('Please enter your API Gateway URL first.', 'warning')
      return
    }
    setTesting(true)
    try {
      const targetUrl = urlInput.trim().replace(/\/+$/, '')
      const res = await awsApi.healthCheck(targetUrl)
      notify(
        `API Gateway healthy in ${res.region || regionInput}! Service: ${res.service || 'blanket-run-api'}`,
        'success',
        'Connection Verified'
      )
    } catch (err) {
      notify(`Connection test failed: ${err.message}`, 'error', 'Unreachable Endpoint')
    } finally {
      setTesting(false)
    }
  }

  const handleReset = async () => {
    setResetting(true)
    try {
      await api.resetDemoData()
      await refresh(false)
      setResetOpen(false)
      notify('Sample data reset to clean hackathon demo state.', 'success', 'Demo Reset')
    } catch (err) {
      notify(err.message, 'error')
    } finally {
      setResetting(false)
    }
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A] font-display">Settings &amp; AWS Integration</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Switch cleanly between the local atomic demo engine and your deployed Amazon API Gateway backend.
        </p>
      </div>

      {/* Mode Configuration */}
      <form onSubmit={handleSave} className="rounded-2xl bg-white border border-slate-200/80 p-6 shadow-xs space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2.5">
            {awsLive ? <Cloud className="h-5 w-5 text-emerald-600" /> : <Database className="h-5 w-5 text-cyan-600" />}
            <div>
              <h2 className="text-sm font-bold text-[#0B1F3A]">Backend Data Mode</h2>
              <p className="text-xs text-slate-500">Zero AWS keys or secrets are ever stored in browser code.</p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border ${
              awsLive
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-cyan-50 text-cyan-800 border-cyan-200'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {awsLive ? 'Active: AWS Live API' : 'Active: Local Demo Engine'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            {
              id: 'mock',
              title: 'Local Demo Engine',
              desc: 'Runs entirely in browser with persistent localStorage and simulated atomic locks.',
              icon: Database,
            },
            {
              id: 'aws',
              title: 'AWS Production API',
              desc: 'Connects to Amazon API Gateway → AWS Lambda → Amazon DynamoDB.',
              icon: Cloud,
            },
          ].map(({ id, title, desc, icon: Icon }) => {
            const active = modeInput === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => setModeInput(id)}
                className={`rounded-xl border p-4 text-left transition-all ${
                  active
                    ? 'border-cyan-500 bg-[#EAF4FB]/60 ring-2 ring-cyan-500/20'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-bold text-[#0B1F3A]">
                  <Icon className={`h-4 w-4 ${active ? 'text-cyan-700' : 'text-slate-400'}`} />
                  {title}
                </div>
                <p className="mt-1 text-xs text-slate-600">{desc}</p>
              </button>
            )
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              API Gateway Base URL (<code className="font-mono text-[11px]">VITE_API_BASE_URL</code>)
            </label>
            <input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://abc123def4.execute-api.ap-south-1.amazonaws.com/prod"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">AWS Region</label>
            <input
              value={regionInput}
              onChange={(e) => setRegionInput(e.target.value)}
              placeholder="ap-south-1"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={handleTestHealth}
            disabled={testing}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-60"
          >
            {testing ? 'Checking /health…' : 'Test API Connection'}
          </button>
          <button
            type="submit"
            className="rounded-xl bg-[#0B1F3A] px-5 py-2 text-xs font-semibold text-white hover:bg-[#102A43]"
          >
            Save Configuration
          </button>
        </div>
      </form>

      {/* AWS DynamoDB & API Gateway Blueprint */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-3">
            <Server className="h-4 w-4 text-cyan-700" />
            <h2 className="text-sm font-bold text-[#0B1F3A]">Amazon DynamoDB Tables (aws/template.yaml)</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3">Table</th>
                  <th className="py-2 pr-3">PK</th>
                  <th className="py-2 pr-3">GSI</th>
                  <th className="py-2">Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {DYNAMODB_TABLES.map((t) => (
                  <tr key={t.name}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[#0B1F3A]">{t.name}</td>
                    <td className="py-2.5 pr-3 font-mono text-slate-500">{t.pk}</td>
                    <td className="py-2.5 pr-3 font-mono text-slate-500">{t.gsi}</td>
                    <td className="py-2.5 text-slate-600">{t.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheck className="h-4 w-4 text-cyan-700" />
            <h2 className="text-sm font-bold text-[#0B1F3A]">API Gateway Endpoints (aws/lambda/)</h2>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {API_ENDPOINTS.map((ep) => (
              <div key={`${ep.method}-${ep.path}`} className="py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="rounded bg-[#EAF4FB] px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-800 shrink-0">
                    {ep.method}
                  </span>
                  <span className="font-mono text-[#0B1F3A] truncate">{ep.path}</span>
                </div>
                <span className="text-slate-500 truncate hidden sm:inline">{ep.desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Demo Maintenance */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-[#0B1F3A]">Reset Demo Data</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {awsLive
              ? 'Disabled in AWS Live Mode to protect production DynamoDB tables. Use aws/dynamodb/seed.mjs safely from CLI instead.'
              : 'Restore initial sample centres, inventory batches, critical shelter requests, and claimable bundles for a fresh presentation.'}
          </p>
        </div>
        <button
          type="button"
          disabled={awsLive}
          onClick={() => setResetOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Sample State
        </button>
      </div>

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirm={handleReset}
        loading={resetting}
        title="Reset Blanket Run Demo Data?"
        message="This resets local browser state back to the default hackathon dataset. Use this before a live judging demo to restore clean claimable bundles."
        confirmLabel="Reset Data"
      />
    </div>
  )
}

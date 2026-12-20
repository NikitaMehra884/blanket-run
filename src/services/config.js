// Runtime & build-time configuration for Blanket Run.
// Strictly NO AWS credentials, secrets, or private keys in frontend code.

const STORAGE_SETTINGS_KEY = 'blanket_run_settings_v1'

export function getEnvConfig() {
  const mode = (import.meta.env.VITE_API_MODE || 'mock').toLowerCase() === 'aws' ? 'aws' : 'mock'
  const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '')
  const awsRegion = import.meta.env.VITE_AWS_REGION || 'ap-south-1'
  const environmentLabel = import.meta.env.VITE_ENVIRONMENT_LABEL || 'Hackathon Demo'

  return { mode, apiBaseUrl, awsRegion, environmentLabel }
}

export function getRuntimeSettings() {
  const env = getEnvConfig()
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      const resolvedUrl = (parsed.apiBaseUrl ?? env.apiBaseUrl ?? '').replace(/\/+$/, '')
      const resolvedMode = parsed.mode === 'aws' && resolvedUrl ? 'aws' : parsed.mode === 'mock' ? 'mock' : env.mode === 'aws' && resolvedUrl ? 'aws' : 'mock'
      return {
        mode: resolvedMode,
        apiBaseUrl: resolvedUrl,
        awsRegion: parsed.awsRegion || env.awsRegion,
        activeVolunteerId: parsed.activeVolunteerId || 'vol-1',
        activeVolunteerName: parsed.activeVolunteerName || '',
        environmentLabel: env.environmentLabel,
        notificationsEnabled: parsed.notificationsEnabled !== false,
      }
    }
  } catch {
    // Fallback cleanly if storage is unavailable
  }
  return {
    mode: env.mode === 'aws' && env.apiBaseUrl ? 'aws' : 'mock',
    apiBaseUrl: env.apiBaseUrl,
    awsRegion: env.awsRegion,
    activeVolunteerId: 'vol-1',
    activeVolunteerName: '',
    environmentLabel: env.environmentLabel,
    notificationsEnabled: true,
  }
}

export function saveRuntimeSettings(partial) {
  const current = getRuntimeSettings()
  const next = {
    ...current,
    ...partial,
    apiBaseUrl: (partial.apiBaseUrl ?? current.apiBaseUrl ?? '').replace(/\/+$/, ''),
  }
  try {
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(next))
  } catch {
    // ignore quota errors
  }
  return next
}

export const API_ENDPOINTS = [
  { method: 'GET', path: '/health', handler: 'analytics.mjs', desc: 'API health & region check' },
  { method: 'GET', path: '/analytics/dashboard', handler: 'analytics.mjs', desc: 'Aggregated KPIs & charts' },
  { method: 'GET/POST/PUT', path: '/centres', handler: 'centres.mjs', desc: 'Collection centre CRUD' },
  { method: 'GET/POST/PUT', path: '/inventory', handler: 'inventory.mjs', desc: 'Donations & non-negative stock' },
  { method: 'GET/POST/PUT', path: '/shelters', handler: 'shelters.mjs', desc: 'Shelter profiles CRUD' },
  { method: 'GET/POST/PUT', path: '/requests', handler: 'shelters.mjs', desc: 'Shelter needs & dynamic updates' },
  { method: 'GET', path: '/requests/{id}/preview', handler: 'shelters.mjs', desc: 'Live requirement impact preview' },
  { method: 'POST', path: '/bundles', handler: 'inventory.mjs', desc: 'Create open donation bundle' },
  { method: 'GET', path: '/bundles', handler: 'pickups.mjs', desc: 'List claimable bundles' },
  { method: 'POST', path: '/pickups/{id}/claim', handler: 'pickups.mjs', desc: 'Atomic conditional claim' },
  { method: 'PUT', path: '/pickups/{id}/status', handler: 'pickups.mjs', desc: 'Transit & delivery transitions' },
  { method: 'GET', path: '/deliveries', handler: 'deliveries.mjs', desc: 'Delivery log & audit trail' },
]

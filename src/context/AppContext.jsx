import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { awsApi } from '../services/awsApi'
import { getRuntimeSettings, saveRuntimeSettings } from '../services/config'
import { mockApi } from '../services/mockApi'

const AppContext = createContext(null)

export function AppProvider({ children }) {
  const [settings, setSettings] = useState(() => getRuntimeSettings())
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)
  const [globalSearch, setGlobalSearch] = useState('')
  const [toasts, setToasts] = useState([])

  const notify = useCallback((message, type = 'success', title = '') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    setToasts((prev) => [...prev, { id, message, type, title }])
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 4500)
  }, [])

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const awsLive = settings.mode === 'aws' && Boolean(settings.apiBaseUrl)
  const api = useMemo(() => (awsLive ? awsApi : mockApi), [awsLive])

  const refresh = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true)
    else setRefreshing(true)
    setError(null)
    try {
      const snapshot = await api.getSnapshot()
      setData(snapshot)
    } catch (err) {
      setError(err.message || 'Failed to load operational data.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [api])

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const snapshot = await api.getSnapshot()
        if (!active) return
        setData(snapshot)
        setError(null)
      } catch (err) {
        if (!active) return
        setError(err.message || 'Failed to load operational data.')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [api])

  const updateSettings = useCallback(
    (partial) => {
      const next = saveRuntimeSettings(partial)
      setSettings(next)
      return next
    },
    []
  )

  const activeVolunteer = useMemo(() => {
    const list = data?.volunteers || []
    if (list.length) {
      const matched = list.find((v) => v.id === settings.activeVolunteerId)
      if (matched) return matched
      if (!awsLive) return list[0]
    }
    if (awsLive) {
      const customName = (settings.activeVolunteerName || '').trim() || 'Field Volunteer'
      const initials = customName
        .split(/\s+/)
        .filter(Boolean)
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'FV'
      return {
        id: settings.activeVolunteerId || 'vol-live-1',
        name: customName,
        initials,
        vehicle: 'AWS Live Session',
        region: settings.awsRegion || 'ap-south-1',
      }
    }
    return { id: 'vol-1', name: 'Maya Patel', initials: 'MP', region: 'Downtown & Harbor', vehicle: 'Compact SUV' }
  }, [data?.volunteers, settings.activeVolunteerId, settings.activeVolunteerName, settings.awsRegion, awsLive])

  const value = useMemo(
    () => ({
      api,
      data,
      loading,
      refreshing,
      error,
      settings,
      awsLive,
      activeVolunteer,
      globalSearch,
      setGlobalSearch,
      refresh,
      updateSettings,
      notify,
      toasts,
      dismissToast,
    }),
    [
      api,
      data,
      loading,
      refreshing,
      error,
      settings,
      awsLive,
      activeVolunteer,
      globalSearch,
      refresh,
      updateSettings,
      notify,
      toasts,
      dismissToast,
    ]
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}

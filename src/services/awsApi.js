import { getRuntimeSettings } from './config'

// Production REST API client pointing to Amazon API Gateway -> AWS Lambda -> Amazon DynamoDB.
// No AWS credentials or secret keys are ever stored or sent from the browser.

const REQUEST_TIMEOUT_MS = 15000

async function request(path, options = {}, overrideBaseUrl = null) {
  const baseUrl = (overrideBaseUrl ?? getRuntimeSettings().apiBaseUrl ?? '').replace(/\/+$/, '')
  if (!baseUrl) {
    const err = new Error('AWS API Gateway URL is not configured. Add VITE_API_BASE_URL or switch to Demo Mode in Settings.')
    err.status = 503
    throw err
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  let res
  try {
    res = await fetch(`${baseUrl}${path}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      signal: controller.signal,
      ...options,
    })
  } catch (netErr) {
    clearTimeout(timer)
    if (netErr.name === 'AbortError') {
      const err = new Error('Request to AWS API Gateway timed out after 15 seconds.')
      err.status = 504
      throw err
    }
    const err = new Error(
      `Unable to reach API endpoint (${baseUrl}). Check CORS settings, URL validity, and network connectivity.`
    )
    err.status = 0
    throw err
  } finally {
    clearTimeout(timer)
  }

  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(body.message || body.error || `AWS API error (${res.status})`)
    err.status = res.status
    err.code = body.code || 'AwsApiError'
    err.meta = body.meta || null
    throw err
  }
  return body
}

export const awsApi = {
  async getSnapshot() {
    const [dashboard, centres, inventory, shelters, requests, bundles, deliveries] = await Promise.all([
      request('/analytics/dashboard'),
      request('/centres'),
      request('/inventory'),
      request('/shelters'),
      request('/requests'),
      request('/bundles'),
      request('/deliveries'),
    ])

    return {
      dashboard,
      collectionCentres: centres.items || [],
      inventory: inventory.items || [],
      shelters: shelters.items || [],
      shelterRequests: requests.items || [],
      bundles: bundles.items || [],
      deliveries: deliveries.items || [],
      volunteers: dashboard.volunteers || [],
      trends: dashboard.charts?.trends || [],
      activities: dashboard.activities || [],
      notifications: dashboard.notifications || [],
    }
  },

  async resetDemoData() {
    const err = new Error('Reset Demo Data is disabled in AWS Live Mode to protect DynamoDB records.')
    err.status = 403
    throw err
  },

  async markAllNotificationsRead() {
    return []
  },

  async createCentre(payload) {
    return request('/centres', { method: 'POST', body: JSON.stringify(payload) })
  },

  async updateCentre(id, payload) {
    return request(`/centres/${id}`, { method: 'PUT', body: JSON.stringify(payload) })
  },

  async addDonation(payload) {
    return request('/inventory', { method: 'POST', body: JSON.stringify(payload) })
  },

  async updateInventoryBatch(id, payload) {
    return request(`/inventory/${id}`, { method: 'PUT', body: JSON.stringify(payload) })
  },

  async createShelter(payload) {
    return request('/shelters', { method: 'POST', body: JSON.stringify(payload) })
  },

  async updateShelter(id, payload) {
    return request(`/shelters/${id}`, { method: 'PUT', body: JSON.stringify(payload) })
  },

  async createShelterRequest(payload) {
    return request('/requests', { method: 'POST', body: JSON.stringify(payload) })
  },

  async previewRequirementUpdate(requestId, requiredBlankets, requiredJackets) {
    return request(
      `/requests/${requestId}/preview?blankets=${encodeURIComponent(requiredBlankets)}&jackets=${encodeURIComponent(requiredJackets)}`
    )
  },

  async updateShelterRequest(requestId, payload, options = {}) {
    return request(`/requests/${requestId}`, {
      method: 'PUT',
      body: JSON.stringify({ ...payload, options }),
    })
  },

  async createBundle(payload) {
    return request('/bundles', { method: 'POST', body: JSON.stringify(payload) })
  },

  async claimPickup(bundleId, volunteerId, volunteerName, expectedVersion = null) {
    return request(`/pickups/${bundleId}/claim`, {
      method: 'POST',
      body: JSON.stringify({ volunteerId, volunteerName, expectedVersion }),
    })
  },

  async updatePickupStatus(bundleId, nextStatus, note = '') {
    return request(`/pickups/${bundleId}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status: nextStatus, note }),
    })
  },

  async healthCheck(overrideBaseUrl = null) {
    return request('/health', {}, overrideBaseUrl)
  },
}

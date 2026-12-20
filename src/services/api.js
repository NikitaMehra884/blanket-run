import { awsApi } from './awsApi'
import { getRuntimeSettings } from './config'
import { mockApi } from './mockApi'

export function getActiveApi() {
  const settings = getRuntimeSettings()
  return settings.mode === 'aws' && settings.apiBaseUrl ? awsApi : mockApi
}

export function isAwsLiveMode() {
  const settings = getRuntimeSettings()
  return settings.mode === 'aws' && Boolean(settings.apiBaseUrl)
}

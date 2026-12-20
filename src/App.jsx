import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppProvider } from './context/AppContext'
import { AppShell } from './components/layout/AppShell'
import { ToastContainer } from './components/ui/ToastContainer'
import { DashboardPage } from './pages/DashboardPage'
import { CentresPage } from './pages/CentresPage'
import { InventoryPage } from './pages/InventoryPage'
import { SheltersPage } from './pages/SheltersPage'
import { PickupsPage } from './pages/PickupsPage'
import { DeliveriesPage } from './pages/DeliveriesPage'
import { AnalyticsPage } from './pages/AnalyticsPage'
import { SettingsPage } from './pages/SettingsPage'

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <AppShell>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/centres" element={<CentresPage />} />
            <Route path="/inventory" element={<InventoryPage />} />
            <Route path="/shelters" element={<SheltersPage />} />
            <Route path="/pickups" element={<PickupsPage />} />
            <Route path="/deliveries" element={<DeliveriesPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell>
        <ToastContainer />
      </BrowserRouter>
    </AppProvider>
  )
}

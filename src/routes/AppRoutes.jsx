import { Route, Routes } from 'react-router-dom'
import AdminLayout from '../components/layout/AdminLayout'
import CustomerLayout from '../components/layout/CustomerLayout'
import PublicLayout from '../components/layout/PublicLayout'
import StaffLayout from '../components/layout/StaffLayout'
import ProtectedRoute from '../components/routes/ProtectedRoute'
import DashboardPage from '../pages/DashboardPage'
import HomePage from '../pages/HomePage'
import JoinPage from '../pages/JoinPage'
import LoginPage from '../pages/LoginPage'
import NotFoundPage from '../pages/NotFoundPage'
import RewardsPage from '../pages/RewardsPage'
import AdminCustomersPage from '../pages/admin/AdminCustomersPage'
import AdminDashboardPage from '../pages/admin/AdminDashboardPage'
import AdminGiftsPage from '../pages/admin/AdminGiftsPage'
import AdminProductsPage from '../pages/admin/AdminProductsPage'
import AdminPurchasesPage from '../pages/admin/AdminPurchasesPage'
import AdminRedemptionsPage from '../pages/admin/AdminRedemptionsPage'
import AdminReportsPage from '../pages/admin/AdminReportsPage'
import AdminSettingsPage from '../pages/admin/AdminSettingsPage'
import AdminVerifyPurchasePage from '../pages/admin/AdminVerifyPurchasePage'

// Future Supabase Auth integration will pass live session and role flags here.
const PREVIEW_ACCESS = {
  isCustomerAuthenticated: true,
  isStaffAuthenticated: true,
  isAdminAuthenticated: true,
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/rewards" element={<RewardsPage />} />
        <Route path="/login" element={<LoginPage portalRole="customer" />} />
        <Route path="/staff/login" element={<LoginPage portalRole="staff" />} />
        <Route path="/admin/login" element={<LoginPage portalRole="admin" />} />
        <Route path="/join" element={<JoinPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute
            isAllowed={PREVIEW_ACCESS.isCustomerAuthenticated}
            redirectTo="/login"
          >
            <CustomerLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route
          path="*"
          element={
            <NotFoundPage
              homeTo="/dashboard"
              homeLabel="Back to Dashboard"
            />
          }
        />
      </Route>

      <Route
        path="/staff"
        element={
          <ProtectedRoute
            isAllowed={PREVIEW_ACCESS.isStaffAuthenticated}
            redirectTo="/staff/login"
          >
            <StaffLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<AdminVerifyPurchasePage />} />
        <Route path="redemptions" element={<AdminRedemptionsPage />} />
        <Route
          path="*"
          element={
            <NotFoundPage
              homeTo="/staff"
              homeLabel="Back to Staff Desk"
            />
          }
        />
      </Route>

      <Route
        path="/admin"
        element={
          <ProtectedRoute
            isAllowed={PREVIEW_ACCESS.isAdminAuthenticated}
            redirectTo="/admin/login"
          >
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<AdminDashboardPage />} />
        <Route path="customers" element={<AdminCustomersPage />} />
        <Route path="products" element={<AdminProductsPage />} />
        <Route path="purchases" element={<AdminPurchasesPage />} />
        <Route path="verify-purchase" element={<AdminVerifyPurchasePage />} />
        <Route path="gifts" element={<AdminGiftsPage />} />
        <Route path="redemptions" element={<AdminRedemptionsPage />} />
        <Route path="reports" element={<AdminReportsPage />} />
        <Route path="settings" element={<AdminSettingsPage />} />
        <Route
          path="*"
          element={
            <NotFoundPage
              homeTo="/admin"
              homeLabel="Back to Admin Dashboard"
            />
          }
        />
      </Route>
    </Routes>
  )
}

import { useState } from 'react'
import { Link, Outlet, useNavigate } from 'react-router-dom'
import {
  Award,
  ExternalLink,
  Gift,
  LayoutDashboard,
  LogOut,
  Receipt,
  Stamp,
  User,
} from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import { useAuth } from '../../hooks/useAuth'
import ConfirmationModal from '../common/ConfirmationModal'
import Navbar from './Navbar'
import Sidebar from './Sidebar'
import { DASHBOARD_NAV_ITEMS } from '../../data/customerMockData'

const CUSTOMER_ICONS = {
  overview: LayoutDashboard,
  'stamp-card': Stamp,
  rewards: Gift,
  purchases: Receipt,
  redemptions: Award,
  profile: User,
}

export default function CustomerLayout() {
  const navigate = useNavigate()
  const { profile, signOut } = useAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [activeSection, setActiveSection] = useState('overview')
  const [logoutModalOpen, setLogoutModalOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)

  const customer = {
    id: profile?.member_code ?? '',
    fullName: profile?.full_name ?? 'Valued Guest',
    email: profile?.email ?? '',
    mobileNumber: profile?.mobile_number ?? '',
    memberSince: profile?.created_at
      ? new Date(profile.created_at).toLocaleDateString('en-IN', {
          month: 'short',
          year: 'numeric',
        })
      : '',
    preferredStore: BRAND_CONFIG.locationLabel,
    membershipTier: 'Gift Club Member',
  }

  const sidebarItems = DASHBOARD_NAV_ITEMS.map((item) => ({
    ...item,
    icon: CUSTOMER_ICONS[item.id] ?? LayoutDashboard,
  }))

  const handleRequestLogout = () => {
    setSidebarOpen(false)
    setLogoutModalOpen(true)
  }

  const handleConfirmLogout = async () => {
    setIsLoggingOut(true)
    try {
      await signOut()
      setLogoutModalOpen(false)
      navigate('/login', { replace: true })
    } finally {
      setIsLoggingOut(false)
    }
  }

  return (
    <div className="flex min-h-screen bg-[#FAF8F2] text-[#242424]">
      <Sidebar
        theme="light"
        brandTo="/"
        items={sidebarItems}
        activeItemId={activeSection}
        onSelectItem={setActiveSection}
        mobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        navLabel="Dashboard sections"
        headerSlot={
          <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#FAF8F2] p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
              {customer.membershipTier}
            </p>
            <p className="mt-0.5 truncate text-sm font-semibold text-[#11121B]">
              {customer.fullName}
            </p>
            <p className="mt-1 font-mono text-xs text-[#777777]">
              {customer.id}
            </p>
          </div>
        }
        footerSlot={
          <div className="space-y-2">
            <Link
              to="/"
              onClick={() => setSidebarOpen(false)}
              className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-[#242424] hover:bg-[#FAF8F2]"
            >
              <span>Showroom Home</span>
              <ExternalLink
                className="h-4 w-4 text-[#777777]"
                aria-hidden="true"
              />
            </Link>

            <button
              type="button"
              onClick={handleRequestLogout}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        }
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Navbar
          variant="portal"
          brandTo="/"
          portalLabel={BRAND_CONFIG.loyaltyProgramName}
          portalTitle={customer.preferredStore}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
          badgeSlot={
            <div className="hidden items-center gap-2 rounded-full border border-[#D4AF37]/40 bg-[#FAF8F2] px-3.5 py-1.5 text-xs sm:flex">
              <span className="text-[#777777]">Passport ID:</span>
              <span className="font-mono font-semibold text-[#11121B]">
                {customer.id}
              </span>
            </div>
          }
          actionSlot={
            <button
              type="button"
              onClick={handleRequestLogout}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#11121B]/20 bg-white px-3.5 py-2 text-xs font-medium text-[#11121B] transition-colors hover:bg-[#FAF8F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] sm:text-sm"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Logout</span>
            </button>
          }
        />

        <main className="flex-1">
          <Outlet
            context={{
              customer,
              onLogout: handleRequestLogout,
            }}
          />
        </main>
      </div>

      <ConfirmationModal
        isOpen={logoutModalOpen}
        title={`Sign out of ${BRAND_CONFIG.shopName}?`}
        subtitle={BRAND_CONFIG.loyaltyProgramName}
        message="You will be signed out of your current session and returned to the member login page."
        confirmLabel="Logout"
        cancelLabel="Stay on Dashboard"
        variant="danger"
        isLoading={isLoggingOut}
        onConfirm={handleConfirmLogout}
        onClose={() => !isLoggingOut && setLogoutModalOpen(false)}
      />
    </div>
  )
}

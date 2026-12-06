import { useState } from 'react'
import { Link, Outlet, useNavigate } from 'react-router-dom'
import {
  Award,
  BarChart3,
  CheckSquare,
  ExternalLink,
  Gift,
  LayoutDashboard,
  LogOut,
  Package,
  Receipt,
  Settings,
  Shield,
  Users,
} from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import { useAuth } from '../../hooks/useAuth'
import ConfirmationModal from '../common/ConfirmationModal'
import Navbar from './Navbar'
import Sidebar from './Sidebar'
import { ADMIN_NAV_ITEMS } from '../../data/adminMockData'

const ADMIN_ICONS = {
  dashboard: LayoutDashboard,
  customers: Users,
  products: Package,
  purchases: Receipt,
  'verify-purchase': CheckSquare,
  gifts: Gift,
  redemptions: Award,
  reports: BarChart3,
  settings: Settings,
}

export default function AdminLayout() {
  const navigate = useNavigate()
  const { profile, signOut } = useAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [logoutModalOpen, setLogoutModalOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)

  const sidebarItems = ADMIN_NAV_ITEMS.map((item) => ({
    ...item,
    end: item.to === '/admin',
    icon: ADMIN_ICONS[item.id] ?? LayoutDashboard,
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
      navigate('/admin/login', { replace: true })
    } finally {
      setIsLoggingOut(false)
    }
  }

  return (
    <div className="flex min-h-screen bg-[#FAF8F2] text-[#242424]">
      <Sidebar
        theme="dark"
        brandTo="/admin"
        brandSubtitle="Admin"
        items={sidebarItems}
        mobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        navLabel="Admin navigation"
        headerSlot={
          profile && (
            <div className="rounded-2xl border border-[#D4AF37]/30 bg-white/[0.04] p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
                {profile.role}
              </p>
              <p className="mt-0.5 truncate text-sm font-semibold text-white">
                {profile.full_name}
              </p>
            </div>
          )
        }
        footerSlot={
          <div className="space-y-2 text-xs">
            <Link
              to="/"
              onClick={() => setSidebarOpen(false)}
              className="flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-stone-300 hover:bg-white/5 hover:text-white"
            >
              <span>Showroom Home</span>
              <ExternalLink
                className="h-4 w-4 text-stone-400"
                aria-hidden="true"
              />
            </Link>

            <button
              type="button"
              onClick={handleRequestLogout}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium text-red-400 hover:bg-white/5 hover:text-red-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400"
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
          brandTo="/admin"
          brandSubtitle="Admin"
          portalLabel="Showroom Management"
          portalTitle={BRAND_CONFIG.locationLabel}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
          badgeSlot={
            <span className="hidden items-center gap-1.5 rounded-full border border-[#D4AF37]/40 bg-[#FAF8F2] px-3 py-1 text-xs font-medium text-[#11121B] sm:inline-flex">
              <Shield className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
              Showroom Owner
            </span>
          }
          actionSlot={
            <div className="flex items-center gap-2">
              <Link
                to="/"
                className="hidden items-center gap-1.5 rounded-full border border-[#11121B]/20 bg-white px-3.5 py-2 text-xs font-medium text-[#242424] transition-colors hover:bg-[#FAF8F2] sm:inline-flex sm:text-sm"
              >
                <span>Storefront</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>

              <button
                type="button"
                onClick={handleRequestLogout}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#11121B]/20 bg-white px-3.5 py-2 text-xs font-medium text-[#11121B] transition-colors hover:bg-[#FAF8F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] sm:text-sm"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Logout</span>
              </button>
            </div>
          }
        />

        <main className="flex-1">
          <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
            <Outlet />
          </div>
        </main>
      </div>

      <ConfirmationModal
        isOpen={logoutModalOpen}
        title={`Sign out of ${BRAND_CONFIG.shopName} Admin?`}
        subtitle="Showroom Management Portal"
        message="You will be signed out and returned to the admin login screen."
        confirmLabel="Logout"
        cancelLabel="Stay in Admin"
        variant="danger"
        isLoading={isLoggingOut}
        onConfirm={handleConfirmLogout}
        onClose={() => !isLoggingOut && setLogoutModalOpen(false)}
      />
    </div>
  )
}

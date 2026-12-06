import { useState } from 'react'
import { Link, Outlet, useNavigate } from 'react-router-dom'
import {
  Award,
  CheckSquare,
  ExternalLink,
  LogOut,
  Shield,
} from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import ConfirmationModal from '../common/ConfirmationModal'
import Navbar from './Navbar'
import Sidebar from './Sidebar'

const STAFF_NAV_ITEMS = [
  {
    id: 'verify-purchase',
    label: 'Verify Purchase',
    to: '/staff',
    end: true,
    icon: CheckSquare,
  },
  {
    id: 'redemptions',
    label: 'Gift Redemptions',
    to: '/staff/redemptions',
    end: false,
    icon: Award,
  },
]

export default function StaffLayout() {
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [logoutModalOpen, setLogoutModalOpen] = useState(false)

  const handleRequestLogout = () => {
    setSidebarOpen(false)
    setLogoutModalOpen(true)
  }

  const handleConfirmLogout = () => {
    setLogoutModalOpen(false)
    navigate('/staff/login')
  }

  return (
    <div className="flex min-h-screen bg-[#FAF8F2] text-[#242424]">
      <Sidebar
        theme="dark"
        brandTo="/staff"
        brandSubtitle="Staff Desk"
        items={STAFF_NAV_ITEMS}
        mobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        navLabel="Staff navigation"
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
          brandTo="/staff"
          brandSubtitle="Staff"
          portalLabel="Showroom Counter"
          portalTitle={`${BRAND_CONFIG.shopName} — Staff Billing & Stamp Desk`}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
          badgeSlot={
            <span className="hidden items-center gap-1.5 rounded-full border border-[#D4AF37]/40 bg-[#FAF8F2] px-3 py-1 text-xs font-medium text-[#11121B] sm:inline-flex">
              <Shield className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
              Showroom Staff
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
        title={`Sign out of ${BRAND_CONFIG.shopName} Staff Desk?`}
        subtitle="Showroom Staff Portal"
        message="You will be returned to the staff login screen."
        confirmLabel="Logout"
        cancelLabel="Stay on Staff Desk"
        variant="danger"
        onConfirm={handleConfirmLogout}
        onClose={() => setLogoutModalOpen(false)}
      />
    </div>
  )
}

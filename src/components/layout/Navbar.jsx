import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import BrandLogo from '../common/BrandLogo'

function getPortalTarget(role) {
  if (role === 'owner') return { to: '/admin', label: 'Admin Dashboard' }
  if (role === 'staff') return { to: '/staff', label: 'Staff Desk' }
  return { to: '/dashboard', label: 'My Dashboard' }
}

export default function Navbar({
  variant = 'public',
  brandTo = '/',
  brandSubtitle,
  portalLabel,
  portalTitle,
  badgeSlot,
  actionSlot,
  sidebarOpen = false,
  onToggleSidebar,
}) {
  const { isAuthenticated, isEmailVerified, role } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const closeMenu = () => setMobileMenuOpen(false)
  const isSignedIn = isAuthenticated && isEmailVerified
  const portalTarget = getPortalTarget(role)

  if (variant === 'portal') {
    return (
      <header className="sticky top-0 z-30 border-b border-[#11121B]/10 bg-white/95 backdrop-blur">
        <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label={
                sidebarOpen ? 'Close navigation menu' : 'Open navigation menu'
              }
              aria-expanded={sidebarOpen}
              className="inline-flex items-center justify-center rounded-lg p-2 text-[#242424] hover:bg-[#FAF8F2] hover:text-[#11121B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] lg:hidden"
            >
              {sidebarOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>

            <div className="lg:hidden">
              <BrandLogo
                to={brandTo}
                size="sm"
                subtitle={brandSubtitle}
              />
            </div>

            {portalTitle && (
              <div className="hidden min-w-0 lg:block">
                {portalLabel && (
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-[#D4AF37]">
                    {portalLabel}
                  </p>
                )}
                <p className="truncate text-sm font-semibold text-[#11121B]">
                  {portalTitle}
                </p>
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {badgeSlot}
            {actionSlot}
          </div>
        </div>
      </header>
    )
  }

  return (
    <header className="sticky top-0 z-40 border-b border-[#D4AF37]/30 bg-[#FAF8F2]/95 backdrop-blur">
      <div className="mx-auto flex h-18 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <BrandLogo to="/" size="md" onClick={closeMenu} />

        {/* Desktop Navigation */}
        <nav
          className="hidden items-center gap-7 md:flex"
          aria-label="Primary navigation"
        >
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `text-sm font-medium transition-colors ${
                isActive
                  ? 'text-[#11121B] underline decoration-[#D4AF37] decoration-2 underline-offset-8'
                  : 'text-[#777777] hover:text-[#11121B]'
              }`
            }
          >
            Home
          </NavLink>
          <Link
            to="/#how-it-works"
            className="text-sm font-medium text-[#777777] transition-colors hover:text-[#11121B]"
          >
            How It Works
          </Link>
          <Link
            to="/#rewards"
            className="text-sm font-medium text-[#777777] transition-colors hover:text-[#11121B]"
          >
            Rewards
          </Link>
        </nav>

        {/* Desktop Auth Actions */}
        <div className="hidden items-center gap-3 md:flex">
          {isSignedIn ? (
            <Link
              to={portalTarget.to}
              className="rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2 text-sm font-semibold text-[#D4AF37] transition-colors hover:bg-[#1d1f2e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
            >
              {portalTarget.label}
            </Link>
          ) : (
            <>
              <NavLink
                to="/login"
                className={({ isActive }) =>
                  `rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#11121B]/10 text-[#11121B]'
                      : 'text-[#242424] hover:bg-[#11121B]/5 hover:text-[#11121B]'
                  }`
                }
              >
                Login
              </NavLink>
              <Link
                to="/join"
                className="rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2 text-sm font-semibold text-[#D4AF37] transition-colors hover:bg-[#1d1f2e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
              >
                Join Now
              </Link>
            </>
          )}
        </div>

        {/* Mobile Menu Toggle */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          className="inline-flex items-center justify-center rounded-lg p-2 text-[#242424] hover:bg-[#11121B]/5 hover:text-[#11121B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] md:hidden"
          aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileMenuOpen}
          aria-controls="mobile-navigation"
        >
          {mobileMenuOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          id="mobile-navigation"
          className="border-t border-[#D4AF37]/25 bg-white px-4 py-4 md:hidden"
          aria-label="Mobile navigation"
        >
          <div className="flex flex-col gap-1.5">
            <NavLink
              to="/"
              end
              onClick={closeMenu}
              className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#242424] hover:bg-[#FAF8F2]"
            >
              Home
            </NavLink>
            <Link
              to="/#how-it-works"
              onClick={closeMenu}
              className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#242424] hover:bg-[#FAF8F2]"
            >
              How It Works
            </Link>
            <Link
              to="/#rewards"
              onClick={closeMenu}
              className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#242424] hover:bg-[#FAF8F2]"
            >
              Rewards
            </Link>

            <div className="mt-3 flex flex-col gap-2 border-t border-[#11121B]/10 pt-3">
              {isSignedIn ? (
                <Link
                  to={portalTarget.to}
                  onClick={closeMenu}
                  className="rounded-full border border-[#D4AF37] bg-[#11121B] px-4 py-2.5 text-center text-sm font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
                >
                  {portalTarget.label}
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={closeMenu}
                    className="rounded-full border border-[#11121B]/20 px-4 py-2.5 text-center text-sm font-medium text-[#242424] hover:bg-[#FAF8F2]"
                  >
                    Login
                  </Link>
                  <Link
                    to="/join"
                    onClick={closeMenu}
                    className="rounded-full border border-[#D4AF37] bg-[#11121B] px-4 py-2.5 text-center text-sm font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
                  >
                    Join Now
                  </Link>
                </>
              )}
            </div>
          </div>
        </nav>
      )}
    </header>
  )
}

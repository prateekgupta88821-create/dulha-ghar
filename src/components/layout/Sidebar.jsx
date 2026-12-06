import { useEffect } from 'react'
import { NavLink } from 'react-router-dom'
import { X } from 'lucide-react'
import BrandLogo from '../common/BrandLogo'

export default function Sidebar({
  theme = 'light',
  brandTo = '/',
  brandSubtitle,
  headerSlot,
  items = [],
  activeItemId,
  onSelectItem,
  footerSlot,
  mobileOpen = false,
  onCloseMobile,
  navLabel = 'Sidebar navigation',
}) {
  const isDark = theme === 'dark'

  useEffect(() => {
    if (!mobileOpen) return undefined

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onCloseMobile?.()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [mobileOpen, onCloseMobile])

  const renderItem = (item) => {
    const Icon = item.icon

    if (item.to) {
      return (
        <NavLink
          key={item.id}
          to={item.to}
          end={item.end}
          onClick={onCloseMobile}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
              isDark
                ? isActive
                  ? 'border border-[#D4AF37]/50 bg-white/10 text-[#D4AF37]'
                  : 'text-stone-300 hover:bg-white/5 hover:text-white'
                : isActive
                  ? 'border border-[#D4AF37]/50 bg-[#11121B] text-[#D4AF37]'
                  : 'text-[#242424] hover:bg-[#FAF8F2] hover:text-[#11121B]'
            }`
          }
        >
          {({ isActive }) => (
            <>
              {Icon && (
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive
                      ? 'text-[#D4AF37]'
                      : isDark
                        ? 'text-stone-400'
                        : 'text-[#777777]'
                  }`}
                  aria-hidden="true"
                />
              )}
              <span>{item.label}</span>
            </>
          )}
        </NavLink>
      )
    }

    const isActive = activeItemId === item.id
    return (
      <a
        key={item.id}
        href={item.href}
        onClick={() => {
          onSelectItem?.(item.id)
          onCloseMobile?.()
        }}
        className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
          isDark
            ? isActive
              ? 'border border-[#D4AF37]/50 bg-white/10 text-[#D4AF37]'
              : 'text-stone-300 hover:bg-white/5 hover:text-white'
            : isActive
              ? 'border border-[#D4AF37]/50 bg-[#11121B] text-[#D4AF37]'
              : 'text-[#242424] hover:bg-[#FAF8F2] hover:text-[#11121B]'
        }`}
      >
        {Icon && (
          <Icon
            className={`h-4 w-4 shrink-0 ${
              isActive
                ? 'text-[#D4AF37]'
                : isDark
                  ? 'text-stone-400'
                  : 'text-[#777777]'
            }`}
            aria-hidden="true"
          />
        )}
        <span>{item.label}</span>
      </a>
    )
  }

  const sidebarBody = (
    <div
      className={`flex h-full flex-col justify-between px-4 py-6 ${
        isDark ? 'bg-[#11121B] text-stone-200' : 'bg-white text-[#242424]'
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-2 px-1">
          <BrandLogo
            to={brandTo}
            subtitle={brandSubtitle}
            dark={isDark}
            size="sm"
            onClick={onCloseMobile}
          />

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 lg:hidden ${
              isDark
                ? 'text-stone-300 hover:bg-white/10 hover:text-white focus-visible:outline-[#D4AF37]'
                : 'text-[#777777] hover:bg-[#FAF8F2] hover:text-[#11121B] focus-visible:outline-[#D4AF37]'
            }`}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {headerSlot && <div className="mt-6">{headerSlot}</div>}

        <nav className="mt-6 space-y-1" aria-label={navLabel}>
          {items.map(renderItem)}
        </nav>
      </div>

      {footerSlot && (
        <div
          className={`border-t pt-4 ${
            isDark ? 'border-[#D4AF37]/20' : 'border-[#11121B]/10'
          }`}
        >
          {footerSlot}
        </div>
      )}
    </div>
  )

  return (
    <>
      <aside
        className={`hidden w-64 shrink-0 lg:block ${
          isDark
            ? 'border-r border-[#D4AF37]/20 bg-[#11121B]'
            : 'border-r border-[#11121B]/10 bg-white'
        }`}
      >
        <div className="sticky top-0 h-screen overflow-y-auto">
          {sidebarBody}
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#11121B]/60"
            aria-hidden="true"
            onClick={onCloseMobile}
          />
          <aside
            aria-label={`Mobile ${navLabel}`}
            className={`relative z-50 h-full w-72 max-w-[85vw] overflow-y-auto shadow-xl ${
              isDark
                ? 'bg-[#11121B]'
                : 'border-r border-[#11121B]/10 bg-white'
            }`}
          >
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  )
}

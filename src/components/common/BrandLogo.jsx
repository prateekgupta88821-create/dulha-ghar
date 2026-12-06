import { Link } from 'react-router-dom'
import { BRAND_CONFIG } from '../../config/brand'

const SIZE_CLASSES = {
  sm: 'h-9',
  md: 'h-11',
  lg: 'h-14',
}

export default function BrandLogo({
  to = '/',
  variant = 'transparent',
  dark = false,
  size = 'md',
  subtitle,
  onClick,
  className = '',
}) {
  const heightClass = SIZE_CLASSES[size] ?? SIZE_CLASSES.md
  const logoSrc =
    variant === 'plaque'
      ? BRAND_CONFIG.logoAssets.plaque
      : dark
        ? BRAND_CONFIG.logoAssets.transparentDark
        : BRAND_CONFIG.logoAssets.transparentLight

  const content = (
    <span className={`inline-flex items-center gap-3 ${className}`}>
      <img
        src={logoSrc}
        alt={`${BRAND_CONFIG.shopName} — ${BRAND_CONFIG.tagline}`}
        className={`w-auto object-contain ${heightClass} ${
          variant === 'plaque'
            ? 'rounded-lg border border-[#D4AF37]/50 shadow-xs'
            : ''
        }`}
      />
      {subtitle && (
        <span
          className={`hidden border-l pl-3 text-[11px] font-semibold uppercase tracking-widest sm:inline-block ${
            dark
              ? 'border-[#D4AF37]/30 text-[#D4AF37]'
              : 'border-[#11121B]/15 text-[#777777]'
          }`}
        >
          {subtitle}
        </span>
      )}
    </span>
  )

  if (!to) {
    return content
  }

  return (
    <Link
      to={to}
      onClick={onClick}
      className="inline-flex items-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37]"
    >
      {content}
    </Link>
  )
}

import { Loader2 } from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'

const SIZE_CLASSES = {
  sm: 'h-4 w-4',
  md: 'h-6 w-6',
  lg: 'h-8 w-8',
}

export default function LoadingSpinner({
  size = 'md',
  label,
  centered = false,
  className = '',
}) {
  const iconSize = SIZE_CLASSES[size] ?? SIZE_CLASSES.md

  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2.5 text-[#242424] ${
        centered ? 'w-full justify-center py-10' : ''
      } ${className}`}
    >
      <Loader2
        className={`${iconSize} animate-spin text-[#D4AF37]`}
        aria-hidden="true"
      />
      {label ? (
        <span className="text-sm font-medium">{label}</span>
      ) : (
        <span className="sr-only">Loading {BRAND_CONFIG.shopName}...</span>
      )}
    </div>
  )
}

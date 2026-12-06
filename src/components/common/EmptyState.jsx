import { Award } from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'

export default function EmptyState({
  icon: Icon = Award,
  title = 'No records found',
  description = `No ${BRAND_CONFIG.loyaltyProgramName} records match your current view.`,
  action,
  className = '',
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D4AF37]/45 bg-white px-6 py-10 text-center ${className}`}
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#D4AF37]/40 bg-[#11121B] text-[#D4AF37]">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <h3 className="mt-4 text-sm font-semibold text-[#242424]">{title}</h3>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#777777]">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

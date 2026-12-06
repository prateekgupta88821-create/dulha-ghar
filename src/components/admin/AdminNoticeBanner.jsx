import { Info } from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'

export default function AdminNoticeBanner({ message }) {
  return (
    <div
      role="note"
      className="flex items-start gap-2.5 rounded-2xl border border-[#D4AF37]/40 bg-white px-4 py-3 text-xs leading-relaxed text-[#242424]"
    >
      <Info
        className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
        aria-hidden="true"
      />
      <span>
        {message ??
          `${BRAND_CONFIG.shopName} UI Preview Mode: Displaying sample showroom records. Live database queries will connect via Supabase in the backend phase.`}
      </span>
    </div>
  )
}

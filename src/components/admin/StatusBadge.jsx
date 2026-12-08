const STATUS_STYLES = {
  Active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Verified: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  verified: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Redeemed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  redeemed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'In Stock': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Out of Stock': 'bg-red-50 text-red-800 border-red-200',
  Inactive: 'bg-stone-100 text-[#777777] border-stone-200',
  '+1 Active': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Eligible (+1 Stamp)': 'bg-[#D4AF37] text-[#11121B] border-[#D4AF37]',
  'Below ₹1,000': 'bg-amber-100 text-amber-950 border-amber-300',
  'Reward Ready': 'bg-[#11121B] text-[#D4AF37] border-[#D4AF37]/60',
  unlocked: 'bg-[#11121B] text-[#D4AF37] border-[#D4AF37]/60',
  'Pending Pickup': 'bg-[#FAF8F2] text-[#11121B] border-[#D4AF37]/60',
  Pending: 'bg-[#FAF8F2] text-[#11121B] border-[#D4AF37]/60',
  pending: 'bg-[#FAF8F2] text-[#11121B] border-[#D4AF37]/60',
  'Low Stock': 'bg-amber-50 text-amber-900 border-amber-200',
  'Reward Item': 'bg-[#FAF8F2] text-[#242424] border-[#11121B]/15',
  Archived: 'bg-stone-100 text-[#777777] border-stone-200',
  Cancelled: 'bg-red-50 text-red-800 border-red-200',
  cancelled: 'bg-red-50 text-red-800 border-red-200',
  Refunded: 'bg-amber-50 text-amber-900 border-amber-200',
  refunded: 'bg-amber-50 text-amber-900 border-amber-200',
  voided: 'bg-stone-100 text-[#777777] border-stone-200',
  revoked: 'bg-red-50 text-red-800 border-red-200',
}

export default function StatusBadge({ status }) {
  const normalized = String(status ?? '')
  const label = normalized
    ? normalized.charAt(0).toUpperCase() + normalized.slice(1)
    : 'Unknown'
  const styleClass =
    STATUS_STYLES[normalized] ??
    STATUS_STYLES[normalized.toLowerCase()] ??
    'bg-[#FAF8F2] text-[#242424] border-[#11121B]/15'

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${styleClass}`}
    >
      {label}
    </span>
  )
}

const STATUS_STYLES = {
  Active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Verified: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Redeemed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'In Stock': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Reward Ready': 'bg-[#11121B] text-[#D4AF37] border-[#D4AF37]/60',
  'Pending Pickup': 'bg-[#FAF8F2] text-[#11121B] border-[#D4AF37]/60',
  Pending: 'bg-[#FAF8F2] text-[#11121B] border-[#D4AF37]/60',
  'Low Stock': 'bg-amber-50 text-amber-900 border-amber-200',
  'Reward Item': 'bg-[#FAF8F2] text-[#242424] border-[#11121B]/15',
  Archived: 'bg-stone-100 text-[#777777] border-stone-200',
}

export default function StatusBadge({ status }) {
  const styleClass =
    STATUS_STYLES[status] ?? 'bg-[#FAF8F2] text-[#242424] border-[#11121B]/15'

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${styleClass}`}
    >
      {status}
    </span>
  )
}

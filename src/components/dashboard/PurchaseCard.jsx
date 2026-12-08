import { Check, Receipt } from 'lucide-react'

export default function PurchaseCard({ purchase }) {
  const {
    receiptNumber,
    date,
    itemsSummary,
    itemCount,
    amountFormatted,
    stampsEarned,
    paymentMethod,
    status = 'verified',
    stampStatus,
  } = purchase

  const stampBadge =
    status === 'cancelled' || status === 'refunded' || stampStatus === 'voided'
      ? {
          classes: 'bg-stone-100 text-[#777777]',
          text: status === 'refunded' ? 'Refunded (Void)' : 'Cancelled',
          earned: false,
        }
      : status === 'pending'
        ? {
            classes: 'bg-amber-50 text-amber-900',
            text: 'Pending Verification',
            earned: false,
          }
        : stampsEarned > 0
          ? {
              classes: 'bg-[#11121B] text-[#D4AF37]',
              text: `+${stampsEarned} ${stampsEarned === 1 ? 'Stamp' : 'Stamps'}`,
              earned: true,
            }
          : {
              classes: 'bg-[#FAF8F2] text-[#777777]',
              text: 'Below ₹1,000',
              earned: false,
            }

  return (
    <article className="flex flex-col justify-between gap-4 rounded-2xl border border-[#11121B]/10 bg-white p-4 sm:flex-row sm:items-center sm:p-5">
      <div className="flex min-w-0 items-start gap-3.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FAF8F2] text-[#11121B] ring-1 ring-[#D4AF37]/30">
          <Receipt className="h-5 w-5" aria-hidden="true" />
        </span>

        <div className="min-w-0">
          <h3 className="break-words text-sm font-semibold text-[#242424]">
            {itemsSummary}
          </h3>
          <p className="mt-1 break-words text-xs text-[#777777]">
            {date} &bull; Bill{' '}
            <span className="font-mono text-[#242424]">{receiptNumber}</span>{' '}
            &bull; {itemCount} {itemCount === 1 ? 'item' : 'items'} &bull;{' '}
            {paymentMethod}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-4 border-t border-[#11121B]/10 pt-3 sm:justify-end sm:border-t-0 sm:pt-0">
        <span className="text-sm font-semibold tabular-nums text-[#11121B]">
          {amountFormatted}
        </span>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${stampBadge.classes}`}
        >
          {stampBadge.earned && (
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {stampBadge.text}
        </span>
      </div>
    </article>
  )
}

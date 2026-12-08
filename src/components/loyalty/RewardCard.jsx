import { Check, CheckCircle2, Clock, Lock, Unlock } from 'lucide-react'

export default function RewardCard({
  title,
  description,
  imageUrl,
  stampsRequired,
  tier,
  perks = [],
  isUnlocked,
  isPending = false,
  isRedeemed = false,
  availabilityLabel,
  stampsRemaining,
  voucherCode,
  validityNote,
  statusSlot,
  footerSlot,
  actionSlot,
}) {
  const hasLockState = typeof isUnlocked === 'boolean'

  return (
    <article
      className={`flex flex-col justify-between rounded-3xl border p-6 transition-colors ${
        hasLockState && !isUnlocked
          ? 'border-[#11121B]/15 bg-[#FAF8F2]'
          : hasLockState && isUnlocked
            ? 'border-[#D4AF37] bg-white shadow-2xs'
            : 'border-[#D4AF37]/35 bg-white shadow-2xs'
      }`}
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-widest text-[#D4AF37]">
            {tier ?? `${stampsRequired} Purchases`}
          </span>

          {statusSlot ? (
            statusSlot
          ) : hasLockState ? (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                isRedeemed
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                  : isPending
                    ? 'border border-amber-200 bg-amber-50 text-amber-800'
                    : isUnlocked
                      ? 'bg-[#11121B] text-[#D4AF37]'
                      : 'bg-[#11121B]/10 text-[#777777]'
              }`}
            >
              {isRedeemed ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {availabilityLabel ?? 'Redeemed'}
                </>
              ) : isPending ? (
                <>
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {availabilityLabel ?? 'Pending Pickup'}
                </>
              ) : isUnlocked ? (
                <>
                  <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                  {availabilityLabel ?? `Unlocked (${stampsRequired} Stamps)`}
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  {availabilityLabel ?? `Locked (${stampsRequired} Stamps)`}
                </>
              )}
            </span>
          ) : (
            <span className="rounded-full border border-[#D4AF37]/50 bg-[#11121B] px-3 py-1 text-xs font-semibold text-[#D4AF37]">
              {stampsRequired} Purchases
            </span>
          )}
        </div>

        <div className="mt-4 flex items-start gap-3.5">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={title}
              className="h-14 w-14 shrink-0 rounded-2xl border border-[#D4AF37]/50 object-cover"
            />
          ) : (
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border font-display text-lg font-bold ${
                hasLockState && !isUnlocked
                  ? 'border-[#11121B]/20 bg-white text-[#777777]'
                  : 'border-[#D4AF37] bg-[#11121B] text-[#D4AF37]'
              }`}
            >
              {stampsRequired}
            </span>
          )}

          <div className="min-w-0">
            <h3 className="break-words font-display text-xl font-semibold text-[#11121B]">
              {title}
            </h3>
            <p className="mt-1.5 break-words text-sm leading-relaxed text-[#777777]">
              {description}
            </p>
          </div>
        </div>

        {perks.length > 0 && (
          <ul className="mt-5 space-y-2 border-t border-[#11121B]/10 pt-4 text-xs text-[#242424]">
            {perks.map((perk) => (
              <li key={perk} className="flex items-center gap-2">
                <Check
                  className={`h-3.5 w-3.5 shrink-0 ${
                    hasLockState && !isUnlocked
                      ? 'text-[#777777]'
                      : 'text-[#D4AF37]'
                  }`}
                  aria-hidden="true"
                />
                <span>{perk}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {(footerSlot || actionSlot || hasLockState) && (
        <div className="mt-5 space-y-3 border-t border-[#11121B]/10 pt-4">
          {footerSlot ? (
            footerSlot
          ) : isUnlocked ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#777777]">
                  Showroom Code
                </p>
                <p className="font-mono text-sm font-semibold text-[#11121B]">
                  {voucherCode}
                </p>
              </div>
              <span className="text-xs font-medium text-[#242424]">
                {validityNote}
              </span>
            </div>
          ) : (
            <p className="text-xs font-medium text-[#777777]">
              Collect {stampsRemaining}{' '}
              {stampsRemaining === 1 ? 'more stamp' : 'more stamps'} to unlock
              this reward.
            </p>
          )}
          {actionSlot}
        </div>
      )}
    </article>
  )
}

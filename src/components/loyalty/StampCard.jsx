import { Check, Lock } from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import { buildStampSlots, getMilestoneProgress } from '../../utils/loyaltyHelpers'
import BrandLogo from '../common/BrandLogo'

const DEFAULT_MILESTONES = [3, 6, 9]

export default function StampCard({
  variant = 'member',
  currentStamps = 0,
  totalValidStamps,
  totalSlots = 9,
  milestoneTargets = DEFAULT_MILESTONES,
  slots: providedSlots,
  stamps: stampRecords = [],
  milestones: serverMilestones,
  customerId,
  nextMilestone: providedNextMilestone,
  stampsToNextMilestone: providedRemaining,
}) {
  const isSample = variant === 'sample'
  const effectiveStamps = isSample ? 0 : currentStamps
  const validTotal = isSample
    ? 0
    : (totalValidStamps ?? effectiveStamps)

  const slots =
    providedSlots ??
    buildStampSlots({
      earnedStamps: effectiveStamps,
      totalSlots,
      milestoneTargets,
    })

  const computedProgress = getMilestoneProgress({
    currentStamps: effectiveStamps,
    maxStamps: totalSlots,
    milestoneTargets,
  })

  const nextMilestone =
    providedNextMilestone !== undefined
      ? providedNextMilestone
      : computedProgress.nextMilestone
  const stampsToNextMilestone =
    providedRemaining !== undefined
      ? providedRemaining
      : computedProgress.stampsToNextMilestone

  return (
    <section
      aria-label={`${BRAND_CONFIG.loyaltyProgramName} ${BRAND_CONFIG.loyaltyCardName}`}
      className="rounded-2xl bg-[#11121B] p-2.5 text-white shadow-md sm:p-3.5"
    >
      {/* Thin Double-Line Golden Border Frame */}
      <div className="rounded-xl border border-[#D4AF37]/80 p-1">
        <div className="rounded-lg border border-[#D4AF37]/40 px-4 py-5 sm:px-7 sm:py-6">
          {/* Passport Header */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D4AF37]/25 pb-5">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
                {BRAND_CONFIG.loyaltyProgramName.toUpperCase()}
              </p>
              <h3 className="mt-1 font-display text-2xl font-semibold tracking-wide text-white uppercase sm:text-3xl">
                {BRAND_CONFIG.loyaltyCardName.toUpperCase()}
              </h3>
              <p className="mt-1 text-xs text-stone-400">
                {isSample ? (
                  'Official 9-Stamp Digital Card Layout • Sample Preview'
                ) : (
                  <>
                    Passport ID:{' '}
                    <span className="font-mono font-medium text-[#D4AF37]">
                      {customerId}
                    </span>{' '}
                    &bull; Lifetime Valid Stamps:{' '}
                    <span className="font-semibold text-white">
                      {validTotal}
                    </span>
                  </>
                )}
              </p>
            </div>

            <div className="flex items-center gap-4">
              <div className="hidden sm:block">
                <BrandLogo to="" variant="transparent" dark size="sm" />
              </div>
              <div className="rounded-xl border border-[#D4AF37]/40 bg-white/5 px-3.5 py-2 text-right">
                <p className="text-[10px] font-medium uppercase tracking-widest text-stone-400">
                  {isSample ? 'Card Stamps' : 'Valid Stamps'}
                </p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums text-[#D4AF37]">
                  {isSample
                    ? `${effectiveStamps} / ${totalSlots}`
                    : `${validTotal} (${effectiveStamps}/${totalSlots})`}
                </p>
              </div>
            </div>
          </div>

          {/* Passport Body: 3x3 Circular Stamp Grid (left) + Milestones (right on desktop, below on mobile) */}
          <div className="mt-6 grid items-center gap-6 md:grid-cols-12 md:gap-8">
            {/* 3x3 Circular Stamp Grid */}
            <div className="min-w-0 md:col-span-7">
              <div
                className="mx-auto grid max-w-sm grid-cols-3 gap-3.5 sm:gap-5"
                role="list"
                aria-label="9 circular stamp positions"
              >
                {slots.map((slot) => {
                  const {
                    position,
                    isEarned,
                    isMilestone,
                    billNumber,
                    purchaseShortDate,
                    purchaseDateFormatted,
                  } = slot

                  return (
                    <div
                      key={position}
                      role="listitem"
                      title={
                        isEarned && billNumber
                          ? `Stamp #${position} • Bill ${billNumber}${purchaseDateFormatted ? ` (${purchaseDateFormatted})` : ''}`
                          : undefined
                      }
                      aria-label={`Stamp ${position}: ${
                        isEarned
                          ? `Earned${billNumber ? `, Bill ${billNumber}` : ''}${purchaseDateFormatted ? `, ${purchaseDateFormatted}` : ''}`
                          : 'Empty'
                      }${isMilestone ? ', reward milestone' : ''}`}
                      className="flex flex-col items-center"
                    >
                      <div
                        className={`relative flex aspect-square w-full max-w-[92px] flex-col items-center justify-center rounded-full border-2 px-1 text-center transition-colors ${
                          isEarned
                            ? 'border-[#D4AF37] bg-[#D4AF37] text-[#11121B] shadow-xs'
                            : isMilestone
                              ? 'border-[#D4AF37]/75 bg-[#D4AF37]/10 text-[#D4AF37]'
                              : 'border-dashed border-stone-500/70 bg-white/[0.03] text-stone-400'
                        }`}
                      >
                        {isEarned ? (
                          <>
                            <Check
                              className="h-4 w-4 shrink-0 stroke-[2.5]"
                              aria-hidden="true"
                            />
                            <span className="mt-0.5 text-[10px] leading-tight font-bold uppercase">
                              #{position}
                            </span>
                            {billNumber && (
                              <span className="max-w-full truncate font-mono text-[9px] leading-tight font-semibold text-[#11121B]">
                                {billNumber}
                              </span>
                            )}
                            {purchaseShortDate && (
                              <span className="text-[9px] leading-tight font-medium text-[#11121B]/80">
                                {purchaseShortDate}
                              </span>
                            )}
                          </>
                        ) : (
                          <>
                            <span className="font-display text-lg font-semibold tabular-nums sm:text-xl">
                              {position}
                            </span>
                            {isMilestone && (
                              <span className="text-[9px] font-semibold uppercase tracking-wider text-[#D4AF37]">
                                Gift
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Reward Milestones Panel (Right on desktop, Below on mobile) */}
            <div className="min-w-0 border-t border-[#D4AF37]/25 pt-5 md:col-span-5 md:border-t-0 md:border-l md:pt-0 md:pl-7">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
                Passport Reward Tiers
              </p>

              <ul className="mt-4 space-y-3">
                {BRAND_CONFIG.milestoneRewards.map((milestone) => {
                  const serverItem = Array.isArray(serverMilestones)
                    ? serverMilestones.find(
                        (m) => m.milestone_stamps === milestone.stamps || m.target === milestone.stamps
                      )
                    : null
                  const isUnlocked = !isSample
                    ? serverItem
                      ? Boolean(serverItem.isUnlocked)
                      : validTotal >= milestone.stamps
                    : false
                  const isRedeemed = Boolean(serverItem?.isRedeemed)
                  const remaining = serverItem
                    ? serverItem.stampsRemaining
                    : Math.max(0, milestone.stamps - validTotal)

                  return (
                    <li
                      key={milestone.stamps}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                        isUnlocked
                          ? 'border-[#D4AF37] bg-[#D4AF37]/15'
                          : 'border-[#D4AF37]/30 bg-white/[0.03]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium uppercase tracking-wider text-stone-400">
                          {milestone.stamps} Purchases
                        </p>
                        <p className="mt-0.5 text-sm font-bold tracking-wide text-[#D4AF37]">
                          {milestone.label}
                        </p>
                      </div>

                      {!isSample && (
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                            isRedeemed
                              ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/40'
                              : isUnlocked
                                ? 'bg-[#D4AF37] text-[#11121B]'
                                : 'border border-stone-600 text-stone-400'
                          }`}
                        >
                          {isRedeemed ? (
                            <>
                              <Check className="h-3 w-3" aria-hidden="true" />
                              Redeemed
                            </>
                          ) : isUnlocked ? (
                            <>
                              <Check className="h-3 w-3" aria-hidden="true" />
                              Available
                            </>
                          ) : (
                            <>
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              {remaining} left
                            </>
                          )}
                        </span>
                      )}
                    </li>
                  )
                })}
              </ul>

              {/* Progress / Next Milestone Summary */}
              <div className="mt-4 rounded-xl border border-[#D4AF37]/25 bg-white/[0.04] px-4 py-3 text-xs text-stone-300">
                {isSample ? (
                  <span>
                    Sample layout preview. Present your registered details at
                    showroom billing to earn stamps.
                  </span>
                ) : nextMilestone !== null && nextMilestone !== undefined ? (
                  <span>
                    Next milestone:{' '}
                    <strong className="text-[#D4AF37]">
                      {nextMilestone} purchases
                    </strong>{' '}
                    ({stampsToNextMilestone}{' '}
                    {stampsToNextMilestone === 1 ? 'stamp' : 'stamps'} to go)
                  </span>
                ) : (
                  <span className="font-medium text-[#D4AF37]">
                    Passport complete! Redeem your 9-purchase PREMIUM GIFT at
                    the showroom desk.
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Live Verified Stamp Ledger (Purchase Date & Bill Reference) */}
          {!isSample && (
            <div className="mt-6 border-t border-[#D4AF37]/25 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
                  Verified Stamp Records
                </p>
                <span className="text-xs text-stone-400">
                  {validTotal} active {validTotal === 1 ? 'stamp' : 'stamps'}
                </span>
              </div>

              {stampRecords.length === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-[#D4AF37]/30 bg-white/[0.03] px-4 py-3 text-xs text-stone-300">
                  No verified stamps recorded yet. Make a qualifying ₹1,000+
                  showroom purchase and present Passport ID{' '}
                  <span className="font-mono text-[#D4AF37]">{customerId}</span>{' '}
                  at checkout.
                </p>
              ) : (
                <ul
                  className="mt-3 grid gap-2.5 sm:grid-cols-2"
                  aria-label="Stamp purchase references"
                >
                  {stampRecords.map((stamp) => (
                    <li
                      key={stamp.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                        stamp.status === 'active'
                          ? 'border-[#D4AF37]/35 bg-white/[0.05] text-stone-100'
                          : 'border-stone-700 bg-white/[0.02] text-stone-400 line-through'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-white">
                          {stamp.status === 'active' && stamp.stampPosition
                            ? `Stamp #${stamp.stampPosition}`
                            : 'Voided Stamp'}{' '}
                          &bull;{' '}
                          <span className="font-mono text-[#D4AF37]">
                            {stamp.billNumber}
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-stone-400">
                          {stamp.purchaseDateFormatted} &bull;{' '}
                          {stamp.amountFormatted}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          stamp.status === 'active'
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'bg-stone-700 text-stone-300'
                        }`}
                      >
                        {stamp.status === 'active' ? 'Valid' : 'Voided'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

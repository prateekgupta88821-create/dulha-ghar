import { CheckCircle2, CircleDashed } from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'

export default function ProgressIndicator({
  currentStamps,
  maxStamps,
  overallPercent,
  nextMilestone,
  stampsToNextMilestone,
  milestones,
}) {
  const milestoneLabels = Object.fromEntries(
    BRAND_CONFIG.milestoneRewards.map((m) => [m.stamps, m.label])
  )

  return (
    <div className="rounded-3xl border border-[#D4AF37]/30 bg-white p-6 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#11121B]">
            Passport Progress
          </h2>
          <p className="mt-1 text-xs text-[#777777]">
            {nextMilestone !== null
              ? `${stampsToNextMilestone} more ${
                  stampsToNextMilestone === 1 ? 'stamp' : 'stamps'
                } to unlock ${milestoneLabels[nextMilestone] ?? `${nextMilestone} stamps`}`
              : 'All Gift Club Passport tiers unlocked'}
          </p>
        </div>
        <span className="rounded-full border border-[#D4AF37]/50 bg-[#11121B] px-3 py-1 text-xs font-semibold tabular-nums text-[#D4AF37]">
          {overallPercent}% complete
        </span>
      </div>

      {/* Main Progress Bar */}
      <div
        className="mt-5 h-3 w-full overflow-hidden rounded-full bg-[#FAF8F2] ring-1 ring-[#11121B]/10"
        role="progressbar"
        aria-label="Gift Club Passport progress"
        aria-valuenow={currentStamps}
        aria-valuemin={0}
        aria-valuemax={maxStamps}
      >
        <div
          className="h-full rounded-full bg-[#D4AF37] transition-all"
          style={{ width: `${overallPercent}%` }}
        />
      </div>

      {/* 3, 6, 9 Milestone Markers */}
      <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
        {milestones.map((milestone) => (
          <div
            key={milestone.target}
            className={`rounded-2xl border p-3.5 ${
              milestone.isUnlocked
                ? 'border-[#D4AF37] bg-[#11121B] text-white'
                : 'border-[#11121B]/10 bg-[#FAF8F2] text-[#242424]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs font-bold ${
                  milestone.isUnlocked ? 'text-[#D4AF37]' : 'text-[#11121B]'
                }`}
              >
                {milestoneLabels[milestone.target] ?? `${milestone.target} Stamps`}
              </span>
              {milestone.isUnlocked ? (
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-[#D4AF37]"
                  aria-hidden="true"
                />
              ) : (
                <CircleDashed
                  className="h-4 w-4 shrink-0 text-[#777777]"
                  aria-hidden="true"
                />
              )}
            </div>
            <p
              className={`mt-1.5 text-[11px] font-medium ${
                milestone.isUnlocked ? 'text-stone-300' : 'text-[#777777]'
              }`}
            >
              {milestone.target} Stamps &bull;{' '}
              {milestone.isUnlocked
                ? 'Unlocked'
                : `${milestone.stampsRemaining} left`}
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}

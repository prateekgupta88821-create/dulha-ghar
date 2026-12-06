import { useOutletContext } from 'react-router-dom'
import {
  Award,
  CheckCircle2,
  Gift,
  LogOut,
  Mail,
  MapPin,
  Phone,
  Receipt,
  Sparkles,
  Stamp,
  User,
} from 'lucide-react'
import { BRAND_CONFIG } from '../config/brand'
import ProgressIndicator from '../components/dashboard/ProgressIndicator'
import PurchaseCard from '../components/dashboard/PurchaseCard'
import RewardCard from '../components/loyalty/RewardCard'
import StampCard from '../components/loyalty/StampCard'
import {
  MOCK_GIFT_REWARDS,
  MOCK_LOYALTY_SUMMARY,
  MOCK_PURCHASES,
  MOCK_REDEMPTIONS,
} from '../data/customerMockData'
import {
  buildStampSlots,
  getMilestoneProgress,
  mapRewardsWithStatus,
} from '../utils/loyaltyHelpers'

export default function DashboardPage() {
  const { customer, onLogout } = useOutletContext()

  const {
    totalStampsCollected,
    currentCardStamps,
    maxCardStamps,
    milestoneTargets,
    cardCycleNumber,
  } = MOCK_LOYALTY_SUMMARY

  const stampSlots = buildStampSlots({
    earnedStamps: currentCardStamps,
    totalSlots: maxCardStamps,
    milestoneTargets,
  })

  const progress = getMilestoneProgress({
    currentStamps: currentCardStamps,
    maxStamps: maxCardStamps,
    milestoneTargets,
  })

  const giftRewards = mapRewardsWithStatus({
    rewards: MOCK_GIFT_REWARDS,
    currentStamps: currentCardStamps,
  })

  const nextReward = giftRewards.find(
    (reward) => reward.stampsRequired === progress.nextMilestone
  )
  const unlockedCount = giftRewards.filter((r) => r.isUnlocked).length
  const lockedCount = giftRewards.length - unlockedCount

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6 lg:px-8">
      {/* Overview / Welcome Banner */}
      <section
        id="overview"
        className="scroll-mt-20 rounded-3xl border border-[#D4AF37]/30 bg-white p-6 shadow-2xs sm:p-8"
      >
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37]/50 bg-[#11121B] px-3 py-1 text-xs font-semibold text-[#D4AF37]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {BRAND_CONFIG.loyaltyProgramName} &bull; Sample Preview
            </div>
            <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-[#11121B]">
              Welcome back, {customer.fullName}
            </h1>
            <p className="mt-1.5 text-sm text-[#777777]">
              Passport ID:{' '}
              <span className="rounded-md bg-[#FAF8F2] px-2 py-0.5 font-mono text-xs font-semibold text-[#11121B] ring-1 ring-[#D4AF37]/40">
                {customer.id}
              </span>{' '}
              &bull; Member since {customer.memberSince}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:flex sm:items-center">
            <div className="rounded-2xl border border-[#D4AF37]/30 bg-[#FAF8F2] px-4 py-3">
              <p className="flex items-center gap-1.5 text-xs text-[#777777]">
                <Stamp className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                Total Collected
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-[#11121B]">
                {totalStampsCollected} Stamps
              </p>
            </div>

            <div className="rounded-2xl border border-[#D4AF37]/30 bg-[#FAF8F2] px-4 py-3">
              <p className="flex items-center gap-1.5 text-xs text-[#777777]">
                <Gift className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                Unlocked Gifts
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-[#11121B]">
                {unlockedCount} / {giftRewards.length}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Digital Gift Club Passport + Milestone Progress */}
      <section id="stamp-card" className="grid scroll-mt-20 items-start gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">
          <StampCard
            variant="member"
            slots={stampSlots}
            currentStamps={currentCardStamps}
            totalSlots={maxCardStamps}
            customerId={customer.id}
            cardCycleNumber={cardCycleNumber}
            nextMilestone={progress.nextMilestone}
            stampsToNextMilestone={progress.stampsToNextMilestone}
            nextRewardTitle={nextReward?.title}
          />
        </div>

        <div className="min-w-0 space-y-6 lg:col-span-5">
          <ProgressIndicator
            currentStamps={progress.currentStamps}
            maxStamps={progress.maxStamps}
            overallPercent={progress.overallPercent}
            nextMilestone={progress.nextMilestone}
            stampsToNextMilestone={progress.stampsToNextMilestone}
            milestones={progress.milestones}
          />

          <div className="rounded-3xl border border-[#11121B]/10 bg-white p-6 shadow-2xs">
            <h2 className="text-base font-semibold text-[#11121B]">
              How Your {BRAND_CONFIG.loyaltyCardName} Works
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#777777]">
              Share your Passport ID{' '}
              <span className="font-mono font-semibold text-[#11121B]">
                {customer.id}
              </span>{' '}
              at the {BRAND_CONFIG.shopName} billing counter. Verified stamps
              unlock GIFT (3), SUPER GIFT (6), and PREMIUM GIFT (9).
            </p>
          </div>
        </div>
      </section>

      {/* Locked and Unlocked Gift Cards */}
      <section id="rewards" className="scroll-mt-20 space-y-5">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-[#11121B] sm:text-3xl">
            Your Gift Milestones
          </h2>
          <p className="mt-1 text-sm text-[#777777]">
            {unlockedCount} unlocked and ready at the showroom &bull;{' '}
            {lockedCount} upcoming
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {giftRewards.map((reward) => (
            <RewardCard
              key={reward.id}
              tier={reward.tier}
              stampsRequired={reward.stampsRequired}
              title={reward.title}
              description={reward.description}
              perks={reward.perks}
              isUnlocked={reward.isUnlocked}
              stampsRemaining={reward.stampsRemaining}
              voucherCode={reward.voucherCode}
              validityNote={reward.validityNote}
            />
          ))}
        </div>
      </section>

      {/* Recent Purchase History & Reward Redemption History */}
      <div className="grid gap-8 lg:grid-cols-12">
        <section id="purchases" className="min-w-0 scroll-mt-20 space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Receipt className="h-5 w-5 text-[#11121B]" aria-hidden="true" />
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#11121B]">
                Recent Purchase History
              </h2>
            </div>
            <span className="text-xs font-medium text-[#777777]">
              Last {MOCK_PURCHASES.length} visits
            </span>
          </div>

          <div className="space-y-3">
            {MOCK_PURCHASES.map((purchase) => (
              <PurchaseCard key={purchase.id} purchase={purchase} />
            ))}
          </div>
        </section>

        <section id="redemptions" className="min-w-0 scroll-mt-20 space-y-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Award className="h-5 w-5 text-[#D4AF37]" aria-hidden="true" />
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#11121B]">
                Gift Redemption History
              </h2>
            </div>
            <span className="text-xs font-medium text-[#777777]">
              {MOCK_REDEMPTIONS.length} total
            </span>
          </div>

          <div className="space-y-3">
            {MOCK_REDEMPTIONS.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl border border-[#11121B]/10 bg-white p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-sm font-semibold text-[#11121B]">
                    {item.rewardTitle}
                  </h3>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {item.status}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#777777]">{item.notes}</p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#11121B]/10 pt-3 text-xs text-[#777777]">
                  <span>
                    {item.redeemedAt} &bull; {item.stampsUsed} Stamps
                  </span>
                  <span className="font-mono font-medium text-[#11121B]">
                    {item.voucherCode}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>

      {/* Profile Section & Logout */}
      <section
        id="profile"
        className="scroll-mt-20 rounded-3xl border border-[#D4AF37]/30 bg-white p-6 shadow-2xs sm:p-8"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#11121B]/10 pb-5">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#11121B] text-[#D4AF37]">
              <User className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#11121B]">
                Customer Profile
              </h2>
              <p className="text-xs text-[#777777]">
                {BRAND_CONFIG.loyaltyProgramName} membership details
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 rounded-full border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 sm:text-sm"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Logout
          </button>
        </div>

        <dl className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl bg-[#FAF8F2] p-4">
            <dt className="text-xs text-[#777777]">Full Name</dt>
            <dd className="mt-1 text-sm font-semibold text-[#11121B]">
              {customer.fullName}
            </dd>
          </div>

          <div className="rounded-2xl bg-[#FAF8F2] p-4">
            <dt className="text-xs text-[#777777]">Passport ID</dt>
            <dd className="mt-1 font-mono text-sm font-semibold text-[#11121B]">
              {customer.id}
            </dd>
          </div>

          <div className="min-w-0 rounded-2xl bg-[#FAF8F2] p-4">
            <dt className="flex items-center gap-1.5 text-xs text-[#777777]">
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              Email Address
            </dt>
            <dd className="mt-1 break-all text-sm font-medium text-[#11121B]">
              {customer.email}
            </dd>
          </div>

          <div className="rounded-2xl bg-[#FAF8F2] p-4">
            <dt className="flex items-center gap-1.5 text-xs text-[#777777]">
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              Mobile Number
            </dt>
            <dd className="mt-1 text-sm font-medium text-[#11121B]">
              {customer.mobileNumber}
            </dd>
          </div>
        </dl>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-[#777777]">
          <MapPin className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
          <span>Showroom: {customer.preferredStore}</span>
        </div>
      </section>
    </div>
  )
}

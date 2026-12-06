import { Link } from 'react-router-dom'
import { ArrowLeft, Award } from 'lucide-react'
import { BRAND_CONFIG } from '../config/brand'
import RewardCard from '../components/loyalty/RewardCard'
import { REWARD_MILESTONES } from '../data/rewards'

export default function RewardsPage() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <Link
        to="/"
        className="inline-flex items-center gap-2 text-sm font-medium text-[#777777] hover:text-[#11121B]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Home
      </Link>

      <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#D4AF37]/50 bg-[#11121B] text-[#D4AF37]">
            <Award className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B] sm:text-4xl">
              {BRAND_CONFIG.loyaltyProgramName} Milestones
            </h1>
            <p className="text-sm text-[#777777]">
              Unlock GIFT at 3, SUPER GIFT at 6, and PREMIUM GIFT at 9
              purchases.
            </p>
          </div>
        </div>

        <Link
          to="/join"
          className="rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2.5 text-sm font-semibold text-[#D4AF37] transition-colors hover:bg-[#1d1f2e]"
        >
          Join Now
        </Link>
      </div>

      <div className="mt-10 grid gap-6 md:grid-cols-3">
        {REWARD_MILESTONES.map((milestone) => (
          <RewardCard
            key={milestone.id}
            tier={milestone.tier}
            stampsRequired={milestone.stampsRequired}
            title={milestone.title}
            description={milestone.description}
            perks={milestone.perks}
          />
        ))}
      </div>
    </section>
  )
}

import { Link } from 'react-router-dom'
import { ArrowRight, Award, Check, Sparkles, Stamp } from 'lucide-react'
import { BRAND_CONFIG } from '../config/brand'
import BrandLogo from '../components/common/BrandLogo'
import FaqSection from '../components/home/FaqSection'
import TermsSection from '../components/home/TermsSection'
import RewardCard from '../components/loyalty/RewardCard'
import StampCard from '../components/loyalty/StampCard'
import { HOW_IT_WORKS_STEPS } from '../data/landingContent'
import { REWARD_MILESTONES } from '../data/rewards'

const STEP_ICONS = [Sparkles, Stamp, Award]

export default function HomePage() {
  return (
    <div>
      {/* Hero Section */}
      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37]/50 bg-[#11121B] px-3.5 py-1.5 text-xs font-semibold tracking-wide text-[#D4AF37]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {BRAND_CONFIG.loyaltyProgramName} &bull; {BRAND_CONFIG.tagline}
            </span>

            <h1 className="mt-6 font-display text-4xl font-semibold tracking-tight text-[#11121B] sm:text-5xl lg:text-[3.4rem] lg:leading-[1.08]">
              Every Purchase Brings You Closer to a Gift.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#242424] sm:text-lg">
              Welcome to the{' '}
              <strong className="font-semibold text-[#11121B]">
                {BRAND_CONFIG.loyaltyProgramName}
              </strong>
              . Collect verified digital stamps on your{' '}
              <strong className="font-semibold text-[#11121B]">
                {BRAND_CONFIG.loyaltyCardName}
              </strong>{' '}
              each time your family shops with us—unlocking{' '}
              <span className="font-semibold text-[#11121B]">GIFT</span> (3),{' '}
              <span className="font-semibold text-[#11121B]">SUPER GIFT</span>{' '}
              (6), and{' '}
              <span className="font-semibold text-[#11121B]">PREMIUM GIFT</span>{' '}
              (9).
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to="/join"
                className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-7 py-3.5 text-sm font-semibold text-[#D4AF37] transition-colors hover:bg-[#1d1f2e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
              >
                Join Now
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a
                href="#rewards"
                className="inline-flex items-center rounded-full border border-[#11121B]/25 bg-white px-6 py-3.5 text-sm font-medium text-[#11121B] transition-colors hover:bg-[#FAF8F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
              >
                Explore Rewards
              </a>
            </div>

            <dl className="mt-10 grid grid-cols-3 gap-2.5 border-t border-[#D4AF37]/30 pt-6 sm:gap-4">
              <div className="min-w-0">
                <dt className="text-xs text-[#777777]">Membership</dt>
                <dd className="mt-1 text-xs font-semibold text-[#11121B] sm:text-sm">
                  Complimentary
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-[#777777]">Milestones</dt>
                <dd className="mt-1 text-xs font-semibold text-[#11121B] sm:text-sm">
                  3, 6 &amp; 9 Stamps
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-[#777777]">Showroom Pass</dt>
                <dd className="mt-1 text-xs font-semibold text-[#11121B] sm:text-sm">
                  {BRAND_CONFIG.loyaltyCardName}
                </dd>
              </div>
            </dl>
          </div>

          <div className="lg:col-span-6">
            <div className="relative overflow-hidden rounded-3xl border border-[#D4AF37]/40 bg-[#11121B] shadow-md">
              <img
                src={BRAND_CONFIG.logoAssets.showroomHero}
                alt={`${BRAND_CONFIG.shopName} luxury family clothing showroom featuring wedding sherwanis and silk sarees`}
                className="h-64 w-full object-cover sm:h-96 lg:h-[460px]"
              />
              <div className="border-t border-[#D4AF37]/30 bg-[#11121B] px-5 py-4 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <BrandLogo to="" variant="transparent" dark size="sm" />
                  <span className="text-xs font-medium text-[#D4AF37]">
                    {BRAND_CONFIG.loyaltyProgramName}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section
        id="how-it-works"
        className="scroll-mt-20 border-y border-[#D4AF37]/25 bg-white py-16 sm:py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#D4AF37]">
              How It Works
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#11121B] sm:text-4xl">
              Three effortless steps from showroom visit to gift
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#777777] sm:text-base">
              Crafted for {BRAND_CONFIG.shopName} families—every qualifying bill
              brings you closer to curated showroom rewards.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {HOW_IT_WORKS_STEPS.map((step, index) => {
              const Icon = STEP_ICONS[index] ?? Check

              return (
                <article
                  key={step.title}
                  className="rounded-3xl border border-[#D4AF37]/30 bg-[#FAF8F2] p-7"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#D4AF37]/50 bg-[#11121B] text-[#D4AF37]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-semibold tracking-widest text-[#777777]">
                      {step.stepNumber}
                    </span>
                  </div>
                  <h3 className="mt-6 font-display text-2xl font-semibold text-[#11121B]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#242424]">
                    {step.description}
                  </p>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      {/* 3, 6 and 9 Stamp Reward Milestones */}
      <section
        id="rewards"
        className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6 sm:py-20 lg:px-8"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#D4AF37]">
              Reward Milestones
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#11121B] sm:text-4xl">
              Unlock GIFT, SUPER GIFT &amp; PREMIUM GIFT
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#777777] sm:text-base">
              Collect stamps at 3, 6, and 9 purchases across your{' '}
              {BRAND_CONFIG.loyaltyCardName}.
            </p>
          </div>
          <Link
            to="/rewards"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#11121B] underline decoration-[#D4AF37] decoration-2 underline-offset-4 hover:text-[#242424]"
          >
            View reward details
            <ArrowRight className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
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

      {/* Digital Gift Club Passport Showcase */}
      <section className="border-t border-[#D4AF37]/25 bg-[#11121B] py-16 text-white sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#D4AF37]">
                {BRAND_CONFIG.loyaltyCardName}
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                Your digital Gift Club Passport, always ready at billing
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-stone-300 sm:text-base">
                Inspired by the classic {BRAND_CONFIG.shopName} Gift Club
                Passport—track all 9 circular stamps alongside your 3, 6, and 9
                purchase reward milestones.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                to="/join"
                className="inline-flex items-center gap-2 rounded-full bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#11121B] transition-colors hover:bg-[#c39d2b]"
              >
                Join Now
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center rounded-full border border-[#D4AF37]/60 bg-transparent px-6 py-3 text-sm font-medium text-[#D4AF37] transition-colors hover:bg-white/5"
              >
                Member Login
              </Link>
            </div>
          </div>

          <div className="mt-10">
            <StampCard variant="sample" totalSlots={9} />
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <FaqSection />

      {/* Terms & Conditions Section */}
      <TermsSection />
    </div>
  )
}

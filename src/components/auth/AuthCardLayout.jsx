import { Link } from 'react-router-dom'
import { ArrowLeft, Check, Info } from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import BrandLogo from '../common/BrandLogo'

const MEMBERSHIP_HIGHLIGHTS = [
  `Earn digital stamps on every qualifying ${BRAND_CONFIG.shopName} purchase`,
  `Unlock GIFT (3), SUPER GIFT (6), and PREMIUM GIFT (9) on your ${BRAND_CONFIG.loyaltyCardName}`,
  'Track your showroom purchases and gift redemptions seamlessly',
]

export default function AuthCardLayout({
  eyebrow,
  title,
  subtitle,
  children,
}) {
  return (
    <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-16 lg:px-8">
      <Link
        to="/"
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-[#777777] hover:text-[#11121B]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Home
      </Link>

      <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-12">
        {/* Left Navy & Gold Luxury Brand Panel */}
        <div className="rounded-3xl border border-[#D4AF37]/40 bg-[#11121B] p-7 text-stone-100 sm:p-9 lg:col-span-5">
          <div className="flex justify-start">
            <BrandLogo to="" variant="plaque" size="lg" />
          </div>

          <p className="mt-6 text-xs font-semibold uppercase tracking-widest text-[#D4AF37]">
            {eyebrow}
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-white">
            {title}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-stone-300">
            {subtitle}
          </p>

          <ul className="mt-8 space-y-3 border-t border-[#D4AF37]/20 pt-6 text-sm text-stone-300">
            {MEMBERSHIP_HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div
            role="note"
            className="mt-8 flex gap-2.5 rounded-2xl border border-[#D4AF37]/25 bg-white/[0.04] p-4 text-xs leading-relaxed text-stone-300"
          >
            <Info
              className="h-4 w-4 shrink-0 text-[#D4AF37]"
              aria-hidden="true"
            />
            <span>
              Prepared for Supabase Auth integration. Passwords are never saved
              in browser storage and no fake login session is created.
            </span>
          </div>
        </div>

        {/* Right Form Card */}
        <div className="rounded-3xl border border-[#11121B]/10 bg-white p-6 shadow-sm sm:p-8 lg:col-span-7">
          {children}
        </div>
      </div>
    </section>
  )
}

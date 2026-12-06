import { FileText } from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import { TERMS_ITEMS } from '../../data/landingContent'

export default function TermsSection() {
  return (
    <section
      id="terms"
      className="scroll-mt-20 border-t border-[#11121B]/10 bg-[#FAF8F2] py-14 sm:py-16"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-[#D4AF37]/30 bg-white p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#11121B] text-[#D4AF37]">
              <FileText className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#11121B]">
                {BRAND_CONFIG.loyaltyProgramName} Terms &amp; Conditions
              </h2>
              <p className="text-xs text-[#777777]">
                Official guidelines for {BRAND_CONFIG.shopName} &bull;{' '}
                {BRAND_CONFIG.tagline}
              </p>
            </div>
          </div>

          <ul className="mt-6 space-y-3 text-sm leading-relaxed text-[#242424]">
            {TERMS_ITEMS.map((term, index) => (
              <li key={index} className="flex gap-3">
                <span className="font-semibold text-[#D4AF37]">
                  {String(index + 1).padStart(2, '0')}.
                </span>
                <span>{term}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

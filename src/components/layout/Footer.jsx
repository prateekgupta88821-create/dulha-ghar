import { Link } from 'react-router-dom'
import { BRAND_CONFIG } from '../../config/brand'
import BrandLogo from '../common/BrandLogo'

export default function Footer() {
  const currentYear = new Date().getFullYear()

  return (
    <footer className="border-t border-[#D4AF37]/30 bg-[#11121B] text-stone-300">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <BrandLogo to="/" variant="transparent" dark size="md" />
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-stone-400">
              {BRAND_CONFIG.loyaltyProgramName} — our family showroom&apos;s
              digital loyalty programme designed to reward every wedding,
              festive, and everyday wardrobe purchase.
            </p>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-widest text-[#D4AF37]">
              {BRAND_CONFIG.loyaltyProgramName}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link to="/#how-it-works" className="hover:text-[#D4AF37]">
                  How It Works
                </Link>
              </li>
              <li>
                <Link to="/#rewards" className="hover:text-[#D4AF37]">
                  Reward Milestones
                </Link>
              </li>
              <li>
                <Link to="/#faq" className="hover:text-[#D4AF37]">
                  FAQ
                </Link>
              </li>
              <li>
                <Link to="/#terms" className="hover:text-[#D4AF37]">
                  Terms &amp; Conditions
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-widest text-[#D4AF37]">
              Member Access
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link to="/join" className="hover:text-[#D4AF37]">
                  Join Now
                </Link>
              </li>
              <li>
                <Link to="/login" className="hover:text-[#D4AF37]">
                  Member Login
                </Link>
              </li>
              <li>
                <Link to="/rewards" className="hover:text-[#D4AF37]">
                  Full Rewards View
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-[#D4AF37]/20 pt-6 text-xs text-stone-400 sm:flex-row sm:items-center sm:justify-between">
          <p>
            &copy; {currentYear} {BRAND_CONFIG.shopName} &bull;{' '}
            {BRAND_CONFIG.tagline}. All rights reserved.
          </p>
          <p>{BRAND_CONFIG.loyaltyCardName} &bull; In-Showroom Loyalty</p>
        </div>
      </div>
    </footer>
  )
}

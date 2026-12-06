import { Link } from 'react-router-dom'
import { BRAND_CONFIG } from '../config/brand'

export default function NotFoundPage({
  homeTo = '/',
  homeLabel = 'Return Home',
}) {
  return (
    <section className="mx-auto flex max-w-xl flex-col items-center px-4 py-20 text-center sm:px-6">
      <p className="text-sm font-semibold uppercase tracking-widest text-[#D4AF37]">
        404
      </p>
      <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#11121B]">
        Page not found
      </h1>
      <p className="mt-3 text-sm text-[#777777]">
        The page you are looking for does not exist in{' '}
        {BRAND_CONFIG.loyaltyProgramName}.
      </p>
      <Link
        to={homeTo}
        className="mt-6 rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2.5 text-sm font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
      >
        {homeLabel}
      </Link>
    </section>
  )
}

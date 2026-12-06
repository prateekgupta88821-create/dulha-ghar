import { useState } from 'react'
import { Settings } from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import AdminNoticeBanner from '../../components/admin/AdminNoticeBanner'
import ErrorMessage from '../../components/common/ErrorMessage'
import FormInput from '../../components/common/FormInput'
import { INITIAL_STORE_SETTINGS } from '../../data/adminMockData'

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState(INITIAL_STORE_SETTINGS)
  const [formError, setFormError] = useState('')
  const [feedback, setFeedback] = useState('')

  const handleChange = (event) => {
    const { name, type, value, checked } = event.target
    setSettings((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }))
    setFormError('')
    setFeedback('')
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    setFormError('')
    setFeedback('')

    if (!settings.storeName.trim() || !settings.supportEmail.trim()) {
      setFormError('Showroom name and support email cannot be empty.')
      return
    }

    setFeedback(
      `UI preview only: ${BRAND_CONFIG.shopName} settings validated. Connect Supabase to persist showroom configuration.`
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[#777777]">
          Configure {BRAND_CONFIG.shopName} showroom profile and{' '}
          {BRAND_CONFIG.loyaltyCardName} stamp rules.
        </p>
      </div>

      <AdminNoticeBanner />

      <section className="max-w-3xl rounded-3xl border border-[#11121B]/10 bg-white p-6 shadow-2xs sm:p-8">
        <div className="flex items-center gap-3 border-b border-[#11121B]/10 pb-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#11121B] text-[#D4AF37]">
            <Settings className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[#11121B]">
              Showroom &amp; Gift Club Configuration
            </h2>
            <p className="text-xs text-[#777777]">
              Changes preview form validation without writing to a database
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
          <ErrorMessage message={formError} />

          <div className="grid gap-5 sm:grid-cols-2">
            <FormInput
              id="setting-store-name"
              name="storeName"
              label="Showroom Name"
              value={settings.storeName}
              onChange={handleChange}
            />

            <FormInput
              id="setting-support-email"
              name="supportEmail"
              label="Support Email"
              type="email"
              value={settings.supportEmail}
              onChange={handleChange}
            />
          </div>

          <div className="grid gap-5 sm:grid-cols-3">
            <FormInput
              id="setting-currency"
              name="currency"
              label="Display Currency"
              value={settings.currency}
              onChange={handleChange}
            />

            <FormInput
              id="setting-min-spend"
              name="minimumSpendPerStamp"
              label="Min. Spend / Stamp (₹)"
              type="number"
              min="1"
              value={settings.minimumSpendPerStamp}
              onChange={handleChange}
            />

            <FormInput
              id="setting-expiry"
              name="stampExpiryMonths"
              label="Stamp Expiry (Months)"
              type="number"
              min="1"
              value={settings.stampExpiryMonths}
              onChange={handleChange}
            />
          </div>

          <label
            htmlFor="setting-auto-reset"
            className="flex cursor-pointer items-center gap-3 rounded-2xl border border-[#11121B]/15 bg-[#FAF8F2] p-4 text-sm text-[#242424]"
          >
            <input
              id="setting-auto-reset"
              name="autoResetAfterNine"
              type="checkbox"
              checked={settings.autoResetAfterNine}
              onChange={handleChange}
              className="h-4 w-4 rounded border-[#11121B]/30 text-[#11121B] focus:ring-[#D4AF37]"
            />
            <span>
              Automatically start a new 9-stamp {BRAND_CONFIG.loyaltyCardName}{' '}
              cycle after the PREMIUM GIFT is redeemed
            </span>
          </label>

          {feedback && (
            <p
              role="status"
              className="rounded-xl border border-[#D4AF37]/40 bg-[#FAF8F2] px-3.5 py-2.5 text-xs text-[#242424]"
            >
              {feedback}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-full border border-[#D4AF37] bg-[#11121B] px-6 py-2.5 text-sm font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
            >
              Preview Settings Save
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

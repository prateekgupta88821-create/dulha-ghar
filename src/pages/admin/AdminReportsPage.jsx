import { Award, BarChart3, Repeat, Stamp } from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import AdminNoticeBanner from '../../components/admin/AdminNoticeBanner'
import MonthlyPurchaseChart from '../../components/admin/MonthlyPurchaseChart'
import StatCard from '../../components/admin/StatCard'
import {
  ADMIN_STATS,
  CUSTOMER_LOYALTY_STATS,
  LOYALTY_SUMMARY_METRICS,
  MONTHLY_PURCHASE_SERIES,
} from '../../data/adminMockData'

export default function AdminReportsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B]">
          Reports
        </h1>
        <p className="mt-1 text-sm text-[#777777]">
          {BRAND_CONFIG.loyaltyProgramName} retention, stamp issuance, and
          monthly showroom trends.
        </p>
      </div>

      <AdminNoticeBanner />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Repeat Family Visit Rate"
          value={LOYALTY_SUMMARY_METRICS[0].value}
          helper="Members with 2+ purchases"
          icon={Repeat}
        />
        <StatCard
          label="Avg. Stamps / Member"
          value={LOYALTY_SUMMARY_METRICS[1].value}
          helper={`Across active ${BRAND_CONFIG.loyaltyCardName}s`}
          icon={Stamp}
        />
        <StatCard
          label="Gift Redemption Rate"
          value={LOYALTY_SUMMARY_METRICS[2].value}
          helper="Unlocked gifts redeemed"
          icon={Award}
        />
        <StatCard
          label="Total Stamps Issued"
          value={ADMIN_STATS.totalStampsIssued.toLocaleString()}
          helper="Lifetime showroom total"
          icon={BarChart3}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">
          <MonthlyPurchaseChart data={MONTHLY_PURCHASE_SERIES} />
        </div>

        <section className="min-w-0 rounded-2xl border border-[#11121B]/10 bg-white p-6 shadow-2xs lg:col-span-5">
          <h2 className="text-base font-semibold text-[#11121B]">
            Milestone Cohort Breakdown
          </h2>
          <p className="mt-1 text-xs text-[#777777]">
            Share of registered families by {BRAND_CONFIG.loyaltyCardName} tier
          </p>

          <div className="mt-6 space-y-5">
            {CUSTOMER_LOYALTY_STATS.map((bucket) => (
              <div key={bucket.label}>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#242424]">
                    {bucket.label}
                  </span>
                  <span className="font-semibold tabular-nums text-[#11121B]">
                    {bucket.count} members ({bucket.sharePercent}%)
                  </span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#FAF8F2]">
                  <div
                    className="h-full rounded-full bg-[#D4AF37]"
                    style={{ width: `${bucket.sharePercent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}

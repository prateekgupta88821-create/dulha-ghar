import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Award,
  Gift,
  Receipt,
  Stamp,
  UserPlus,
  Users,
} from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import AdminNoticeBanner from '../../components/admin/AdminNoticeBanner'
import MonthlyPurchaseChart from '../../components/admin/MonthlyPurchaseChart'
import StatCard from '../../components/admin/StatCard'
import StatusBadge from '../../components/admin/StatusBadge'
import DataTable from '../../components/common/DataTable'
import {
  ADMIN_CUSTOMERS,
  ADMIN_PURCHASES,
  ADMIN_REDEMPTIONS,
  ADMIN_STAMP_ACTIVITY,
  ADMIN_STATS,
  CUSTOMER_LOYALTY_STATS,
  LOYALTY_SUMMARY_METRICS,
  MONTHLY_PURCHASE_SERIES,
} from '../../data/adminMockData'

const RECENT_PURCHASE_COLUMNS = [
  {
    key: 'receiptNumber',
    header: 'Bill #',
    nowrap: true,
    render: (row) => (
      <span className="font-mono text-xs font-semibold text-[#11121B]">
        {row.receiptNumber}
      </span>
    ),
  },
  {
    key: 'customerName',
    header: 'Customer',
    render: (row) => (
      <div>
        <p className="font-medium text-[#11121B]">{row.customerName}</p>
        <p className="font-mono text-xs text-[#777777]">{row.customerId}</p>
      </div>
    ),
  },
  {
    key: 'items',
    header: 'Items',
  },
  {
    key: 'amount',
    header: 'Amount',
    align: 'right',
    nowrap: true,
    render: (row) => (
      <span className="font-semibold tabular-nums text-[#11121B]">
        {row.amount}
      </span>
    ),
  },
  {
    key: 'stampsAwarded',
    header: 'Stamps',
    nowrap: true,
    render: (row) => (
      <span className="rounded-full bg-[#11121B] px-2.5 py-0.5 text-xs font-semibold text-[#D4AF37]">
        +{row.stampsAwarded}
      </span>
    ),
  },
  {
    key: 'verificationStatus',
    header: 'Status',
    nowrap: true,
    render: (row) => <StatusBadge status={row.verificationStatus} />,
  },
]

export default function AdminDashboardPage() {
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B]">
            {BRAND_CONFIG.shopName} Management Dashboard
          </h1>
          <p className="mt-1 text-sm text-[#777777]">
            Showroom overview of {BRAND_CONFIG.loyaltyProgramName} members,
            purchases, stamps, and gift redemptions.
          </p>
        </div>

        <Link
          to="/admin/verify-purchase"
          className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2.5 text-sm font-semibold text-[#D4AF37] transition-colors hover:bg-[#1d1f2e]"
        >
          Verify Purchase
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      <AdminNoticeBanner />

      {/* 5 Dashboard Statistics */}
      <section aria-label="Key showroom statistics">
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
          <StatCard
            label="Total Registered Customers"
            value={ADMIN_STATS.totalRegisteredCustomers.toLocaleString()}
            helper="Gift Club members"
            icon={Users}
          />
          <StatCard
            label="Total Purchases"
            value={ADMIN_STATS.totalPurchases.toLocaleString()}
            helper="Recorded showroom bills"
            icon={Receipt}
          />
          <StatCard
            label="Total Stamps Issued"
            value={ADMIN_STATS.totalStampsIssued.toLocaleString()}
            helper="Across Gift Club Passports"
            icon={Stamp}
          />
          <StatCard
            label="Total Active Rewards"
            value={ADMIN_STATS.totalActiveRewards}
            helper="GIFT, SUPER & PREMIUM"
            icon={Gift}
          />
          <StatCard
            label="Total Redeemed Gifts"
            value={ADMIN_STATS.totalRedeemedGifts.toLocaleString()}
            helper="Claimed at showroom"
            icon={Award}
          />
        </div>
      </section>

      {/* Monthly Purchase Chart + Customer Loyalty Statistics */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">
          <MonthlyPurchaseChart data={MONTHLY_PURCHASE_SERIES} />
        </div>

        <section className="min-w-0 rounded-2xl border border-[#11121B]/10 bg-white p-6 shadow-2xs lg:col-span-5">
          <h2 className="text-base font-semibold text-[#11121B]">
            Customer Loyalty Statistics
          </h2>
          <p className="mt-1 text-xs text-[#777777]">
            Member distribution across {BRAND_CONFIG.loyaltyCardName} progress
          </p>

          <div className="mt-5 space-y-4">
            {CUSTOMER_LOYALTY_STATS.map((bucket) => (
              <div key={bucket.label}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#242424]">
                    {bucket.label}
                  </span>
                  <span className="tabular-nums text-[#777777]">
                    {bucket.count} ({bucket.sharePercent}%)
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#FAF8F2]">
                  <div
                    className="h-full rounded-full bg-[#D4AF37]"
                    style={{ width: `${bucket.sharePercent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <dl className="mt-6 grid grid-cols-1 gap-3 border-t border-[#11121B]/10 pt-5 sm:grid-cols-3">
            {LOYALTY_SUMMARY_METRICS.map((metric) => (
              <div key={metric.label} className="rounded-xl bg-[#FAF8F2] p-3">
                <dt className="text-[11px] text-[#777777]">{metric.label}</dt>
                <dd className="mt-1 text-base font-semibold tabular-nums text-[#11121B]">
                  {metric.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      {/* Recent Purchases Table */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[#11121B]">
              Recent Purchases
            </h2>
            <p className="text-xs text-[#777777]">
              Latest showroom receipts and stamp verification status
            </p>
          </div>
          <Link
            to="/admin/purchases"
            className="text-xs font-semibold text-[#11121B] underline decoration-[#D4AF37] underline-offset-4 hover:text-[#242424]"
          >
            View all purchases
          </Link>
        </div>

        <DataTable
          columns={RECENT_PURCHASE_COLUMNS}
          rows={ADMIN_PURCHASES}
          caption="Recent showroom purchases"
        />
      </section>

      {/* Bottom 3-Column Activity Panels */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-[#11121B]/10 bg-white p-6 shadow-2xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-[#11121B]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#11121B]">
                Recent Registrations
              </h2>
            </div>
            <Link
              to="/admin/customers"
              className="text-xs font-medium text-[#777777] hover:text-[#11121B]"
            >
              All
            </Link>
          </div>

          <ul className="mt-4 divide-y divide-[#11121B]/10">
            {ADMIN_CUSTOMERS.slice(0, 4).map((customer) => (
              <li
                key={customer.id}
                className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#11121B]">
                    {customer.fullName}
                  </p>
                  <p className="truncate font-mono text-xs text-[#777777]">
                    {customer.id}
                  </p>
                </div>
                <span className="shrink-0 text-xs text-[#777777]">
                  {customer.joinedAt}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-[#11121B]/10 bg-white p-6 shadow-2xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Stamp className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#11121B]">
                Stamp Issuance Activity
              </h2>
            </div>
            <Link
              to="/admin/verify-purchase"
              className="text-xs font-medium text-[#777777] hover:text-[#11121B]"
            >
              Issue
            </Link>
          </div>

          <ul className="mt-4 divide-y divide-[#11121B]/10">
            {ADMIN_STAMP_ACTIVITY.map((entry) => (
              <li key={entry.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-[#11121B]">
                    {entry.customerName}
                  </p>
                  <span className="rounded-full bg-[#11121B] px-2.5 py-0.5 text-xs font-semibold text-[#D4AF37]">
                    {entry.stampsDelta}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#777777]">
                  {entry.reason} &bull; {entry.issuedBy}
                </p>
                <p className="mt-0.5 text-[11px] text-[#777777]/80">
                  {entry.timestamp}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-[#11121B]/10 bg-white p-6 shadow-2xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Gift className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#11121B]">
                Recent Gift Redemptions
              </h2>
            </div>
            <Link
              to="/admin/redemptions"
              className="text-xs font-medium text-[#777777] hover:text-[#11121B]"
            >
              All
            </Link>
          </div>

          <ul className="mt-4 divide-y divide-[#11121B]/10">
            {ADMIN_REDEMPTIONS.map((item) => (
              <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium text-[#11121B]">
                    {item.customerName}
                  </p>
                  <StatusBadge status={item.status} />
                </div>
                <p className="mt-1 text-xs text-[#242424]">{item.giftTitle}</p>
                <p className="mt-0.5 font-mono text-[11px] text-[#777777]">
                  {item.voucherCode} &bull; {item.date}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}

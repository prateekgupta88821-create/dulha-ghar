import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Award,
  BarChart3,
  Gift,
  Receipt,
  RefreshCw,
  Stamp,
  UserPlus,
  Users,
} from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import MonthlyPurchaseChart from '../../components/admin/MonthlyPurchaseChart'
import StatCard from '../../components/admin/StatCard'
import StatusBadge from '../../components/admin/StatusBadge'
import DataTable from '../../components/common/DataTable'
import ErrorMessage from '../../components/common/ErrorMessage'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import {
  fetchAdminAnalyticsReport,
  getPresetDateRange,
} from '../../services/analyticsService'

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
        {row.stampsAwarded > 0 ? `+${row.stampsAwarded}` : '0'}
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
  const [report, setReport] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    let mounted = true
    const defaults = getPresetDateRange('last_6_months')

    fetchAdminAnalyticsReport({
      startDate: defaults.startDate,
      endDate: defaults.endDate,
    })
      .then((data) => {
        if (mounted) {
          setReport(data)
          setErrorMessage('')
        }
      })
      .catch((err) => {
        if (mounted) {
          setErrorMessage(
            err?.message || 'Unable to load dashboard analytics right now.'
          )
        }
      })
      .finally(() => {
        if (mounted) {
          setIsLoading(false)
        }
      })

    return () => {
      mounted = false
    }
  }, [])

  const handleRefresh = async () => {
    const defaults = getPresetDateRange('last_6_months')
    setIsRefreshing(true)
    setErrorMessage('')
    try {
      const data = await fetchAdminAnalyticsReport({
        startDate: defaults.startDate,
        endDate: defaults.endDate,
      })
      setReport(data)
    } catch (err) {
      setErrorMessage(
        err?.message || 'Unable to refresh dashboard analytics right now.'
      )
    } finally {
      setIsRefreshing(false)
      setIsLoading(false)
    }
  }

  if (isLoading && !report) {
    return (
      <LoadingSpinner
        size="lg"
        label="Loading management dashboard from PostgreSQL..."
        centered
      />
    )
  }

  const reg = report?.customerRegistrations ?? {
    totalRegistered: 0,
    activeCustomers: 0,
  }
  const ps = report?.purchaseSummary ?? {
    lifetimeValidPurchases: 0,
    reversedPurchases: 0,
  }
  const ss = report?.stampStatistics ?? {
    lifetimeActive: 0,
    lifetimeReversed: 0,
    avgStampsPerActiveMember: 0,
  }
  const gr = report?.giftRedemptions ?? {
    totalActiveRewards: 0,
    lifetimeRedeemed: 0,
    redemptionRatePercent: 0,
  }
  const rc = report?.repeatCustomers ?? { repeatRatePercent: 0 }
  const cohorts = report?.rewardEligibility?.cohorts ?? []
  const monthlySeries = report?.monthlySeries ?? []
  const recent = report?.recentActivity ?? {
    recentPurchases: [],
    recentRegistrations: [],
    recentStamps: [],
    recentRedemptions: [],
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B]">
            {BRAND_CONFIG.shopName} Management Dashboard
          </h1>
          <p className="mt-1 text-sm text-[#777777]">
            Live showroom overview of {BRAND_CONFIG.loyaltyProgramName} members,
            verified purchases, stamps, and gift redemptions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#11121B]/15 bg-white px-4 py-2.5 text-xs font-semibold text-[#11121B] hover:bg-[#FAF8F2] disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>

          <Link
            to="/admin/reports"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#11121B]/20 bg-white px-4 py-2.5 text-xs font-semibold text-[#11121B] hover:bg-[#FAF8F2]"
          >
            <BarChart3 className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
            Full Analytics
          </Link>

          <Link
            to="/admin/verify-purchase"
            className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2.5 text-sm font-semibold text-[#D4AF37] transition-colors hover:bg-[#1d1f2e]"
          >
            Verify Purchase
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {errorMessage && (
        <ErrorMessage
          title="Could not load dashboard metrics"
          message={errorMessage}
          onRetry={handleRefresh}
          retryLabel="Retry"
        />
      )}

      {/* 5 Live Dashboard Statistics */}
      <section aria-label="Key showroom statistics">
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
          <StatCard
            label="Total Registered Customers"
            value={reg.totalRegistered.toLocaleString()}
            helper={`${reg.activeCustomers.toLocaleString()} active Gift Club members`}
            icon={Users}
          />
          <StatCard
            label="Total Valid Purchases"
            value={ps.lifetimeValidPurchases.toLocaleString()}
            helper={`${ps.reversedPurchases} refunded/cancelled in period excluded`}
            icon={Receipt}
          />
          <StatCard
            label="Active Stamps Issued"
            value={ss.lifetimeActive.toLocaleString()}
            helper={`${ss.lifetimeReversed} reversed stamps voided`}
            icon={Stamp}
          />
          <StatCard
            label="Active Reward Tiers"
            value={gr.totalActiveRewards}
            helper="3, 6 & 9 stamp gift milestones"
            icon={Gift}
          />
          <StatCard
            label="Total Redeemed Gifts"
            value={gr.lifetimeRedeemed.toLocaleString()}
            helper="Completed showroom handovers"
            icon={Award}
          />
        </div>
      </section>

      {/* Monthly Purchase Chart + Customer Loyalty Statistics */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">
          <MonthlyPurchaseChart
            data={monthlySeries}
            startDate={report?.dateRange?.startDate}
            endDate={report?.dateRange?.endDate}
          />
        </div>

        <section className="min-w-0 rounded-2xl border border-[#11121B]/10 bg-white p-6 shadow-2xs lg:col-span-5">
          <h2 className="text-base font-semibold text-[#11121B]">
            Customer Loyalty Statistics
          </h2>
          <p className="mt-1 text-xs text-[#777777]">
            Member distribution across {BRAND_CONFIG.loyaltyCardName} progress
          </p>

          <div className="mt-5 space-y-4">
            {cohorts.map((bucket) => (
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
            <div className="rounded-xl bg-[#FAF8F2] p-3">
              <dt className="text-[11px] text-[#777777]">Repeat Rate</dt>
              <dd className="mt-1 text-base font-semibold tabular-nums text-[#11121B]">
                {rc.repeatRatePercent}%
              </dd>
            </div>
            <div className="rounded-xl bg-[#FAF8F2] p-3">
              <dt className="text-[11px] text-[#777777]">Avg. Stamps</dt>
              <dd className="mt-1 text-base font-semibold tabular-nums text-[#11121B]">
                {ss.avgStampsPerActiveMember}
              </dd>
            </div>
            <div className="rounded-xl bg-[#FAF8F2] p-3">
              <dt className="text-[11px] text-[#777777]">Redemption Rate</dt>
              <dd className="mt-1 text-base font-semibold tabular-nums text-[#11121B]">
                {gr.redemptionRatePercent}%
              </dd>
            </div>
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
          rows={recent.recentPurchases}
          emptyTitle="No purchases recorded yet"
          emptyMessage="Verified showroom purchases will appear here automatically."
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

          {recent.recentRegistrations.length === 0 ? (
            <p className="mt-4 text-xs text-[#777777]">
              No customer registrations recorded yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-[#11121B]/10">
              {recent.recentRegistrations.map((customer) => (
                <li
                  key={customer.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#11121B]">
                      {customer.fullName}
                    </p>
                    <p className="truncate font-mono text-xs text-[#777777]">
                      {customer.memberCode}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-[#777777]">
                    {customer.joinedAt}
                  </span>
                </li>
              ))}
            </ul>
          )}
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

          {recent.recentStamps.length === 0 ? (
            <p className="mt-4 text-xs text-[#777777]">
              No stamp issuance activity recorded yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-[#11121B]/10">
              {recent.recentStamps.map((entry) => (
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
                    Bill {entry.billNumber} &bull; {entry.issuedBy}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#777777]/80">
                    {entry.timestamp}
                  </p>
                </li>
              ))}
            </ul>
          )}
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

          {recent.recentRedemptions.length === 0 ? (
            <p className="mt-4 text-xs text-[#777777]">
              No gift redemptions recorded yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-[#11121B]/10">
              {recent.recentRedemptions.map((item) => (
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
          )}
        </section>
      </div>
    </div>
  )
}

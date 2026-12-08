import { useEffect, useState } from 'react'
import {
  Award,
  Calendar,
  Gift,
  Package,
  Receipt,
  RefreshCw,
  Repeat,
  RotateCcw,
  Stamp,
  Users,
} from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import MonthlyPurchaseChart from '../../components/admin/MonthlyPurchaseChart'
import StampTrendChart from '../../components/admin/StampTrendChart'
import StatCard from '../../components/admin/StatCard'
import StatusBadge from '../../components/admin/StatusBadge'
import DataTable from '../../components/common/DataTable'
import ErrorMessage from '../../components/common/ErrorMessage'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import {
  fetchAdminAnalyticsReport,
  getPresetDateRange,
  validateDateRange,
} from '../../services/analyticsService'

const DATE_PRESETS = [
  { id: 'last_30_days', label: 'Last 30 Days' },
  { id: 'last_6_months', label: 'Last 6 Months' },
  { id: 'last_12_months', label: 'Last 12 Months' },
  { id: 'year_to_date', label: 'Year to Date' },
  { id: 'all_time', label: 'All Time' },
]

const REPEAT_CUSTOMER_COLUMNS = [
  {
    key: 'memberCode',
    header: 'Customer',
    render: (row) => (
      <div>
        <p className="font-medium text-[#11121B]">{row.fullName}</p>
        <p className="font-mono text-xs text-[#777777]">{row.memberCode}</p>
      </div>
    ),
  },
  {
    key: 'validPurchasesCount',
    header: 'Valid Bills',
    nowrap: true,
    render: (row) => (
      <span className="font-semibold tabular-nums text-[#11121B]">
        {row.validPurchasesCount}
      </span>
    ),
  },
  {
    key: 'totalValidSpendFormatted',
    header: 'Verified Spend',
    align: 'right',
    nowrap: true,
    render: (row) => (
      <span className="font-semibold tabular-nums text-[#11121B]">
        {row.totalValidSpendFormatted}
      </span>
    ),
  },
  {
    key: 'activeStamps',
    header: 'Active Stamps',
    nowrap: true,
    render: (row) => (
      <span className="rounded-full bg-[#11121B] px-2.5 py-0.5 text-xs font-semibold text-[#D4AF37]">
        {row.activeStamps}
      </span>
    ),
  },
  {
    key: 'rewardsUnlockedCount',
    header: 'Unlocked Tiers',
    nowrap: true,
  },
  {
    key: 'lastPurchaseDate',
    header: 'Last Valid Bill',
    nowrap: true,
  },
]

const GIFT_INVENTORY_COLUMNS = [
  {
    key: 'title',
    header: 'Gift Reward',
    render: (row) => (
      <div>
        <p className="font-medium text-[#11121B]">{row.title}</p>
        <p className="text-xs text-[#777777]">
          {row.tierCode} ({row.milestoneStamps} Stamps)
        </p>
      </div>
    ),
  },
  {
    key: 'stockQuantity',
    header: 'On Hand',
    nowrap: true,
    render: (row) => (
      <span className="tabular-nums font-medium">{row.stockQuantity}</span>
    ),
  },
  {
    key: 'pendingReserved',
    header: 'Reserved',
    nowrap: true,
    render: (row) => (
      <span className="tabular-nums text-amber-800">{row.pendingReserved}</span>
    ),
  },
  {
    key: 'availableStock',
    header: 'Available',
    nowrap: true,
    render: (row) => (
      <span className="font-semibold tabular-nums text-[#11121B]">
        {row.availableStock}
      </span>
    ),
  },
  {
    key: 'redeemedCount',
    header: 'Redeemed',
    nowrap: true,
  },
  {
    key: 'availabilityStatus',
    header: 'Status',
    nowrap: true,
    render: (row) => <StatusBadge status={row.availabilityStatus} />,
  },
]

const PRODUCT_INVENTORY_COLUMNS = [
  {
    key: 'sku',
    header: 'SKU',
    nowrap: true,
    render: (row) => (
      <span className="font-mono text-xs font-semibold text-[#11121B]">
        {row.sku}
      </span>
    ),
  },
  {
    key: 'name',
    header: 'Garment / Product',
    render: (row) => (
      <div>
        <p className="font-medium text-[#11121B]">{row.name}</p>
        <p className="text-xs text-[#777777]">{row.category}</p>
      </div>
    ),
  },
  {
    key: 'priceFormatted',
    header: 'Price',
    align: 'right',
    nowrap: true,
  },
  {
    key: 'stockQuantity',
    header: 'Stock',
    nowrap: true,
    render: (row) => (
      <span className="font-semibold tabular-nums text-[#11121B]">
        {row.stockQuantity}
      </span>
    ),
  },
  {
    key: 'availabilityStatus',
    header: 'Status',
    nowrap: true,
    render: (row) => <StatusBadge status={row.availabilityStatus} />,
  },
]

export default function AdminReportsPage() {
  const initialRange = getPresetDateRange('last_6_months')

  const [activePreset, setActivePreset] = useState('last_6_months')
  const [startDate, setStartDate] = useState(initialRange.startDate)
  const [endDate, setEndDate] = useState(initialRange.endDate)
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
            err?.message || 'Unable to load analytics reports right now.'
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

  const loadForDates = async (nextStart, nextEnd) => {
    const validationErr = validateDateRange(nextStart, nextEnd)
    if (validationErr) {
      setErrorMessage(validationErr)
      return
    }

    setIsRefreshing(true)
    setErrorMessage('')

    try {
      const data = await fetchAdminAnalyticsReport({
        startDate: nextStart,
        endDate: nextEnd,
      })
      setReport(data)
    } catch (err) {
      setErrorMessage(
        err?.message || 'Unable to load analytics reports right now.'
      )
    } finally {
      setIsRefreshing(false)
      setIsLoading(false)
    }
  }

  const handleSelectPreset = (presetId) => {
    const nextRange = getPresetDateRange(presetId)
    setActivePreset(presetId)
    setStartDate(nextRange.startDate)
    setEndDate(nextRange.endDate)
    loadForDates(nextRange.startDate, nextRange.endDate)
  }

  const handleApplyCustomDates = (event) => {
    event.preventDefault()
    setActivePreset('custom')
    loadForDates(startDate, endDate)
  }

  if (isLoading && !report) {
    return (
      <LoadingSpinner
        size="lg"
        label="Loading PostgreSQL analytics & reports..."
        centered
      />
    )
  }

  const reg = report?.customerRegistrations ?? {
    totalRegistered: 0,
    activeCustomers: 0,
    inactiveCustomers: 0,
    newInPeriod: 0,
  }
  const ps = report?.purchaseSummary ?? {
    validPurchases: 0,
    validRevenueFormatted: '₹0.00',
    averageOrderValueFormatted: '₹0.00',
    pendingPurchases: 0,
    reversedPurchases: 0,
    reversedRevenueFormatted: '₹0.00',
  }
  const ss = report?.stampStatistics ?? {
    issuedInPeriod: 0,
    reversedInPeriod: 0,
    lifetimeIssued: 0,
    lifetimeActive: 0,
    lifetimeReversed: 0,
    avgStampsPerActiveMember: 0,
  }
  const re = report?.rewardEligibility ?? { cohorts: [], byMilestone: [] }
  const gr = report?.giftRedemptions ?? {
    pendingCount: 0,
    redeemedInPeriod: 0,
    cancelledInPeriod: 0,
    lifetimeRedeemed: 0,
    redemptionRatePercent: 0,
    byTier: [],
  }
  const inv = report?.inventoryReport ?? {
    gifts: [],
    products: [],
    summary: {},
  }
  const rc = report?.repeatCustomers ?? {
    repeatCustomerCount: 0,
    singlePurchaseCount: 0,
    zeroPurchaseCount: 0,
    buyingCustomersCount: 0,
    periodRepeatBuyers: 0,
    repeatRatePercent: 0,
    overallRepeatPercent: 0,
    topRepeatCustomers: [],
  }
  const monthlySeries = report?.monthlySeries ?? []

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B]">
            Analytics &amp; Reports
          </h1>
          <p className="mt-1 text-sm text-[#777777]">
            Live PostgreSQL analytics for {BRAND_CONFIG.loyaltyProgramName} —
            verified bills, stamps, eligibility, redemptions, inventory, and
            repeat visits.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadForDates(startDate, endDate)}
          disabled={isRefreshing}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#11121B]/20 bg-white px-4 py-2 text-xs font-semibold text-[#11121B] hover:bg-[#FAF8F2] disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {isRefreshing ? 'Refreshing...' : 'Refresh Analytics'}
        </button>
      </div>

      {/* Date Range Filters */}
      <section className="rounded-2xl border border-[#11121B]/10 bg-white p-4 shadow-2xs sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#11121B]">
              <Calendar className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
              Date Range Presets
            </p>
            <div className="flex flex-wrap gap-2">
              {DATE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  disabled={isRefreshing}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    activePreset === preset.id
                      ? 'border border-[#D4AF37] bg-[#11121B] text-[#D4AF37]'
                      : 'border border-[#11121B]/15 bg-[#FAF8F2] text-[#242424] hover:bg-[#efeadd]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleApplyCustomDates}
            className="flex flex-wrap items-end gap-3"
          >
            <div>
              <label
                htmlFor="analytics-start-date"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#777777]"
              >
                Start Date
              </label>
              <input
                id="analytics-start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 rounded-xl border border-[#11121B]/15 bg-white px-3 py-1.5 text-xs text-[#11121B] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="analytics-end-date"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#777777]"
              >
                End Date
              </label>
              <input
                id="analytics-end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 rounded-xl border border-[#11121B]/15 bg-white px-3 py-1.5 text-xs text-[#11121B] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isRefreshing}
              className="rounded-full bg-[#11121B] px-4 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#1E2030] disabled:opacity-60"
            >
              Apply Filter
            </button>
          </form>
        </div>
      </section>

      {errorMessage && (
        <ErrorMessage
          title="Analytics query error"
          message={errorMessage}
          onRetry={() => loadForDates(startDate, endDate)}
          retryLabel="Retry"
        />
      )}

      {/* 1-4: Core KPI Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Customer Registrations"
          value={reg.newInPeriod.toLocaleString()}
          helper={`${reg.totalRegistered.toLocaleString()} total (${reg.activeCustomers.toLocaleString()} active, ${reg.inactiveCustomers.toLocaleString()} inactive)`}
          icon={Users}
        />
        <StatCard
          label="Valid Purchases (Period)"
          value={`${ps.validPurchases.toLocaleString()} · ${ps.validRevenueFormatted}`}
          helper={`Avg ${ps.averageOrderValueFormatted} • Excluded: ${ps.reversedPurchases} refunded/cancelled (${ps.reversedRevenueFormatted})`}
          icon={Receipt}
        />
        <StatCard
          label="Total Stamps Issued"
          value={ss.issuedInPeriod.toLocaleString()}
          helper={`Lifetime active: ${ss.lifetimeActive.toLocaleString()} • Avg ${ss.avgStampsPerActiveMember} / active member`}
          icon={Stamp}
        />
        <StatCard
          label="Reversed / Voided Stamps"
          value={ss.reversedInPeriod.toLocaleString()}
          helper={`Lifetime voided: ${ss.lifetimeReversed.toLocaleString()} of ${ss.lifetimeIssued.toLocaleString()} total issued`}
          icon={RotateCcw}
        />
      </div>

      {/* Charts Row: Monthly Purchases + Stamps/Registrations */}
      <div className="grid gap-6 lg:grid-cols-2">
        <MonthlyPurchaseChart
          data={monthlySeries}
          startDate={report?.dateRange?.startDate || startDate}
          endDate={report?.dateRange?.endDate || endDate}
        />
        <StampTrendChart data={monthlySeries} />
      </div>

      {/* 5 & 6: Reward Eligibility & Gift Redemption Statistics */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="min-w-0 rounded-2xl border border-[#11121B]/10 bg-white p-6 shadow-2xs lg:col-span-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#11121B]">
                Reward Eligibility Statistics
              </h2>
              <p className="mt-1 text-xs text-[#777777]">
                Active member stamp buckets (computed from active stamps on
                verified bills only)
              </p>
            </div>
            <Gift className="h-5 w-5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
          </div>

          <div className="mt-5 space-y-4">
            {re.cohorts.map((bucket) => (
              <div key={bucket.label}>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#242424]">
                    {bucket.label}
                  </span>
                  <span className="font-semibold tabular-nums text-[#11121B]">
                    {bucket.count} members ({bucket.sharePercent}%)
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

          <div className="mt-6 overflow-x-auto border-t border-[#11121B]/10 pt-4">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#11121B]/10 text-[#777777]">
                  <th className="py-2 pr-3 font-semibold">Milestone</th>
                  <th className="px-2 py-2 font-semibold">Unlocked</th>
                  <th className="px-2 py-2 font-semibold">Pending</th>
                  <th className="px-2 py-2 font-semibold">Redeemed</th>
                  <th className="pl-2 py-2 font-semibold">Revoked</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#11121B]/10">
                {re.byMilestone.map((m) => (
                  <tr key={m.milestoneStamps}>
                    <td className="py-2 pr-3 font-medium text-[#11121B]">
                      {m.milestoneStamps} Stamps ({m.tierCode})
                    </td>
                    <td className="px-2 py-2 tabular-nums">{m.unlockedCount}</td>
                    <td className="px-2 py-2 tabular-nums text-amber-800">
                      {m.pendingCount}
                    </td>
                    <td className="px-2 py-2 tabular-nums text-emerald-800">
                      {m.redeemedCount}
                    </td>
                    <td className="pl-2 py-2 tabular-nums text-rose-700">
                      {m.revokedCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="min-w-0 rounded-2xl border border-[#11121B]/10 bg-white p-6 shadow-2xs lg:col-span-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#11121B]">
                Gift Redemption Statistics
              </h2>
              <p className="mt-1 text-xs text-[#777777]">
                Showroom pickup pipeline &amp; completion rate across unlocked
                milestones
              </p>
            </div>
            <Award className="h-5 w-5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
          </div>

          <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-[#FAF8F2] p-3">
              <dt className="text-[11px] text-[#777777]">Redemption Rate</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-[#11121B]">
                {gr.redemptionRatePercent}%
              </dd>
            </div>
            <div className="rounded-xl bg-[#FAF8F2] p-3">
              <dt className="text-[11px] text-[#777777]">Redeemed (Period)</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-emerald-800">
                {gr.redeemedInPeriod}
              </dd>
            </div>
            <div className="rounded-xl bg-[#FAF8F2] p-3">
              <dt className="text-[11px] text-[#777777]">Pending Pickup</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-amber-800">
                {gr.pendingCount}
              </dd>
            </div>
            <div className="rounded-xl bg-[#FAF8F2] p-3">
              <dt className="text-[11px] text-[#777777]">Cancelled (Period)</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-rose-700">
                {gr.cancelledInPeriod}
              </dd>
            </div>
          </dl>

          <div className="mt-6 overflow-x-auto border-t border-[#11121B]/10 pt-4">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#11121B]/10 text-[#777777]">
                  <th className="py-2 pr-3 font-semibold">Gift Tier</th>
                  <th className="px-2 py-2 font-semibold">Pending</th>
                  <th className="px-2 py-2 font-semibold">Period Redeemed</th>
                  <th className="px-2 py-2 font-semibold">Lifetime</th>
                  <th className="pl-2 py-2 font-semibold">Cancelled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#11121B]/10">
                {gr.byTier.map((t) => (
                  <tr key={t.milestoneStamps}>
                    <td className="py-2 pr-3 font-medium text-[#11121B]">
                      {t.giftTitle}{' '}
                      <span className="text-[#777777]">
                        ({t.milestoneStamps} Stamps)
                      </span>
                    </td>
                    <td className="px-2 py-2 tabular-nums text-amber-800">
                      {t.pendingCount}
                    </td>
                    <td className="px-2 py-2 tabular-nums text-emerald-800">
                      {t.redeemedInPeriod}
                    </td>
                    <td className="px-2 py-2 tabular-nums font-semibold">
                      {t.lifetimeRedeemed}
                    </td>
                    <td className="pl-2 py-2 tabular-nums text-rose-700">
                      {t.cancelledInPeriod}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* 7: Inventory Report (Gifts + Showroom Products) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-[#11121B]">
              <Package className="h-5 w-5 text-[#D4AF37]" aria-hidden="true" />
              Inventory Report
            </h2>
            <p className="text-xs text-[#777777]">
              Gifts: {inv.summary.totalGiftUnitsAvailable ?? 0} available (
              {inv.summary.totalGiftUnitsOnHand ?? 0} on hand minus{' '}
              {inv.summary.totalGiftUnitsReserved ?? 0} reserved pending) &bull;
              Products: {inv.summary.totalProductUnits ?? 0} units across{' '}
              {inv.summary.activeProductsCount ?? 0} active SKUs
            </p>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <DataTable
            columns={GIFT_INVENTORY_COLUMNS}
            rows={inv.gifts}
            emptyTitle="No gift inventory configured"
            emptyMessage="Add milestone rewards in Gift Management to track availability."
            caption="Gift reward inventory & pending reservations"
          />

          <DataTable
            columns={PRODUCT_INVENTORY_COLUMNS}
            rows={inv.products}
            emptyTitle="No showroom products recorded"
            emptyMessage="Add active garments in Products to track showroom stock."
            caption="Showroom product catalog stock"
          />
        </div>
      </section>

      {/* 8: Repeat Customer Report */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-[#11121B]">
              <Repeat className="h-5 w-5 text-[#D4AF37]" aria-hidden="true" />
              Repeat Customer Report
            </h2>
            <p className="text-xs text-[#777777]">
              Customers with 2+ verified bills (refunded and cancelled bills
              strictly excluded)
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Repeat Rate (Buying Members)"
            value={`${rc.repeatRatePercent}%`}
            helper={`${rc.repeatCustomerCount} repeat of ${rc.buyingCustomersCount} buying members (${rc.overallRepeatPercent}% of all registered)`}
            icon={Repeat}
          />
          <StatCard
            label="Repeat Buyers in Period"
            value={rc.periodRepeatBuyers.toLocaleString()}
            helper="2+ verified purchases within date filter"
            icon={Users}
          />
          <StatCard
            label="Single-Visit Members"
            value={rc.singlePurchaseCount.toLocaleString()}
            helper="Exactly 1 verified purchase"
            icon={Receipt}
          />
          <StatCard
            label="Awaiting First Purchase"
            value={rc.zeroPurchaseCount.toLocaleString()}
            helper="Registered with 0 verified bills"
            icon={Stamp}
          />
        </div>

        <DataTable
          columns={REPEAT_CUSTOMER_COLUMNS}
          rows={rc.topRepeatCustomers}
          keyField="customerId"
          emptyTitle="No repeat customers recorded yet"
          emptyMessage="Customers who complete 2 or more verified showroom bills will appear here."
          caption="Top repeat Gift Club customers"
        />
      </section>
    </div>
  )
}

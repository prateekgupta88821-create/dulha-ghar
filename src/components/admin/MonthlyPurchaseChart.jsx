export default function MonthlyPurchaseChart({
  data = [],
  startDate = '',
  endDate = '',
}) {
  const maxValue = Math.max(
    ...data.map((d) => Math.max(d.purchases, d.reversedPurchases || 0)),
    1
  )

  const rangeBadge =
    startDate && endDate ? `${startDate} to ${endDate}` : 'Selected Period'

  return (
    <section className="rounded-2xl border border-[#11121B]/10 bg-white p-4 shadow-2xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#11121B]">
            Monthly Valid Purchases &amp; Revenue
          </h2>
          <p className="mt-1 text-xs text-[#777777]">
            Verified showroom purchases only (refunded and cancelled bills
            excluded)
          </p>
        </div>
        <span className="rounded-full bg-[#FAF8F2] px-3 py-1 text-xs font-medium text-[#242424] ring-1 ring-[#D4AF37]/30">
          {rangeBadge}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-[#777777]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#11121B]" />
          Verified Purchases
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-rose-400" />
          Reversed / Excluded Bills
        </span>
      </div>

      {data.length === 0 ? (
        <div className="mt-6 flex h-48 items-center justify-center rounded-xl border border-dashed border-[#11121B]/15 bg-[#FAF8F2] text-xs text-[#777777]">
          No monthly purchase data available for this date range.
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto pb-1">
          <div
            className="grid min-w-[420px] items-end gap-3 sm:gap-4"
            style={{
              height: '14rem',
              gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))`,
            }}
            role="img"
            aria-label="Monthly verified purchases and revenue bar chart"
          >
            {data.map((item) => {
              const validHeight =
                item.purchases > 0
                  ? Math.max(12, Math.round((item.purchases / maxValue) * 100))
                  : 4
              const reversedHeight =
                (item.reversedPurchases || 0) > 0
                  ? Math.max(
                      10,
                      Math.round((item.reversedPurchases / maxValue) * 100)
                    )
                  : 0

              return (
                <div
                  key={item.monthKey || item.month}
                  className="flex h-full flex-col items-center justify-end gap-1.5"
                >
                  <span className="text-xs font-semibold tabular-nums text-[#11121B]">
                    {item.purchases}
                    {item.reversedPurchases > 0 && (
                      <span className="ml-1 text-[10px] text-rose-600">
                        (-{item.reversedPurchases})
                      </span>
                    )}
                  </span>

                  <div className="flex w-full flex-1 items-end justify-center gap-1">
                    <div
                      className={`w-full max-w-8 rounded-t-lg transition-colors ${
                        item.purchases > 0
                          ? 'bg-[#11121B] hover:bg-[#D4AF37]'
                          : 'bg-[#11121B]/10'
                      }`}
                      style={{ height: `${validHeight}%` }}
                      title={`${item.month}: ${item.purchases} verified bill(s), ${item.revenue}`}
                    />
                    {reversedHeight > 0 && (
                      <div
                        className="w-3 rounded-t-lg bg-rose-400"
                        style={{ height: `${reversedHeight}%` }}
                        title={`${item.month}: ${item.reversedPurchases} refunded/cancelled bill(s)`}
                      />
                    )}
                  </div>

                  <div className="text-center">
                    <p className="text-xs font-medium text-[#242424]">
                      {item.month}
                    </p>
                    <p className="hidden text-[11px] tabular-nums text-[#777777] sm:block">
                      {item.revenue}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}

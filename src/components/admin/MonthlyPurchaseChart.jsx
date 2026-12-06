export default function MonthlyPurchaseChart({ data }) {
  const maxPurchases = Math.max(...data.map((d) => d.purchases), 1)

  return (
    <section className="rounded-2xl border border-[#11121B]/10 bg-white p-4 shadow-2xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#11121B]">
            Monthly Purchases
          </h2>
          <p className="mt-1 text-xs text-[#777777]">
            Last 6 months showroom transaction volume (sample figures)
          </p>
        </div>
        <span className="rounded-full bg-[#FAF8F2] px-3 py-1 text-xs font-medium text-[#242424] ring-1 ring-[#D4AF37]/30">
          Jul &ndash; Dec 2026
        </span>
      </div>

      <div
        className="mt-6 grid h-56 grid-cols-6 items-end gap-3 sm:gap-5"
        role="img"
        aria-label="Monthly purchase bar chart from July to December"
      >
        {data.map((item) => {
          const heightPercent = Math.max(
            12,
            Math.round((item.purchases / maxPurchases) * 100)
          )

          return (
            <div
              key={item.month}
              className="flex h-full flex-col items-center justify-end gap-2"
            >
              <span className="text-xs font-semibold tabular-nums text-[#242424]">
                {item.purchases}
              </span>
              <div className="flex w-full flex-1 items-end">
                <div
                  className="w-full rounded-t-xl bg-[#11121B] transition-colors hover:bg-[#D4AF37]"
                  style={{ height: `${heightPercent}%` }}
                  title={`${item.month}: ${item.purchases} purchases (${item.revenue})`}
                />
              </div>
              <div className="text-center">
                <p className="text-xs font-medium text-[#242424]">
                  {item.month}
                </p>
                <p className="hidden text-[11px] text-[#777777] sm:block">
                  {item.revenue}
                </p>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

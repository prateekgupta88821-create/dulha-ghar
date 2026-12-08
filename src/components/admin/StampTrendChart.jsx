export default function StampTrendChart({ data = [] }) {
  const maxCount = Math.max(
    ...data.map((d) =>
      Math.max(d.stampsIssued || 0, d.stampsReversed || 0, d.registrations || 0)
    ),
    1
  )

  return (
    <section className="rounded-2xl border border-[#11121B]/10 bg-white p-4 shadow-2xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#11121B]">
            Stamps Issued, Reversals &amp; Registrations
          </h2>
          <p className="mt-1 text-xs text-[#777777]">
            Monthly comparison of newly issued stamps, voided stamps, and new
            customer registrations
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-[#777777]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#D4AF37]" />
          Stamps Issued
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-rose-400" />
          Reversed Stamps
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" />
          New Registrations
        </span>
      </div>

      {data.length === 0 ? (
        <div className="mt-6 flex h-48 items-center justify-center rounded-xl border border-dashed border-[#11121B]/15 bg-[#FAF8F2] text-xs text-[#777777]">
          No monthly trend data available for this date range.
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto pb-1">
          <div
            className="grid min-w-[420px] items-end gap-3 sm:gap-4"
            style={{
              height: '13rem',
              gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))`,
            }}
            role="img"
            aria-label="Monthly stamps issued, reversed stamps, and customer registrations chart"
          >
            {data.map((item) => {
              const issuedH =
                item.stampsIssued > 0
                  ? Math.max(12, Math.round((item.stampsIssued / maxCount) * 100))
                  : 4
              const reversedH =
                item.stampsReversed > 0
                  ? Math.max(
                      12,
                      Math.round((item.stampsReversed / maxCount) * 100)
                    )
                  : 4
              const regH =
                item.registrations > 0
                  ? Math.max(
                      12,
                      Math.round((item.registrations / maxCount) * 100)
                    )
                  : 4

              return (
                <div
                  key={item.monthKey || item.month}
                  className="flex h-full flex-col items-center justify-end gap-1.5"
                >
                  <span className="text-[11px] font-semibold tabular-nums text-[#242424]">
                    {item.stampsIssued} / {item.stampsReversed} /{' '}
                    {item.registrations}
                  </span>

                  <div className="flex w-full flex-1 items-end justify-center gap-1">
                    <div
                      className={`w-3 rounded-t-md ${
                        item.stampsIssued > 0 ? 'bg-[#D4AF37]' : 'bg-[#D4AF37]/20'
                      }`}
                      style={{ height: `${issuedH}%` }}
                      title={`${item.month}: ${item.stampsIssued} stamp(s) issued`}
                    />
                    <div
                      className={`w-3 rounded-t-md ${
                        item.stampsReversed > 0 ? 'bg-rose-400' : 'bg-rose-100'
                      }`}
                      style={{ height: `${reversedH}%` }}
                      title={`${item.month}: ${item.stampsReversed} reversed stamp(s)`}
                    />
                    <div
                      className={`w-3 rounded-t-md ${
                        item.registrations > 0
                          ? 'bg-emerald-600'
                          : 'bg-emerald-100'
                      }`}
                      style={{ height: `${regH}%` }}
                      title={`${item.month}: ${item.registrations} registration(s)`}
                    />
                  </div>

                  <p className="text-center text-xs font-medium text-[#242424]">
                    {item.month}
                  </p>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}

export default function StatCard({ label, value, helper, icon: Icon }) {
  return (
    <article className="rounded-2xl border border-[#11121B]/10 bg-white p-5 shadow-2xs">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#777777]">{label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-[#11121B]">
            {value}
          </p>
        </div>
        {Icon && (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#11121B] text-[#D4AF37]">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
        )}
      </div>
      {helper && <p className="mt-3 text-xs text-[#777777]">{helper}</p>}
    </article>
  )
}

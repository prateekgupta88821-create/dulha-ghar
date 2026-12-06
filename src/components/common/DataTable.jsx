import EmptyState from './EmptyState'

export default function DataTable({
  columns,
  rows,
  keyField = 'id',
  emptyTitle = 'No records found',
  emptyMessage = 'There are no records to display.',
  emptyAction,
  caption,
}) {
  if (!rows || rows.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyMessage}
        action={emptyAction}
      />
    )
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#11121B]/10 bg-white shadow-2xs">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-[#11121B]/10 text-left text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className="bg-[#FAF8F2] text-xs font-semibold uppercase tracking-wider text-[#777777]">
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={`px-4 py-3.5 whitespace-nowrap ${
                    column.align === 'right' ? 'text-right' : ''
                  }`}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#11121B]/10 bg-white text-[#242424]">
            {rows.map((row) => (
              <tr key={row[keyField]} className="hover:bg-[#FAF8F2]/60">
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={`px-4 py-3.5 align-middle ${
                      column.nowrap ? 'whitespace-nowrap' : ''
                    } ${column.align === 'right' ? 'text-right' : ''}`}
                  >
                    {column.render ? column.render(row) : row[column.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

import { useState } from 'react'
import { Eye, Search } from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import AdminNoticeBanner from '../../components/admin/AdminNoticeBanner'
import StatusBadge from '../../components/admin/StatusBadge'
import DataTable from '../../components/common/DataTable'
import Modal from '../../components/common/Modal'
import { ADMIN_CUSTOMERS } from '../../data/adminMockData'

export default function AdminCustomersPage() {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCustomer, setSelectedCustomer] = useState(null)

  const filteredCustomers = ADMIN_CUSTOMERS.filter((customer) => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return true
    return (
      customer.fullName.toLowerCase().includes(q) ||
      customer.email.toLowerCase().includes(q) ||
      customer.id.toLowerCase().includes(q) ||
      customer.mobileNumber.toLowerCase().includes(q)
    )
  })

  const columns = [
    {
      key: 'id',
      header: 'Passport ID',
      nowrap: true,
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-[#11121B]">
          {row.id}
        </span>
      ),
    },
    {
      key: 'fullName',
      header: 'Customer',
      render: (row) => (
        <div>
          <p className="font-medium text-[#11121B]">{row.fullName}</p>
          <p className="text-xs text-[#777777]">{row.email}</p>
        </div>
      ),
    },
    {
      key: 'mobileNumber',
      header: 'Mobile',
      nowrap: true,
    },
    {
      key: 'currentCardStamps',
      header: 'Passport Stamps',
      nowrap: true,
      render: (row) => (
        <span className="font-semibold tabular-nums text-[#11121B]">
          {row.currentCardStamps} / 9
        </span>
      ),
    },
    {
      key: 'totalSpend',
      header: 'Total Spend',
      align: 'right',
      nowrap: true,
    },
    {
      key: 'status',
      header: 'Status',
      nowrap: true,
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      nowrap: true,
      render: (row) => (
        <button
          type="button"
          onClick={() => setSelectedCustomer(row)}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#11121B]/20 bg-white px-3.5 py-2 text-xs font-medium text-[#11121B] hover:bg-[#FAF8F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          View
        </button>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B]">
            Customers
          </h1>
          <p className="mt-1 text-sm text-[#777777]">
            Browse registered {BRAND_CONFIG.loyaltyProgramName} members and{' '}
            {BRAND_CONFIG.loyaltyCardName} balances.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#777777]"
            aria-hidden="true"
          />
          <label htmlFor="customer-search" className="sr-only">
            Search customers
          </label>
          <input
            id="customer-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, ID, email..."
            className="w-full rounded-full border border-[#11121B]/20 bg-white py-2 pr-4 pl-10 text-sm text-[#242424] placeholder:text-[#777777]/70 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>
      </div>

      <AdminNoticeBanner />

      <DataTable
        columns={columns}
        rows={filteredCustomers}
        emptyMessage="No customers matched your search."
        caption={`Registered ${BRAND_CONFIG.loyaltyProgramName} customers`}
      />

      <Modal
        isOpen={Boolean(selectedCustomer)}
        title={selectedCustomer?.fullName ?? ''}
        subtitle={`Passport ID: ${selectedCustomer?.id ?? ''}`}
        onClose={() => setSelectedCustomer(null)}
      >
        {selectedCustomer && (
          <div className="space-y-4">
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div className="min-w-0 rounded-xl bg-[#FAF8F2] p-3">
                <dt className="text-xs text-[#777777]">Email</dt>
                <dd className="mt-1 break-all font-medium text-[#11121B]">
                  {selectedCustomer.email}
                </dd>
              </div>
              <div className="rounded-xl bg-[#FAF8F2] p-3">
                <dt className="text-xs text-[#777777]">Mobile</dt>
                <dd className="mt-1 font-medium text-[#11121B]">
                  {selectedCustomer.mobileNumber}
                </dd>
              </div>
              <div className="rounded-xl bg-[#FAF8F2] p-3">
                <dt className="text-xs text-[#777777]">Active Passport</dt>
                <dd className="mt-1 font-semibold text-[#11121B]">
                  {selectedCustomer.currentCardStamps} / 9 Stamps
                </dd>
              </div>
              <div className="rounded-xl bg-[#FAF8F2] p-3">
                <dt className="text-xs text-[#777777]">Lifetime Stamps</dt>
                <dd className="mt-1 font-semibold text-[#11121B]">
                  {selectedCustomer.lifetimeStamps}
                </dd>
              </div>
            </dl>
            <div className="flex items-center justify-between border-t border-[#11121B]/10 pt-4 text-xs text-[#777777]">
              <span>Joined: {selectedCustomer.joinedAt}</span>
              <StatusBadge status={selectedCustomer.status} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

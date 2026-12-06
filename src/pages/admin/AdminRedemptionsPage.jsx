import { useState } from 'react'
import { BRAND_CONFIG } from '../../config/brand'
import AdminNoticeBanner from '../../components/admin/AdminNoticeBanner'
import StatusBadge from '../../components/admin/StatusBadge'
import DataTable from '../../components/common/DataTable'
import Modal from '../../components/common/Modal'
import { ADMIN_REDEMPTIONS } from '../../data/adminMockData'

export default function AdminRedemptionsPage() {
  const [statusFilter, setStatusFilter] = useState('All')
  const [selectedRedemption, setSelectedRedemption] = useState(null)

  const filteredRedemptions = ADMIN_REDEMPTIONS.filter((item) =>
    statusFilter === 'All' ? true : item.status === statusFilter
  )

  const columns = [
    {
      key: 'voucherCode',
      header: 'Voucher',
      nowrap: true,
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-[#11121B]">
          {row.voucherCode}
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
    { key: 'giftTitle', header: 'Gift Claimed' },
    {
      key: 'stampsUsed',
      header: 'Stamps',
      nowrap: true,
      render: (row) => `${row.stampsUsed} Stamps`,
    },
    { key: 'date', header: 'Date', nowrap: true },
    {
      key: 'status',
      header: 'Status',
      nowrap: true,
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      nowrap: true,
      render: (row) => (
        <button
          type="button"
          onClick={() => setSelectedRedemption(row)}
          className="rounded-full border border-[#11121B]/20 bg-white px-3.5 py-2 text-xs font-medium text-[#11121B] hover:bg-[#FAF8F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
        >
          Details
        </button>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B]">
            Gift Redemptions
          </h1>
          <p className="mt-1 text-sm text-[#777777]">
            Review {BRAND_CONFIG.loyaltyProgramName} gift claims and showroom
            pickups.
          </p>
        </div>

        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Filter redemptions"
        >
          {['All', 'Pending Pickup', 'Redeemed'].map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-full px-4 py-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] ${
                statusFilter === status
                  ? 'border border-[#D4AF37] bg-[#11121B] text-[#D4AF37]'
                  : 'border border-[#11121B]/15 bg-white text-[#242424] hover:bg-[#FAF8F2]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      <AdminNoticeBanner />

      <DataTable
        columns={columns}
        rows={filteredRedemptions}
        caption="Customer gift redemptions"
      />

      <Modal
        isOpen={Boolean(selectedRedemption)}
        title="Redemption Details"
        subtitle={`Voucher ${selectedRedemption?.voucherCode ?? ''}`}
        onClose={() => setSelectedRedemption(null)}
      >
        {selectedRedemption && (
          <div className="space-y-4 text-sm">
            <dl className="space-y-2.5">
              <div className="flex flex-col gap-1 rounded-xl bg-[#FAF8F2] p-3 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-[#777777]">Member</dt>
                <dd className="break-words font-medium text-[#11121B]">
                  {selectedRedemption.customerName} (
                  {selectedRedemption.customerId})
                </dd>
              </div>
              <div className="flex flex-col gap-1 rounded-xl bg-[#FAF8F2] p-3 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-[#777777]">Gift</dt>
                <dd className="break-words font-medium text-[#11121B]">
                  {selectedRedemption.giftTitle}
                </dd>
              </div>
              <div className="flex flex-col gap-1 rounded-xl bg-[#FAF8F2] p-3 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-[#777777]">Milestone Used</dt>
                <dd className="font-medium text-[#11121B]">
                  {selectedRedemption.stampsUsed} Stamps
                </dd>
              </div>
            </dl>
            <div className="flex items-center justify-between border-t border-[#11121B]/10 pt-3">
              <span className="text-xs text-[#777777]">
                Date: {selectedRedemption.date}
              </span>
              <StatusBadge status={selectedRedemption.status} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

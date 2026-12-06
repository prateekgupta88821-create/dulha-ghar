import { BRAND_CONFIG } from '../config/brand'
import { REWARD_MILESTONES } from './rewards'

export const MOCK_CUSTOMER = {
  id: 'DG-2026-0482',
  fullName: 'Ananya Sharma',
  email: 'ananya.sharma@example.com',
  mobileNumber: '+91 98201 44519',
  memberSince: 'March 2026',
  preferredStore: BRAND_CONFIG.locationLabel,
  membershipTier: 'Gift Club Member',
}

export const MOCK_LOYALTY_SUMMARY = {
  totalStampsCollected: 16,
  currentCardStamps: 7,
  maxCardStamps: 9,
  milestoneTargets: [3, 6, 9],
  cardCycleNumber: 2,
}

export const MOCK_GIFT_REWARDS = REWARD_MILESTONES.map((milestone) => ({
  ...milestone,
  voucherCode:
    milestone.stampsRequired === 3
      ? 'DG-GIFT-03'
      : milestone.stampsRequired === 6
        ? 'DG-SUPER-06'
        : 'DG-PREM-09',
  validityNote: 'Redeemable at Dulha Ghar showroom counter',
}))

export const MOCK_PURCHASES = [
  {
    id: 'pur-104',
    receiptNumber: 'DG-8841',
    date: '28 Nov 2026',
    itemsSummary: 'Ivory Raw Silk Kurta Set, Embroidered Stole',
    itemCount: 2,
    amountFormatted: '₹8,450',
    stampsEarned: 2,
    paymentMethod: 'Card',
  },
  {
    id: 'pur-103',
    receiptNumber: 'DG-8695',
    date: '14 Nov 2026',
    itemsSummary: 'Banarasi Brocade Nehru Jacket',
    itemCount: 1,
    amountFormatted: '₹5,900',
    stampsEarned: 1,
    paymentMethod: 'UPI',
  },
  {
    id: 'pur-102',
    receiptNumber: 'DG-8412',
    date: '25 Oct 2026',
    itemsSummary: 'Handcrafted Navy & Gold Wedding Sherwani',
    itemCount: 1,
    amountFormatted: '₹24,500',
    stampsEarned: 3,
    paymentMethod: 'Card',
  },
  {
    id: 'pur-101',
    receiptNumber: 'DG-8190',
    date: '09 Oct 2026',
    itemsSummary: 'Chanderi Festive Saree with Zari Border',
    itemCount: 1,
    amountFormatted: '₹6,200',
    stampsEarned: 1,
    paymentMethod: 'Cash',
  },
]

export const MOCK_REDEMPTIONS = [
  {
    id: 'red-202',
    rewardTitle: '3 Purchases — GIFT',
    stampsUsed: 3,
    redeemedAt: '26 Oct 2026',
    voucherCode: 'DG-GIFT-03',
    status: 'Redeemed',
    notes: 'Showroom alteration & garment care completed',
  },
  {
    id: 'red-201',
    rewardTitle: '9 Purchases — PREMIUM GIFT',
    stampsUsed: 9,
    redeemedAt: '18 Aug 2026',
    voucherCode: 'DG-PREM-09',
    status: 'Redeemed',
    notes: 'Applied on Passport Cycle 1 completion',
  },
]

export const DASHBOARD_NAV_ITEMS = [
  { id: 'overview', label: 'Overview', href: '#overview' },
  { id: 'stamp-card', label: 'Gift Club Passport', href: '#stamp-card' },
  { id: 'rewards', label: 'Gift Milestones', href: '#rewards' },
  { id: 'purchases', label: 'Purchase History', href: '#purchases' },
  { id: 'redemptions', label: 'Redemption History', href: '#redemptions' },
  { id: 'profile', label: 'Profile', href: '#profile' },
]

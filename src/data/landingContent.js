import { BRAND_CONFIG } from '../config/brand'

export const HOW_IT_WORKS_STEPS = [
  {
    stepNumber: '01',
    title: 'Shop',
    description: `Explore bridal, groom, festive, and everyday family wear at ${BRAND_CONFIG.shopName} — ${BRAND_CONFIG.tagline}.`,
  },
  {
    stepNumber: '02',
    title: 'Earn Stamps',
    description: `Share your registered ${BRAND_CONFIG.loyaltyProgramName} details at the showroom billing counter to receive a verified digital stamp on every qualifying purchase.`,
  },
  {
    stepNumber: '03',
    title: 'Unlock Gifts',
    description: `Fill your 9-stamp ${BRAND_CONFIG.loyaltyCardName} and unlock a GIFT at 3 purchases, SUPER GIFT at 6, and PREMIUM GIFT at 9.`,
  },
]

export const FAQ_ITEMS = [
  {
    id: 'how-to-join',
    question: `How do I join the ${BRAND_CONFIG.loyaltyProgramName}?`,
    answer: `Once member enrollment opens, you can register online via Join Now or speak with our team at the ${BRAND_CONFIG.shopName} showroom counter during billing. Membership is complimentary.`,
  },
  {
    id: 'how-stamps-work',
    question: `How does the ${BRAND_CONFIG.loyaltyCardName} work?`,
    answer: `Every qualifying family showroom purchase earns a verified stamp added directly by our showroom team to your digital ${BRAND_CONFIG.loyaltyCardName}—replacing paper cards so your stamps stay safe.`,
  },
  {
    id: 'milestones-reset',
    question: 'What are the reward milestones for 3, 6, and 9 purchases?',
    answer:
      'Your Gift Club Passport rewards you at 3 purchases with a GIFT, at 6 purchases with a SUPER GIFT, and at 9 purchases with our flagship PREMIUM GIFT.',
  },
  {
    id: 'expiration',
    question: 'Do my Gift Club Passport stamps expire?',
    answer:
      'Stamps remain active for 12 months from the date of your most recent qualifying showroom purchase, giving families ample time across festive and wedding seasons.',
  },
  {
    id: 'single-store',
    question: `Where can I redeem ${BRAND_CONFIG.loyaltyProgramName} gifts?`,
    answer: `${BRAND_CONFIG.loyaltyProgramName} is exclusive to ${BRAND_CONFIG.shopName} (${BRAND_CONFIG.tagline}). All stamps are issued and gifts redeemed directly in-store at our showroom.`,
  },
]

export const TERMS_ITEMS = [
  `${BRAND_CONFIG.loyaltyProgramName} membership is open to retail shoppers aged 18 and over and is complimentary to join.`,
  `Stamps are awarded in-store at ${BRAND_CONFIG.shopName} on qualifying merchandise purchases after applicable discounts and taxes.`,
  'Gift milestones at 3 purchases (GIFT), 6 purchases (SUPER GIFT), and 9 purchases (PREMIUM GIFT) have no cash equivalent and are non-transferable.',
  'Returned or cancelled items will result in the corresponding earned stamps being adjusted on your Gift Club Passport.',
  `${BRAND_CONFIG.shopName} reserves the right to update gift selections or programme terms with prior notice to members.`,
]

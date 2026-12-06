import logoPlaque from '../assets/dulha-ghar-logo.jpg'
import logoTransparentDark from '../assets/dulha-ghar-logo-transparent-dark.svg'
import logoTransparentLight from '../assets/dulha-ghar-logo-transparent-light.svg'
import showroomHero from '../assets/dulha-ghar-hero.jpg'

export const BRAND_CONFIG = {
  shopName: 'Dulha Ghar',
  tagline: 'A Complete Family Showroom',
  loyaltyProgramName: 'Dulha Ghar Gift Club',
  loyaltyCardName: 'Gift Club Passport',
  supportEmail: 'care@dulhaghar.example',
  locationLabel: 'Dulha Ghar Flagship Showroom',
  colors: {
    primary: '#11121B',
    secondary: '#D4AF37',
    background: '#FAF8F2',
    mainText: '#242424',
    secondaryText: '#777777',
    card: '#FFFFFF',
  },
  typography: {
    script: "'Great Vibes', 'Brush Script MT', Georgia, serif",
    heading: "'Cormorant Garamond', Georgia, serif",
    sans: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
  },
  logoAssets: {
    plaque: logoPlaque,
    transparentDark: logoTransparentDark,
    transparentLight: logoTransparentLight,
    favicon: '/favicon.svg',
    showroomHero,
  },
  milestoneRewards: [
    {
      stamps: 3,
      tier: 'Milestone 01',
      label: 'GIFT',
    },
    {
      stamps: 6,
      tier: 'Milestone 02',
      label: 'SUPER GIFT',
    },
    {
      stamps: 9,
      tier: 'Milestone 03',
      label: 'PREMIUM GIFT',
    },
  ],
}

-- =============================================================================
-- Migration 0005: PostgreSQL Table & Constraint Documentation Comments
-- Adds non-destructive metadata comments explaining key constraints without
-- altering any approved table, column, constraint, or RLS rule.
-- =============================================================================

-- Table descriptions
COMMENT ON TABLE public.profiles IS
  'Customer, staff, and owner profiles linked 1:1 to auth.users.';
COMMENT ON TABLE public.products IS
  'Showroom apparel catalog with price and stock tracking.';
COMMENT ON TABLE public.purchases IS
  'Showroom billing records; bills >= INR 1000.00 verified by staff earn 1 stamp.';
COMMENT ON TABLE public.purchase_items IS
  'Line items per bill storing historical unit_price at time of purchase.';
COMMENT ON TABLE public.stamps IS
  'Cumulative lifetime digital stamps (never deducted on redemption; max 1 per verified bill).';
COMMENT ON TABLE public.rewards IS
  'Canonical 3, 6, and 9 stamp lifetime milestone gifts with non-negative inventory.';
COMMENT ON TABLE public.customer_rewards IS
  'Tracks each customer''s one-time lifetime unlock of each milestone reward.';
COMMENT ON TABLE public.redemptions IS
  'Immutable log of staff-authorized gift redemptions.';
COMMENT ON TABLE public.audit_logs IS
  'Append-only operational and security audit trail.';

-- Important constraint explanations
COMMENT ON CONSTRAINT chk_profiles_role ON public.profiles IS
  'Restricts profile roles strictly to customer, staff, or owner.';
COMMENT ON CONSTRAINT chk_profiles_email_lower ON public.profiles IS
  'Enforces lowercase normalized email addresses to prevent case-duplicate accounts.';

COMMENT ON CONSTRAINT chk_products_price ON public.products IS
  'Prevents negative product pricing.';
COMMENT ON CONSTRAINT chk_products_stock ON public.products IS
  'Prevents negative showroom product stock.';

COMMENT ON CONSTRAINT purchases_bill_number_key ON public.purchases IS
  'Rejects duplicate showroom bill numbers across all purchases.';
COMMENT ON CONSTRAINT chk_purchases_total ON public.purchases IS
  'Prevents negative bill totals; sub-INR 1000 bills may be logged but cannot earn stamps.';
COMMENT ON CONSTRAINT chk_purchases_status ON public.purchases IS
  'Restricts purchase lifecycle to pending, verified, cancelled, or refunded.';
COMMENT ON CONSTRAINT chk_purchases_verified_meta ON public.purchases IS
  'Ensures verified purchases always record both verified_by staff/owner and verified_at timestamp.';

COMMENT ON CONSTRAINT stamps_purchase_id_key ON public.stamps IS
  'Hard guarantee: at most one stamp can ever be issued per qualifying purchase.';
COMMENT ON CONSTRAINT chk_stamps_void_meta ON public.stamps IS
  'Ensures voided stamps always record voided_at and active stamps have NULL voided_at.';

COMMENT ON CONSTRAINT chk_rewards_milestone ON public.rewards IS
  'Restricts official loyalty reward milestones strictly to 3, 6, and 9 cumulative purchases.';
COMMENT ON CONSTRAINT chk_rewards_tier ON public.rewards IS
  'Restricts milestone tier codes to GIFT, SUPER GIFT, and PREMIUM GIFT.';
COMMENT ON CONSTRAINT chk_rewards_stock ON public.rewards IS
  'Hard guarantee: physical gift inventory cannot become negative.';

COMMENT ON CONSTRAINT uq_customer_rewards_lifetime ON public.customer_rewards IS
  'Hard guarantee: each reward milestone (3, 6, 9) can be unlocked only once per customer lifetime.';
COMMENT ON CONSTRAINT chk_customer_rewards_status ON public.customer_rewards IS
  'Tracks milestone claim state: unlocked, redeemed, or revoked on purchase refund.';

COMMENT ON CONSTRAINT redemptions_customer_reward_id_key ON public.redemptions IS
  'Hard guarantee: prevents duplicate or concurrent redemption of the same unlocked milestone.';

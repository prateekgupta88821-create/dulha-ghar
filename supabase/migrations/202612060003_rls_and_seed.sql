-- =============================================================================
-- Migration 0003: Complete Row Level Security (RLS) & Seed Rewards
-- =============================================================================

-- Enable RLS on all 9 tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stamps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 1. profiles policies (consolidated per-action for clean performance)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
DROP POLICY IF EXISTS profiles_select_staff ON public.profiles;
DROP POLICY IF EXISTS profiles_select_owner ON public.profiles;
DROP POLICY IF EXISTS profiles_select_policy ON public.profiles;
CREATE POLICY profiles_select_policy ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR (SELECT public.is_active_owner())
    OR ((SELECT public.current_user_role()) = 'staff' AND role = 'customer')
  );

DROP POLICY IF EXISTS profiles_insert_owner ON public.profiles;
CREATE POLICY profiles_insert_owner ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_active_owner()));

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
DROP POLICY IF EXISTS profiles_update_owner ON public.profiles;
DROP POLICY IF EXISTS profiles_update_policy ON public.profiles;
CREATE POLICY profiles_update_policy ON public.profiles
  FOR UPDATE TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR (SELECT public.is_active_owner())
  )
  WITH CHECK (
    id = (SELECT auth.uid())
    OR (SELECT public.is_active_owner())
  );

-- -----------------------------------------------------------------------------
-- 2. products policies (owner-only write)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS products_select_customer ON public.products;
CREATE POLICY products_select_customer ON public.products
  FOR SELECT TO authenticated
  USING (is_active = true OR (SELECT public.is_active_staff_or_owner()));

DROP POLICY IF EXISTS products_insert_owner ON public.products;
CREATE POLICY products_insert_owner ON public.products
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_active_owner()));

DROP POLICY IF EXISTS products_update_owner ON public.products;
CREATE POLICY products_update_owner ON public.products
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_active_owner()))
  WITH CHECK ((SELECT public.is_active_owner()));

DROP POLICY IF EXISTS products_delete_owner ON public.products;
CREATE POLICY products_delete_owner ON public.products
  FOR DELETE TO authenticated
  USING ((SELECT public.is_active_owner()));

-- -----------------------------------------------------------------------------
-- 3. purchases policies
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS purchases_select_own_or_staff ON public.purchases;
CREATE POLICY purchases_select_own_or_staff ON public.purchases
  FOR SELECT TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    OR (SELECT public.is_active_staff_or_owner())
  );

DROP POLICY IF EXISTS purchases_insert_staff_owner ON public.purchases;
CREATE POLICY purchases_insert_staff_owner ON public.purchases
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_active_staff_or_owner()));

DROP POLICY IF EXISTS purchases_update_staff_owner ON public.purchases;
CREATE POLICY purchases_update_staff_owner ON public.purchases
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_active_staff_or_owner()))
  WITH CHECK ((SELECT public.is_active_staff_or_owner()));

-- -----------------------------------------------------------------------------
-- 4. purchase_items policies
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS purchase_items_select_own_or_staff ON public.purchase_items;
CREATE POLICY purchase_items_select_own_or_staff ON public.purchase_items
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_active_staff_or_owner())
    OR EXISTS (
      SELECT 1
      FROM public.purchases p
      WHERE p.id = purchase_items.purchase_id
        AND p.customer_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS purchase_items_insert_staff_owner ON public.purchase_items;
CREATE POLICY purchase_items_insert_staff_owner ON public.purchase_items
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_active_staff_or_owner()));

-- -----------------------------------------------------------------------------
-- 5. stamps policies (read-only via RLS; writes only via SECURITY DEFINER RPC)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS stamps_select_own_or_staff ON public.stamps;
CREATE POLICY stamps_select_own_or_staff ON public.stamps
  FOR SELECT TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    OR (SELECT public.is_active_staff_or_owner())
  );

-- -----------------------------------------------------------------------------
-- 6. rewards policies (owner-only management)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS rewards_select_active_or_staff ON public.rewards;
CREATE POLICY rewards_select_active_or_staff ON public.rewards
  FOR SELECT TO authenticated
  USING (is_active = true OR (SELECT public.is_active_staff_or_owner()));

DROP POLICY IF EXISTS rewards_insert_owner ON public.rewards;
CREATE POLICY rewards_insert_owner ON public.rewards
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_active_owner()));

DROP POLICY IF EXISTS rewards_update_owner ON public.rewards;
CREATE POLICY rewards_update_owner ON public.rewards
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_active_owner()))
  WITH CHECK ((SELECT public.is_active_owner()));

DROP POLICY IF EXISTS rewards_delete_owner ON public.rewards;
CREATE POLICY rewards_delete_owner ON public.rewards
  FOR DELETE TO authenticated
  USING ((SELECT public.is_active_owner()));

-- -----------------------------------------------------------------------------
-- 7. customer_rewards policies (read-only via RLS; writes only via triggers/RPC)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS customer_rewards_select_own_or_staff ON public.customer_rewards;
CREATE POLICY customer_rewards_select_own_or_staff ON public.customer_rewards
  FOR SELECT TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    OR (SELECT public.is_active_staff_or_owner())
  );

-- -----------------------------------------------------------------------------
-- 8. redemptions policies (read-only via RLS; writes only via RPC)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS redemptions_select_own_or_staff ON public.redemptions;
CREATE POLICY redemptions_select_own_or_staff ON public.redemptions
  FOR SELECT TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    OR (SELECT public.is_active_staff_or_owner())
  );

-- -----------------------------------------------------------------------------
-- 9. audit_logs policies (staff own logs, owner all logs; no direct writes)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS audit_logs_select_staff ON public.audit_logs;
CREATE POLICY audit_logs_select_staff ON public.audit_logs
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_active_owner())
    OR ((SELECT public.current_user_role()) = 'staff' AND actor_id = (SELECT auth.uid()))
  );

-- -----------------------------------------------------------------------------
-- Seed initial 3, 6, and 9 stamp Dulha Ghar Gift Club rewards (idempotent)
-- -----------------------------------------------------------------------------
INSERT INTO public.rewards (
  milestone_stamps,
  tier_code,
  title,
  description,
  voucher_prefix,
  stock_quantity,
  is_active
) VALUES
  (
    3,
    'GIFT',
    '3 Purchases — GIFT',
    'Complimentary garment care, precision alterations, or an essential showroom accessory.',
    'DG-GIFT-03',
    100,
    true
  ),
  (
    6,
    'SUPER GIFT',
    '6 Purchases — SUPER GIFT',
    'Curated Dulha Ghar festive accessory hamper or signature showroom gift.',
    'DG-SUPER-06',
    75,
    true
  ),
  (
    9,
    'PREMIUM GIFT',
    '9 Purchases — PREMIUM GIFT',
    'Flagship Dulha Ghar celebration gift across wedding, festive, and family attire.',
    'DG-PREM-09',
    50,
    true
  )
ON CONFLICT (milestone_stamps) DO NOTHING;

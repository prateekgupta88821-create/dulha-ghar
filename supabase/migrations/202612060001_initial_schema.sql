-- =============================================================================
-- Migration 0001: Dulha Ghar Gift Club - Core Normalized Schema & Indexes
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Sequence for human-readable Gift Club Passport IDs (e.g. DG-2026-0001)
CREATE SEQUENCE IF NOT EXISTS public.member_code_seq START 1;

-- -----------------------------------------------------------------------------
-- 1. profiles
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  member_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  mobile_number TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'customer',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT chk_profiles_role CHECK (role IN ('customer', 'staff', 'owner')),
  CONSTRAINT chk_profiles_full_name CHECK (char_length(trim(full_name)) >= 2),
  CONSTRAINT chk_profiles_email_lower CHECK (email = lower(email))
);

-- -----------------------------------------------------------------------------
-- 2. products
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price NUMERIC(12, 2) NOT NULL,
  stock_quantity INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT chk_products_price CHECK (price >= 0),
  CONSTRAINT chk_products_stock CHECK (stock_quantity >= 0)
);

-- -----------------------------------------------------------------------------
-- 3. purchases
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_number TEXT NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  total_amount NUMERIC(12, 2) NOT NULL,
  payment_method TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  purchased_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  verified_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT chk_purchases_total CHECK (total_amount >= 0),
  CONSTRAINT chk_purchases_payment_method CHECK (payment_method IN ('cash', 'card', 'upi', 'other')),
  CONSTRAINT chk_purchases_status CHECK (status IN ('pending', 'verified', 'cancelled', 'refunded')),
  CONSTRAINT chk_purchases_verified_meta CHECK (
    (status = 'verified' AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
    OR status <> 'verified'
  )
);

-- -----------------------------------------------------------------------------
-- 4. purchase_items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.purchase_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id UUID NOT NULL REFERENCES public.purchases(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL,
  unit_price NUMERIC(12, 2) NOT NULL,
  line_total NUMERIC(12, 2) GENERATED ALWAYS AS (quantity * unit_price) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT chk_purchase_items_qty CHECK (quantity > 0),
  CONSTRAINT chk_purchase_items_price CHECK (unit_price >= 0)
);

-- -----------------------------------------------------------------------------
-- 5. stamps (cumulative lifetime stamps, max 1 per qualifying verified bill)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stamps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  purchase_id UUID NOT NULL UNIQUE REFERENCES public.purchases(id) ON DELETE RESTRICT,
  issued_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'active',
  voided_at TIMESTAMPTZ,
  void_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT chk_stamps_status CHECK (status IN ('active', 'voided')),
  CONSTRAINT chk_stamps_void_meta CHECK (
    (status = 'voided' AND voided_at IS NOT NULL)
    OR (status = 'active' AND voided_at IS NULL)
  )
);

-- -----------------------------------------------------------------------------
-- 6. rewards (canonical 3, 6, 9 lifetime milestones with tracked inventory)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  milestone_stamps INTEGER NOT NULL UNIQUE,
  tier_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  voucher_prefix TEXT NOT NULL UNIQUE,
  stock_quantity INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT chk_rewards_milestone CHECK (milestone_stamps IN (3, 6, 9)),
  CONSTRAINT chk_rewards_tier CHECK (tier_code IN ('GIFT', 'SUPER GIFT', 'PREMIUM GIFT')),
  CONSTRAINT chk_rewards_stock CHECK (stock_quantity >= 0)
);

-- -----------------------------------------------------------------------------
-- 7. customer_rewards (once per lifetime per customer & reward tier)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customer_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reward_id UUID NOT NULL REFERENCES public.rewards(id) ON DELETE RESTRICT,
  voucher_code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'unlocked',
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT uq_customer_rewards_lifetime UNIQUE (customer_id, reward_id),
  CONSTRAINT chk_customer_rewards_status CHECK (status IN ('unlocked', 'redeemed', 'revoked'))
);

-- -----------------------------------------------------------------------------
-- 8. redemptions (immutable staff-authorized gift claim log)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_reward_id UUID NOT NULL UNIQUE REFERENCES public.customer_rewards(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reward_id UUID NOT NULL REFERENCES public.rewards(id) ON DELETE RESTRICT,
  authorized_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  notes TEXT,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 9. audit_logs (append-only operational & security audit trail)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- Indexes
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_profiles_role
  ON public.profiles (role) WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_profiles_mobile_name
  ON public.profiles (mobile_number, full_name);

CREATE INDEX IF NOT EXISTS idx_products_category_active
  ON public.products (category, is_active);

CREATE INDEX IF NOT EXISTS idx_purchases_customer_date
  ON public.purchases (customer_id, purchased_at DESC);

CREATE INDEX IF NOT EXISTS idx_purchases_status_date
  ON public.purchases (status, purchased_at DESC);

CREATE INDEX IF NOT EXISTS idx_purchases_verified_by
  ON public.purchases (verified_by);

CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase
  ON public.purchase_items (purchase_id);

CREATE INDEX IF NOT EXISTS idx_purchase_items_product
  ON public.purchase_items (product_id);

CREATE INDEX IF NOT EXISTS idx_stamps_customer_active
  ON public.stamps (customer_id, created_at) WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_customer_rewards_customer_status
  ON public.customer_rewards (customer_id, status);

CREATE INDEX IF NOT EXISTS idx_redemptions_customer_date
  ON public.redemptions (customer_id, redeemed_at DESC);

CREATE INDEX IF NOT EXISTS idx_redemptions_staff_date
  ON public.redemptions (authorized_by, redeemed_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity
  ON public.audit_logs (entity_type, entity_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_date
  ON public.audit_logs (actor_id, created_at DESC);

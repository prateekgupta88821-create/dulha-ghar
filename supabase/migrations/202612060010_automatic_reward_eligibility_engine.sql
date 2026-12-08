-- =============================================================================
-- Migration 0010: Automatic Reward Eligibility Engine & Concurrency Hardening
-- =============================================================================
-- 1. Enforces database-level per-customer, per-milestone (3/6/9) uniqueness on
--    `public.customer_rewards` even across replaced/rotated gift definitions.
-- 2. Prevents deleting rows from `public.stamps` (cumulative, never deducted).
-- 3. Centralizes server-side eligibility recalculation in row-locked
--    `public.sync_customer_reward_eligibility(UUID)` triggered safely on both
--    stamp issuance AND stamp reversal.
-- 4. Serializes concurrent stamp issuance & reward redemptions per customer
--    via row locks (`FOR UPDATE` on `public.profiles`).
-- =============================================================================

-- 1. Add milestone_stamps column & unique lifetime constraint per customer+milestone
ALTER TABLE public.customer_rewards
  ADD COLUMN IF NOT EXISTS milestone_stamps INTEGER;

UPDATE public.customer_rewards cr
SET milestone_stamps = r.milestone_stamps
FROM public.rewards r
WHERE r.id = cr.reward_id
  AND cr.milestone_stamps IS NULL;

ALTER TABLE public.customer_rewards
  ALTER COLUMN milestone_stamps SET NOT NULL;

ALTER TABLE public.customer_rewards DROP CONSTRAINT IF EXISTS chk_customer_rewards_milestone;
ALTER TABLE public.customer_rewards DROP CONSTRAINT IF EXISTS uq_customer_rewards_customer_milestone;

ALTER TABLE public.customer_rewards
  ADD CONSTRAINT chk_customer_rewards_milestone CHECK (milestone_stamps IN (3, 6, 9)),
  ADD CONSTRAINT uq_customer_rewards_customer_milestone UNIQUE (customer_id, milestone_stamps);

-- Ensure customer_rewards always matches reward.milestone_stamps & cannot bypass eligibility
CREATE OR REPLACE FUNCTION public.validate_customer_reward_eligibility()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reward_milestone INTEGER;
  v_valid_stamps INTEGER;
BEGIN
  SELECT milestone_stamps INTO v_reward_milestone
  FROM public.rewards
  WHERE id = NEW.reward_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Referenced reward % does not exist.', NEW.reward_id;
  END IF;

  NEW.milestone_stamps := v_reward_milestone;

  IF NEW.status IN ('unlocked', 'redeemed')
     AND (TG_OP = 'INSERT' OR OLD.status = 'revoked') THEN
    SELECT COUNT(*)::INTEGER INTO v_valid_stamps
    FROM public.stamps s
    JOIN public.purchases p ON p.id = s.purchase_id
    WHERE s.customer_id = NEW.customer_id
      AND s.status = 'active'
      AND p.status = 'verified';

    IF v_valid_stamps < NEW.milestone_stamps THEN
      RAISE EXCEPTION 'Customer has % valid stamp(s) but % are required to unlock this milestone.',
        v_valid_stamps, NEW.milestone_stamps;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_customer_reward_eligibility ON public.customer_rewards;
CREATE TRIGGER trg_validate_customer_reward_eligibility
  BEFORE INSERT OR UPDATE ON public.customer_rewards
  FOR EACH ROW EXECUTE FUNCTION public.validate_customer_reward_eligibility();

-- 2. Stamps are cumulative and never deleted or deducted on redemption
CREATE OR REPLACE FUNCTION public.prevent_stamp_deletion()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'Stamps are cumulative and cannot be deleted or deducted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_stamp_deletion ON public.stamps;
CREATE TRIGGER trg_prevent_stamp_deletion
  BEFORE DELETE ON public.stamps
  FOR EACH ROW EXECUTE FUNCTION public.prevent_stamp_deletion();

-- 3. Centralized, row-locked server eligibility recalculation function
CREATE OR REPLACE FUNCTION public.sync_customer_reward_eligibility(p_customer_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_valid_stamps INTEGER := 0;
  v_reward RECORD;
  v_existing public.customer_rewards%ROWTYPE;
  v_voucher TEXT;
  v_cr RECORD;
  v_unlocked_actions INTEGER := 0;
  v_revoked_actions INTEGER := 0;
BEGIN
  IF p_customer_id IS NULL THEN
    RAISE EXCEPTION 'Customer ID is required to recalculate reward eligibility.';
  END IF;

  -- Per-customer mutex lock serializes concurrent issuance, reversals, and redemptions
  PERFORM 1
  FROM public.profiles
  WHERE id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer profile % not found.', p_customer_id;
  END IF;

  -- Count strictly valid stamps linked to verified purchases
  SELECT COUNT(*)::INTEGER INTO v_valid_stamps
  FROM public.stamps s
  JOIN public.purchases p ON p.id = s.purchase_id
  WHERE s.customer_id = p_customer_id
    AND s.status = 'active'
    AND p.status = 'verified';

  -- A. Unlock newly eligible active milestones (3, 6, 9), never unlocking twice
  FOR v_reward IN
    SELECT id, milestone_stamps, tier_code, voucher_prefix
    FROM public.rewards
    WHERE is_active = true
      AND milestone_stamps <= v_valid_stamps
    ORDER BY milestone_stamps ASC
  LOOP
    SELECT * INTO v_existing
    FROM public.customer_rewards
    WHERE customer_id = p_customer_id
      AND milestone_stamps = v_reward.milestone_stamps
    FOR UPDATE;

    IF NOT FOUND THEN
      v_voucher := v_reward.voucher_prefix || '-' ||
        upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 6));

      INSERT INTO public.customer_rewards (
        customer_id,
        reward_id,
        milestone_stamps,
        voucher_code,
        status
      ) VALUES (
        p_customer_id,
        v_reward.id,
        v_reward.milestone_stamps,
        v_voucher,
        'unlocked'
      )
      RETURNING * INTO v_existing;

      v_unlocked_actions := v_unlocked_actions + 1;

      INSERT INTO public.audit_logs (
        actor_id,
        actor_role,
        action,
        entity_type,
        entity_id,
        metadata
      ) VALUES (
        auth.uid(),
        COALESCE(public.current_user_role(), 'system'),
        'REWARD_UNLOCKED',
        'customer_rewards',
        v_existing.id,
        jsonb_build_object(
          'customer_id', p_customer_id,
          'milestone_stamps', v_reward.milestone_stamps,
          'tier_code', v_reward.tier_code,
          'valid_stamps', v_valid_stamps,
          'voucher_code', v_existing.voucher_code
        )
      );
    ELSIF v_existing.status = 'revoked' THEN
      UPDATE public.customer_rewards
      SET reward_id = v_reward.id,
          status = 'unlocked',
          unlocked_at = now(),
          updated_at = now()
      WHERE id = v_existing.id;

      v_unlocked_actions := v_unlocked_actions + 1;

      INSERT INTO public.audit_logs (
        actor_id,
        actor_role,
        action,
        entity_type,
        entity_id,
        metadata
      ) VALUES (
        auth.uid(),
        COALESCE(public.current_user_role(), 'system'),
        'REWARD_REUNLOCKED',
        'customer_rewards',
        v_existing.id,
        jsonb_build_object(
          'customer_id', p_customer_id,
          'milestone_stamps', v_reward.milestone_stamps,
          'valid_stamps', v_valid_stamps
        )
      );
    END IF;
    -- If v_existing.status IN ('unlocked', 'redeemed'): leave completely untouched
  END LOOP;

  -- B. Handle reversals safely for milestones above v_valid_stamps
  FOR v_cr IN
    SELECT cr.id, cr.status, cr.milestone_stamps, r.tier_code
    FROM public.customer_rewards cr
    JOIN public.rewards r ON r.id = cr.reward_id
    WHERE cr.customer_id = p_customer_id
      AND cr.milestone_stamps > v_valid_stamps
    FOR UPDATE OF cr
  LOOP
    IF v_cr.status = 'unlocked' THEN
      UPDATE public.customer_rewards
      SET status = 'revoked',
          updated_at = now()
      WHERE id = v_cr.id;

      v_revoked_actions := v_revoked_actions + 1;

      INSERT INTO public.audit_logs (
        actor_id,
        actor_role,
        action,
        entity_type,
        entity_id,
        metadata
      ) VALUES (
        auth.uid(),
        COALESCE(public.current_user_role(), 'system'),
        'REWARD_REVOKED',
        'customer_rewards',
        v_cr.id,
        jsonb_build_object(
          'customer_id', p_customer_id,
          'milestone_stamps', v_cr.milestone_stamps,
          'remaining_valid_stamps', v_valid_stamps
        )
      );
    ELSIF v_cr.status = 'redeemed' THEN
      -- Preserve redeemed reward history, log anomaly for showroom review
      INSERT INTO public.audit_logs (
        actor_id,
        actor_role,
        action,
        entity_type,
        entity_id,
        metadata
      ) VALUES (
        auth.uid(),
        COALESCE(public.current_user_role(), 'system'),
        'REFUND_AFTER_REWARD_REDEMPTION',
        'customer_rewards',
        v_cr.id,
        jsonb_build_object(
          'customer_id', p_customer_id,
          'milestone_stamps', v_cr.milestone_stamps,
          'tier_code', v_cr.tier_code,
          'remaining_valid_stamps', v_valid_stamps
        )
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'customer_id', p_customer_id,
    'valid_stamps', v_valid_stamps,
    'unlocked_actions', v_unlocked_actions,
    'revoked_actions', v_revoked_actions
  );
END;
$$;

REVOKE ALL ON FUNCTION public.sync_customer_reward_eligibility(UUID) FROM PUBLIC, anon, authenticated;

-- 4. Trigger eligibility recalculation automatically on stamp insert or status change
CREATE OR REPLACE FUNCTION public.unlock_lifetime_milestones()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.sync_customer_reward_eligibility(NEW.customer_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_unlock_lifetime_milestones ON public.stamps;
CREATE TRIGGER trg_unlock_lifetime_milestones
  AFTER INSERT OR UPDATE OF status ON public.stamps
  FOR EACH ROW EXECUTE FUNCTION public.unlock_lifetime_milestones();

-- 5. Purchase reversal voids active stamp (which automatically fires trg_unlock_lifetime_milestones)
CREATE OR REPLACE FUNCTION public.handle_purchase_reversal()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_voided_stamp_id UUID;
BEGIN
  IF OLD.status = 'verified' AND NEW.status IN ('cancelled', 'refunded') THEN
    UPDATE public.stamps
    SET status = 'voided',
        voided_at = now(),
        void_reason = COALESCE(NULLIF(trim(NEW.notes), ''), 'Purchase ' || NEW.status)
    WHERE purchase_id = NEW.id
      AND status = 'active'
    RETURNING id INTO v_voided_stamp_id;

    IF v_voided_stamp_id IS NOT NULL THEN
      INSERT INTO public.audit_logs (
        actor_id,
        actor_role,
        action,
        entity_type,
        entity_id,
        metadata
      ) VALUES (
        auth.uid(),
        public.current_user_role(),
        'STAMP_VOIDED',
        'stamps',
        v_voided_stamp_id,
        jsonb_build_object(
          'purchase_id', NEW.id,
          'bill_number', NEW.bill_number,
          'purchase_status', NEW.status
        )
      );
    ELSE
      -- Ensure eligibility still syncs even if purchase had no active stamp
      PERFORM public.sync_customer_reward_eligibility(NEW.customer_id);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 6. Strengthen verify_purchase_and_issue_stamp & redeem_customer_reward with per-customer lock & valid-stamp check
CREATE OR REPLACE FUNCTION public.verify_purchase_and_issue_stamp(p_purchase_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_purchase public.purchases%ROWTYPE;
  v_stamp_id UUID := NULL;
  v_active_stamps INTEGER;
  v_unlocked_rewards JSONB;
BEGIN
  IF v_caller_role NOT IN ('staff', 'owner') THEN
    RAISE EXCEPTION 'Only active staff or owners may verify purchases.';
  END IF;

  SELECT * INTO v_purchase
  FROM public.purchases
  WHERE id = p_purchase_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase % not found.', p_purchase_id;
  END IF;

  IF v_purchase.status IN ('cancelled', 'refunded') THEN
    RAISE EXCEPTION 'Cancelled or refunded bills cannot be verified or earn stamps.';
  END IF;

  IF v_purchase.status <> 'pending' THEN
    RAISE EXCEPTION 'Purchase % cannot be verified from status "%".', p_purchase_id, v_purchase.status;
  END IF;

  -- Lock customer profile to serialize concurrent milestone updates
  PERFORM 1 FROM public.profiles WHERE id = v_purchase.customer_id FOR UPDATE;

  UPDATE public.purchases
  SET status = 'verified',
      verified_by = v_caller_id,
      verified_at = now(),
      updated_at = now()
  WHERE id = v_purchase.id
  RETURNING * INTO v_purchase;

  INSERT INTO public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    metadata
  ) VALUES (
    v_caller_id,
    v_caller_role,
    'PURCHASE_VERIFIED',
    'purchases',
    v_purchase.id,
    jsonb_build_object('bill_number', v_purchase.bill_number, 'total_amount', v_purchase.total_amount)
  );

  IF v_purchase.total_amount >= 1000.00 THEN
    INSERT INTO public.stamps (
      customer_id,
      purchase_id,
      issued_by,
      status
    ) VALUES (
      v_purchase.customer_id,
      v_purchase.id,
      v_caller_id,
      'active'
    )
    RETURNING id INTO v_stamp_id;

    INSERT INTO public.audit_logs (
      actor_id,
      actor_role,
      action,
      entity_type,
      entity_id,
      metadata
    ) VALUES (
      v_caller_id,
      v_caller_role,
      'STAMP_ISSUED',
      'stamps',
      v_stamp_id,
      jsonb_build_object('purchase_id', v_purchase.id, 'customer_id', v_purchase.customer_id)
    );
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_active_stamps
  FROM public.stamps s
  JOIN public.purchases p ON p.id = s.purchase_id
  WHERE s.customer_id = v_purchase.customer_id
    AND s.status = 'active'
    AND p.status = 'verified';

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'customer_reward_id', cr.id,
        'milestone_stamps', r.milestone_stamps,
        'tier_code', r.tier_code,
        'title', r.title,
        'voucher_code', cr.voucher_code,
        'status', cr.status
      )
      ORDER BY r.milestone_stamps ASC
    ),
    '[]'::jsonb
  ) INTO v_unlocked_rewards
  FROM public.customer_rewards cr
  JOIN public.rewards r ON r.id = cr.reward_id
  WHERE cr.customer_id = v_purchase.customer_id
    AND cr.status = 'unlocked';

  RETURN jsonb_build_object(
    'purchase_id', v_purchase.id,
    'bill_number', v_purchase.bill_number,
    'final_amount', v_purchase.total_amount,
    'status', v_purchase.status,
    'verified_by', v_purchase.verified_by,
    'verified_at', v_purchase.verified_at,
    'stamp_issued', (v_stamp_id IS NOT NULL),
    'stamp_id', v_stamp_id,
    'active_stamps', v_active_stamps,
    'unlocked_rewards', v_unlocked_rewards
  );
END;
$$;

-- Ensure validate_redemption_insert counts strictly valid stamps linked to verified purchases
CREATE OR REPLACE FUNCTION public.validate_redemption_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_authorizer RECORD;
  v_cr public.customer_rewards%ROWTYPE;
  v_reward public.rewards%ROWTYPE;
  v_valid_stamps INTEGER;
BEGIN
  SELECT role, is_active INTO v_authorizer
  FROM public.profiles
  WHERE id = NEW.authorized_by;

  IF NOT FOUND OR v_authorizer.is_active IS NOT TRUE OR v_authorizer.role NOT IN ('staff', 'owner') THEN
    RAISE EXCEPTION 'Redemption must be authorized by an active staff member or owner.';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = NEW.customer_id FOR UPDATE;

  SELECT * INTO v_cr
  FROM public.customer_rewards
  WHERE id = NEW.customer_reward_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer reward % not found.', NEW.customer_reward_id;
  END IF;

  IF v_cr.customer_id <> NEW.customer_id OR v_cr.reward_id <> NEW.reward_id THEN
    RAISE EXCEPTION 'Redemption customer_id or reward_id does not match customer_rewards.';
  END IF;

  IF v_cr.status <> 'unlocked' THEN
    RAISE EXCEPTION 'Reward milestone is not eligible for redemption (current status: "%").', v_cr.status;
  END IF;

  SELECT * INTO v_reward
  FROM public.rewards
  WHERE id = NEW.reward_id
  FOR UPDATE;

  IF NOT FOUND OR v_reward.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Reward tier is inactive or missing.';
  END IF;

  IF v_reward.stock_quantity <= 0 THEN
    RAISE EXCEPTION 'Gift inventory out of stock for %.', v_reward.tier_code;
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_valid_stamps
  FROM public.stamps s
  JOIN public.purchases p ON p.id = s.purchase_id
  WHERE s.customer_id = NEW.customer_id
    AND s.status = 'active'
    AND p.status = 'verified';

  IF v_valid_stamps < v_reward.milestone_stamps THEN
    RAISE EXCEPTION 'Customer has % valid stamps but % are required to claim this milestone.', v_valid_stamps, v_reward.milestone_stamps;
  END IF;

  RETURN NEW;
END;
$$;

-- Lock customer profile in redeem_customer_reward before trigger runs
CREATE OR REPLACE FUNCTION public.redeem_customer_reward(
  p_customer_reward_id UUID,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.redemptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_cr public.customer_rewards%ROWTYPE;
  v_redemption public.redemptions%ROWTYPE;
BEGIN
  IF v_caller_role NOT IN ('staff', 'owner') THEN
    RAISE EXCEPTION 'Only active staff or owners may authorize gift redemptions.';
  END IF;

  SELECT * INTO v_cr
  FROM public.customer_rewards
  WHERE id = p_customer_reward_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer reward % not found.', p_customer_reward_id;
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = v_cr.customer_id FOR UPDATE;

  INSERT INTO public.redemptions (
    customer_reward_id,
    customer_id,
    reward_id,
    authorized_by,
    notes
  ) VALUES (
    v_cr.id,
    v_cr.customer_id,
    v_cr.reward_id,
    v_caller_id,
    p_notes
  )
  RETURNING * INTO v_redemption;

  UPDATE public.customer_rewards
  SET status = 'redeemed',
      updated_at = now()
  WHERE id = v_cr.id;

  UPDATE public.rewards
  SET stock_quantity = stock_quantity - 1,
      updated_at = now()
  WHERE id = v_cr.reward_id
    AND stock_quantity > 0;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gift inventory could not be decremented.';
  END IF;

  INSERT INTO public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    metadata
  ) VALUES (
    v_caller_id,
    v_caller_role,
    'REWARD_REDEEMED',
    'redemptions',
    v_redemption.id,
    jsonb_build_object(
      'customer_reward_id', v_cr.id,
      'customer_id', v_cr.customer_id,
      'reward_id', v_cr.reward_id
    )
  );

  RETURN v_redemption;
END;
$$;

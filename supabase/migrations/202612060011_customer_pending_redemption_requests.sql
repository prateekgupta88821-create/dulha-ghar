-- =============================================================================
-- Migration 0011: Customer Reward Selection & Pending Redemption Requests
-- =============================================================================
-- 1. Supports customer-initiated pending redemption requests without marking
--    gifts as 'redeemed' until showroom staff authorizes handover.
-- 2. Prevents duplicate claims per milestone and blocks unavailable/out-of-stock
--    or unreached milestone gifts strictly on the server.
-- =============================================================================

-- 1. Extend customer_rewards statuses to include 'pending_redemption'
ALTER TABLE public.customer_rewards DROP CONSTRAINT IF EXISTS chk_customer_rewards_status;
ALTER TABLE public.customer_rewards
  ADD CONSTRAINT chk_customer_rewards_status
  CHECK (status IN ('unlocked', 'pending_redemption', 'redeemed', 'revoked'));

-- 2. Extend redemptions to support 'pending' -> 'redeemed' | 'cancelled' lifecycle
ALTER TABLE public.redemptions
  ALTER COLUMN authorized_by DROP NOT NULL,
  ALTER COLUMN redeemed_at DROP NOT NULL,
  ALTER COLUMN redeemed_at DROP DEFAULT;

ALTER TABLE public.redemptions
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'redeemed',
  ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE public.redemptions DROP CONSTRAINT IF EXISTS chk_redemptions_status;
ALTER TABLE public.redemptions DROP CONSTRAINT IF EXISTS chk_redemptions_auth_meta;

ALTER TABLE public.redemptions
  ADD CONSTRAINT chk_redemptions_status CHECK (status IN ('pending', 'redeemed', 'cancelled')),
  ADD CONSTRAINT chk_redemptions_auth_meta CHECK (
    (status = 'redeemed' AND authorized_by IS NOT NULL AND redeemed_at IS NOT NULL)
    OR (status = 'pending' AND authorized_by IS NULL AND redeemed_at IS NULL)
    OR status = 'cancelled'
  );

-- Note: redemptions_customer_reward_id_key UNIQUE (customer_reward_id) remains enforced.
CREATE INDEX IF NOT EXISTS idx_redemptions_status_date
  ON public.redemptions (status, requested_at DESC);

-- 3. Allow customer_reward trigger to recognize 'pending_redemption' as unlocked-phase status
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

  IF NEW.status IN ('unlocked', 'pending_redemption', 'redeemed')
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

-- 4. Update eligibility sync so 'pending_redemption' is never double-unlocked and is cancelled safely on reversal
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

  PERFORM 1 FROM public.profiles WHERE id = p_customer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer profile % not found.', p_customer_id;
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_valid_stamps
  FROM public.stamps s
  JOIN public.purchases p ON p.id = s.purchase_id
  WHERE s.customer_id = p_customer_id
    AND s.status = 'active'
    AND p.status = 'verified';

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
        actor_id, actor_role, action, entity_type, entity_id, metadata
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
        actor_id, actor_role, action, entity_type, entity_id, metadata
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
    -- 'unlocked', 'pending_redemption', and 'redeemed' are preserved untouched
  END LOOP;

  FOR v_cr IN
    SELECT cr.id, cr.status, cr.milestone_stamps, r.tier_code
    FROM public.customer_rewards cr
    JOIN public.rewards r ON r.id = cr.reward_id
    WHERE cr.customer_id = p_customer_id
      AND cr.milestone_stamps > v_valid_stamps
    FOR UPDATE OF cr
  LOOP
    IF v_cr.status IN ('unlocked', 'pending_redemption') THEN
      UPDATE public.customer_rewards
      SET status = 'revoked',
          updated_at = now()
      WHERE id = v_cr.id;

      UPDATE public.redemptions
      SET status = 'cancelled',
          notes = COALESCE(NULLIF(trim(notes), '') || ' — ', '') || 'Cancelled due to stamp reversal'
      WHERE customer_reward_id = v_cr.id
        AND status = 'pending';

      v_revoked_actions := v_revoked_actions + 1;

      INSERT INTO public.audit_logs (
        actor_id, actor_role, action, entity_type, entity_id, metadata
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
      INSERT INTO public.audit_logs (
        actor_id, actor_role, action, entity_type, entity_id, metadata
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

-- 5. Update validate_redemption_insert to handle BOTH pending insert & staff redemption authorization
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

  IF NEW.status = 'pending' THEN
    IF v_cr.status <> 'unlocked' THEN
      RAISE EXCEPTION 'Reward milestone is not eligible for claim request (current status: "%").', v_cr.status;
    END IF;
  ELSIF NEW.status = 'redeemed' THEN
    SELECT role, is_active INTO v_authorizer
    FROM public.profiles
    WHERE id = NEW.authorized_by;

    IF NOT FOUND OR v_authorizer.is_active IS NOT TRUE OR v_authorizer.role NOT IN ('staff', 'owner') THEN
      RAISE EXCEPTION 'Redemption must be authorized by an active staff member or owner.';
    END IF;

    IF v_cr.status NOT IN ('unlocked', 'pending_redemption') THEN
      RAISE EXCEPTION 'Reward milestone is not eligible for redemption (current status: "%").', v_cr.status;
    END IF;
  END IF;

  SELECT * INTO v_reward
  FROM public.rewards
  WHERE id = NEW.reward_id
  FOR UPDATE;

  IF NOT FOUND OR v_reward.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Gift is inactive or unavailable.';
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
    RAISE EXCEPTION 'Customer has % valid stamps but % are required to claim this milestone.',
      v_valid_stamps, v_reward.milestone_stamps;
  END IF;

  RETURN NEW;
END;
$$;

-- 6. Customer-facing RPC: Submit a Pending Redemption Request (NEVER marks gift as redeemed)
CREATE OR REPLACE FUNCTION public.request_reward_redemption(
  p_customer_reward_id UUID,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_cr public.customer_rewards%ROWTYPE;
  v_reward public.rewards%ROWTYPE;
  v_valid_stamps INTEGER := 0;
  v_pending_count INTEGER := 0;
  v_redemption public.redemptions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in to select a reward.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND OR v_profile.is_active IS NOT TRUE OR v_profile.role <> 'customer' THEN
    RAISE EXCEPTION 'Only active Gift Club customer accounts may submit reward claim requests.'
      USING ERRCODE = '42501';
  END IF;

  IF p_customer_reward_id IS NULL THEN
    RAISE EXCEPTION 'Reward milestone selection is required.';
  END IF;

  SELECT * INTO v_cr
  FROM public.customer_rewards
  WHERE id = p_customer_reward_id
  FOR UPDATE;

  IF NOT FOUND OR v_cr.customer_id <> v_uid THEN
    RAISE EXCEPTION 'Selected reward milestone does not belong to your Gift Club account.';
  END IF;

  -- Requirement 7: Prevent duplicate claims for the same milestone
  IF v_cr.status = 'pending_redemption' THEN
    RAISE EXCEPTION 'A pending redemption request already exists for this milestone.'
      USING ERRCODE = '23505';
  ELSIF v_cr.status = 'redeemed' THEN
    RAISE EXCEPTION 'This milestone reward has already been redeemed.'
      USING ERRCODE = '23505';
  ELSIF v_cr.status = 'revoked' THEN
    RAISE EXCEPTION 'This milestone reward is currently unavailable because qualifying valid stamps dropped below the threshold.';
  ELSIF v_cr.status <> 'unlocked' THEN
    RAISE EXCEPTION 'This reward milestone is not eligible for selection.';
  END IF;

  -- Lock & verify reward availability & stock on server
  SELECT * INTO v_reward
  FROM public.rewards
  WHERE id = v_cr.reward_id
  FOR UPDATE;

  IF NOT FOUND OR v_reward.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Selected gift is currently inactive and unavailable for claiming.';
  END IF;

  IF v_reward.stock_quantity <= 0 THEN
    RAISE EXCEPTION 'Selected gift "%" is currently out of stock.', v_reward.title;
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_pending_count
  FROM public.redemptions
  WHERE reward_id = v_reward.id
    AND status = 'pending';

  IF (v_reward.stock_quantity - v_pending_count) <= 0 THEN
    RAISE EXCEPTION 'All available units of "%" are currently reserved by pending showroom requests.', v_reward.title;
  END IF;

  -- Authoritative server stamp check
  SELECT COUNT(*)::INTEGER INTO v_valid_stamps
  FROM public.stamps s
  JOIN public.purchases p ON p.id = s.purchase_id
  WHERE s.customer_id = v_uid
    AND s.status = 'active'
    AND p.status = 'verified';

  IF v_valid_stamps < v_reward.milestone_stamps THEN
    RAISE EXCEPTION 'You need % valid stamps to claim this gift (current valid stamps: %).',
      v_reward.milestone_stamps, v_valid_stamps;
  END IF;

  -- Check/cancel protection if any old cancelled row ever existed? Keep unique (customer_reward_id):
  -- If status was previously 'cancelled' (after a reversal + re-unlock), promote that row cleanly back to 'pending'
  SELECT * INTO v_redemption
  FROM public.redemptions
  WHERE customer_reward_id = v_cr.id
  FOR UPDATE;

  IF FOUND THEN
    IF v_redemption.status IN ('pending', 'redeemed') THEN
      RAISE EXCEPTION 'A claim request already exists for this milestone.'
        USING ERRCODE = '23505';
    END IF;

    UPDATE public.redemptions
    SET reward_id = v_reward.id,
        status = 'pending',
        authorized_by = NULL,
        redeemed_at = NULL,
        requested_at = now(),
        notes = NULLIF(trim(COALESCE(p_notes, '')), ''),
        reward_title_snapshot = v_reward.title,
        reward_description_snapshot = v_reward.description,
        reward_image_url_snapshot = v_reward.image_url,
        milestone_stamps_snapshot = v_reward.milestone_stamps,
        tier_code_snapshot = v_reward.tier_code
    WHERE id = v_redemption.id
    RETURNING * INTO v_redemption;
  ELSE
    INSERT INTO public.redemptions (
      customer_reward_id,
      customer_id,
      reward_id,
      authorized_by,
      status,
      requested_at,
      redeemed_at,
      notes
    ) VALUES (
      v_cr.id,
      v_uid,
      v_reward.id,
      NULL,
      'pending',
      now(),
      NULL,
      NULLIF(trim(COALESCE(p_notes, '')), '')
    )
    RETURNING * INTO v_redemption;
  END IF;

  -- Requirement 10: Do NOT mark as 'redeemed' during selection — set 'pending_redemption'
  UPDATE public.customer_rewards
  SET status = 'pending_redemption',
      updated_at = now()
  WHERE id = v_cr.id;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    v_uid,
    'customer',
    'REWARD_CLAIM_REQUESTED',
    'redemptions',
    v_redemption.id,
    jsonb_build_object(
      'customer_reward_id', v_cr.id,
      'reward_id', v_reward.id,
      'milestone_stamps', v_reward.milestone_stamps,
      'voucher_code', v_cr.voucher_code
    )
  );

  RETURN jsonb_build_object(
    'redemption_id', v_redemption.id,
    'customer_reward_id', v_cr.id,
    'reward_id', v_reward.id,
    'reward_title', v_reward.title,
    'milestone_stamps', v_reward.milestone_stamps,
    'voucher_code', v_cr.voucher_code,
    'redemption_status', v_redemption.status,
    'customer_reward_status', 'pending_redemption',
    'requested_at', v_redemption.requested_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.request_reward_redemption(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_reward_redemption(UUID, TEXT) TO authenticated;

-- 7. Update staff-authorized redeem_customer_reward to approve pending requests OR direct counter handovers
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
  v_reward public.rewards%ROWTYPE;
  v_valid_stamps INTEGER;
  v_redemption public.redemptions%ROWTYPE;
BEGIN
  IF v_caller_role NOT IN ('staff', 'owner') THEN
    RAISE EXCEPTION 'Only active staff or owners may authorize gift redemptions.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cr
  FROM public.customer_rewards
  WHERE id = p_customer_reward_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer reward % not found.', p_customer_reward_id;
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = v_cr.customer_id FOR UPDATE;

  IF v_cr.status NOT IN ('unlocked', 'pending_redemption') THEN
    RAISE EXCEPTION 'Reward milestone is not eligible for redemption (current status: "%").', v_cr.status;
  END IF;

  SELECT * INTO v_reward
  FROM public.rewards
  WHERE id = v_cr.reward_id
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
  WHERE s.customer_id = v_cr.customer_id
    AND s.status = 'active'
    AND p.status = 'verified';

  IF v_valid_stamps < v_reward.milestone_stamps THEN
    RAISE EXCEPTION 'Customer has % valid stamps but % are required.', v_valid_stamps, v_reward.milestone_stamps;
  END IF;

  SELECT * INTO v_redemption
  FROM public.redemptions
  WHERE customer_reward_id = v_cr.id
  FOR UPDATE;

  IF FOUND THEN
    IF v_redemption.status = 'redeemed' THEN
      RAISE EXCEPTION 'This reward has already been redeemed.';
    END IF;

    UPDATE public.redemptions
    SET status = 'redeemed',
        authorized_by = v_caller_id,
        redeemed_at = now(),
        notes = COALESCE(NULLIF(trim(COALESCE(p_notes, '')), ''), notes),
        reward_title_snapshot = COALESCE(reward_title_snapshot, v_reward.title),
        reward_description_snapshot = COALESCE(reward_description_snapshot, v_reward.description),
        reward_image_url_snapshot = COALESCE(reward_image_url_snapshot, v_reward.image_url),
        milestone_stamps_snapshot = COALESCE(milestone_stamps_snapshot, v_reward.milestone_stamps),
        tier_code_snapshot = COALESCE(tier_code_snapshot, v_reward.tier_code)
    WHERE id = v_redemption.id
    RETURNING * INTO v_redemption;
  ELSE
    INSERT INTO public.redemptions (
      customer_reward_id,
      customer_id,
      reward_id,
      authorized_by,
      status,
      requested_at,
      redeemed_at,
      notes
    ) VALUES (
      v_cr.id,
      v_cr.customer_id,
      v_cr.reward_id,
      v_caller_id,
      'redeemed',
      now(),
      now(),
      NULLIF(trim(COALESCE(p_notes, '')), '')
    )
    RETURNING * INTO v_redemption;
  END IF;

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
    actor_id, actor_role, action, entity_type, entity_id, metadata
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

-- 8. Update get_my_loyalty_passport() to surface pending_redemption & full redemption status
CREATE OR REPLACE FUNCTION public.get_my_loyalty_passport()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_total_valid_stamps INTEGER := 0;
  v_card_stamps INTEGER := 0;
  v_next_milestone INTEGER := NULL;
  v_stamps_to_next INTEGER := 0;
  v_overall_percent INTEGER := 0;
  v_stamps_json JSONB;
  v_milestones_json JSONB;
  v_purchases_json JSONB;
  v_redemptions_json JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to load Gift Club Passport.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_uid
    AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active customer profile not found.'
      USING ERRCODE = '42501';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_total_valid_stamps
  FROM public.stamps s
  JOIN public.purchases p ON p.id = s.purchase_id
  WHERE s.customer_id = v_uid
    AND s.status = 'active'
    AND p.status = 'verified';

  v_card_stamps := LEAST(v_total_valid_stamps, 9);
  v_overall_percent := ROUND((v_card_stamps::NUMERIC / 9.0) * 100)::INTEGER;

  IF v_total_valid_stamps < 3 THEN
    v_next_milestone := 3;
    v_stamps_to_next := 3 - v_total_valid_stamps;
  ELSIF v_total_valid_stamps < 6 THEN
    v_next_milestone := 6;
    v_stamps_to_next := 6 - v_total_valid_stamps;
  ELSIF v_total_valid_stamps < 9 THEN
    v_next_milestone := 9;
    v_stamps_to_next := 9 - v_total_valid_stamps;
  ELSE
    v_next_milestone := NULL;
    v_stamps_to_next := 0;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', sub.id,
        'stamp_position', sub.stamp_position,
        'purchase_id', sub.purchase_id,
        'bill_number', sub.bill_number,
        'purchase_date', sub.purchase_date,
        'verified_at', sub.verified_at,
        'total_amount', sub.total_amount,
        'status', sub.status,
        'voided_at', sub.voided_at,
        'void_reason', sub.void_reason,
        'created_at', sub.created_at
      )
      ORDER BY sub.created_at ASC
    ),
    '[]'::jsonb
  ) INTO v_stamps_json
  FROM (
    SELECT
      s.id,
      CASE
        WHEN s.status = 'active' AND p.status = 'verified'
        THEN ROW_NUMBER() OVER (
          PARTITION BY (s.status = 'active' AND p.status = 'verified')
          ORDER BY s.created_at ASC
        )::INTEGER
        ELSE NULL
      END AS stamp_position,
      s.purchase_id,
      p.bill_number,
      p.purchased_at AS purchase_date,
      p.verified_at,
      p.total_amount,
      s.status,
      s.voided_at,
      s.void_reason,
      s.created_at
    FROM public.stamps s
    JOIN public.purchases p ON p.id = s.purchase_id
    WHERE s.customer_id = v_uid
  ) AS sub;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'reward_id', r.id,
        'milestone_stamps', r.milestone_stamps,
        'tier_code', r.tier_code,
        'title', COALESCE(rd.reward_title_snapshot, r.title),
        'description', COALESCE(rd.reward_description_snapshot, r.description),
        'image_url', COALESCE(rd.reward_image_url_snapshot, r.image_url),
        'is_reward_active', r.is_active,
        'stock_quantity', r.stock_quantity,
        'pending_requests_count', COALESCE(pend_agg.pending_count, 0),
        'customer_reward_id', cr_row.id,
        'redemption_id', rd.id,
        'redemption_status', rd.status,
        'requested_at', rd.requested_at,
        'voucher_code', CASE
          WHEN cr_row.status IN ('unlocked', 'pending_redemption', 'redeemed') THEN cr_row.voucher_code
          ELSE NULL
        END,
        'reward_status', COALESCE(cr_row.status, 'locked'),
        'unlocked_at', cr_row.unlocked_at,
        'redeemed_at', rd.redeemed_at,
        'redemption_notes', rd.notes,
        'is_unlocked', COALESCE(cr_row.status IN ('unlocked', 'pending_redemption', 'redeemed'), false),
        'is_pending', COALESCE(cr_row.status = 'pending_redemption', false),
        'is_redeemed', COALESCE(cr_row.status = 'redeemed', false),
        'is_available_to_claim', (
          COALESCE(cr_row.status = 'unlocked', false)
          AND r.is_active = true
          AND (r.stock_quantity - COALESCE(pend_agg.pending_count, 0)) > 0
        ),
        'stamps_remaining', GREATEST(r.milestone_stamps - v_total_valid_stamps, 0)
      )
      ORDER BY r.milestone_stamps ASC
    ),
    '[]'::jsonb
  ) INTO v_milestones_json
  FROM public.rewards r
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::INTEGER AS pending_count
    FROM public.redemptions rp
    WHERE rp.reward_id = r.id
      AND rp.status = 'pending'
  ) AS pend_agg ON true
  LEFT JOIN LATERAL (
    SELECT cr.*
    FROM public.customer_rewards cr
    JOIN public.rewards cr_r ON cr_r.id = cr.reward_id
    WHERE cr.customer_id = v_uid
      AND cr_r.milestone_stamps = r.milestone_stamps
    ORDER BY
      CASE cr.status
        WHEN 'redeemed' THEN 1
        WHEN 'pending_redemption' THEN 2
        WHEN 'unlocked' THEN 3
        ELSE 4
      END,
      cr.unlocked_at DESC
    LIMIT 1
  ) AS cr_row ON true
  LEFT JOIN public.redemptions rd
    ON rd.customer_reward_id = cr_row.id
   AND rd.customer_id = v_uid
  WHERE r.is_active = true;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'bill_number', p.bill_number,
        'purchased_at', p.purchased_at,
        'verified_at', p.verified_at,
        'subtotal_amount', p.subtotal_amount,
        'discount_amount', p.discount_amount,
        'total_amount', p.total_amount,
        'payment_method', p.payment_method,
        'status', p.status,
        'stamp_id', s.id,
        'stamp_status', s.status,
        'item_count', COALESCE(items_agg.item_count, 0),
        'items_summary', COALESCE(items_agg.items_summary, 'Showroom Purchase')
      )
      ORDER BY p.purchased_at DESC, p.created_at DESC
    ),
    '[]'::jsonb
  ) INTO v_purchases_json
  FROM public.purchases p
  LEFT JOIN public.stamps s
    ON s.purchase_id = p.id
   AND s.customer_id = v_uid
  LEFT JOIN LATERAL (
    SELECT
      SUM(pi.quantity)::INTEGER AS item_count,
      string_agg(
        COALESCE(pr.name, 'Showroom Garment') || ' × ' || pi.quantity::TEXT,
        ', '
        ORDER BY pi.created_at ASC
      ) AS items_summary
    FROM public.purchase_items pi
    LEFT JOIN public.products pr ON pr.id = pi.product_id
    WHERE pi.purchase_id = p.id
  ) AS items_agg ON true
  WHERE p.customer_id = v_uid;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', rd.id,
        'customer_reward_id', rd.customer_reward_id,
        'reward_title', COALESCE(rd.reward_title_snapshot, r.title),
        'tier_code', COALESCE(rd.tier_code_snapshot, r.tier_code),
        'milestone_stamps', COALESCE(rd.milestone_stamps_snapshot, r.milestone_stamps),
        'voucher_code', cr.voucher_code,
        'status', rd.status,
        'notes', rd.notes,
        'requested_at', rd.requested_at,
        'redeemed_at', rd.redeemed_at
      )
      ORDER BY COALESCE(rd.redeemed_at, rd.requested_at) DESC
    ),
    '[]'::jsonb
  ) INTO v_redemptions_json
  FROM public.redemptions rd
  JOIN public.rewards r ON r.id = rd.reward_id
  JOIN public.customer_rewards cr ON cr.id = rd.customer_reward_id
  WHERE rd.customer_id = v_uid;

  RETURN jsonb_build_object(
    'customer_id', v_profile.id,
    'member_code', v_profile.member_code,
    'full_name', v_profile.full_name,
    'total_valid_stamps', v_total_valid_stamps,
    'card_stamps', v_card_stamps,
    'max_stamps', 9,
    'overall_percent', v_overall_percent,
    'next_milestone', v_next_milestone,
    'stamps_to_next_milestone', v_stamps_to_next,
    'stamps', v_stamps_json,
    'milestones', v_milestones_json,
    'purchases', v_purchases_json,
    'redemptions', v_redemptions_json
  );
END;
$$;

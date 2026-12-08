-- =============================================================================
-- Migration 0013: QR-Based Customer Identification & Gift Redemption
-- =============================================================================
-- 1. Short-lived opaque CSPRNG customer identification tokens (zero PII/secrets)
-- 2. Cryptographically secure unique redemption references on redemptions
-- 3. Expiry (qr_expires_at), regeneration, and cancellation lifecycle
-- 4. Atomic staff-only QR lookup, validation preview, and handover confirmation
-- =============================================================================

-- 1. Short-lived customer identification QR tokens
CREATE TABLE IF NOT EXISTS public.customer_qr_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token       TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_qr_tokens_customer_active
  ON public.customer_qr_tokens (customer_id, expires_at DESC)
  WHERE revoked_at IS NULL;

ALTER TABLE public.customer_qr_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS customer_qr_tokens_select_own ON public.customer_qr_tokens;
CREATE POLICY customer_qr_tokens_select_own
  ON public.customer_qr_tokens
  FOR SELECT
  TO authenticated
  USING (
    customer_id = auth.uid()
    OR public.current_user_role() IN ('staff', 'owner')
  );

-- Note: No INSERT/UPDATE/DELETE policies for clients on customer_qr_tokens;
-- only SECURITY DEFINER RPCs create/revoke tokens.

-- 2. Extend redemptions table with QR reference, expiry, consumption & cancellation fields
ALTER TABLE public.redemptions
  ADD COLUMN IF NOT EXISTS redemption_ref TEXT,
  ADD COLUMN IF NOT EXISTS qr_expires_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS consumed_at    TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_at   TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_by   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancel_reason  TEXT;

UPDATE public.redemptions
SET redemption_ref = 'DGR-' || upper(encode(extensions.gen_random_bytes(16), 'hex'))
WHERE redemption_ref IS NULL;

ALTER TABLE public.redemptions
  ALTER COLUMN redemption_ref SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.redemptions'::regclass
      AND conname = 'uq_redemptions_redemption_ref'
  ) THEN
    ALTER TABLE public.redemptions
      ADD CONSTRAINT uq_redemptions_redemption_ref UNIQUE (redemption_ref);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_redemptions_ref_status
  ON public.redemptions (redemption_ref, status);

-- 3. Issue or return a short-lived opaque customer identification QR token (zero PII)
CREATE OR REPLACE FUNCTION public.get_or_issue_customer_id_qr(
  p_force_refresh BOOLEAN DEFAULT false,
  p_ttl_minutes   INTEGER DEFAULT 15
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid         UUID := auth.uid();
  v_profile     public.profiles%ROWTYPE;
  v_ttl         INTEGER := LEAST(GREATEST(COALESCE(p_ttl_minutes, 15), 1), 60);
  v_existing    public.customer_qr_tokens%ROWTYPE;
  v_new_token   TEXT;
  v_expires_at  TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in to access your showroom identification QR.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR v_profile.is_active IS NOT TRUE OR v_profile.role <> 'customer' THEN
    RAISE EXCEPTION 'Only active Gift Club customer accounts may generate a member QR.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT p_force_refresh THEN
    SELECT * INTO v_existing
    FROM public.customer_qr_tokens
    WHERE customer_id = v_uid
      AND revoked_at IS NULL
      AND expires_at > (now() + interval '2 minutes')
    ORDER BY created_at DESC
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'token', v_existing.token,
        'qr_payload', 'STYLESTAMP:ID:' || v_existing.token,
        'member_code', v_profile.member_code,
        'expires_at', v_existing.expires_at,
        'ttl_minutes', v_ttl
      );
    END IF;
  END IF;

  -- Revoke any previous non-revoked tokens for this customer
  UPDATE public.customer_qr_tokens
  SET revoked_at = now()
  WHERE customer_id = v_uid
    AND revoked_at IS NULL;

  v_new_token := 'DGC-' || upper(encode(extensions.gen_random_bytes(16), 'hex'));
  v_expires_at := now() + make_interval(mins => v_ttl);

  INSERT INTO public.customer_qr_tokens (customer_id, token, expires_at)
  VALUES (v_uid, v_new_token, v_expires_at);

  RETURN jsonb_build_object(
    'token', v_new_token,
    'qr_payload', 'STYLESTAMP:ID:' || v_new_token,
    'member_code', v_profile.member_code,
    'expires_at', v_expires_at,
    'ttl_minutes', v_ttl
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_issue_customer_id_qr(BOOLEAN, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_or_issue_customer_id_qr(BOOLEAN, INTEGER) TO authenticated;

-- 4. Staff/Owner-only server lookup of a customer identification QR
CREATE OR REPLACE FUNCTION public.lookup_customer_by_qr(p_qr_payload TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id   UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_raw         TEXT := trim(COALESCE(p_qr_payload, ''));
  v_token       TEXT;
  v_qr_row      public.customer_qr_tokens%ROWTYPE;
  v_profile     public.profiles%ROWTYPE;
  v_valid_stamps INTEGER := 0;
  v_pending_rewards JSONB;
BEGIN
  IF v_caller_id IS NULL OR v_caller_role NOT IN ('staff', 'owner') THEN
    RAISE EXCEPTION 'Only authenticated showroom staff or owners may scan customer identification QR codes.'
      USING ERRCODE = '42501';
  END IF;

  IF v_raw = '' THEN
    RAISE EXCEPTION 'Customer QR payload cannot be empty.';
  END IF;

  IF upper(v_raw) LIKE 'STYLESTAMP:REDEEM:%' OR upper(v_raw) LIKE 'DGR-%' THEN
    RAISE EXCEPTION 'This is a gift redemption QR code, not a customer identification QR. Scan it on the Gift Redemptions page.';
  END IF;

  IF upper(v_raw) LIKE 'STYLESTAMP:ID:%' THEN
    v_token := upper(trim(substr(v_raw, 15)));
  ELSE
    v_token := upper(v_raw);
  END IF;

  SELECT * INTO v_qr_row
  FROM public.customer_qr_tokens
  WHERE token = v_token
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid customer identification QR code. Please ask the customer to reopen their Gift Club pass.';
  END IF;

  IF v_qr_row.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'This customer QR code has been refreshed or revoked. Please scan the customer''s current QR code.';
  END IF;

  IF v_qr_row.expires_at <= now() THEN
    RAISE EXCEPTION 'This customer identification QR code has expired. Please ask the customer to tap Refresh Pass.';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_qr_row.customer_id;

  IF NOT FOUND OR v_profile.is_active IS NOT TRUE OR v_profile.role <> 'customer' THEN
    RAISE EXCEPTION 'Customer Gift Club profile is inactive or unavailable.';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_valid_stamps
  FROM public.stamps s
  JOIN public.purchases p ON p.id = s.purchase_id
  WHERE s.customer_id = v_profile.id
    AND s.status = 'active'
    AND p.status = 'verified';

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'customer_reward_id', cr.id,
        'milestone_stamps', cr.milestone_stamps,
        'voucher_code', cr.voucher_code,
        'status', cr.status,
        'reward_title', r.title,
        'redemption_ref', rd.redemption_ref,
        'redemption_status', rd.status,
        'qr_expires_at', rd.qr_expires_at
      )
      ORDER BY cr.milestone_stamps ASC
    ),
    '[]'::jsonb
  ) INTO v_pending_rewards
  FROM public.customer_rewards cr
  JOIN public.rewards r ON r.id = cr.reward_id
  LEFT JOIN public.redemptions rd ON rd.customer_reward_id = cr.id
  WHERE cr.customer_id = v_profile.id
    AND cr.status IN ('unlocked', 'pending_redemption');

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    v_caller_id,
    v_caller_role,
    'CUSTOMER_QR_IDENTIFIED',
    'profiles',
    v_profile.id,
    jsonb_build_object(
      'member_code', v_profile.member_code,
      'token_id', v_qr_row.id
    )
  );

  RETURN jsonb_build_object(
    'customer_id', v_profile.id,
    'member_code', v_profile.member_code,
    'full_name', v_profile.full_name,
    'mobile_number', v_profile.mobile_number,
    'email', v_profile.email,
    'total_valid_stamps', v_valid_stamps,
    'token_expires_at', v_qr_row.expires_at,
    'eligible_rewards', v_pending_rewards
  );
END;
$$;

REVOKE ALL ON FUNCTION public.lookup_customer_by_qr(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lookup_customer_by_qr(TEXT) TO authenticated;

-- 5. Update request_reward_redemption to issue CSPRNG redemption_ref & qr_expires_at
DROP FUNCTION IF EXISTS public.request_reward_redemption(UUID, TEXT);
CREATE OR REPLACE FUNCTION public.request_reward_redemption(
  p_customer_reward_id UUID,
  p_notes TEXT DEFAULT NULL,
  p_ttl_minutes INTEGER DEFAULT 10080
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid           UUID := auth.uid();
  v_profile       public.profiles%ROWTYPE;
  v_cr            public.customer_rewards%ROWTYPE;
  v_reward        public.rewards%ROWTYPE;
  v_valid_stamps  INTEGER := 0;
  v_pending_count INTEGER := 0;
  v_ttl           INTEGER := LEAST(GREATEST(COALESCE(p_ttl_minutes, 10080), 5), 43200);
  v_expires_at    TIMESTAMPTZ := now() + make_interval(mins => v_ttl);
  v_redemption_ref TEXT := 'DGR-' || upper(encode(extensions.gen_random_bytes(16), 'hex'));
  v_redemption    public.redemptions%ROWTYPE;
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
        redemption_ref = v_redemption_ref,
        qr_expires_at = v_expires_at,
        consumed_at = NULL,
        cancelled_at = NULL,
        cancelled_by = NULL,
        cancel_reason = NULL,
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
      redemption_ref,
      qr_expires_at,
      status,
      requested_at,
      redeemed_at,
      notes
    ) VALUES (
      v_cr.id,
      v_uid,
      v_reward.id,
      NULL,
      v_redemption_ref,
      v_expires_at,
      'pending',
      now(),
      NULL,
      NULLIF(trim(COALESCE(p_notes, '')), '')
    )
    RETURNING * INTO v_redemption;
  END IF;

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
      'voucher_code', v_cr.voucher_code,
      'redemption_ref', v_redemption.redemption_ref,
      'qr_expires_at', v_redemption.qr_expires_at
    )
  );

  RETURN jsonb_build_object(
    'redemption_id', v_redemption.id,
    'customer_reward_id', v_cr.id,
    'reward_id', v_reward.id,
    'reward_title', v_reward.title,
    'milestone_stamps', v_reward.milestone_stamps,
    'voucher_code', v_cr.voucher_code,
    'redemption_ref', v_redemption.redemption_ref,
    'qr_payload', 'STYLESTAMP:REDEEM:' || v_redemption.redemption_ref,
    'qr_expires_at', v_redemption.qr_expires_at,
    'redemption_status', v_redemption.status,
    'customer_reward_status', 'pending_redemption',
    'requested_at', v_redemption.requested_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.request_reward_redemption(UUID, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_reward_redemption(UUID, TEXT, INTEGER) TO authenticated;

-- 6. Regenerate an expired or active pending redemption QR code (rotates CSPRNG ref)
CREATE OR REPLACE FUNCTION public.regenerate_redemption_qr(
  p_redemption_id UUID,
  p_ttl_minutes INTEGER DEFAULT 10080
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid           UUID := auth.uid();
  v_ttl           INTEGER := LEAST(GREATEST(COALESCE(p_ttl_minutes, 10080), 5), 43200);
  v_expires_at    TIMESTAMPTZ := now() + make_interval(mins => v_ttl);
  v_new_ref       TEXT := 'DGR-' || upper(encode(extensions.gen_random_bytes(16), 'hex'));
  v_redemption    public.redemptions%ROWTYPE;
  v_cr            public.customer_rewards%ROWTYPE;
  v_reward        public.rewards%ROWTYPE;
  v_valid_stamps  INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in to refresh your redemption QR.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_redemption
  FROM public.redemptions
  WHERE id = p_redemption_id
  FOR UPDATE;

  IF NOT FOUND OR v_redemption.customer_id <> v_uid THEN
    RAISE EXCEPTION 'Redemption request not found for your account.';
  END IF;

  IF v_redemption.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending redemption requests can regenerate a QR code (current status: "%").',
      v_redemption.status;
  END IF;

  SELECT * INTO v_cr
  FROM public.customer_rewards
  WHERE id = v_redemption.customer_reward_id
  FOR UPDATE;

  IF NOT FOUND OR v_cr.status <> 'pending_redemption' THEN
    RAISE EXCEPTION 'Associated milestone reward is no longer pending redemption.';
  END IF;

  SELECT * INTO v_reward
  FROM public.rewards
  WHERE id = v_redemption.reward_id
  FOR UPDATE;

  IF NOT FOUND OR v_reward.is_active IS NOT TRUE OR v_reward.stock_quantity <= 0 THEN
    RAISE EXCEPTION 'Selected gift is no longer active or in stock.';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_valid_stamps
  FROM public.stamps s
  JOIN public.purchases p ON p.id = s.purchase_id
  WHERE s.customer_id = v_uid
    AND s.status = 'active'
    AND p.status = 'verified';

  IF v_valid_stamps < v_reward.milestone_stamps THEN
    RAISE EXCEPTION 'You need % valid stamps for this reward (current valid stamps: %).',
      v_reward.milestone_stamps, v_valid_stamps;
  END IF;

  UPDATE public.redemptions
  SET redemption_ref = v_new_ref,
      qr_expires_at = v_expires_at
  WHERE id = v_redemption.id
  RETURNING * INTO v_redemption;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    v_uid,
    'customer',
    'REDEMPTION_QR_REGENERATED',
    'redemptions',
    v_redemption.id,
    jsonb_build_object(
      'customer_reward_id', v_cr.id,
      'redemption_ref', v_redemption.redemption_ref,
      'qr_expires_at', v_redemption.qr_expires_at
    )
  );

  RETURN jsonb_build_object(
    'redemption_id', v_redemption.id,
    'customer_reward_id', v_cr.id,
    'redemption_ref', v_redemption.redemption_ref,
    'qr_payload', 'STYLESTAMP:REDEEM:' || v_redemption.redemption_ref,
    'qr_expires_at', v_redemption.qr_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.regenerate_redemption_qr(UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.regenerate_redemption_qr(UUID, INTEGER) TO authenticated;

-- 7. Cancel a pending redemption request (customer or staff/owner)
CREATE OR REPLACE FUNCTION public.cancel_pending_redemption(
  p_redemption_id UUID,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid           UUID := auth.uid();
  v_role          TEXT := public.current_user_role();
  v_redemption    public.redemptions%ROWTYPE;
  v_cr            public.customer_rewards%ROWTYPE;
  v_valid_stamps  INTEGER := 0;
  v_next_cr_status TEXT := 'unlocked';
  v_clean_reason  TEXT := COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'Cancelled before showroom handover');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to cancel a redemption request.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_redemption
  FROM public.redemptions
  WHERE id = p_redemption_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Redemption request not found.';
  END IF;

  IF v_role NOT IN ('staff', 'owner') AND v_redemption.customer_id <> v_uid THEN
    RAISE EXCEPTION 'You are not authorized to cancel this redemption request.'
      USING ERRCODE = '42501';
  END IF;

  IF v_redemption.status = 'redeemed' THEN
    RAISE EXCEPTION 'Cannot cancel a redemption that has already been completed.';
  ELSIF v_redemption.status = 'cancelled' THEN
    RAISE EXCEPTION 'This redemption request is already cancelled.';
  END IF;

  SELECT * INTO v_cr
  FROM public.customer_rewards
  WHERE id = v_redemption.customer_reward_id
  FOR UPDATE;

  SELECT COUNT(*)::INTEGER INTO v_valid_stamps
  FROM public.stamps s
  JOIN public.purchases p ON p.id = s.purchase_id
  WHERE s.customer_id = v_redemption.customer_id
    AND s.status = 'active'
    AND p.status = 'verified';

  IF v_valid_stamps < v_cr.milestone_stamps THEN
    v_next_cr_status := 'revoked';
  END IF;

  UPDATE public.redemptions
  SET status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = v_uid,
      cancel_reason = v_clean_reason,
      notes = COALESCE(NULLIF(trim(notes), '') || ' — ', '') || 'Cancelled: ' || v_clean_reason
  WHERE id = v_redemption.id
  RETURNING * INTO v_redemption;

  UPDATE public.customer_rewards
  SET status = v_next_cr_status,
      updated_at = now()
  WHERE id = v_cr.id;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    v_uid,
    COALESCE(v_role, 'customer'),
    'REDEMPTION_CANCELLED',
    'redemptions',
    v_redemption.id,
    jsonb_build_object(
      'customer_reward_id', v_cr.id,
      'redemption_ref', v_redemption.redemption_ref,
      'reason', v_clean_reason,
      'next_customer_reward_status', v_next_cr_status
    )
  );

  RETURN jsonb_build_object(
    'redemption_id', v_redemption.id,
    'customer_reward_id', v_cr.id,
    'redemption_status', 'cancelled',
    'customer_reward_status', v_next_cr_status,
    'cancelled_at', v_redemption.cancelled_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_pending_redemption(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_pending_redemption(UUID, TEXT) TO authenticated;

-- 8. Staff/Owner read-only server validation preview before approving handover
CREATE OR REPLACE FUNCTION public.validate_redemption_qr(p_qr_payload TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id     UUID := auth.uid();
  v_caller_role   TEXT := public.current_user_role();
  v_raw           TEXT := trim(COALESCE(p_qr_payload, ''));
  v_ref           TEXT;
  v_redemption    public.redemptions%ROWTYPE;
  v_profile       public.profiles%ROWTYPE;
  v_cr            public.customer_rewards%ROWTYPE;
  v_reward        public.rewards%ROWTYPE;
  v_valid_stamps  INTEGER := 0;
BEGIN
  IF v_caller_id IS NULL OR v_caller_role NOT IN ('staff', 'owner') THEN
    RAISE EXCEPTION 'Only authenticated showroom staff or owners may validate redemption QR codes.'
      USING ERRCODE = '42501';
  END IF;

  IF v_raw = '' THEN
    RAISE EXCEPTION 'Redemption QR payload cannot be empty.';
  END IF;

  IF upper(v_raw) LIKE 'STYLESTAMP:ID:%' OR upper(v_raw) LIKE 'DGC-%' THEN
    RAISE EXCEPTION 'This is a customer identification QR code, not a gift redemption QR. Scan the customer''s pending reward QR instead.';
  END IF;

  IF upper(v_raw) LIKE 'STYLESTAMP:REDEEM:%' THEN
    v_ref := upper(trim(substr(v_raw, 19)));
  ELSE
    v_ref := upper(v_raw);
  END IF;

  SELECT * INTO v_redemption
  FROM public.redemptions
  WHERE redemption_ref = v_ref
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid redemption QR code. No matching claim reference was found.';
  END IF;

  IF v_redemption.status = 'redeemed' OR v_redemption.consumed_at IS NOT NULL THEN
    RAISE EXCEPTION 'This redemption QR code has ALREADY been redeemed and cannot be reused.'
      USING ERRCODE = '23505';
  END IF;

  IF v_redemption.status = 'cancelled' THEN
    RAISE EXCEPTION 'This redemption request was cancelled and is no longer valid.';
  END IF;

  IF v_redemption.qr_expires_at IS NOT NULL AND v_redemption.qr_expires_at <= now() THEN
    RAISE EXCEPTION 'This redemption QR code has EXPIRED. Ask the customer to generate a fresh QR code from their dashboard.';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_redemption.customer_id;

  IF NOT FOUND OR v_profile.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Customer account is inactive or unavailable.';
  END IF;

  SELECT * INTO v_cr
  FROM public.customer_rewards
  WHERE id = v_redemption.customer_reward_id;

  IF NOT FOUND OR v_cr.customer_id <> v_profile.id OR v_cr.status <> 'pending_redemption' THEN
    RAISE EXCEPTION 'Customer milestone claim is not in pending redemption status.';
  END IF;

  SELECT * INTO v_reward
  FROM public.rewards
  WHERE id = v_redemption.reward_id;

  IF NOT FOUND OR v_reward.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Selected reward gift is inactive or unavailable.';
  END IF;

  IF v_reward.stock_quantity <= 0 THEN
    RAISE EXCEPTION 'Selected gift "%" is out of stock (inventory: 0).', v_reward.title;
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_valid_stamps
  FROM public.stamps s
  JOIN public.purchases p ON p.id = s.purchase_id
  WHERE s.customer_id = v_profile.id
    AND s.status = 'active'
    AND p.status = 'verified';

  IF v_valid_stamps < v_reward.milestone_stamps THEN
    RAISE EXCEPTION 'Customer currently has % valid stamp(s), below the % stamps required for this milestone.',
      v_valid_stamps, v_reward.milestone_stamps;
  END IF;

  RETURN jsonb_build_object(
    'redemption_id', v_redemption.id,
    'customer_reward_id', v_cr.id,
    'redemption_ref', v_redemption.redemption_ref,
    'voucher_code', v_cr.voucher_code,
    'qr_expires_at', v_redemption.qr_expires_at,
    'requested_at', v_redemption.requested_at,
    'notes', v_redemption.notes,
    'customer_id', v_profile.id,
    'customer_name', v_profile.full_name,
    'customer_member_code', v_profile.member_code,
    'customer_mobile', v_profile.mobile_number,
    'total_valid_stamps', v_valid_stamps,
    'reward_id', v_reward.id,
    'gift_title', COALESCE(v_redemption.reward_title_snapshot, v_reward.title),
    'gift_description', COALESCE(v_redemption.reward_description_snapshot, v_reward.description),
    'gift_image_url', COALESCE(v_redemption.reward_image_url_snapshot, v_reward.image_url),
    'milestone_stamps', v_reward.milestone_stamps,
    'tier_code', v_reward.tier_code,
    'stock_quantity', v_reward.stock_quantity,
    'validation_status', 'valid_pending'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.validate_redemption_qr(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_redemption_qr(TEXT) TO authenticated;

-- 9. Atomic staff-confirmed final redemption by QR code (FOR UPDATE locks prevent concurrent double-use)
CREATE OR REPLACE FUNCTION public.confirm_redemption_by_qr(
  p_qr_payload TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id     UUID := auth.uid();
  v_caller_role   TEXT := public.current_user_role();
  v_raw           TEXT := trim(COALESCE(p_qr_payload, ''));
  v_ref           TEXT;
  v_redemption    public.redemptions%ROWTYPE;
  v_profile       public.profiles%ROWTYPE;
  v_cr            public.customer_rewards%ROWTYPE;
  v_reward        public.rewards%ROWTYPE;
  v_valid_stamps  INTEGER := 0;
BEGIN
  IF v_caller_id IS NULL OR v_caller_role NOT IN ('staff', 'owner') THEN
    RAISE EXCEPTION 'Only authenticated showroom staff or owners may approve QR redemptions.'
      USING ERRCODE = '42501';
  END IF;

  IF v_raw = '' THEN
    RAISE EXCEPTION 'Redemption QR payload cannot be empty.';
  END IF;

  IF upper(v_raw) LIKE 'STYLESTAMP:ID:%' OR upper(v_raw) LIKE 'DGC-%' THEN
    RAISE EXCEPTION 'This is a customer identification QR code, not a gift redemption QR.';
  END IF;

  IF upper(v_raw) LIKE 'STYLESTAMP:REDEEM:%' THEN
    v_ref := upper(trim(substr(v_raw, 19)));
  ELSE
    v_ref := upper(v_raw);
  END IF;

  -- Lock the redemption row first to serialize concurrent scan approvals
  SELECT * INTO v_redemption
  FROM public.redemptions
  WHERE redemption_ref = v_ref
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid redemption QR code. No matching claim reference exists.';
  END IF;

  IF v_redemption.status = 'redeemed' OR v_redemption.consumed_at IS NOT NULL THEN
    RAISE EXCEPTION 'This redemption QR code has ALREADY been redeemed and cannot be reused.'
      USING ERRCODE = '23505';
  END IF;

  IF v_redemption.status = 'cancelled' THEN
    RAISE EXCEPTION 'This redemption request was cancelled and cannot be redeemed.';
  END IF;

  IF v_redemption.qr_expires_at IS NOT NULL AND v_redemption.qr_expires_at <= now() THEN
    RAISE EXCEPTION 'This redemption QR code has EXPIRED. Please ask the customer to regenerate a fresh QR code.';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_redemption.customer_id
  FOR UPDATE;

  IF NOT FOUND OR v_profile.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Customer account is inactive or unavailable.';
  END IF;

  SELECT * INTO v_cr
  FROM public.customer_rewards
  WHERE id = v_redemption.customer_reward_id
  FOR UPDATE;

  IF NOT FOUND OR v_cr.customer_id <> v_profile.id OR v_cr.status <> 'pending_redemption' THEN
    RAISE EXCEPTION 'Customer milestone claim is not eligible for handover (status: "%").',
      COALESCE(v_cr.status, 'missing');
  END IF;

  SELECT * INTO v_reward
  FROM public.rewards
  WHERE id = v_redemption.reward_id
  FOR UPDATE;

  IF NOT FOUND OR v_reward.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Selected reward gift is inactive or missing.';
  END IF;

  IF v_reward.stock_quantity <= 0 THEN
    RAISE EXCEPTION 'Gift inventory out of stock for "%".', v_reward.title;
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_valid_stamps
  FROM public.stamps s
  JOIN public.purchases p ON p.id = s.purchase_id
  WHERE s.customer_id = v_profile.id
    AND s.status = 'active'
    AND p.status = 'verified';

  IF v_valid_stamps < v_reward.milestone_stamps THEN
    RAISE EXCEPTION 'Customer has % valid stamps, below the % stamps required for this milestone.',
      v_valid_stamps, v_reward.milestone_stamps;
  END IF;

  UPDATE public.redemptions
  SET status = 'redeemed',
      authorized_by = v_caller_id,
      redeemed_at = now(),
      consumed_at = now(),
      notes = COALESCE(NULLIF(trim(COALESCE(p_notes, '')), ''), notes),
      reward_title_snapshot = COALESCE(reward_title_snapshot, v_reward.title),
      reward_description_snapshot = COALESCE(reward_description_snapshot, v_reward.description),
      reward_image_url_snapshot = COALESCE(reward_image_url_snapshot, v_reward.image_url),
      milestone_stamps_snapshot = COALESCE(milestone_stamps_snapshot, v_reward.milestone_stamps),
      tier_code_snapshot = COALESCE(tier_code_snapshot, v_reward.tier_code)
  WHERE id = v_redemption.id
  RETURNING * INTO v_redemption;

  UPDATE public.customer_rewards
  SET status = 'redeemed',
      updated_at = now()
  WHERE id = v_cr.id;

  UPDATE public.rewards
  SET stock_quantity = stock_quantity - 1,
      updated_at = now()
  WHERE id = v_reward.id
    AND stock_quantity > 0;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gift inventory could not be decremented.';
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, metadata
  ) VALUES (
    v_caller_id,
    v_caller_role,
    'REWARD_REDEEMED_BY_QR',
    'redemptions',
    v_redemption.id,
    jsonb_build_object(
      'customer_reward_id', v_cr.id,
      'customer_id', v_profile.id,
      'reward_id', v_reward.id,
      'redemption_ref', v_redemption.redemption_ref,
      'voucher_code', v_cr.voucher_code
    )
  );

  RETURN jsonb_build_object(
    'redemption_id', v_redemption.id,
    'customer_reward_id', v_cr.id,
    'redemption_ref', v_redemption.redemption_ref,
    'voucher_code', v_cr.voucher_code,
    'customer_name', v_profile.full_name,
    'customer_member_code', v_profile.member_code,
    'gift_title', COALESCE(v_redemption.reward_title_snapshot, v_reward.title),
    'milestone_stamps', v_reward.milestone_stamps,
    'status', v_redemption.status,
    'authorized_by', v_redemption.authorized_by,
    'redeemed_at', v_redemption.redeemed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_redemption_by_qr(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_redemption_by_qr(TEXT, TEXT) TO authenticated;

-- 10. Keep direct counter redeem_customer_reward aligned with redemption_ref + consumed_at
CREATE OR REPLACE FUNCTION public.redeem_customer_reward(
  p_customer_reward_id UUID,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.redemptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_cr public.customer_rewards%ROWTYPE;
  v_reward public.rewards%ROWTYPE;
  v_valid_stamps INTEGER;
  v_redemption public.redemptions%ROWTYPE;
  v_new_ref TEXT := 'DGR-' || upper(encode(extensions.gen_random_bytes(16), 'hex'));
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
    IF v_redemption.status = 'redeemed' OR v_redemption.consumed_at IS NOT NULL THEN
      RAISE EXCEPTION 'This reward has already been redeemed.';
    END IF;

    IF v_redemption.status = 'pending' AND v_redemption.qr_expires_at IS NOT NULL AND v_redemption.qr_expires_at <= now() THEN
      RAISE EXCEPTION 'Pending redemption QR code has expired. Customer must regenerate QR or submit a new claim.';
    END IF;

    UPDATE public.redemptions
    SET status = 'redeemed',
        authorized_by = v_caller_id,
        redeemed_at = now(),
        consumed_at = now(),
        redemption_ref = COALESCE(redemption_ref, v_new_ref),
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
      redemption_ref,
      status,
      requested_at,
      redeemed_at,
      consumed_at,
      notes
    ) VALUES (
      v_cr.id,
      v_cr.customer_id,
      v_cr.reward_id,
      v_caller_id,
      v_new_ref,
      'redeemed',
      now(),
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
      'reward_id', v_cr.reward_id,
      'redemption_ref', v_redemption.redemption_ref
    )
  );

  RETURN v_redemption;
END;
$$;

-- 11. Update sync_customer_reward_eligibility to stamp cancelled_at on stamp-reversal cancellation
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
          cancelled_at = now(),
          cancel_reason = 'Cancelled due to stamp reversal',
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

-- 12. Update get_my_loyalty_passport() to include redemption_ref, qr_payload & qr_expires_at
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
        'pending_requests_count', pend.pending_count,
        'customer_reward_id', cr_row.id,
        'redemption_id', rd.id,
        'redemption_status', rd.status,
        'redemption_ref', rd.redemption_ref,
        'qr_payload', CASE
          WHEN rd.status = 'pending' AND rd.redemption_ref IS NOT NULL
          THEN 'STYLESTAMP:REDEEM:' || rd.redemption_ref
          ELSE NULL
        END,
        'qr_expires_at', rd.qr_expires_at,
        'is_qr_expired', COALESCE(rd.status = 'pending' AND rd.qr_expires_at IS NOT NULL AND rd.qr_expires_at <= now(), false),
        'requested_at', rd.requested_at,
        'cancelled_at', rd.cancelled_at,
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
          AND (r.stock_quantity - pend.pending_count) > 0
        ),
        'stamps_remaining', GREATEST(r.milestone_stamps - v_total_valid_stamps, 0)
      )
      ORDER BY r.milestone_stamps ASC
    ),
    '[]'::jsonb
  ) INTO v_milestones_json
  FROM public.rewards r
  CROSS JOIN LATERAL (
    SELECT public.count_pending_redemptions_for_reward(r.id) AS pending_count
  ) AS pend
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
        'redemption_ref', rd.redemption_ref,
        'qr_payload', CASE
          WHEN rd.status = 'pending' AND rd.redemption_ref IS NOT NULL
          THEN 'STYLESTAMP:REDEEM:' || rd.redemption_ref
          ELSE NULL
        END,
        'qr_expires_at', rd.qr_expires_at,
        'is_qr_expired', COALESCE(rd.status = 'pending' AND rd.qr_expires_at IS NOT NULL AND rd.qr_expires_at <= now(), false),
        'reward_title', COALESCE(rd.reward_title_snapshot, r.title),
        'tier_code', COALESCE(rd.tier_code_snapshot, r.tier_code),
        'milestone_stamps', COALESCE(rd.milestone_stamps_snapshot, r.milestone_stamps),
        'voucher_code', cr.voucher_code,
        'status', rd.status,
        'notes', rd.notes,
        'requested_at', rd.requested_at,
        'redeemed_at', rd.redeemed_at,
        'cancelled_at', rd.cancelled_at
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

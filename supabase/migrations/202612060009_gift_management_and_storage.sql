-- =============================================================================
-- Migration 0009: Gift Management Module, History Snapshots & Storage Bucket
-- =============================================================================
-- 1. Adds gift image columns (`image_url`, `image_path`) to `public.rewards`.
-- 2. Allows inactive/retired gift history per milestone while enforcing at most
--    one ACTIVE gift per milestone (3, 6, 9) and tier_code.
-- 3. Snapshots reward title & description on `public.redemptions` so existing
--    reward history is preserved whenever gifts are edited or retired.
-- 4. Blocks deleting any gift linked to `customer_rewards` or `redemptions`.
-- 5. Creates owner-managed `gift-images` Supabase Storage bucket (2 MB, JPEG/PNG/WebP).
-- =============================================================================

-- 1. Extend rewards with image storage fields & clean active-only milestone uniqueness
ALTER TABLE public.rewards
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS image_path TEXT;

ALTER TABLE public.rewards DROP CONSTRAINT IF EXISTS chk_rewards_title_nonempty;
ALTER TABLE public.rewards DROP CONSTRAINT IF EXISTS chk_rewards_description_nonempty;
ALTER TABLE public.rewards DROP CONSTRAINT IF EXISTS chk_rewards_voucher_prefix_nonempty;
ALTER TABLE public.rewards DROP CONSTRAINT IF EXISTS rewards_milestone_stamps_key;
ALTER TABLE public.rewards DROP CONSTRAINT IF EXISTS rewards_tier_code_key;

ALTER TABLE public.rewards
  ADD CONSTRAINT chk_rewards_title_nonempty CHECK (char_length(trim(title)) >= 2),
  ADD CONSTRAINT chk_rewards_description_nonempty CHECK (char_length(trim(description)) >= 2),
  ADD CONSTRAINT chk_rewards_voucher_prefix_nonempty CHECK (char_length(trim(voucher_prefix)) >= 2);

-- Enforce at most ONE active gift per milestone (3, 6, 9) and tier_code,
-- while permitting retired/inactive gifts to preserve historical reward links.
CREATE UNIQUE INDEX IF NOT EXISTS uq_rewards_active_milestone
  ON public.rewards (milestone_stamps)
  WHERE is_active = true;

CREATE UNIQUE INDEX IF NOT EXISTS uq_rewards_active_tier
  ON public.rewards (tier_code)
  WHERE is_active = true;

-- 2. Preserve reward history snapshots on redemptions when gifts are edited later
ALTER TABLE public.redemptions
  ADD COLUMN IF NOT EXISTS reward_title_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS reward_description_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS reward_image_url_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS milestone_stamps_snapshot INTEGER,
  ADD COLUMN IF NOT EXISTS tier_code_snapshot TEXT;

UPDATE public.redemptions rd
SET
  reward_title_snapshot = COALESCE(rd.reward_title_snapshot, r.title),
  reward_description_snapshot = COALESCE(rd.reward_description_snapshot, r.description),
  reward_image_url_snapshot = COALESCE(rd.reward_image_url_snapshot, r.image_url),
  milestone_stamps_snapshot = COALESCE(rd.milestone_stamps_snapshot, r.milestone_stamps),
  tier_code_snapshot = COALESCE(rd.tier_code_snapshot, r.tier_code)
FROM public.rewards r
WHERE r.id = rd.reward_id;

CREATE OR REPLACE FUNCTION public.snapshot_redemption_reward_details()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reward public.rewards%ROWTYPE;
BEGIN
  SELECT * INTO v_reward
  FROM public.rewards
  WHERE id = NEW.reward_id;

  IF FOUND THEN
    NEW.reward_title_snapshot := COALESCE(NEW.reward_title_snapshot, v_reward.title);
    NEW.reward_description_snapshot := COALESCE(NEW.reward_description_snapshot, v_reward.description);
    NEW.reward_image_url_snapshot := COALESCE(NEW.reward_image_url_snapshot, v_reward.image_url);
    NEW.milestone_stamps_snapshot := COALESCE(NEW.milestone_stamps_snapshot, v_reward.milestone_stamps);
    NEW.tier_code_snapshot := COALESCE(NEW.tier_code_snapshot, v_reward.tier_code);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_snapshot_redemption_reward ON public.redemptions;
CREATE TRIGGER trg_snapshot_redemption_reward
  BEFORE INSERT ON public.redemptions
  FOR EACH ROW EXECUTE FUNCTION public.snapshot_redemption_reward_details();

-- 3. Preserve once-per-lifetime milestone rule even when gifts at a milestone are rotated
CREATE OR REPLACE FUNCTION public.unlock_lifetime_milestones()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_active_stamps INTEGER;
  v_reward RECORD;
  v_voucher TEXT;
BEGIN
  IF NEW.status <> 'active' THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_active_stamps
  FROM public.stamps
  WHERE customer_id = NEW.customer_id
    AND status = 'active';

  FOR v_reward IN
    SELECT id, milestone_stamps, voucher_prefix
    FROM public.rewards
    WHERE is_active = true
      AND milestone_stamps <= v_active_stamps
    ORDER BY milestone_stamps ASC
  LOOP
    -- Skip if the customer already unlocked/redeemed ANY gift for this milestone (preserves lifetime rule)
    IF EXISTS (
      SELECT 1
      FROM public.customer_rewards cr
      JOIN public.rewards r ON r.id = cr.reward_id
      WHERE cr.customer_id = NEW.customer_id
        AND r.milestone_stamps = v_reward.milestone_stamps
        AND cr.status IN ('unlocked', 'redeemed')
    ) THEN
      CONTINUE;
    END IF;

    v_voucher := v_reward.voucher_prefix || '-' ||
      upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 6));

    INSERT INTO public.customer_rewards (
      customer_id,
      reward_id,
      voucher_code,
      status
    ) VALUES (
      NEW.customer_id,
      v_reward.id,
      v_voucher,
      'unlocked'
    )
    ON CONFLICT (customer_id, reward_id) DO UPDATE
      SET status = 'unlocked',
          unlocked_at = now(),
          updated_at = now()
      WHERE public.customer_rewards.status = 'revoked';
  END LOOP;

  RETURN NEW;
END;
$$;

-- 4. Prevent deleting gifts that are linked to customer_rewards or redemptions
CREATE OR REPLACE FUNCTION public.prevent_delete_linked_reward()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.customer_rewards WHERE reward_id = OLD.id
  ) OR EXISTS (
    SELECT 1 FROM public.redemptions WHERE reward_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'Cannot delete gift "%": it is already linked to customer reward records. Deactivate it instead to preserve reward history.', OLD.title
      USING ERRCODE = '23503';
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_delete_linked_reward ON public.rewards;
CREATE TRIGGER trg_prevent_delete_linked_reward
  BEFORE DELETE ON public.rewards
  FOR EACH ROW EXECUTE FUNCTION public.prevent_delete_linked_reward();

-- 5. Audit logging trigger on public.rewards CRUD
CREATE OR REPLACE FUNCTION public.audit_reward_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action TEXT;
  v_entity_id UUID;
  v_metadata JSONB;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'REWARD_CREATED';
    v_entity_id := NEW.id;
    v_metadata := jsonb_build_object(
      'milestone_stamps', NEW.milestone_stamps,
      'tier_code', NEW.tier_code,
      'title', NEW.title,
      'stock_quantity', NEW.stock_quantity,
      'is_active', NEW.is_active
    );
  ELSIF TG_OP = 'UPDATE' THEN
    v_action := 'REWARD_UPDATED';
    v_entity_id := NEW.id;
    v_metadata := jsonb_build_object(
      'milestone_stamps', NEW.milestone_stamps,
      'title', NEW.title,
      'previous_stock', OLD.stock_quantity,
      'new_stock', NEW.stock_quantity,
      'previous_active', OLD.is_active,
      'new_active', NEW.is_active
    );
  ELSE
    v_action := 'REWARD_DELETED';
    v_entity_id := OLD.id;
    v_metadata := jsonb_build_object(
      'milestone_stamps', OLD.milestone_stamps,
      'tier_code', OLD.tier_code,
      'title', OLD.title
    );
  END IF;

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
    v_action,
    'rewards',
    v_entity_id,
    v_metadata
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_reward_changes ON public.rewards;
CREATE TRIGGER trg_audit_reward_changes
  AFTER INSERT OR UPDATE OR DELETE ON public.rewards
  FOR EACH ROW EXECUTE FUNCTION public.audit_reward_changes();

-- 6. Update get_my_loyalty_passport() to include gift image_url and use redemption snapshots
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

  -- Customer milestones: match by milestone_stamps so historical unlocked/redeemed records remain preserved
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
        'customer_reward_id', cr_row.id,
        'voucher_code', CASE
          WHEN cr_row.status IN ('unlocked', 'redeemed') THEN cr_row.voucher_code
          ELSE NULL
        END,
        'reward_status', COALESCE(cr_row.status, 'locked'),
        'unlocked_at', cr_row.unlocked_at,
        'redeemed_at', rd.redeemed_at,
        'redemption_notes', rd.notes,
        'is_unlocked', COALESCE(cr_row.status IN ('unlocked', 'redeemed'), false),
        'is_redeemed', COALESCE(cr_row.status = 'redeemed', false),
        'is_available_to_claim', (
          COALESCE(cr_row.status = 'unlocked', false)
          AND r.is_active = true
          AND r.stock_quantity > 0
        ),
        'stamps_remaining', GREATEST(r.milestone_stamps - v_total_valid_stamps, 0)
      )
      ORDER BY r.milestone_stamps ASC
    ),
    '[]'::jsonb
  ) INTO v_milestones_json
  FROM public.rewards r
  LEFT JOIN LATERAL (
    SELECT cr.*
    FROM public.customer_rewards cr
    JOIN public.rewards cr_r ON cr_r.id = cr.reward_id
    WHERE cr.customer_id = v_uid
      AND cr_r.milestone_stamps = r.milestone_stamps
    ORDER BY
      CASE cr.status WHEN 'redeemed' THEN 1 WHEN 'unlocked' THEN 2 ELSE 3 END,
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
        'notes', rd.notes,
        'redeemed_at', rd.redeemed_at
      )
      ORDER BY rd.redeemed_at DESC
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

-- 7. Supabase Storage bucket `gift-images` with owner-only writes & strict size/MIME rules
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'gift-images',
  'gift-images',
  true,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
  SET public = true,
      file_size_limit = 2097152,
      allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS gift_images_select_public ON storage.objects;
CREATE POLICY gift_images_select_public ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'gift-images');

DROP POLICY IF EXISTS gift_images_insert_owner ON storage.objects;
CREATE POLICY gift_images_insert_owner ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'gift-images'
    AND (SELECT public.is_active_owner())
  );

DROP POLICY IF EXISTS gift_images_update_owner ON storage.objects;
CREATE POLICY gift_images_update_owner ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'gift-images'
    AND (SELECT public.is_active_owner())
  )
  WITH CHECK (
    bucket_id = 'gift-images'
    AND (SELECT public.is_active_owner())
  );

DROP POLICY IF EXISTS gift_images_delete_owner ON storage.objects;
CREATE POLICY gift_images_delete_owner ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'gift-images'
    AND (SELECT public.is_active_owner())
  );

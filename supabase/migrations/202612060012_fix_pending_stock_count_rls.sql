-- =============================================================================
-- Migration 0012: Aggregate Pending Stock Reservation Helper (SECURITY DEFINER)
-- =============================================================================
-- Allows SECURITY INVOKER get_my_loyalty_passport() to compute accurate
-- available stock (stock_quantity - pending reservations across all customers)
-- without exposing any other customer's redemption rows under RLS.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.count_pending_redemptions_for_reward(p_reward_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COUNT(*)::INTEGER
  FROM public.redemptions
  WHERE reward_id = p_reward_id
    AND status = 'pending';
$$;

REVOKE ALL ON FUNCTION public.count_pending_redemptions_for_reward(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.count_pending_redemptions_for_reward(UUID) TO authenticated;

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

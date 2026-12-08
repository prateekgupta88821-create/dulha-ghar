-- =============================================================================
-- Migration 0008: Authoritative Customer Stamp Card & Passport RPC + Realtime
-- =============================================================================
-- Runs as SECURITY INVOKER so PostgreSQL RLS strictly isolates every query
-- to the authenticated user's own rows while computing stamp balances and
-- reward eligibility authoritatively on the server.
-- =============================================================================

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

  -- Authoritative server count of active stamps linked to verified bills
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

  -- Customer's stamps ordered chronologically with bill number & purchase date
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

  -- Authoritative 3 / 6 / 9 milestone availability & customer reward state
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'reward_id', r.id,
        'milestone_stamps', r.milestone_stamps,
        'tier_code', r.tier_code,
        'title', r.title,
        'description', r.description,
        'is_reward_active', r.is_active,
        'stock_quantity', r.stock_quantity,
        'customer_reward_id', cr.id,
        'voucher_code', CASE
          WHEN cr.status IN ('unlocked', 'redeemed') THEN cr.voucher_code
          ELSE NULL
        END,
        'reward_status', COALESCE(cr.status, 'locked'),
        'unlocked_at', cr.unlocked_at,
        'redeemed_at', rd.redeemed_at,
        'redemption_notes', rd.notes,
        'is_unlocked', COALESCE(cr.status IN ('unlocked', 'redeemed'), false),
        'is_redeemed', COALESCE(cr.status = 'redeemed', false),
        'is_available_to_claim', (
          COALESCE(cr.status = 'unlocked', false)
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
  LEFT JOIN public.customer_rewards cr
    ON cr.reward_id = r.id
   AND cr.customer_id = v_uid
  LEFT JOIN public.redemptions rd
    ON rd.customer_reward_id = cr.id
   AND rd.customer_id = v_uid
  WHERE r.is_active = true;

  -- Customer's purchase history (own rows only)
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

  -- Customer's redemption history (own rows only)
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', rd.id,
        'customer_reward_id', rd.customer_reward_id,
        'reward_title', r.title,
        'tier_code', r.tier_code,
        'milestone_stamps', r.milestone_stamps,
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

REVOKE ALL ON FUNCTION public.get_my_loyalty_passport() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_loyalty_passport() TO authenticated;

-- Enable Supabase Realtime on customer loyalty tables (RLS-filtered per subscriber)
DO $$
DECLARE
  v_table TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['stamps', 'customer_rewards', 'redemptions']
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_table
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    END IF;
  END LOOP;
END $$;

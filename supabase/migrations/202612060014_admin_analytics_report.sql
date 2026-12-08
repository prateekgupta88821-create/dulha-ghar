-- =============================================================================
-- Migration 0014: Admin Analytics & Reporting Engine
-- =============================================================================
-- Server-side PostgreSQL aggregation RPC (`get_admin_analytics_report`) restricted
-- exclusively to active 'owner' role (`SQLSTATE 42501` otherwise).
-- Supports inclusive calendar date filtering in 'Asia/Kolkata', strictly excludes
-- refunded/cancelled/pending bills from valid purchase & stamp metrics, and returns
-- all 8 analytics domains + recent activity for AdminDashboardPage.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_admin_analytics_report(
  p_start_date DATE DEFAULT NULL,
  p_end_date   DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid           UUID := auth.uid();
  v_role          TEXT := public.current_user_role();
  v_today_ist     DATE := (now() AT TIME ZONE 'Asia/Kolkata')::DATE;
  v_end_date      DATE := COALESCE(p_end_date, v_today_ist);
  v_start_date    DATE := COALESCE(p_start_date, (date_trunc('month', COALESCE(p_end_date, v_today_ist)) - interval '5 months')::DATE);
  v_start_ts      TIMESTAMPTZ;
  v_end_excl_ts   TIMESTAMPTZ;
  v_chart_start   DATE;
  v_chart_end     DATE;

  -- Registration stats
  v_total_reg     INTEGER := 0;
  v_active_cust   INTEGER := 0;
  v_inactive_cust INTEGER := 0;
  v_new_cust      INTEGER := 0;

  -- Purchase stats
  v_valid_purch   INTEGER := 0;
  v_valid_rev     NUMERIC(12,2) := 0;
  v_avg_order     NUMERIC(12,2) := 0;
  v_pend_purch    INTEGER := 0;
  v_refund_purch  INTEGER := 0;
  v_cancel_purch  INTEGER := 0;
  v_rev_purch     INTEGER := 0;
  v_rev_amount    NUMERIC(12,2) := 0;
  v_life_purch    INTEGER := 0;
  v_life_rev      NUMERIC(12,2) := 0;

  -- Stamp stats
  v_issued_period   INTEGER := 0;
  v_active_period   INTEGER := 0;
  v_reversed_period INTEGER := 0;
  v_life_issued     INTEGER := 0;
  v_life_active     INTEGER := 0;
  v_life_reversed   INTEGER := 0;
  v_avg_stamps      NUMERIC(6,2) := 0;

  -- Redemption stats
  v_active_rewards   INTEGER := 0;
  v_pend_redemp      INTEGER := 0;
  v_redeem_period    INTEGER := 0;
  v_cancel_redemp    INTEGER := 0;
  v_req_period       INTEGER := 0;
  v_life_redeem      INTEGER := 0;
  v_redemp_rate      NUMERIC(5,1) := 0;
  v_eligible_total   INTEGER := 0;
  v_eligible_redeem  INTEGER := 0;

  -- Repeat stats
  v_repeat_cust      INTEGER := 0;
  v_single_cust      INTEGER := 0;
  v_zero_cust        INTEGER := 0;
  v_buying_cust      INTEGER := 0;
  v_period_repeat    INTEGER := 0;
  v_repeat_rate      NUMERIC(5,1) := 0;
  v_overall_repeat   NUMERIC(5,1) := 0;

  -- JSON collections
  v_monthly_series   JSONB;
  v_cohorts_json     JSONB;
  v_milestones_json  JSONB;
  v_redemp_tiers     JSONB;
  v_gifts_inv        JSONB;
  v_products_inv     JSONB;
  v_inv_summary      JSONB;
  v_top_repeat       JSONB;
  v_recent_purchases JSONB;
  v_recent_regs      JSONB;
  v_recent_stamps    JSONB;
  v_recent_redemps   JSONB;
BEGIN
  IF v_uid IS NULL OR v_role <> 'owner' THEN
    RAISE EXCEPTION 'Only authenticated showroom owners may access analytics reports.'
      USING ERRCODE = '42501';
  END IF;

  IF v_start_date > v_end_date THEN
    RAISE EXCEPTION 'Start date (%) cannot be after end date (%).', v_start_date, v_end_date;
  END IF;

  v_start_ts    := (v_start_date::TIMESTAMP AT TIME ZONE 'Asia/Kolkata');
  v_end_excl_ts := ((v_end_date + 1)::TIMESTAMP AT TIME ZONE 'Asia/Kolkata');

  v_chart_end   := date_trunc('month', v_end_date)::DATE;
  v_chart_start := GREATEST(
    date_trunc('month', v_start_date)::DATE,
    (v_chart_end - interval '11 months')::DATE
  );

  -- 1. Customer Registration Statistics
  SELECT
    COUNT(*) FILTER (WHERE role = 'customer')::INTEGER,
    COUNT(*) FILTER (WHERE role = 'customer' AND is_active = true)::INTEGER,
    COUNT(*) FILTER (WHERE role = 'customer' AND is_active = false)::INTEGER,
    COUNT(*) FILTER (WHERE role = 'customer' AND created_at >= v_start_ts AND created_at < v_end_excl_ts)::INTEGER
  INTO v_total_reg, v_active_cust, v_inactive_cust, v_new_cust
  FROM public.profiles;

  -- 2. Purchase Summary (strictly excluding refunded/cancelled/pending from valid purchases)
  SELECT
    COUNT(*) FILTER (WHERE status = 'verified' AND purchased_at >= v_start_ts AND purchased_at < v_end_excl_ts)::INTEGER,
    COALESCE(SUM(total_amount) FILTER (WHERE status = 'verified' AND purchased_at >= v_start_ts AND purchased_at < v_end_excl_ts), 0),
    COUNT(*) FILTER (WHERE status = 'pending' AND purchased_at >= v_start_ts AND purchased_at < v_end_excl_ts)::INTEGER,
    COUNT(*) FILTER (WHERE status = 'refunded' AND purchased_at >= v_start_ts AND purchased_at < v_end_excl_ts)::INTEGER,
    COUNT(*) FILTER (WHERE status = 'cancelled' AND purchased_at >= v_start_ts AND purchased_at < v_end_excl_ts)::INTEGER,
    COALESCE(SUM(total_amount) FILTER (WHERE status IN ('refunded', 'cancelled') AND purchased_at >= v_start_ts AND purchased_at < v_end_excl_ts), 0),
    COUNT(*) FILTER (WHERE status = 'verified')::INTEGER,
    COALESCE(SUM(total_amount) FILTER (WHERE status = 'verified'), 0)
  INTO
    v_valid_purch,
    v_valid_rev,
    v_pend_purch,
    v_refund_purch,
    v_cancel_purch,
    v_rev_amount,
    v_life_purch,
    v_life_rev
  FROM public.purchases;

  v_rev_purch := v_refund_purch + v_cancel_purch;
  v_avg_order := COALESCE(ROUND(v_valid_rev / NULLIF(v_valid_purch, 0), 2), 0);

  -- 3 & 4. Stamp Issuance & Reversal Statistics
  SELECT
    COUNT(*) FILTER (WHERE s.created_at >= v_start_ts AND s.created_at < v_end_excl_ts)::INTEGER,
    COUNT(*) FILTER (WHERE s.status = 'active' AND p.status = 'verified' AND s.created_at >= v_start_ts AND s.created_at < v_end_excl_ts)::INTEGER,
    COUNT(*) FILTER (WHERE (s.status = 'voided' OR p.status IN ('refunded', 'cancelled'))
      AND COALESCE(s.voided_at, p.updated_at, s.created_at) >= v_start_ts
      AND COALESCE(s.voided_at, p.updated_at, s.created_at) < v_end_excl_ts)::INTEGER,
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (WHERE s.status = 'active' AND p.status = 'verified')::INTEGER,
    COUNT(*) FILTER (WHERE s.status = 'voided' OR p.status IN ('refunded', 'cancelled'))::INTEGER
  INTO
    v_issued_period,
    v_active_period,
    v_reversed_period,
    v_life_issued,
    v_life_active,
    v_life_reversed
  FROM public.stamps s
  JOIN public.purchases p ON p.id = s.purchase_id;

  v_avg_stamps := COALESCE(ROUND(v_life_active::NUMERIC / NULLIF(v_active_cust, 0), 2), 0);

  -- Monthly Combined Series (purchases, valid revenue, reversed, stamps issued/voided, customer registrations)
  WITH months AS (
    SELECT gs::DATE AS month_start
    FROM generate_series(v_chart_start, v_chart_end, interval '1 month') AS gs
  ),
  reg_agg AS (
    SELECT
      date_trunc('month', (created_at AT TIME ZONE 'Asia/Kolkata'))::DATE AS m_start,
      COUNT(*)::INTEGER AS cnt
    FROM public.profiles
    WHERE role = 'customer'
      AND created_at >= v_start_ts
      AND created_at < v_end_excl_ts
    GROUP BY 1
  ),
  purch_agg AS (
    SELECT
      date_trunc('month', (purchased_at AT TIME ZONE 'Asia/Kolkata'))::DATE AS m_start,
      COUNT(*) FILTER (WHERE status = 'verified')::INTEGER AS valid_cnt,
      COALESCE(SUM(total_amount) FILTER (WHERE status = 'verified'), 0) AS valid_rev,
      COUNT(*) FILTER (WHERE status IN ('refunded', 'cancelled'))::INTEGER AS rev_cnt
    FROM public.purchases
    WHERE purchased_at >= v_start_ts
      AND purchased_at < v_end_excl_ts
    GROUP BY 1
  ),
  stamp_issue_agg AS (
    SELECT
      date_trunc('month', (s.created_at AT TIME ZONE 'Asia/Kolkata'))::DATE AS m_start,
      COUNT(*)::INTEGER AS issued_cnt
    FROM public.stamps s
    WHERE s.created_at >= v_start_ts
      AND s.created_at < v_end_excl_ts
    GROUP BY 1
  ),
  stamp_rev_agg AS (
    SELECT
      date_trunc('month', (COALESCE(s.voided_at, p.updated_at, s.created_at) AT TIME ZONE 'Asia/Kolkata'))::DATE AS m_start,
      COUNT(*)::INTEGER AS void_cnt
    FROM public.stamps s
    JOIN public.purchases p ON p.id = s.purchase_id
    WHERE (s.status = 'voided' OR p.status IN ('refunded', 'cancelled'))
      AND COALESCE(s.voided_at, p.updated_at, s.created_at) >= v_start_ts
      AND COALESCE(s.voided_at, p.updated_at, s.created_at) < v_end_excl_ts
    GROUP BY 1
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'month_key', to_char(m.month_start, 'YYYY-MM'),
        'month_label', to_char(m.month_start, 'Mon YY'),
        'month_short', to_char(m.month_start, 'Mon'),
        'valid_purchases', COALESCE(pa.valid_cnt, 0),
        'valid_revenue', COALESCE(pa.valid_rev, 0),
        'reversed_purchases', COALESCE(pa.rev_cnt, 0),
        'stamps_issued', COALESCE(sia.issued_cnt, 0),
        'stamps_reversed', COALESCE(sra.void_cnt, 0),
        'registrations', COALESCE(ra.cnt, 0)
      )
      ORDER BY m.month_start ASC
    ),
    '[]'::jsonb
  ) INTO v_monthly_series
  FROM months m
  LEFT JOIN reg_agg ra ON ra.m_start = m.month_start
  LEFT JOIN purch_agg pa ON pa.m_start = m.month_start
  LEFT JOIN stamp_issue_agg sia ON sia.m_start = m.month_start
  LEFT JOIN stamp_rev_agg sra ON sra.m_start = m.month_start;

  -- 5. Reward Eligibility Statistics
  WITH cust_stamps AS (
    SELECT
      pr.id AS customer_id,
      COUNT(s.id) FILTER (WHERE s.status = 'active' AND p.status = 'verified')::INTEGER AS valid_stamps
    FROM public.profiles pr
    LEFT JOIN public.stamps s ON s.customer_id = pr.id
    LEFT JOIN public.purchases p ON p.id = s.purchase_id
    WHERE pr.role = 'customer'
      AND pr.is_active = true
    GROUP BY pr.id
  ),
  buckets AS (
    SELECT 1 AS sort_ord, '0 Stamps (Getting Started)' AS label,
      COUNT(*) FILTER (WHERE valid_stamps = 0)::INTEGER AS cnt FROM cust_stamps
    UNION ALL
    SELECT 2, '1-2 Stamps (Approaching GIFT)',
      COUNT(*) FILTER (WHERE valid_stamps BETWEEN 1 AND 2)::INTEGER FROM cust_stamps
    UNION ALL
    SELECT 3, '3-5 Stamps (GIFT Unlocked)',
      COUNT(*) FILTER (WHERE valid_stamps BETWEEN 3 AND 5)::INTEGER FROM cust_stamps
    UNION ALL
    SELECT 4, '6-8 Stamps (SUPER GIFT Unlocked)',
      COUNT(*) FILTER (WHERE valid_stamps BETWEEN 6 AND 8)::INTEGER FROM cust_stamps
    UNION ALL
    SELECT 5, '9+ Stamps (PREMIUM GIFT Unlocked)',
      COUNT(*) FILTER (WHERE valid_stamps >= 9)::INTEGER FROM cust_stamps
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'label', b.label,
        'count', b.cnt,
        'share_percent', COALESCE(ROUND((b.cnt::NUMERIC / NULLIF(v_active_cust, 0)) * 100, 1), 0)
      )
      ORDER BY b.sort_ord ASC
    ),
    '[]'::jsonb
  ) INTO v_cohorts_json
  FROM buckets b;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'milestone_stamps', r.milestone_stamps,
        'tier_code', r.tier_code,
        'gift_title', r.title,
        'unlocked_count', COALESCE(cr_agg.unlocked_cnt, 0),
        'pending_count', COALESCE(cr_agg.pending_cnt, 0),
        'redeemed_count', COALESCE(cr_agg.redeemed_cnt, 0),
        'revoked_count', COALESCE(cr_agg.revoked_cnt, 0),
        'total_eligible', COALESCE(cr_agg.eligible_cnt, 0),
        'unlocked_in_period', COALESCE(cr_agg.period_unlock_cnt, 0)
      )
      ORDER BY r.milestone_stamps ASC
    ),
    '[]'::jsonb
  ) INTO v_milestones_json
  FROM public.rewards r
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*) FILTER (WHERE cr.status = 'unlocked')::INTEGER AS unlocked_cnt,
      COUNT(*) FILTER (WHERE cr.status = 'pending_redemption')::INTEGER AS pending_cnt,
      COUNT(*) FILTER (WHERE cr.status = 'redeemed')::INTEGER AS redeemed_cnt,
      COUNT(*) FILTER (WHERE cr.status = 'revoked')::INTEGER AS revoked_cnt,
      COUNT(*) FILTER (WHERE cr.status IN ('unlocked', 'pending_redemption', 'redeemed'))::INTEGER AS eligible_cnt,
      COUNT(*) FILTER (WHERE cr.status IN ('unlocked', 'pending_redemption', 'redeemed')
        AND cr.unlocked_at >= v_start_ts AND cr.unlocked_at < v_end_excl_ts)::INTEGER AS period_unlock_cnt
    FROM public.customer_rewards cr
    WHERE cr.milestone_stamps = r.milestone_stamps
  ) cr_agg ON true
  WHERE r.is_active = true;

  -- 6. Gift Redemption Statistics
  SELECT COUNT(*)::INTEGER INTO v_active_rewards FROM public.rewards WHERE is_active = true;

  SELECT
    COUNT(*) FILTER (WHERE status IN ('unlocked', 'pending_redemption', 'redeemed'))::INTEGER,
    COUNT(*) FILTER (WHERE status = 'redeemed')::INTEGER
  INTO v_eligible_total, v_eligible_redeem
  FROM public.customer_rewards;

  v_redemp_rate := COALESCE(ROUND((v_eligible_redeem::NUMERIC / NULLIF(v_eligible_total, 0)) * 100, 1), 0);

  SELECT
    COUNT(*) FILTER (WHERE status = 'pending')::INTEGER,
    COUNT(*) FILTER (WHERE status = 'redeemed' AND redeemed_at >= v_start_ts AND redeemed_at < v_end_excl_ts)::INTEGER,
    COUNT(*) FILTER (WHERE status = 'cancelled' AND COALESCE(cancelled_at, requested_at) >= v_start_ts AND COALESCE(cancelled_at, requested_at) < v_end_excl_ts)::INTEGER,
    COUNT(*) FILTER (WHERE requested_at >= v_start_ts AND requested_at < v_end_excl_ts)::INTEGER,
    COUNT(*) FILTER (WHERE status = 'redeemed')::INTEGER
  INTO
    v_pend_redemp,
    v_redeem_period,
    v_cancel_redemp,
    v_req_period,
    v_life_redeem
  FROM public.redemptions;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'milestone_stamps', r.milestone_stamps,
        'tier_code', r.tier_code,
        'gift_title', r.title,
        'pending_count', COALESCE(rd_agg.pend_cnt, 0),
        'redeemed_in_period', COALESCE(rd_agg.red_period_cnt, 0),
        'lifetime_redeemed', COALESCE(rd_agg.red_life_cnt, 0),
        'cancelled_in_period', COALESCE(rd_agg.canc_period_cnt, 0)
      )
      ORDER BY r.milestone_stamps ASC
    ),
    '[]'::jsonb
  ) INTO v_redemp_tiers
  FROM public.rewards r
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*) FILTER (WHERE rd.status = 'pending')::INTEGER AS pend_cnt,
      COUNT(*) FILTER (WHERE rd.status = 'redeemed' AND rd.redeemed_at >= v_start_ts AND rd.redeemed_at < v_end_excl_ts)::INTEGER AS red_period_cnt,
      COUNT(*) FILTER (WHERE rd.status = 'redeemed')::INTEGER AS red_life_cnt,
      COUNT(*) FILTER (WHERE rd.status = 'cancelled' AND COALESCE(rd.cancelled_at, rd.requested_at) >= v_start_ts AND COALESCE(rd.cancelled_at, rd.requested_at) < v_end_excl_ts)::INTEGER AS canc_period_cnt
    FROM public.redemptions rd
    WHERE rd.reward_id = r.id
  ) rd_agg ON true
  WHERE r.is_active = true;

  -- 7. Inventory Report (Gifts + Products)
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'tier_code', r.tier_code,
        'milestone_stamps', r.milestone_stamps,
        'title', r.title,
        'stock_quantity', r.stock_quantity,
        'pending_reserved', COALESCE(pend.pend_cnt, 0),
        'available_stock', GREATEST(r.stock_quantity - COALESCE(pend.pend_cnt, 0), 0),
        'redeemed_count', COALESCE(pend.red_cnt, 0),
        'is_active', r.is_active,
        'availability_status', CASE
          WHEN r.is_active IS NOT TRUE THEN 'Inactive'
          WHEN GREATEST(r.stock_quantity - COALESCE(pend.pend_cnt, 0), 0) <= 0 THEN 'Out of Stock'
          WHEN GREATEST(r.stock_quantity - COALESCE(pend.pend_cnt, 0), 0) <= 3 THEN 'Low Stock'
          ELSE 'In Stock'
        END
      )
      ORDER BY r.milestone_stamps ASC, r.is_active DESC
    ),
    '[]'::jsonb
  ) INTO v_gifts_inv
  FROM public.rewards r
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*) FILTER (WHERE status = 'pending')::INTEGER AS pend_cnt,
      COUNT(*) FILTER (WHERE status = 'redeemed')::INTEGER AS red_cnt
    FROM public.redemptions rd
    WHERE rd.reward_id = r.id
  ) pend ON true;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pr.id,
        'sku', pr.sku,
        'name', pr.name,
        'category', pr.category,
        'price', pr.price,
        'stock_quantity', pr.stock_quantity,
        'is_active', pr.is_active,
        'availability_status', CASE
          WHEN pr.is_active IS NOT TRUE THEN 'Inactive'
          WHEN pr.stock_quantity <= 0 THEN 'Out of Stock'
          WHEN pr.stock_quantity <= 5 THEN 'Low Stock'
          ELSE 'In Stock'
        END
      )
      ORDER BY pr.is_active DESC, pr.stock_quantity ASC, pr.name ASC
    ),
    '[]'::jsonb
  ) INTO v_products_inv
  FROM (
    SELECT * FROM public.products
    ORDER BY is_active DESC, stock_quantity ASC, name ASC
    LIMIT 25
  ) pr;

  SELECT jsonb_build_object(
    'active_gifts_count', (SELECT COUNT(*) FROM public.rewards WHERE is_active = true),
    'low_stock_gifts_count', (
      SELECT COUNT(*) FROM public.rewards r
      WHERE r.is_active = true
        AND GREATEST(r.stock_quantity - COALESCE((SELECT COUNT(*) FROM public.redemptions rd WHERE rd.reward_id = r.id AND rd.status = 'pending'), 0), 0) BETWEEN 1 AND 3
    ),
    'out_of_stock_gifts_count', (
      SELECT COUNT(*) FROM public.rewards r
      WHERE r.is_active = true
        AND GREATEST(r.stock_quantity - COALESCE((SELECT COUNT(*) FROM public.redemptions rd WHERE rd.reward_id = r.id AND rd.status = 'pending'), 0), 0) <= 0
    ),
    'total_gift_units_on_hand', COALESCE((SELECT SUM(stock_quantity) FROM public.rewards WHERE is_active = true), 0),
    'total_gift_units_reserved', v_pend_redemp,
    'total_gift_units_available', GREATEST(
      COALESCE((SELECT SUM(stock_quantity) FROM public.rewards WHERE is_active = true), 0) - v_pend_redemp,
      0
    ),
    'active_products_count', (SELECT COUNT(*) FROM public.products WHERE is_active = true),
    'total_product_units', COALESCE((SELECT SUM(stock_quantity) FROM public.products WHERE is_active = true), 0),
    'low_stock_products_count', (SELECT COUNT(*) FROM public.products WHERE is_active = true AND stock_quantity BETWEEN 1 AND 5),
    'out_of_stock_products_count', (SELECT COUNT(*) FROM public.products WHERE is_active = true AND stock_quantity <= 0)
  ) INTO v_inv_summary;

  -- 8. Repeat Customer Report (ONLY counting verified purchases)
  WITH cust_purch AS (
    SELECT
      pr.id AS customer_id,
      pr.member_code,
      pr.full_name,
      COUNT(p.id) FILTER (WHERE p.status = 'verified')::INTEGER AS valid_count,
      COUNT(p.id) FILTER (WHERE p.status = 'verified' AND p.purchased_at >= v_start_ts AND p.purchased_at < v_end_excl_ts)::INTEGER AS period_valid_count,
      COALESCE(SUM(p.total_amount) FILTER (WHERE p.status = 'verified'), 0) AS total_spend,
      MAX(p.purchased_at) FILTER (WHERE p.status = 'verified') AS last_purchase_at
    FROM public.profiles pr
    LEFT JOIN public.purchases p ON p.customer_id = pr.id
    WHERE pr.role = 'customer'
    GROUP BY pr.id, pr.member_code, pr.full_name
  )
  SELECT
    COUNT(*) FILTER (WHERE valid_count >= 2)::INTEGER,
    COUNT(*) FILTER (WHERE valid_count = 1)::INTEGER,
    COUNT(*) FILTER (WHERE valid_count = 0)::INTEGER,
    COUNT(*) FILTER (WHERE valid_count >= 1)::INTEGER,
    COUNT(*) FILTER (WHERE period_valid_count >= 2)::INTEGER
  INTO
    v_repeat_cust,
    v_single_cust,
    v_zero_cust,
    v_buying_cust,
    v_period_repeat
  FROM cust_purch;

  v_repeat_rate    := COALESCE(ROUND((v_repeat_cust::NUMERIC / NULLIF(v_buying_cust, 0)) * 100, 1), 0);
  v_overall_repeat := COALESCE(ROUND((v_repeat_cust::NUMERIC / NULLIF(v_total_reg, 0)) * 100, 1), 0);

  WITH repeat_details AS (
    SELECT
      pr.id AS customer_id,
      pr.member_code,
      pr.full_name,
      COUNT(p.id) FILTER (WHERE p.status = 'verified')::INTEGER AS valid_purchases_count,
      COALESCE(SUM(p.total_amount) FILTER (WHERE p.status = 'verified'), 0) AS total_valid_spend,
      MAX(p.purchased_at) FILTER (WHERE p.status = 'verified') AS last_purchase_at,
      (
        SELECT COUNT(*)::INTEGER
        FROM public.stamps st
        JOIN public.purchases sp ON sp.id = st.purchase_id
        WHERE st.customer_id = pr.id AND st.status = 'active' AND sp.status = 'verified'
      ) AS active_stamps,
      (
        SELECT COUNT(*)::INTEGER
        FROM public.customer_rewards cr
        WHERE cr.customer_id = pr.id AND cr.status IN ('unlocked', 'pending_redemption', 'redeemed')
      ) AS rewards_unlocked_count
    FROM public.profiles pr
    JOIN public.purchases p ON p.customer_id = pr.id AND p.status = 'verified'
    WHERE pr.role = 'customer'
    GROUP BY pr.id, pr.member_code, pr.full_name
    HAVING COUNT(p.id) >= 2
    ORDER BY valid_purchases_count DESC, total_valid_spend DESC
    LIMIT 15
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'customer_id', rd.customer_id,
        'member_code', rd.member_code,
        'full_name', rd.full_name,
        'valid_purchases_count', rd.valid_purchases_count,
        'total_valid_spend', rd.total_valid_spend,
        'active_stamps', rd.active_stamps,
        'rewards_unlocked_count', rd.rewards_unlocked_count,
        'last_purchase_at', rd.last_purchase_at
      )
    ),
    '[]'::jsonb
  ) INTO v_top_repeat
  FROM repeat_details rd;

  -- Recent activity lists for AdminDashboardPage
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', sub.id,
        'bill_number', sub.bill_number,
        'customer_name', sub.customer_name,
        'member_code', sub.member_code,
        'items_summary', sub.items_summary,
        'total_amount', sub.total_amount,
        'status', sub.status,
        'purchased_at', sub.purchased_at,
        'stamps_awarded', sub.stamps_awarded
      )
    ),
    '[]'::jsonb
  ) INTO v_recent_purchases
  FROM (
    SELECT
      p.id,
      p.bill_number,
      pr.full_name AS customer_name,
      pr.member_code,
      COALESCE(
        (
          SELECT string_agg(COALESCE(prod.name, 'Showroom Garment') || ' × ' || pi.quantity::TEXT, ', ' ORDER BY pi.created_at ASC)
          FROM public.purchase_items pi
          LEFT JOIN public.products prod ON prod.id = pi.product_id
          WHERE pi.purchase_id = p.id
        ),
        'Showroom Purchase'
      ) AS items_summary,
      p.total_amount,
      p.status,
      p.purchased_at,
      CASE WHEN s.status = 'active' AND p.status = 'verified' THEN 1 ELSE 0 END AS stamps_awarded
    FROM public.purchases p
    JOIN public.profiles pr ON pr.id = p.customer_id
    LEFT JOIN public.stamps s ON s.purchase_id = p.id
    ORDER BY p.purchased_at DESC, p.created_at DESC
    LIMIT 6
  ) sub;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', rsub.id,
        'member_code', rsub.member_code,
        'full_name', rsub.full_name,
        'created_at', rsub.created_at
      )
    ),
    '[]'::jsonb
  ) INTO v_recent_regs
  FROM (
    SELECT id, member_code, full_name, created_at
    FROM public.profiles
    WHERE role = 'customer'
    ORDER BY created_at DESC
    LIMIT 4
  ) rsub;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', ssub.id,
        'customer_name', ssub.customer_name,
        'bill_number', ssub.bill_number,
        'status', ssub.status,
        'issued_by_name', ssub.issued_by_name,
        'created_at', ssub.created_at
      )
    ),
    '[]'::jsonb
  ) INTO v_recent_stamps
  FROM (
    SELECT
      s.id,
      cust.full_name AS customer_name,
      p.bill_number,
      s.status,
      COALESCE(staff.full_name, 'Showroom Staff') AS issued_by_name,
      s.created_at
    FROM public.stamps s
    JOIN public.profiles cust ON cust.id = s.customer_id
    JOIN public.purchases p ON p.id = s.purchase_id
    LEFT JOIN public.profiles staff ON staff.id = s.issued_by
    ORDER BY s.created_at DESC
    LIMIT 4
  ) ssub;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', rdsub.id,
        'customer_name', rdsub.customer_name,
        'gift_title', rdsub.gift_title,
        'voucher_code', rdsub.voucher_code,
        'status', rdsub.status,
        'display_date', rdsub.display_date
      )
    ),
    '[]'::jsonb
  ) INTO v_recent_redemps
  FROM (
    SELECT
      rd.id,
      cust.full_name AS customer_name,
      COALESCE(rd.reward_title_snapshot, rew.title) AS gift_title,
      cr.voucher_code,
      rd.status,
      COALESCE(rd.redeemed_at, rd.requested_at) AS display_date
    FROM public.redemptions rd
    JOIN public.profiles cust ON cust.id = rd.customer_id
    JOIN public.rewards rew ON rew.id = rd.reward_id
    JOIN public.customer_rewards cr ON cr.id = rd.customer_reward_id
    ORDER BY COALESCE(rd.redeemed_at, rd.requested_at) DESC
    LIMIT 4
  ) rdsub;

  RETURN jsonb_build_object(
    'date_range', jsonb_build_object(
      'start_date', v_start_date,
      'end_date', v_end_date
    ),
    'customer_registrations', jsonb_build_object(
      'total_registered', v_total_reg,
      'active_customers', v_active_cust,
      'inactive_customers', v_inactive_cust,
      'new_in_period', v_new_cust
    ),
    'purchase_summary', jsonb_build_object(
      'valid_purchases', v_valid_purch,
      'valid_revenue', v_valid_rev,
      'average_order_value', v_avg_order,
      'pending_purchases', v_pend_purch,
      'refunded_purchases', v_refund_purch,
      'cancelled_purchases', v_cancel_purch,
      'reversed_purchases', v_rev_purch,
      'reversed_revenue', v_rev_amount,
      'lifetime_valid_purchases', v_life_purch,
      'lifetime_valid_revenue', v_life_rev
    ),
    'monthly_purchases', v_monthly_series,
    'stamp_statistics', jsonb_build_object(
      'issued_in_period', v_issued_period,
      'active_in_period', v_active_period,
      'reversed_in_period', v_reversed_period,
      'lifetime_issued', v_life_issued,
      'lifetime_active', v_life_active,
      'lifetime_reversed', v_life_reversed,
      'avg_stamps_per_active_member', v_avg_stamps
    ),
    'reward_eligibility', jsonb_build_object(
      'cohorts', v_cohorts_json,
      'by_milestone', v_milestones_json
    ),
    'gift_redemptions', jsonb_build_object(
      'total_active_rewards', v_active_rewards,
      'pending_count', v_pend_redemp,
      'redeemed_in_period', v_redeem_period,
      'cancelled_in_period', v_cancel_redemp,
      'requested_in_period', v_req_period,
      'lifetime_redeemed', v_life_redeem,
      'redemption_rate_percent', v_redemp_rate,
      'by_tier', v_redemp_tiers
    ),
    'inventory_report', jsonb_build_object(
      'gifts', v_gifts_inv,
      'products', v_products_inv,
      'summary', v_inv_summary
    ),
    'repeat_customers', jsonb_build_object(
      'repeat_customer_count', v_repeat_cust,
      'single_purchase_count', v_single_cust,
      'zero_purchase_count', v_zero_cust,
      'buying_customers_count', v_buying_cust,
      'period_repeat_buyers', v_period_repeat,
      'repeat_rate_percent', v_repeat_rate,
      'overall_repeat_percent', v_overall_repeat,
      'top_repeat_customers', v_top_repeat
    ),
    'recent_activity', jsonb_build_object(
      'recent_purchases', v_recent_purchases,
      'recent_registrations', v_recent_regs,
      'recent_stamps', v_recent_stamps,
      'recent_redemptions', v_recent_redemps
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_analytics_report(DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_analytics_report(DATE, DATE) TO authenticated;

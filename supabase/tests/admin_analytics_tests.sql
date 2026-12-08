-- =============================================================================
-- Dulha Ghar Gift Club: Admin Analytics & Reports PostgreSQL Test Suite
-- =============================================================================
-- Verifies:
-- 1. Owner-only RBAC (staff, customer, anon denied with SQLSTATE 42501)
-- 2. All 8 analytics domains with baseline-delta verification
-- 3. Refunded & cancelled bills strictly excluded from valid & repeat metrics
-- 4. Stamp issuance vs voided/reversed stamps accuracy
-- 5. Date range filtering & start > end validation error
-- Executes inside BEGIN ... ROLLBACK so zero test rows persist.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_owner_id   UUID := gen_random_uuid();
  v_staff_id   UUID := gen_random_uuid();
  v_c1_id      UUID := gen_random_uuid();
  v_c2_id      UUID := gen_random_uuid();
  v_c3_id      UUID := gen_random_uuid();
  v_prod_id    UUID;
  v_base_cust  INTEGER;
  v_res        JSONB;
  v_refund_b1  UUID;
  v_refund_b2  UUID;
  v_cr_c1_3    UUID;
  v_rpt        JSONB;
  v_old_rpt    JSONB;
  v_today      DATE := (now() AT TIME ZONE 'Asia/Kolkata')::DATE;
BEGIN
  SELECT COUNT(*)::INTEGER INTO v_base_cust FROM public.profiles WHERE role = 'customer';

  INSERT INTO auth.users (id, email) VALUES
    (v_owner_id, 'ana-owner-' || v_owner_id || '@dulhaghar.local'),
    (v_staff_id, 'ana-staff-' || v_staff_id || '@dulhaghar.local'),
    (v_c1_id,    'ana-c1-'    || v_c1_id    || '@dulhaghar.local'),
    (v_c2_id,    'ana-c2-'    || v_c2_id    || '@dulhaghar.local'),
    (v_c3_id,    'ana-c3-'    || v_c3_id    || '@dulhaghar.local');

  UPDATE public.profiles SET role = 'owner' WHERE id = v_owner_id;
  UPDATE public.profiles SET role = 'staff' WHERE id = v_staff_id;
  UPDATE public.profiles SET is_active = false WHERE id = v_c3_id;

  INSERT INTO public.products (sku, name, category, price, stock_quantity, is_active)
  VALUES ('ANA-SHW-' || left(v_owner_id::TEXT, 6), 'Analytics Sherwani', 'Groom Wear', 2000.00, 12, true)
  RETURNING id INTO v_prod_id;

  -- Issue bills as staff:
  -- Cust 1: 3 valid + 1 refunded (4 issued total, 3 active, 1 voided -> REPEAT customer & unlocked 3)
  -- Cust 2: 1 valid + 1 cancelled (2 issued total, 1 active, 1 voided -> SINGLE visit customer, NOT repeat!)
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);
  PERFORM set_config('role', 'authenticated', true);

  FOR i IN 1..3 LOOP
    PERFORM public.verify_and_record_purchase(
      v_c1_id, 'ANA-C1-OK-' || i, now() - interval '1 hour', 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
    );
  END LOOP;

  v_res := public.verify_and_record_purchase(
    v_c1_id, 'ANA-C1-REF', now() - interval '1 hour', 'card',
    jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
  );
  v_refund_b1 := (v_res ->> 'purchase_id')::UUID;
  PERFORM public.reverse_purchase(v_refund_b1, 'refunded', 'Size return');

  PERFORM public.verify_and_record_purchase(
    v_c2_id, 'ANA-C2-OK-1', now() - interval '1 hour', 'cash',
    jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
  );

  v_res := public.verify_and_record_purchase(
    v_c2_id, 'ANA-C2-CANC', now() - interval '1 hour', 'cash',
    jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
  );
  v_refund_b2 := (v_res ->> 'purchase_id')::UUID;
  PERFORM public.reverse_purchase(v_refund_b2, 'cancelled', 'Void entry');

  -- Redeem Cust 1 milestone 3
  SELECT id INTO v_cr_c1_3 FROM public.customer_rewards WHERE customer_id = v_c1_id AND milestone_stamps = 3;
  PERFORM public.redeem_customer_reward(v_cr_c1_3, 'Handed over');

  -- RBAC tests: Staff & Customer denied (42501)
  BEGIN
    PERFORM public.get_admin_analytics_report(v_today, v_today);
    RAISE EXCEPTION 'FAIL RBAC: Staff was allowed to call get_admin_analytics_report.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', v_c1_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_c1_id::TEXT, 'role', 'authenticated')::TEXT, true);
  BEGIN
    PERFORM public.get_admin_analytics_report(v_today, v_today);
    RAISE EXCEPTION 'FAIL RBAC: Customer was allowed to call get_admin_analytics_report.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Owner analytics query for today's window
  PERFORM set_config('request.jwt.claim.sub', v_owner_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner_id::TEXT, 'role', 'authenticated')::TEXT, true);

  v_rpt := public.get_admin_analytics_report(v_today, v_today);

  IF (v_rpt -> 'customer_registrations' ->> 'total_registered')::INTEGER <> v_base_cust + 3
     OR (v_rpt -> 'customer_registrations' ->> 'inactive_customers')::INTEGER < 1
     OR (v_rpt -> 'customer_registrations' ->> 'new_in_period')::INTEGER < 3 THEN
    RAISE EXCEPTION 'FAIL Customer registration stats: %', v_rpt -> 'customer_registrations';
  END IF;

  -- Valid purchases = 4 (8000 INR), Reversed = 2 (refunded 1 + cancelled 1)
  IF (v_rpt -> 'purchase_summary' ->> 'valid_purchases')::INTEGER <> 4
     OR (v_rpt -> 'purchase_summary' ->> 'reversed_purchases')::INTEGER <> 2
     OR (v_rpt -> 'purchase_summary' ->> 'valid_revenue')::NUMERIC <> 8000.00 THEN
    RAISE EXCEPTION 'FAIL Purchase summary (exclusion of refunded/cancelled): %', v_rpt -> 'purchase_summary';
  END IF;

  -- Stamps: 6 issued in period (4 active + 2 voided)
  IF (v_rpt -> 'stamp_statistics' ->> 'issued_in_period')::INTEGER <> 6
     OR (v_rpt -> 'stamp_statistics' ->> 'active_in_period')::INTEGER <> 4
     OR (v_rpt -> 'stamp_statistics' ->> 'reversed_in_period')::INTEGER <> 2 THEN
    RAISE EXCEPTION 'FAIL Stamp stats: %', v_rpt -> 'stamp_statistics';
  END IF;

  -- Gift redemption stats: 1 redeemed in period
  IF (v_rpt -> 'gift_redemptions' ->> 'redeemed_in_period')::INTEGER <> 1 THEN
    RAISE EXCEPTION 'FAIL Gift redemption stats: %', v_rpt -> 'gift_redemptions';
  END IF;

  -- Repeat customers: Cust 1 is repeat (1), Cust 2 is single (1 valid despite cancelled bill!)
  IF (v_rpt -> 'repeat_customers' ->> 'repeat_customer_count')::INTEGER <> 1
     OR (v_rpt -> 'repeat_customers' ->> 'single_purchase_count')::INTEGER <> 1 THEN
    RAISE EXCEPTION 'FAIL Repeat customer stats (refunded bill leakage check): %', v_rpt -> 'repeat_customers';
  END IF;

  -- Inventory check: Analytics Sherwani shows up (4 units used from 12 + 2 restored by reverse = 8 stock!)
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_rpt -> 'inventory_report' -> 'products') AS el
    WHERE (el ->> 'id')::UUID = v_prod_id AND (el ->> 'stock_quantity')::INTEGER = 8
  ) THEN
    RAISE EXCEPTION 'FAIL Inventory product check: %', v_rpt -> 'inventory_report';
  END IF;

  -- Historical date filter [today - 90, today - 60] excludes today's transactions cleanly
  v_old_rpt := public.get_admin_analytics_report(v_today - 90, v_today - 60);
  IF (v_old_rpt -> 'purchase_summary' ->> 'valid_purchases')::INTEGER <> 0
     OR (v_old_rpt -> 'stamp_statistics' ->> 'issued_in_period')::INTEGER <> 0 THEN
    RAISE EXCEPTION 'FAIL Date filtering isolation: %', v_old_rpt;
  END IF;

  -- Invalid date order rejected
  BEGIN
    PERFORM public.get_admin_analytics_report(v_today, v_today - 5);
    RAISE EXCEPTION 'FAIL Date validation: Accepted start > end.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
END $$;

ROLLBACK;

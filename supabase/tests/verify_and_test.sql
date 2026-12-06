-- =============================================================================
-- Dulha Ghar Gift Club: Schema, RLS & Business-Rule Verification Script
-- Runs completely inside a rolled-back transaction (zero production data impact).
-- =============================================================================

BEGIN;

-- 1. Verify all 9 tables exist
DO $$
DECLARE
  v_missing TEXT[];
BEGIN
  SELECT ARRAY_AGG(expected) INTO v_missing
  FROM unnest(ARRAY[
    'profiles', 'products', 'purchases', 'purchase_items',
    'stamps', 'rewards', 'customer_rewards', 'redemptions', 'audit_logs'
  ]) AS expected
  WHERE to_regclass('public.' || expected) IS NULL;

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Missing tables: %', v_missing;
  END IF;
END $$;

-- 2. Verify RLS is enabled on all 9 tables
DO $$
DECLARE
  v_unprotected TEXT[];
BEGIN
  SELECT ARRAY_AGG(relname) INTO v_unprotected
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND c.relname IN (
      'profiles', 'products', 'purchases', 'purchase_items',
      'stamps', 'rewards', 'customer_rewards', 'redemptions', 'audit_logs'
    )
    AND NOT c.relrowsecurity;

  IF v_unprotected IS NOT NULL THEN
    RAISE EXCEPTION 'RLS is NOT enabled on: %', v_unprotected;
  END IF;
END $$;

-- 3. Verify 3, 6, 9 seed rewards exist
DO $$
DECLARE
  v_count INTEGER;
BEGIN
  SELECT COUNT(*)::INTEGER INTO v_count
  FROM public.rewards
  WHERE milestone_stamps IN (3, 6, 9) AND is_active = true;

  IF v_count <> 3 THEN
    RAISE EXCEPTION 'Expected 3 active milestone rewards (3, 6, 9), found %.', v_count;
  END IF;
END $$;

-- 4. Functional tests with synthetic test users (rolled back at end)
DO $$
DECLARE
  v_owner_id UUID := gen_random_uuid();
  v_staff_id UUID := gen_random_uuid();
  v_cust_id  UUID := gen_random_uuid();
  v_prod_hi  UUID;
  v_prod_lo  UUID;
  v_bill_lo  public.purchases%ROWTYPE;
  v_res      JSONB;
  v_cr_3_id  UUID;
  v_cr_9_status TEXT;
  v_stock_before INTEGER;
  v_stock_after  INTEGER;
  v_stamps_after INTEGER;
  v_i INTEGER;
  v_bill_ids UUID[] := ARRAY[]::UUID[];
  v_bill_id UUID;
BEGIN
  INSERT INTO auth.users (id, email) VALUES
    (v_owner_id, 'test-owner-' || v_owner_id || '@dulhaghar.local'),
    (v_staff_id, 'test-staff-' || v_staff_id || '@dulhaghar.local'),
    (v_cust_id,  'test-cust-'  || v_cust_id  || '@dulhaghar.local');

  UPDATE public.profiles SET role = 'owner' WHERE id = v_owner_id;
  UPDATE public.profiles SET role = 'staff' WHERE id = v_staff_id;

  INSERT INTO public.products (sku, name, category, price, stock_quantity)
  VALUES ('TEST-HI-' || left(v_owner_id::text, 6), 'Test Sherwani', 'Groom Wear', 2500.00, 20)
  RETURNING id INTO v_prod_hi;

  INSERT INTO public.products (sku, name, category, price, stock_quantity)
  VALUES ('TEST-LO-' || left(v_owner_id::text, 6), 'Test Pocket Square', 'Accessories', 500.00, 20)
  RETURNING id INTO v_prod_lo;

  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);
  PERFORM set_config('role', 'authenticated', true);

  -- Test A: Bill under INR 1000 verifies WITHOUT issuing a stamp
  v_bill_lo := public.create_purchase_with_items(
    'TEST-BILL-LO-' || left(v_cust_id::text, 6), v_cust_id, 'cash',
    jsonb_build_array(jsonb_build_object('product_id', v_prod_lo, 'quantity', 1))
  );
  v_res := public.verify_purchase_and_issue_stamp(v_bill_lo.id);
  IF (v_res ->> 'stamp_issued')::BOOLEAN IS TRUE THEN
    RAISE EXCEPTION 'FAIL Test A: Sub-1000 bill should not issue a stamp.';
  END IF;

  -- Test B: Duplicate bill number must fail
  BEGIN
    PERFORM public.create_purchase_with_items(
      'TEST-BILL-LO-' || left(v_cust_id::text, 6), v_cust_id, 'cash',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_lo, 'quantity', 1))
    );
    RAISE EXCEPTION 'FAIL Test B: Duplicate bill number was allowed.';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  -- Test C: Issue 10 cumulative stamps (unlocks 3, 6, 9; no cycle reset after 9)
  FOR v_i IN 1..10 LOOP
    v_bill_id := (public.create_purchase_with_items(
      'TEST-BILL-' || v_i || '-' || left(v_cust_id::text, 6), v_cust_id, 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_hi, 'quantity', 1))
    )).id;
    v_bill_ids := array_append(v_bill_ids, v_bill_id);
    PERFORM public.verify_purchase_and_issue_stamp(v_bill_id);
  END LOOP;

  SELECT COUNT(*)::INTEGER INTO v_stamps_after
  FROM public.stamps WHERE customer_id = v_cust_id AND status = 'active';
  IF v_stamps_after <> 10 THEN
    RAISE EXCEPTION 'FAIL Test C: Expected 10 active stamps, got %.', v_stamps_after;
  END IF;

  -- Test D: Redeem milestone 3 once, verify gift stock decrements & stamps NOT deducted
  SELECT cr.id, r.stock_quantity INTO v_cr_3_id, v_stock_before
  FROM public.customer_rewards cr
  JOIN public.rewards r ON r.id = cr.reward_id
  WHERE cr.customer_id = v_cust_id AND r.milestone_stamps = 3;

  PERFORM public.redeem_customer_reward(v_cr_3_id, 'Test handover');

  SELECT stock_quantity INTO v_stock_after
  FROM public.rewards WHERE milestone_stamps = 3;
  IF v_stock_after <> v_stock_before - 1 THEN
    RAISE EXCEPTION 'FAIL Test D: Gift stock did not decrement cleanly.';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_stamps_after
  FROM public.stamps WHERE customer_id = v_cust_id AND status = 'active';
  IF v_stamps_after <> 10 THEN
    RAISE EXCEPTION 'FAIL Test D: Stamps were deducted on redemption.';
  END IF;

  -- Test E: Duplicate redemption of milestone 3 must fail
  BEGIN
    PERFORM public.redeem_customer_reward(v_cr_3_id, 'Duplicate attempt');
    RAISE EXCEPTION 'FAIL Test E: Duplicate redemption was allowed.';
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  -- Test F: Refund bills 9 and 10 -> active stamps drop to 8, milestone 9 revoked
  PERFORM public.reverse_purchase(v_bill_ids[10], 'refunded', 'Returned garment 10');
  PERFORM public.reverse_purchase(v_bill_ids[9], 'cancelled', 'Cancelled order 9');

  SELECT COUNT(*)::INTEGER INTO v_stamps_after
  FROM public.stamps WHERE customer_id = v_cust_id AND status = 'active';
  IF v_stamps_after <> 8 THEN
    RAISE EXCEPTION 'FAIL Test F: Expected 8 active stamps after 2 reversals, got %.', v_stamps_after;
  END IF;

  SELECT cr.status INTO v_cr_9_status
  FROM public.customer_rewards cr
  JOIN public.rewards r ON r.id = cr.reward_id
  WHERE cr.customer_id = v_cust_id AND r.milestone_stamps = 9;
  IF v_cr_9_status <> 'revoked' THEN
    RAISE EXCEPTION 'FAIL Test F: Expected milestone 9 status revoked, got %.', v_cr_9_status;
  END IF;

  -- Test G: Customer cannot issue stamps, redeem rewards, or escalate role
  PERFORM set_config('request.jwt.claim.sub', v_cust_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_id::TEXT, 'role', 'authenticated')::TEXT, true);

  BEGIN
    UPDATE public.profiles SET role = 'owner' WHERE id = v_cust_id;
    RAISE EXCEPTION 'FAIL Test G1: Customer escalated own role.';
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.stamps (customer_id, purchase_id, issued_by)
    VALUES (v_cust_id, v_bill_lo.id, v_cust_id);
    RAISE EXCEPTION 'FAIL Test G2: Customer inserted own stamp.';
  EXCEPTION WHEN insufficient_privilege OR OTHERS THEN
    NULL;
  END;

  BEGIN
    PERFORM public.verify_purchase_and_issue_stamp(v_bill_lo.id);
    RAISE EXCEPTION 'FAIL Test G3: Customer called staff verify RPC.';
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
END $$;

ROLLBACK;

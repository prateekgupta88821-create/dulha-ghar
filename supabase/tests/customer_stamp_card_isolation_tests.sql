-- =============================================================================
-- Dulha Ghar Gift Club: Two-Customer Stamp Card & Isolation Test Suite
-- Confirms two separate customers only ever see their own stamps, bills,
-- progress toward 3/6/9, and reward availability, and UI updates on issuance.
-- Executes inside BEGIN ... ROLLBACK so zero production data is modified.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_staff_id    UUID := gen_random_uuid();
  v_cust_a_id   UUID := gen_random_uuid();
  v_cust_b_id   UUID := gen_random_uuid();
  v_prod_id     UUID;
  v_bill_date   TIMESTAMPTZ := now() - interval '1 hour';
  v_res         JSONB;
  v_ref_res     JSONB;
  v_passport_a  JSONB;
  v_passport_b  JSONB;
  v_leaked_cnt  INTEGER;
  v_i           INTEGER;
BEGIN
  -- 1. Seed staff + two separate customer accounts + active product
  INSERT INTO auth.users (id, email) VALUES
    (v_staff_id,  'iso-staff-' || v_staff_id  || '@dulhaghar.local'),
    (v_cust_a_id, 'iso-ca-'    || v_cust_a_id || '@dulhaghar.local'),
    (v_cust_b_id, 'iso-cb-'    || v_cust_b_id || '@dulhaghar.local');

  UPDATE public.profiles SET role = 'staff' WHERE id = v_staff_id;

  INSERT INTO public.products (sku, name, category, price, stock_quantity, is_active)
  VALUES ('ISO-SHW-' || left(v_staff_id::text, 6), 'Isolation Sherwani', 'Groom Wear', 2500.00, 30, true)
  RETURNING id INTO v_prod_id;

  -- Staff issues 4 stamps to Customer A, 1 active + 1 refunded stamp to Customer B
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);
  PERFORM set_config('role', 'authenticated', true);

  FOR v_i IN 1..4 LOOP
    PERFORM public.verify_and_record_purchase(
      v_cust_a_id, 'ISO-A-' || v_i, v_bill_date, 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
    );
  END LOOP;

  -- Redeem Customer A's 3-stamp reward so Customer A also has a redemption record
  PERFORM public.redeem_customer_reward(
    (SELECT id FROM public.customer_rewards WHERE customer_id = v_cust_a_id LIMIT 1),
    'Customer A counter handover'
  );

  PERFORM public.verify_and_record_purchase(
    v_cust_b_id, 'ISO-B-1', v_bill_date, 'card',
    jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
  );

  v_ref_res := public.verify_and_record_purchase(
    v_cust_b_id, 'ISO-B-REF', v_bill_date, 'cash',
    jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
  );
  PERFORM public.reverse_purchase((v_ref_res ->> 'purchase_id')::UUID, 'refunded', 'Customer B returned item');

  -- 2. Authenticate as Customer A: must see ONLY Customer A's 4 stamps, bills & redemption
  PERFORM set_config('request.jwt.claim.sub', v_cust_a_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_a_id::TEXT, 'role', 'authenticated')::TEXT, true);

  v_passport_a := public.get_my_loyalty_passport();

  IF (v_passport_a ->> 'customer_id')::UUID <> v_cust_a_id
     OR (v_passport_a ->> 'total_valid_stamps')::INTEGER <> 4
     OR (v_passport_a ->> 'card_stamps')::INTEGER <> 4
     OR (v_passport_a ->> 'next_milestone')::INTEGER <> 6
     OR (v_passport_a ->> 'stamps_to_next_milestone')::INTEGER <> 2 THEN
    RAISE EXCEPTION 'FAIL Cust A summary mismatch: %', v_passport_a;
  END IF;

  IF jsonb_array_length(v_passport_a -> 'stamps') <> 4
     OR jsonb_array_length(v_passport_a -> 'purchases') <> 4
     OR jsonb_array_length(v_passport_a -> 'redemptions') <> 1 THEN
    RAISE EXCEPTION 'FAIL Cust A record counts mismatch: %', v_passport_a;
  END IF;

  IF v_passport_a::TEXT LIKE '%ISO-B-%' THEN
    RAISE EXCEPTION 'FAIL Isolation A: Customer B bill reference leaked into Customer A passport.';
  END IF;

  -- Verify Customer A's 3-stamp reward shows redeemed, 6 & 9 locked
  IF (v_passport_a -> 'milestones' -> 0 ->> 'is_redeemed')::BOOLEAN IS NOT TRUE
     OR (v_passport_a -> 'milestones' -> 1 ->> 'is_unlocked')::BOOLEAN IS TRUE THEN
    RAISE EXCEPTION 'FAIL Cust A milestone states mismatch: %', v_passport_a -> 'milestones';
  END IF;

  -- Direct table RLS checks as Customer A against Customer B rows
  SELECT COUNT(*)::INTEGER INTO v_leaked_cnt
  FROM public.stamps WHERE customer_id = v_cust_b_id;
  IF v_leaked_cnt <> 0 THEN RAISE EXCEPTION 'FAIL RLS A->B stamps'; END IF;

  SELECT COUNT(*)::INTEGER INTO v_leaked_cnt
  FROM public.purchases WHERE customer_id = v_cust_b_id;
  IF v_leaked_cnt <> 0 THEN RAISE EXCEPTION 'FAIL RLS A->B purchases'; END IF;

  SELECT COUNT(*)::INTEGER INTO v_leaked_cnt
  FROM public.customer_rewards WHERE customer_id = v_cust_b_id;
  IF v_leaked_cnt <> 0 THEN RAISE EXCEPTION 'FAIL RLS A->B customer_rewards'; END IF;

  SELECT COUNT(*)::INTEGER INTO v_leaked_cnt
  FROM public.redemptions WHERE customer_id = v_cust_b_id;
  IF v_leaked_cnt <> 0 THEN RAISE EXCEPTION 'FAIL RLS A->B redemptions'; END IF;

  -- 3. Authenticate as Customer B: must see ONLY Customer B's 1 valid stamp (refunded excluded)
  PERFORM set_config('request.jwt.claim.sub', v_cust_b_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_b_id::TEXT, 'role', 'authenticated')::TEXT, true);

  v_passport_b := public.get_my_loyalty_passport();

  IF (v_passport_b ->> 'customer_id')::UUID <> v_cust_b_id
     OR (v_passport_b ->> 'total_valid_stamps')::INTEGER <> 1
     OR (v_passport_b ->> 'card_stamps')::INTEGER <> 1
     OR (v_passport_b ->> 'next_milestone')::INTEGER <> 3
     OR (v_passport_b ->> 'stamps_to_next_milestone')::INTEGER <> 2 THEN
    RAISE EXCEPTION 'FAIL Cust B summary mismatch: %', v_passport_b;
  END IF;

  IF v_passport_b::TEXT LIKE '%ISO-A-%' THEN
    RAISE EXCEPTION 'FAIL Isolation B: Customer A bill reference leaked into Customer B passport.';
  END IF;

  IF jsonb_array_length(v_passport_b -> 'redemptions') <> 0 THEN
    RAISE EXCEPTION 'FAIL Isolation B: Customer A redemption leaked into Customer B.';
  END IF;

  IF (v_passport_b -> 'milestones' -> 0 ->> 'is_unlocked')::BOOLEAN IS TRUE THEN
    RAISE EXCEPTION 'FAIL Cust B: 3-stamp milestone should still be locked at 1 stamp.';
  END IF;

  -- Direct table RLS checks as Customer B against Customer A rows
  SELECT COUNT(*)::INTEGER INTO v_leaked_cnt
  FROM public.stamps WHERE customer_id = v_cust_a_id;
  IF v_leaked_cnt <> 0 THEN RAISE EXCEPTION 'FAIL RLS B->A stamps'; END IF;

  SELECT COUNT(*)::INTEGER INTO v_leaked_cnt
  FROM public.purchases WHERE customer_id = v_cust_a_id;
  IF v_leaked_cnt <> 0 THEN RAISE EXCEPTION 'FAIL RLS B->A purchases'; END IF;

  SELECT COUNT(*)::INTEGER INTO v_leaked_cnt
  FROM public.customer_rewards WHERE customer_id = v_cust_a_id;
  IF v_leaked_cnt <> 0 THEN RAISE EXCEPTION 'FAIL RLS B->A customer_rewards'; END IF;

  SELECT COUNT(*)::INTEGER INTO v_leaked_cnt
  FROM public.redemptions WHERE customer_id = v_cust_a_id;
  IF v_leaked_cnt <> 0 THEN RAISE EXCEPTION 'FAIL RLS B->A redemptions'; END IF;

  -- 4. Staff issues 2 more stamps to Customer B -> Customer B refreshes and sees 3 valid stamps & unlocked GIFT
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);

  FOR v_i IN 2..3 LOOP
    PERFORM public.verify_and_record_purchase(
      v_cust_b_id, 'ISO-B-' || v_i, v_bill_date, 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
    );
  END LOOP;

  PERFORM set_config('request.jwt.claim.sub', v_cust_b_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_b_id::TEXT, 'role', 'authenticated')::TEXT, true);

  v_passport_b := public.get_my_loyalty_passport();
  IF (v_passport_b ->> 'total_valid_stamps')::INTEGER <> 3
     OR (v_passport_b ->> 'next_milestone')::INTEGER <> 6
     OR (v_passport_b -> 'milestones' -> 0 ->> 'is_available_to_claim')::BOOLEAN IS NOT TRUE
     OR NULLIF(v_passport_b -> 'milestones' -> 0 ->> 'voucher_code', '') IS NULL THEN
    RAISE EXCEPTION 'FAIL Stamp Issuance Refresh: Customer B passport did not reflect 3rd stamp: %', v_passport_b;
  END IF;

  -- 5. Anon cannot execute get_my_loyalty_passport
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '{}', true);
  PERFORM set_config('role', 'anon', true);

  BEGIN
    PERFORM public.get_my_loyalty_passport();
    RAISE EXCEPTION 'FAIL ANON: anon called get_my_loyalty_passport.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

ROLLBACK;

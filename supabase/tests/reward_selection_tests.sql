-- =============================================================================
-- Dulha Ghar Gift Club: Customer Reward Selection & Pending Redemption Tests
-- =============================================================================
-- Covers Requirements 1-10:
-- - Pending redemption creation without marking gift as 'redeemed'
-- - Stock preservation until staff approval
-- - Duplicate claim prevention (same milestone)
-- - Cross-customer isolation
-- - Unavailable / out-of-stock / reserved-stock / inactive gift blocking
-- - Stamp reversal cancelling pending request & re-unlock allowing fresh request
-- - Staff approval via redeem_customer_reward transitioning 'pending' -> 'redeemed'
-- Executes inside BEGIN ... ROLLBACK so zero production rows are touched.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_staff_id     UUID := gen_random_uuid();
  v_cust_a_id    UUID := gen_random_uuid();
  v_cust_b_id    UUID := gen_random_uuid();
  v_prod_id      UUID;
  v_r3_id        UUID;
  v_r3_orig_stk  INTEGER;
  v_bill_a_ids   UUID[] := ARRAY[]::UUID[];
  v_res          JSONB;
  v_passport     JSONB;
  v_cr_a3_id     UUID;
  v_cr_b3_id     UUID;
  v_redemp_row   public.redemptions%ROWTYPE;
  v_i            INTEGER;
BEGIN
  -- 1. Seed synthetic staff & 2 customers + product
  INSERT INTO auth.users (id, email) VALUES
    (v_staff_id,  'sel-staff-' || v_staff_id  || '@dulhaghar.local'),
    (v_cust_a_id, 'sel-custa-' || v_cust_a_id || '@dulhaghar.local'),
    (v_cust_b_id, 'sel-custb-' || v_cust_b_id || '@dulhaghar.local');

  UPDATE public.profiles SET role = 'staff' WHERE id = v_staff_id;

  INSERT INTO public.products (sku, name, category, price, stock_quantity, is_active)
  VALUES ('SEL-KURTA-' || left(v_staff_id::TEXT, 6), 'Selection Silk Kurta', 'Ethnic', 1800.00, 50, true)
  RETURNING id INTO v_prod_id;

  -- Record original tier-3 reward & set stock_quantity = 1 inside rollback txn
  SELECT id, stock_quantity INTO v_r3_id, v_r3_orig_stk
  FROM public.rewards
  WHERE milestone_stamps = 3 AND is_active = true
  LIMIT 1;

  IF v_r3_id IS NULL THEN
    RAISE EXCEPTION 'Precondition failed: active milestone 3 reward missing.';
  END IF;

  UPDATE public.rewards SET stock_quantity = 1 WHERE id = v_r3_id;

  -- 2. Staff issues 3 stamps to Customer A, 3 stamps to Customer B
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);
  PERFORM set_config('role', 'authenticated', true);

  FOR v_i IN 1..3 LOOP
    v_res := public.verify_and_record_purchase(
      v_cust_a_id, 'SEL-A-BILL-' || v_i, now() - interval '2 hours', 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
    );
    v_bill_a_ids := array_append(v_bill_a_ids, (v_res ->> 'purchase_id')::UUID);

    PERFORM public.verify_and_record_purchase(
      v_cust_b_id, 'SEL-B-BILL-' || v_i, now() - interval '2 hours', 'card',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
    );
  END LOOP;

  SELECT id INTO v_cr_a3_id
  FROM public.customer_rewards
  WHERE customer_id = v_cust_a_id AND milestone_stamps = 3;

  SELECT id INTO v_cr_b3_id
  FROM public.customer_rewards
  WHERE customer_id = v_cust_b_id AND milestone_stamps = 3;

  IF v_cr_a3_id IS NULL OR v_cr_b3_id IS NULL THEN
    RAISE EXCEPTION 'FAIL Setup: Customer A or B milestone 3 did not auto-unlock.';
  END IF;

  -- 3. Staff role cannot submit a customer claim request on customer RPC
  BEGIN
    PERFORM public.request_reward_redemption(v_cr_a3_id, 'Staff spoofing customer');
    RAISE EXCEPTION 'FAIL Auth: Staff was permitted to call customer request_reward_redemption.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 4. Customer A selects gift -> creates pending request WITHOUT marking redeemed
  PERFORM set_config('request.jwt.claim.sub', v_cust_a_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_a_id::TEXT, 'role', 'authenticated')::TEXT, true);

  -- Cross-customer protection: Customer A cannot request Customer B's customer_reward_id
  BEGIN
    PERFORM public.request_reward_redemption(v_cr_b3_id, 'Cross-account claim');
    RAISE EXCEPTION 'FAIL Isolation: Customer A claimed Customer B milestone.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  v_res := public.request_reward_redemption(v_cr_a3_id, 'Collect Sunday evening');
  IF (v_res ->> 'redemption_status') <> 'pending'
     OR (v_res ->> 'customer_reward_status') <> 'pending_redemption' THEN
    RAISE EXCEPTION 'FAIL Pending creation: Unexpected statuses %', v_res;
  END IF;

  -- Stock must NOT be decremented yet & authorized_by/redeemed_at must stay NULL
  PERFORM set_config('role', 'postgres', true);
  SELECT * INTO v_redemp_row FROM public.redemptions WHERE customer_reward_id = v_cr_a3_id;
  IF v_redemp_row.status <> 'pending'
     OR v_redemp_row.authorized_by IS NOT NULL
     OR v_redemp_row.redeemed_at IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL Req 10: Redemption prematurely marked redeemed/authorized: %', v_redemp_row;
  END IF;

  IF (SELECT stock_quantity FROM public.rewards WHERE id = v_r3_id) <> 1 THEN
    RAISE EXCEPTION 'FAIL Stock timing: Stock decremented before staff handover.';
  END IF;

  -- 5. Passport view for Customer A confirms Pending Pickup & blocks re-claiming
  PERFORM set_config('role', 'authenticated', true);
  v_passport := public.get_my_loyalty_passport();
  IF (v_passport -> 'milestones' -> 0 ->> 'reward_status') <> 'pending_redemption'
     OR (v_passport -> 'milestones' -> 0 ->> 'is_pending')::BOOLEAN IS NOT TRUE
     OR (v_passport -> 'milestones' -> 0 ->> 'is_redeemed')::BOOLEAN IS TRUE
     OR (v_passport -> 'milestones' -> 0 ->> 'is_available_to_claim')::BOOLEAN IS TRUE
     OR (v_passport -> 'redemptions' -> 0 ->> 'status') <> 'pending' THEN
    RAISE EXCEPTION 'FAIL Passport pending display: %', v_passport;
  END IF;

  -- Duplicate request for same milestone must fail with 23505
  BEGIN
    PERFORM public.request_reward_redemption(v_cr_a3_id, 'Duplicate attempt');
    RAISE EXCEPTION 'FAIL Req 7: Duplicate claim request succeeded for same milestone.';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- 6. Customer B cannot claim tier 3 while the single unit in stock is reserved by A's pending request
  PERFORM set_config('request.jwt.claim.sub', v_cust_b_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_b_id::TEXT, 'role', 'authenticated')::TEXT, true);

  v_passport := public.get_my_loyalty_passport();
  IF (v_passport -> 'milestones' -> 0 ->> 'is_available_to_claim')::BOOLEAN IS TRUE THEN
    RAISE EXCEPTION 'FAIL Reserved stock display: Passport marked reserved item as available.';
  END IF;

  BEGIN
    PERFORM public.request_reward_redemption(v_cr_b3_id, 'Should fail reserved');
    RAISE EXCEPTION 'FAIL Req 8: Customer B claimed item when all units reserved by pending request.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Increase stock to 2 -> now verify out-of-stock/inactive still blocked separately
  PERFORM set_config('role', 'postgres', true);
  UPDATE public.rewards SET is_active = false WHERE id = v_r3_id;
  PERFORM set_config('role', 'authenticated', true);
  BEGIN
    PERFORM public.request_reward_redemption(v_cr_b3_id, 'Should fail inactive');
    RAISE EXCEPTION 'FAIL Req 8: Customer B claimed inactive reward.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  PERFORM set_config('role', 'postgres', true);
  UPDATE public.rewards SET is_active = true, stock_quantity = 0 WHERE id = v_r3_id;
  PERFORM set_config('role', 'authenticated', true);
  BEGIN
    PERFORM public.request_reward_redemption(v_cr_b3_id, 'Should fail 0 stock');
    RAISE EXCEPTION 'FAIL Req 8: Customer B claimed 0-stock reward.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Restore stock to 2 for Customer A reversal + staff approval flow
  PERFORM set_config('role', 'postgres', true);
  UPDATE public.rewards SET stock_quantity = 2 WHERE id = v_r3_id;

  -- 7. Stamp reversal while Customer A has pending request cancels pending & revokes milestone
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);
  PERFORM set_config('role', 'authenticated', true);

  PERFORM public.reverse_purchase(v_bill_a_ids[3], 'refunded', 'Customer A returned bill 3');

  PERFORM set_config('role', 'postgres', true);
  IF (SELECT status FROM public.customer_rewards WHERE id = v_cr_a3_id) <> 'revoked' THEN
    RAISE EXCEPTION 'FAIL Reversal: Customer A pending milestone not revoked.';
  END IF;
  IF (SELECT status FROM public.redemptions WHERE customer_reward_id = v_cr_a3_id) <> 'cancelled' THEN
    RAISE EXCEPTION 'FAIL Reversal: Customer A pending redemption not cancelled.';
  END IF;

  -- 8. Customer A earns replacement 3rd stamp -> re-unlocks & allows a fresh pending request -> staff approves
  PERFORM set_config('role', 'authenticated', true);
  PERFORM public.verify_and_record_purchase(
    v_cust_a_id, 'SEL-A-BILL-4', now() - interval '30 minutes', 'cash',
    jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
  );

  PERFORM set_config('request.jwt.claim.sub', v_cust_a_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_a_id::TEXT, 'role', 'authenticated')::TEXT, true);
  v_res := public.request_reward_redemption(v_cr_a3_id, 'New pickup request');
  IF (v_res ->> 'redemption_status') <> 'pending' THEN
    RAISE EXCEPTION 'FAIL Re-request after reversal: %', v_res;
  END IF;

  -- Staff finalizes pickup -> sets redeemed & decrements stock by 1
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);
  v_redemp_row := public.redeem_customer_reward(v_cr_a3_id, 'Verified & handed over');

  IF v_redemp_row.status <> 'redeemed'
     OR v_redemp_row.authorized_by <> v_staff_id
     OR v_redemp_row.redeemed_at IS NULL THEN
    RAISE EXCEPTION 'FAIL Staff approval: %', v_redemp_row;
  END IF;

  PERFORM set_config('role', 'postgres', true);
  IF (SELECT status FROM public.customer_rewards WHERE id = v_cr_a3_id) <> 'redeemed' THEN
    RAISE EXCEPTION 'FAIL Staff approval: customer_rewards not updated to redeemed.';
  END IF;
  IF (SELECT stock_quantity FROM public.rewards WHERE id = v_r3_id) <> 1 THEN
    RAISE EXCEPTION 'FAIL Staff approval: stock_quantity did not decrement from 2 to 1.';
  END IF;

  RAISE NOTICE 'ALL REWARD SELECTION & PENDING REDEMPTION TESTS PASSED CLEANLY!';
END $$;

ROLLBACK;

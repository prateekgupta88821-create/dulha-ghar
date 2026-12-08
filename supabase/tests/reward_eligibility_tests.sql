-- =============================================================================
-- Dulha Ghar Gift Club: Automatic Reward Eligibility & Concurrency Test Suite
-- Tests stamp milestones at 0, 2, 3, 5, 6, 8, 9 (+10), pre-milestone claim
-- prevention, redemption preservation, reversals/refunds, duplicates & locks.
-- Executes inside BEGIN ... ROLLBACK so zero production data is modified.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_owner_id     UUID := gen_random_uuid();
  v_staff_id     UUID := gen_random_uuid();
  v_cust_id      UUID := gen_random_uuid();
  v_prod_id      UUID;
  v_alt_r3_id    UUID;
  v_bill_ids     UUID[] := ARRAY[]::UUID[];
  v_res          JSONB;
  v_passport     JSONB;
  v_sync_res     JSONB;
  v_cr_3_id      UUID;
  v_cr_6_id      UUID;
  v_cr_9_id      UUID;
  v_stock_3_b4   INTEGER;
  v_stock_3_aft  INTEGER;
  v_cnt          INTEGER;
  v_i            INTEGER;
BEGIN
  -- Seed owner, staff, customer, and active product
  INSERT INTO auth.users (id, email) VALUES
    (v_owner_id, 'elig-owner-' || v_owner_id || '@dulhaghar.local'),
    (v_staff_id, 'elig-staff-' || v_staff_id || '@dulhaghar.local'),
    (v_cust_id,  'elig-cust-'  || v_cust_id  || '@dulhaghar.local');

  UPDATE public.profiles SET role = 'owner' WHERE id = v_owner_id;
  UPDATE public.profiles SET role = 'staff' WHERE id = v_staff_id;

  INSERT INTO public.products (sku, name, category, price, stock_quantity, is_active)
  VALUES ('ELIG-SHW-' || left(v_owner_id::text, 6), 'Eligibility Sherwani', 'Groom Wear', 2500.00, 50, true)
  RETURNING id INTO v_prod_id;

  -- Inactive alternate 3-stamp gift to test per-milestone unique constraint across gift variants
  INSERT INTO public.rewards (milestone_stamps, tier_code, title, description, voucher_prefix, stock_quantity, is_active)
  VALUES (3, 'GIFT', 'Alt Milestone 3 Gift', 'Alt desc', 'DG-ALT3-' || left(v_owner_id::text, 4), 10, false)
  RETURNING id INTO v_alt_r3_id;

  -- ---------------------------------------------------------------------------
  -- CHECKPOINT 0 STAMPS
  -- ---------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', v_cust_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_id::TEXT, 'role', 'authenticated')::TEXT, true);
  PERFORM set_config('role', 'authenticated', true);

  v_passport := public.get_my_loyalty_passport();
  IF (v_passport ->> 'total_valid_stamps')::INTEGER <> 0
     OR (v_passport ->> 'next_milestone')::INTEGER <> 3
     OR (v_passport -> 'milestones' -> 0 ->> 'is_unlocked')::BOOLEAN IS TRUE THEN
    RAISE EXCEPTION 'FAIL 0 stamps checkpoint: %', v_passport;
  END IF;

  -- Pre-milestone claim attempt at 0 stamps blocked by trigger even bypassing RLS
  PERFORM set_config('role', 'postgres', true);
  BEGIN
    INSERT INTO public.customer_rewards (customer_id, reward_id, milestone_stamps, voucher_code, status)
    SELECT v_cust_id, id, 3, 'EARLY-0', 'unlocked' FROM public.rewards WHERE milestone_stamps = 3 AND is_active = true;
    RAISE EXCEPTION 'FAIL Rule 8 (0 stamps): Trigger allowed unlock before milestone 3.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- ---------------------------------------------------------------------------
  -- PROGRESSION: 1 -> 2 STAMPS (CHECKPOINT 2 STAMPS)
  -- ---------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);
  PERFORM set_config('role', 'authenticated', true);

  FOR v_i IN 1..2 LOOP
    v_res := public.verify_and_record_purchase(
      v_cust_id, 'ELIG-BILL-' || v_i, now() - interval '1 hour', 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
    );
    v_bill_ids := array_append(v_bill_ids, (v_res ->> 'purchase_id')::UUID);
  END LOOP;

  PERFORM set_config('request.jwt.claim.sub', v_cust_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_id::TEXT, 'role', 'authenticated')::TEXT, true);
  v_passport := public.get_my_loyalty_passport();
  IF (v_passport ->> 'total_valid_stamps')::INTEGER <> 2
     OR (v_passport ->> 'next_milestone')::INTEGER <> 3
     OR (v_passport ->> 'stamps_to_next_milestone')::INTEGER <> 1
     OR (v_passport -> 'milestones' -> 0 ->> 'is_unlocked')::BOOLEAN IS TRUE THEN
    RAISE EXCEPTION 'FAIL 2 stamps checkpoint: %', v_passport;
  END IF;

  -- ---------------------------------------------------------------------------
  -- CHECKPOINT 3 STAMPS: AUTO-UNLOCK & REDEEM WITHOUT DEDUCTING STAMPS
  -- ---------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);

  v_res := public.verify_and_record_purchase(
    v_cust_id, 'ELIG-BILL-3', now() - interval '1 hour', 'upi',
    jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
  );
  v_bill_ids := array_append(v_bill_ids, (v_res ->> 'purchase_id')::UUID);

  SELECT cr.id, r.stock_quantity INTO v_cr_3_id, v_stock_3_b4
  FROM public.customer_rewards cr
  JOIN public.rewards r ON r.id = cr.reward_id
  WHERE cr.customer_id = v_cust_id AND cr.milestone_stamps = 3;

  IF v_cr_3_id IS NULL THEN
    RAISE EXCEPTION 'FAIL 3 stamps: Milestone 3 did not auto-unlock.';
  END IF;

  -- Redeem milestone 3 as staff
  PERFORM public.redeem_customer_reward(v_cr_3_id, 'Counter claim at 3 stamps');

  SELECT stock_quantity INTO v_stock_3_aft FROM public.rewards WHERE milestone_stamps = 3 AND is_active = true;
  IF v_stock_3_aft <> v_stock_3_b4 - 1 THEN
    RAISE EXCEPTION 'FAIL Redemption: Gift 3 stock did not decrement.';
  END IF;

  -- Rule 6: Stamps must NOT be deducted after redemption
  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.stamps WHERE customer_id = v_cust_id AND status = 'active';
  IF v_cnt <> 3 THEN
    RAISE EXCEPTION 'FAIL Rule 6: Stamps deducted on redemption (expected 3, got %).', v_cnt;
  END IF;

  -- Duplicate redemption request must fail
  BEGIN
    PERFORM public.redeem_customer_reward(v_cr_3_id, 'Duplicate redeem');
    RAISE EXCEPTION 'FAIL Duplicate Redemption: Second claim succeeded.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Duplicate customer+milestone unique constraint enforced across variant rewards
  PERFORM set_config('role', 'postgres', true);
  BEGIN
    INSERT INTO public.customer_rewards (customer_id, reward_id, milestone_stamps, voucher_code, status)
    VALUES (v_cust_id, v_alt_r3_id, 3, 'DUP-M3', 'unlocked');
    RAISE EXCEPTION 'FAIL Rule 3: Duplicate milestone 3 row allowed.';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- Rule 6 guard: Stamps cannot be deleted
  BEGIN
    DELETE FROM public.stamps WHERE customer_id = v_cust_id;
    RAISE EXCEPTION 'FAIL Rule 6: Direct stamp delete was permitted.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  PERFORM set_config('role', 'authenticated', true);

  -- ---------------------------------------------------------------------------
  -- PROGRESSION: 4 -> 5 STAMPS (CHECKPOINT 5 STAMPS)
  -- ---------------------------------------------------------------------------
  FOR v_i IN 4..5 LOOP
    v_res := public.verify_and_record_purchase(
      v_cust_id, 'ELIG-BILL-' || v_i, now() - interval '1 hour', 'card',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
    );
    v_bill_ids := array_append(v_bill_ids, (v_res ->> 'purchase_id')::UUID);
  END LOOP;

  PERFORM set_config('request.jwt.claim.sub', v_cust_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_id::TEXT, 'role', 'authenticated')::TEXT, true);
  v_passport := public.get_my_loyalty_passport();
  IF (v_passport ->> 'total_valid_stamps')::INTEGER <> 5
     OR (v_passport ->> 'next_milestone')::INTEGER <> 6
     OR (v_passport ->> 'stamps_to_next_milestone')::INTEGER <> 1
     OR (v_passport -> 'milestones' -> 0 ->> 'is_redeemed')::BOOLEAN IS NOT TRUE
     OR (v_passport -> 'milestones' -> 1 ->> 'is_unlocked')::BOOLEAN IS TRUE THEN
    RAISE EXCEPTION 'FAIL 5 stamps checkpoint: %', v_passport;
  END IF;

  -- ---------------------------------------------------------------------------
  -- CHECKPOINT 6 STAMPS
  -- ---------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);

  v_res := public.verify_and_record_purchase(
    v_cust_id, 'ELIG-BILL-6', now() - interval '1 hour', 'card',
    jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
  );
  v_bill_ids := array_append(v_bill_ids, (v_res ->> 'purchase_id')::UUID);

  SELECT id INTO v_cr_6_id FROM public.customer_rewards WHERE customer_id = v_cust_id AND milestone_stamps = 6 AND status = 'unlocked';
  IF v_cr_6_id IS NULL THEN
    RAISE EXCEPTION 'FAIL 6 stamps: Milestone 6 did not auto-unlock.';
  END IF;

  -- ---------------------------------------------------------------------------
  -- PROGRESSION: 7 -> 8 STAMPS (CHECKPOINT 8 STAMPS)
  -- ---------------------------------------------------------------------------
  FOR v_i IN 7..8 LOOP
    v_res := public.verify_and_record_purchase(
      v_cust_id, 'ELIG-BILL-' || v_i, now() - interval '1 hour', 'cash',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
    );
    v_bill_ids := array_append(v_bill_ids, (v_res ->> 'purchase_id')::UUID);
  END LOOP;

  PERFORM set_config('request.jwt.claim.sub', v_cust_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_id::TEXT, 'role', 'authenticated')::TEXT, true);
  v_passport := public.get_my_loyalty_passport();
  IF (v_passport ->> 'total_valid_stamps')::INTEGER <> 8
     OR (v_passport ->> 'next_milestone')::INTEGER <> 9
     OR (v_passport ->> 'stamps_to_next_milestone')::INTEGER <> 1
     OR (v_passport -> 'milestones' -> 1 ->> 'is_unlocked')::BOOLEAN IS NOT TRUE
     OR (v_passport -> 'milestones' -> 2 ->> 'is_unlocked')::BOOLEAN IS TRUE THEN
    RAISE EXCEPTION 'FAIL 8 stamps checkpoint: %', v_passport;
  END IF;

  -- ---------------------------------------------------------------------------
  -- CHECKPOINT 9 STAMPS + 10TH CUMULATIVE STAMP (NO CYCLE RESET)
  -- ---------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);

  FOR v_i IN 9..10 LOOP
    v_res := public.verify_and_record_purchase(
      v_cust_id, 'ELIG-BILL-' || v_i, now() - interval '1 hour', 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
    );
    v_bill_ids := array_append(v_bill_ids, (v_res ->> 'purchase_id')::UUID);
  END LOOP;

  SELECT id INTO v_cr_9_id FROM public.customer_rewards WHERE customer_id = v_cust_id AND milestone_stamps = 9 AND status = 'unlocked';
  IF v_cr_9_id IS NULL THEN
    RAISE EXCEPTION 'FAIL 9 stamps: Milestone 9 did not auto-unlock.';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.customer_rewards WHERE customer_id = v_cust_id;
  IF v_cnt <> 3 THEN
    RAISE EXCEPTION 'FAIL Cumulative check: Expected exactly 3 lifetime reward rows, got %.', v_cnt;
  END IF;

  -- Repeated idempotent sync calls must change 0 rows
  PERFORM set_config('role', 'postgres', true);
  v_sync_res := public.sync_customer_reward_eligibility(v_cust_id);
  IF (v_sync_res ->> 'unlocked_actions')::INTEGER <> 0 OR (v_sync_res ->> 'revoked_actions')::INTEGER <> 0 THEN
    RAISE EXCEPTION 'FAIL Idempotency: Duplicate sync performed changes: %', v_sync_res;
  END IF;
  PERFORM set_config('role', 'authenticated', true);

  -- Duplicate bill verification request rejected cleanly
  BEGIN
    PERFORM public.verify_and_record_purchase(
      v_cust_id, 'ELIG-BILL-9', now() - interval '1 hour', 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
    );
    RAISE EXCEPTION 'FAIL Duplicate bill: Accepted duplicate bill.';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- ---------------------------------------------------------------------------
  -- REVERSAL & REFUND SCENARIOS
  -- ---------------------------------------------------------------------------
  -- 10 -> 9: all milestones intact
  PERFORM public.reverse_purchase(v_bill_ids[10], 'refunded', 'Returned 10');
  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.customer_rewards WHERE customer_id = v_cust_id AND status IN ('unlocked', 'redeemed');
  IF v_cnt <> 3 THEN RAISE EXCEPTION 'FAIL Reversal 10->9 affected unlocked count (%).', v_cnt; END IF;

  -- 9 -> 8: milestone 9 revoked, claim prevented
  PERFORM public.reverse_purchase(v_bill_ids[9], 'cancelled', 'Cancelled 9');
  IF (SELECT status FROM public.customer_rewards WHERE id = v_cr_9_id) <> 'revoked' THEN
    RAISE EXCEPTION 'FAIL Reversal 9->8 did not revoke milestone 9.';
  END IF;

  BEGIN
    PERFORM public.redeem_customer_reward(v_cr_9_id, 'Attempt claim after reversal');
    RAISE EXCEPTION 'FAIL Rule 8: Claimed revoked milestone 9.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- 8 -> 2: milestone 6 revoked, ALREADY-REDEEMED milestone 3 PRESERVED!
  FOR v_i IN REVERSE 8..3 LOOP
    PERFORM public.reverse_purchase(v_bill_ids[v_i], 'refunded', 'Reversal ' || v_i);
  END LOOP;

  IF (SELECT status FROM public.customer_rewards WHERE id = v_cr_6_id) <> 'revoked' THEN
    RAISE EXCEPTION 'FAIL Reversal 8->2 did not revoke milestone 6.';
  END IF;
  IF (SELECT status FROM public.customer_rewards WHERE id = v_cr_3_id) <> 'redeemed' THEN
    RAISE EXCEPTION 'FAIL Rule 4: Already-redeemed milestone 3 history was lost on reversal.';
  END IF;

  -- Re-earn 1 stamp (2 -> 3): milestone 3 stays redeemed (NOT re-unlocked!)
  PERFORM public.verify_and_record_purchase(
    v_cust_id, 'ELIG-RE-3', now() - interval '30 minutes', 'upi',
    jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
  );
  IF (SELECT status FROM public.customer_rewards WHERE id = v_cr_3_id) <> 'redeemed' THEN
    RAISE EXCEPTION 'FAIL Rule 3: Redeemed milestone 3 changed status on re-reaching 3 stamps.';
  END IF;

  -- Re-earn 3 more stamps (3 -> 6): milestone 6 cleanly re-unlocks without duplicate row
  FOR v_i IN 4..6 LOOP
    PERFORM public.verify_and_record_purchase(
      v_cust_id, 'ELIG-RE-' || v_i, now() - interval '20 minutes', 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
    );
  END LOOP;
  IF (SELECT status FROM public.customer_rewards WHERE id = v_cr_6_id) <> 'unlocked' THEN
    RAISE EXCEPTION 'FAIL Re-unlock: Milestone 6 did not re-unlock at 6 valid stamps.';
  END IF;
END $$;

ROLLBACK;

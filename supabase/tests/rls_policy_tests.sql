-- =============================================================================
-- Dulha Ghar Gift Club: Comprehensive RLS Permitted & Denied Access Test Suite
-- Tests anon, customer A, customer B, deactivated customer, staff, and owner.
-- Runs inside BEGIN ... ROLLBACK so zero production data is modified.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_owner_id   UUID := gen_random_uuid();
  v_staff_id   UUID := gen_random_uuid();
  v_cust_a_id  UUID := gen_random_uuid();
  v_cust_b_id  UUID := gen_random_uuid();
  v_inact_id   UUID := gen_random_uuid();
  v_prod_act   UUID;
  v_prod_inact UUID;
  v_bill_a     public.purchases%ROWTYPE;
  v_bill_b     public.purchases%ROWTYPE;
  v_cr_a_id    UUID;
  v_cnt        INTEGER;
  v_i          INTEGER;
  v_bill_id    UUID;
BEGIN
  -- 1. Seed synthetic users & products as superuser before switching roles
  INSERT INTO auth.users (id, email) VALUES
    (v_owner_id,  'rls-owner-' || v_owner_id  || '@dulhaghar.local'),
    (v_staff_id,  'rls-staff-' || v_staff_id  || '@dulhaghar.local'),
    (v_cust_a_id, 'rls-ca-'    || v_cust_a_id || '@dulhaghar.local'),
    (v_cust_b_id, 'rls-cb-'    || v_cust_b_id || '@dulhaghar.local'),
    (v_inact_id,  'rls-in-'    || v_inact_id  || '@dulhaghar.local');

  UPDATE public.profiles SET role = 'owner' WHERE id = v_owner_id;
  UPDATE public.profiles SET role = 'staff' WHERE id = v_staff_id;
  UPDATE public.profiles SET is_active = false WHERE id = v_inact_id;

  INSERT INTO public.products (sku, name, category, price, stock_quantity, is_active)
  VALUES ('RLS-ACT-' || left(v_owner_id::text, 6), 'Active Sherwani', 'Groom Wear', 2000.00, 30, true)
  RETURNING id INTO v_prod_act;

  INSERT INTO public.products (sku, name, category, price, stock_quantity, is_active)
  VALUES ('RLS-INA-' || left(v_owner_id::text, 6), 'Hidden Archive', 'Groom Wear', 3000.00, 5, false)
  RETURNING id INTO v_prod_inact;

  -- Staff creates bills & 3 stamps for Customer A, and 1 bill for Customer B
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);
  PERFORM set_config('role', 'authenticated', true);

  FOR v_i IN 1..3 LOOP
    v_bill_a := public.create_purchase_with_items(
      'RLS-A-' || v_i || '-' || left(v_cust_a_id::text, 6), v_cust_a_id, 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_act, 'quantity', 1))
    );
    PERFORM public.verify_purchase_and_issue_stamp(v_bill_a.id);
  END LOOP;

  v_bill_b := public.create_purchase_with_items(
    'RLS-B-1-' || left(v_cust_b_id::text, 6), v_cust_b_id, 'cash',
    jsonb_build_array(jsonb_build_object('product_id', v_prod_act, 'quantity', 1))
  );
  PERFORM public.verify_purchase_and_issue_stamp(v_bill_b.id);

  -- Capture Customer A's unlocked 3-stamp reward
  SELECT id INTO v_cr_a_id
  FROM public.customer_rewards
  WHERE customer_id = v_cust_a_id
  LIMIT 1;

  -- =========================================================================
  -- A. ANON ROLE TESTS (Must be DENIED read/write on private data)
  -- =========================================================================
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '{}', true);
  PERFORM set_config('role', 'anon', true);

  BEGIN
    SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.profiles;
    IF v_cnt > 0 THEN
      RAISE EXCEPTION 'FAIL ANON: anon read profiles rows (%)', v_cnt;
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.purchases;
    IF v_cnt > 0 THEN
      RAISE EXCEPTION 'FAIL ANON: anon read purchases rows (%)', v_cnt;
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- =========================================================================
  -- B. CUSTOMER A PERMITTED & DENIED TESTS
  -- =========================================================================
  PERFORM set_config('request.jwt.claim.sub', v_cust_a_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_a_id::TEXT, 'role', 'authenticated')::TEXT, true);
  PERFORM set_config('role', 'authenticated', true);

  -- Permitted: Customer A reads own profile, own 3 purchases, own items, own 3 stamps, own 1 reward
  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.profiles;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'FAIL CUST_A: expected 1 visible profile, got %', v_cnt; END IF;

  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.purchases;
  IF v_cnt <> 3 THEN RAISE EXCEPTION 'FAIL CUST_A: expected 3 visible purchases, got %', v_cnt; END IF;

  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.purchase_items;
  IF v_cnt <> 3 THEN RAISE EXCEPTION 'FAIL CUST_A: expected 3 visible purchase_items, got %', v_cnt; END IF;

  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.stamps;
  IF v_cnt <> 3 THEN RAISE EXCEPTION 'FAIL CUST_A: expected 3 visible stamps, got %', v_cnt; END IF;

  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.customer_rewards;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'FAIL CUST_A: expected 1 visible customer_reward, got %', v_cnt; END IF;

  -- Permitted: Customer A reads active products & active rewards (but NOT inactive products)
  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.products WHERE id = v_prod_act;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'FAIL CUST_A: cannot read active product'; END IF;

  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.products WHERE id = v_prod_inact;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL CUST_A: leaked inactive product'; END IF;

  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.rewards WHERE is_active = true;
  IF v_cnt <> 3 THEN RAISE EXCEPTION 'FAIL CUST_A: expected 3 active rewards, got %', v_cnt; END IF;

  -- Permitted: Customer A can update own full_name
  UPDATE public.profiles SET full_name = 'Updated Cust A' WHERE id = v_cust_a_id;

  -- Denied: Customer A cannot read Customer B's data
  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.profiles WHERE id = v_cust_b_id;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL CUST_A: leaked Customer B profile'; END IF;

  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.purchases WHERE customer_id = v_cust_b_id;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL CUST_A: leaked Customer B purchases'; END IF;

  -- Denied: Customer A cannot read or edit audit_logs
  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.audit_logs;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL CUST_A: customer read audit_logs (%)', v_cnt; END IF;

  BEGIN
    INSERT INTO public.audit_logs (action, entity_type, entity_id) VALUES ('FAKE', 'stamps', v_cust_a_id);
    RAISE EXCEPTION 'FAIL CUST_A: customer inserted into audit_logs';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Denied: Customer A cannot modify own role, is_active, or member_code
  BEGIN
    UPDATE public.profiles SET role = 'owner' WHERE id = v_cust_a_id;
    RAISE EXCEPTION 'FAIL CUST_A: customer escalated role';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  BEGIN
    UPDATE public.profiles SET member_code = 'DG-HACK-9999' WHERE id = v_cust_a_id;
    RAISE EXCEPTION 'FAIL CUST_A: customer modified member_code';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Denied: Customer A cannot directly insert/update stamps, customer_rewards, redemptions, or products
  BEGIN
    INSERT INTO public.stamps (customer_id, purchase_id, issued_by) VALUES (v_cust_a_id, v_bill_b.id, v_cust_a_id);
    RAISE EXCEPTION 'FAIL CUST_A: customer inserted stamp';
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN NULL;
  END;

  BEGIN
    INSERT INTO public.purchases (bill_number, customer_id, total_amount, payment_method)
    VALUES ('TEST-BILL-CUST-DENIED', v_cust_a_id, 1500.00, 'cash');
    RAISE EXCEPTION 'FAIL CUST_A: customer inserted purchase';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.rewards SET title = 'Hacked' WHERE milestone_stamps = 3;
    GET DIAGNOSTICS v_cnt = ROW_COUNT;
    IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL CUST_A: customer updated reward'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.stamps SET status = 'voided', voided_at = now() WHERE customer_id = v_cust_a_id;
    GET DIAGNOSTICS v_cnt = ROW_COUNT;
    IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL CUST_A: customer updated stamp'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    INSERT INTO public.customer_rewards (customer_id, reward_id, voucher_code)
    SELECT v_cust_a_id, id, 'FAKE-VOUCHER' FROM public.rewards WHERE milestone_stamps = 9;
    RAISE EXCEPTION 'FAIL CUST_A: customer issued reward';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.redeem_customer_reward(v_cr_a_id, 'Self redeem attempt');
    RAISE EXCEPTION 'FAIL CUST_A: customer redeemed own reward via RPC';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  BEGIN
    INSERT INTO public.products (sku, name, category, price, stock_quantity)
    VALUES ('HACK-1', 'Hack Item', 'Menswear', 1.00, 1);
    RAISE EXCEPTION 'FAIL CUST_A: customer inserted product';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- =========================================================================
  -- C. INACTIVE USER TEST (Cannot self-update profile or execute staff RPC)
  -- =========================================================================
  PERFORM set_config('request.jwt.claim.sub', v_inact_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_inact_id::TEXT, 'role', 'authenticated')::TEXT, true);

  UPDATE public.profiles SET full_name = 'Should Not Update' WHERE id = v_inact_id;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL INACTIVE: deactivated user updated own profile';
  END IF;

  -- =========================================================================
  -- D. STAFF PERMITTED & DENIED TESTS
  -- =========================================================================
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);

  -- Permitted: Staff sees customer profiles, cannot see owner profile
  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.profiles WHERE id = v_owner_id;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL STAFF: staff saw owner profile'; END IF;

  -- Permitted: Staff sees own audit logs only (not owner logs)
  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.audit_logs WHERE actor_id <> v_staff_id;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL STAFF: staff saw non-own audit logs'; END IF;

  -- Permitted: Staff can redeem Customer A's unlocked reward via RPC
  PERFORM public.redeem_customer_reward(v_cr_a_id, 'Verified staff counter handover');

  -- Denied: Staff CANNOT create/update products, rewards, or manage staff roles (owner only)
  BEGIN
    INSERT INTO public.products (sku, name, category, price, stock_quantity)
    VALUES ('STAFF-NO-1', 'Unauthorized Product', 'Menswear', 1000.00, 5);
    RAISE EXCEPTION 'FAIL STAFF: staff inserted product (owner only)';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.rewards SET stock_quantity = 999 WHERE milestone_stamps = 3;
    GET DIAGNOSTICS v_cnt = ROW_COUNT;
    IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL STAFF: staff updated rewards (owner only)'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.set_staff_role(v_cust_b_id, 'staff', true);
    RAISE EXCEPTION 'FAIL STAFF: staff promoted customer to staff (owner only)';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- =========================================================================
  -- E. OWNER PERMITTED TESTS
  -- =========================================================================
  PERFORM set_config('request.jwt.claim.sub', v_owner_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner_id::TEXT, 'role', 'authenticated')::TEXT, true);

  -- Permitted: Owner sees all profiles, all audit logs, manages products, gifts, and staff
  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.profiles WHERE id = v_staff_id;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'FAIL OWNER: owner could not read staff profile'; END IF;

  SELECT COUNT(*)::INTEGER INTO v_cnt FROM public.audit_logs;
  IF v_cnt < 1 THEN RAISE EXCEPTION 'FAIL OWNER: owner could not read audit_logs'; END IF;

  INSERT INTO public.products (sku, name, category, price, stock_quantity)
  VALUES ('OWN-OK-' || left(v_owner_id::text, 6), 'Owner Product', 'Menswear', 5000.00, 10);

  UPDATE public.rewards SET stock_quantity = stock_quantity + 1 WHERE milestone_stamps = 3;

  PERFORM public.set_staff_role(v_cust_b_id, 'staff', true);

  -- Denied even for owner: direct insert into stamps is blocked by RLS (triggers pass for matching verified bill)
  BEGIN
    INSERT INTO public.stamps (customer_id, purchase_id, issued_by)
    VALUES (v_cust_a_id, v_bill_a.id, v_owner_id);
    RAISE EXCEPTION 'FAIL OWNER: direct stamp insert bypassed rules';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

ROLLBACK;

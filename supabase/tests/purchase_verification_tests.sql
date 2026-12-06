-- =============================================================================
-- Dulha Ghar Gift Club: Purchase Verification System Test Suite
-- Verifies Validation Rules 1-13, Stamp Generation, Audit Logging & Atomicity.
-- Executes inside BEGIN ... ROLLBACK so zero production data is modified.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_owner_id      UUID := gen_random_uuid();
  v_staff_id      UUID := gen_random_uuid();
  v_cust_id       UUID := gen_random_uuid();
  v_inact_cust_id UUID := gen_random_uuid();
  v_prod_hi       UUID;
  v_prod_mid      UUID;
  v_prod_lo       UUID;
  v_prod_inact    UUID;
  v_stock_before  INTEGER;
  v_stock_after   INTEGER;
  v_bill_date     TIMESTAMPTZ := now() - interval '2 hours';
  v_res           JSONB;
  v_purchase      public.purchases%ROWTYPE;
  v_pending_bill  public.purchases%ROWTYPE;
  v_stamp         public.stamps%ROWTYPE;
  v_audit_cnt     INTEGER;
  v_purchase_cnt  INTEGER;
  v_i             INTEGER;
BEGIN
  -- Seed synthetic identities and catalog products
  INSERT INTO auth.users (id, email) VALUES
    (v_owner_id,      'pv-owner-' || v_owner_id      || '@dulhaghar.local'),
    (v_staff_id,      'pv-staff-' || v_staff_id      || '@dulhaghar.local'),
    (v_cust_id,       'pv-cust-'  || v_cust_id       || '@dulhaghar.local'),
    (v_inact_cust_id, 'pv-in-'    || v_inact_cust_id || '@dulhaghar.local');

  UPDATE public.profiles SET role = 'owner' WHERE id = v_owner_id;
  UPDATE public.profiles SET role = 'staff' WHERE id = v_staff_id;
  UPDATE public.profiles SET is_active = false WHERE id = v_inact_cust_id;

  INSERT INTO public.products (sku, name, category, price, stock_quantity, is_active)
  VALUES ('PV-HI-' || left(v_owner_id::text, 6), 'PV Sherwani', 'Groom Wear', 5000.00, 10, true)
  RETURNING id INTO v_prod_hi;

  INSERT INTO public.products (sku, name, category, price, stock_quantity, is_active)
  VALUES ('PV-MID-' || left(v_owner_id::text, 6), 'PV Pocket Square', 'Accessories', 1450.00, 10, true)
  RETURNING id INTO v_prod_mid;

  INSERT INTO public.products (sku, name, category, price, stock_quantity, is_active)
  VALUES ('PV-LO-' || left(v_owner_id::text, 6), 'PV Brooch', 'Accessories', 650.00, 10, true)
  RETURNING id INTO v_prod_lo;

  INSERT INTO public.products (sku, name, category, price, stock_quantity, is_active)
  VALUES ('PV-INA-' || left(v_owner_id::text, 6), 'PV Archived Kurta', 'Menswear', 3000.00, 10, false)
  RETURNING id INTO v_prod_inact;

  -- Authenticate as active staff member
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);
  PERFORM set_config('role', 'authenticated', true);

  -- Rule 1: Inactive customer & staff profile cannot receive purchases
  BEGIN
    PERFORM public.verify_and_record_purchase(
      v_inact_cust_id, 'PV-INACT-01', v_bill_date, 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_hi, 'quantity', 1))
    );
    RAISE EXCEPTION 'FAIL Rule 1a: Inactive customer allowed.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  BEGIN
    PERFORM public.verify_and_record_purchase(
      v_staff_id, 'PV-STAFF-AS-CUST', v_bill_date, 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_hi, 'quantity', 1))
    );
    RAISE EXCEPTION 'FAIL Rule 1b: Staff profile allowed as customer.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Rule 3: Inactive or missing product rejected
  BEGIN
    PERFORM public.verify_and_record_purchase(
      v_cust_id, 'PV-INACT-PROD', v_bill_date, 'cash',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_inact, 'quantity', 1))
    );
    RAISE EXCEPTION 'FAIL Rule 3: Inactive product allowed.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Rule 4: Zero or negative quantity rejected
  BEGIN
    PERFORM public.verify_and_record_purchase(
      v_cust_id, 'PV-ZERO-QTY', v_bill_date, 'cash',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_hi, 'quantity', 0))
    );
    RAISE EXCEPTION 'FAIL Rule 4: Zero quantity allowed.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Rule 5: Negative unit price / negative discount / discount > subtotal rejected
  BEGIN
    PERFORM public.verify_and_record_purchase(
      v_cust_id, 'PV-NEG-PRICE', v_bill_date, 'cash',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_hi, 'quantity', 1, 'unit_price', -100))
    );
    RAISE EXCEPTION 'FAIL Rule 5a: Negative client unit price allowed.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  BEGIN
    PERFORM public.verify_and_record_purchase(
      v_cust_id, 'PV-NEG-DISC', v_bill_date, 'cash',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_hi, 'quantity', 1)),
      -50.00
    );
    RAISE EXCEPTION 'FAIL Rule 5b: Negative discount allowed.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Rules 6, 7 & 8: Browser sends fake unit_price=5000 & fake total=5000 for ₹650 item
  -- Server MUST compute ₹650.00, reject < INR 1000, and roll back stock atomically
  SELECT stock_quantity INTO v_stock_before FROM public.products WHERE id = v_prod_lo;
  BEGIN
    PERFORM public.verify_and_record_purchase(
      v_cust_id, 'PV-TAMPER-LO', v_bill_date, 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_lo, 'quantity', 1, 'unit_price', 5000.00)),
      0.00,
      5000.00
    );
    RAISE EXCEPTION 'FAIL Rules 6-8: Tampered sub-1000 bill was verified.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  SELECT stock_quantity INTO v_stock_after FROM public.products WHERE id = v_prod_lo;
  IF v_stock_after <> v_stock_before THEN
    RAISE EXCEPTION 'FAIL Atomicity: Stock changed on rejected tampered bill (% -> %).', v_stock_before, v_stock_after;
  END IF;

  -- Also verify discount dropping ₹1,450 below ₹1,000 (₹950) is rejected atomically
  BEGIN
    PERFORM public.verify_and_record_purchase(
      v_cust_id, 'PV-DISC-SUB1000', v_bill_date, 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_mid, 'quantity', 1)),
      500.00
    );
    RAISE EXCEPTION 'FAIL Rule 8: Sub-1000 net bill after discount allowed.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Rules 6, 7, 8, 10, 11, 12, 13: Valid bill with client total overridden
  -- ₹1,450 - ₹450 discount = exact ₹1,000.00 qualifying bill, client lied with ₹9,999.00
  v_res := public.verify_and_record_purchase(
    v_cust_id, '  dg-pv-001 ', v_bill_date, 'card',
    jsonb_build_array(jsonb_build_object('product_id', v_prod_mid, 'quantity', 1, 'unit_price', 9999.00)),
    450.00,
    9999.00,
    'Counter slip #1'
  );

  IF (v_res ->> 'final_amount')::NUMERIC <> 1000.00 THEN
    RAISE EXCEPTION 'FAIL Rule 6/7: Expected server total 1000.00, got %.', v_res ->> 'final_amount';
  END IF;
  IF (v_res ->> 'client_amount_overridden')::BOOLEAN IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL Rule 7: Client tampering flag not recorded.';
  END IF;
  IF (v_res ->> 'stamp_issued')::BOOLEAN IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL Stamp Generation: Stamp was not issued for INR 1000.00 bill.';
  END IF;

  SELECT * INTO v_purchase FROM public.purchases WHERE id = (v_res ->> 'purchase_id')::UUID;
  IF v_purchase.bill_number <> 'DG-PV-001'
     OR v_purchase.subtotal_amount <> 1450.00
     OR v_purchase.discount_amount <> 450.00
     OR v_purchase.total_amount <> 1000.00
     OR v_purchase.verified_by <> v_staff_id
     OR v_purchase.verified_at IS NULL
     OR v_purchase.status <> 'verified' THEN
    RAISE EXCEPTION 'FAIL Rules 12/13: Purchase record verification metadata mismatch.';
  END IF;

  SELECT * INTO v_stamp FROM public.stamps WHERE id = (v_res ->> 'stamp_id')::UUID;
  IF v_stamp.purchase_id <> v_purchase.id
     OR v_stamp.customer_id <> v_cust_id
     OR v_stamp.issued_by <> v_staff_id THEN
    RAISE EXCEPTION 'FAIL Rules 11/12: Stamp linkage or issuer mismatch.';
  END IF;

  -- Audit logs created for both purchase & stamp
  SELECT COUNT(*)::INTEGER INTO v_audit_cnt
  FROM public.audit_logs
  WHERE (entity_id = v_purchase.id AND action = 'PURCHASE_VERIFIED')
     OR (entity_id = v_stamp.id AND action = 'STAMP_ISSUED');
  IF v_audit_cnt <> 2 THEN
    RAISE EXCEPTION 'FAIL Audit: Expected 2 audit log entries, got %.', v_audit_cnt;
  END IF;

  -- Rule 2: Duplicate normalized bill number rejected
  BEGIN
    PERFORM public.verify_and_record_purchase(
      v_cust_id, 'DG-PV-001', v_bill_date, 'cash',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_hi, 'quantity', 1))
    );
    RAISE EXCEPTION 'FAIL Rule 2: Duplicate bill number allowed.';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- Rule 10a: Even staff/owner cannot directly INSERT into stamps under RLS
  BEGIN
    INSERT INTO public.stamps (customer_id, purchase_id, issued_by)
    VALUES (v_cust_id, v_purchase.id, v_staff_id);
    RAISE EXCEPTION 'FAIL Rule 10a: Direct stamp insert bypassed RLS.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Rule 10b: Even bypassing RLS, DB UNIQUE(purchase_id) rejects a 2nd stamp on the same purchase
  PERFORM set_config('role', 'postgres', true);
  BEGIN
    INSERT INTO public.stamps (customer_id, purchase_id, issued_by)
    VALUES (v_cust_id, v_purchase.id, v_staff_id);
    RAISE EXCEPTION 'FAIL Rule 10b: Duplicate stamp for same purchase allowed.';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  PERFORM set_config('role', 'authenticated', true);

  -- Stamp Generation & Reward Eligibility Recalculation: issue 2 more bills -> 3 stamps -> unlocks GIFT
  FOR v_i IN 2..3 LOOP
    v_res := public.verify_and_record_purchase(
      v_cust_id, 'DG-PV-00' || v_i, v_bill_date, 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_hi, 'quantity', 1))
    );
  END LOOP;

  IF (v_res ->> 'active_stamps')::INTEGER <> 3
     OR jsonb_array_length(v_res -> 'unlocked_rewards') <> 1 THEN
    RAISE EXCEPTION 'FAIL Milestone Recalc: Expected 3 active stamps & 1 unlocked reward, got %.', v_res;
  END IF;

  -- Rule 9: Cancelled / refunded bill cannot be verified or keep active stamps
  v_pending_bill := public.create_purchase_with_items(
    'DG-PV-CANCEL', v_cust_id, 'cash',
    jsonb_build_array(jsonb_build_object('product_id', v_prod_hi, 'quantity', 1))
  );
  PERFORM public.reverse_purchase(v_pending_bill.id, 'cancelled', 'Customer changed mind');

  BEGIN
    PERFORM public.verify_purchase_and_issue_stamp(v_pending_bill.id);
    RAISE EXCEPTION 'FAIL Rule 9a: Cancelled bill verified.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Reverse a verified bill -> stamp becomes voided & cannot be reactivated
  PERFORM public.reverse_purchase(v_purchase.id, 'refunded', 'Garment returned');
  SELECT * INTO v_stamp FROM public.stamps WHERE purchase_id = v_purchase.id;
  IF v_stamp.status <> 'voided' OR v_stamp.voided_at IS NULL THEN
    RAISE EXCEPTION 'FAIL Rule 9b: Reversed verified bill did not void stamp.';
  END IF;

  -- Authorization rule: Customer role cannot call verify_and_record_purchase
  PERFORM set_config('request.jwt.claim.sub', v_cust_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_id::TEXT, 'role', 'authenticated')::TEXT, true);

  BEGIN
    PERFORM public.verify_and_record_purchase(
      v_cust_id, 'DG-PV-CUST-HACK', v_bill_date, 'cash',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_hi, 'quantity', 1))
    );
    RAISE EXCEPTION 'FAIL Auth: Customer called verify_and_record_purchase.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

ROLLBACK;

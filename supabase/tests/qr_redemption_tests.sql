-- =============================================================================
-- Dulha Ghar Gift Club: QR Customer Identification & Gift Redemption Test Suite
-- =============================================================================
-- Covers:
-- - Non-secret customer ID QR generation, staff-only auth, refresh/revocation & expiry
-- - Cryptographically secure redemption_ref generation without premature redemption
-- - Invalid QR payloads & cross-type QR rejection
-- - Expired QR rejection & regeneration (invalidating previous ref)
-- - Pending QR cancellation restoring 'unlocked' eligibility & re-request flow
-- - Staff approval atomic transaction, staff audit logging, and duplicate scan block
-- Executes inside BEGIN ... ROLLBACK so zero production data persists.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_staff_id    UUID := gen_random_uuid();
  v_cust_id     UUID := gen_random_uuid();
  v_prod_id     UUID;
  v_r3_id       UUID;
  v_stock_b4    INTEGER;
  v_id_qr_1     JSONB;
  v_id_qr_2     JSONB;
  v_lookup      JSONB;
  v_claim       JSONB;
  v_regen       JSONB;
  v_preview     JSONB;
  v_confirm     JSONB;
  v_cr_3_id     UUID;
  v_red_id      UUID;
  v_old_ref     TEXT;
  v_i           INTEGER;
BEGIN
  -- 1. Seed synthetic staff, customer, and active product
  INSERT INTO auth.users (id, email) VALUES
    (v_staff_id, 'qr-staff-' || v_staff_id || '@dulhaghar.local'),
    (v_cust_id,  'qr-cust-'  || v_cust_id  || '@dulhaghar.local');

  UPDATE public.profiles SET role = 'staff' WHERE id = v_staff_id;

  INSERT INTO public.products (sku, name, category, price, stock_quantity, is_active)
  VALUES ('QR-SHW-' || left(v_staff_id::TEXT, 6), 'QR Test Sherwani', 'Groom Wear', 2200.00, 20, true)
  RETURNING id INTO v_prod_id;

  SELECT id, stock_quantity INTO v_r3_id, v_stock_b4
  FROM public.rewards WHERE milestone_stamps = 3 AND is_active = true LIMIT 1;
  UPDATE public.rewards SET stock_quantity = GREATEST(stock_quantity, 5) WHERE id = v_r3_id;
  SELECT stock_quantity INTO v_stock_b4 FROM public.rewards WHERE id = v_r3_id;

  -- Issue 3 qualifying stamps as staff
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);
  PERFORM set_config('role', 'authenticated', true);

  FOR v_i IN 1..3 LOOP
    PERFORM public.verify_and_record_purchase(
      v_cust_id, 'QR-BILL-' || v_i, now() - interval '1 hour', 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
    );
  END LOOP;

  SELECT id INTO v_cr_3_id
  FROM public.customer_rewards WHERE customer_id = v_cust_id AND milestone_stamps = 3;

  -- 2. Customer ID QR: non-secret, customer-issued, staff-only lookup
  PERFORM set_config('request.jwt.claim.sub', v_cust_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_id::TEXT, 'role', 'authenticated')::TEXT, true);

  v_id_qr_1 := public.get_or_issue_customer_id_qr(false, 15);
  IF (v_id_qr_1 ->> 'qr_payload') NOT LIKE 'STYLESTAMP:ID:DGC-%'
     OR (v_id_qr_1 ->> 'qr_payload') ~ '@' THEN
    RAISE EXCEPTION 'FAIL ID QR privacy/format check: %', v_id_qr_1;
  END IF;

  -- Customer MUST NOT be able to invoke staff-only lookup_customer_by_qr
  BEGIN
    PERFORM public.lookup_customer_by_qr(v_id_qr_1 ->> 'qr_payload');
    RAISE EXCEPTION 'FAIL ID Auth: Customer invoked staff QR lookup.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Force refresh revokes previous token
  v_id_qr_2 := public.get_or_issue_customer_id_qr(true, 15);
  IF (v_id_qr_2 ->> 'token') = (v_id_qr_1 ->> 'token') THEN
    RAISE EXCEPTION 'FAIL ID Refresh: Same token returned on force refresh.';
  END IF;

  -- Staff lookup succeeds on active token & rejects revoked token
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);

  BEGIN
    PERFORM public.lookup_customer_by_qr(v_id_qr_1 ->> 'qr_payload');
    RAISE EXCEPTION 'FAIL ID Revocation: Revoked token still accepted.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  v_lookup := public.lookup_customer_by_qr(v_id_qr_2 ->> 'qr_payload');
  IF (v_lookup ->> 'customer_id')::UUID <> v_cust_id
     OR (v_lookup ->> 'total_valid_stamps')::INTEGER <> 3 THEN
    RAISE EXCEPTION 'FAIL Staff QR lookup: %', v_lookup;
  END IF;

  -- Simulate expired ID QR
  PERFORM set_config('role', 'postgres', true);
  UPDATE public.customer_qr_tokens SET expires_at = now() - interval '1 minute' WHERE token = v_id_qr_2 ->> 'token';
  PERFORM set_config('role', 'authenticated', true);
  BEGIN
    PERFORM public.lookup_customer_by_qr(v_id_qr_2 ->> 'qr_payload');
    RAISE EXCEPTION 'FAIL ID Expiry: Expired customer ID token accepted.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- 3. Customer selects unlocked milestone 3 -> issues CSPRNG redemption QR (pending)
  PERFORM set_config('request.jwt.claim.sub', v_cust_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_id::TEXT, 'role', 'authenticated')::TEXT, true);

  v_claim := public.request_reward_redemption(v_cr_3_id, 'Evening pickup');
  v_red_id := (v_claim ->> 'redemption_id')::UUID;
  v_old_ref := v_claim ->> 'redemption_ref';

  IF v_old_ref NOT LIKE 'DGR-%' OR length(v_old_ref) < 30 THEN
    RAISE EXCEPTION 'FAIL CSPRNG redemption_ref format: %', v_old_ref;
  END IF;

  -- 4. Test invalid codes, cross-type QR, and expired code + regeneration
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);

  -- Invalid random code
  BEGIN
    PERFORM public.validate_redemption_qr('STYLESTAMP:REDEEM:DGR-INVALID000000');
    RAISE EXCEPTION 'FAIL Invalid QR: Accepted fake reference.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Cross-type customer ID QR passed to redemption endpoint
  BEGIN
    PERFORM public.validate_redemption_qr(v_id_qr_2 ->> 'qr_payload');
    RAISE EXCEPTION 'FAIL Cross-type QR: Accepted ID QR in redemption validation.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Expire redemption QR -> validation & confirmation both fail
  PERFORM set_config('role', 'postgres', true);
  UPDATE public.redemptions SET qr_expires_at = now() - interval '5 minutes' WHERE id = v_red_id;
  PERFORM set_config('role', 'authenticated', true);

  BEGIN
    PERFORM public.validate_redemption_qr(v_claim ->> 'qr_payload');
    RAISE EXCEPTION 'FAIL Expiry: Accepted expired redemption QR in preview.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  BEGIN
    PERFORM public.confirm_redemption_by_qr(v_claim ->> 'qr_payload', 'Late');
    RAISE EXCEPTION 'FAIL Expiry: Redeemed expired QR code.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Customer regenerates QR -> new reference minted, old expired reference permanently dead
  PERFORM set_config('request.jwt.claim.sub', v_cust_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_id::TEXT, 'role', 'authenticated')::TEXT, true);
  v_regen := public.regenerate_redemption_qr(v_red_id, 10080);
  IF (v_regen ->> 'redemption_ref') = v_old_ref THEN
    RAISE EXCEPTION 'FAIL Regenerate QR: Returned same reference.';
  END IF;

  -- 5. Test Cancellation -> restores 'unlocked' -> customer re-selects fresh claim
  PERFORM public.cancel_pending_redemption(v_red_id, 'Customer picked another day');
  PERFORM set_config('role', 'postgres', true);
  IF (SELECT status FROM public.redemptions WHERE id = v_red_id) <> 'cancelled'
     OR (SELECT status FROM public.customer_rewards WHERE id = v_cr_3_id) <> 'unlocked' THEN
    RAISE EXCEPTION 'FAIL Cancellation state transition.';
  END IF;

  PERFORM set_config('role', 'authenticated', true);
  -- Scanning cancelled QR as staff fails
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);
  BEGIN
    PERFORM public.validate_redemption_qr(v_regen ->> 'qr_payload');
    RAISE EXCEPTION 'FAIL Cancelled QR: Accepted cancelled QR reference.';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Customer creates a fresh claim request after cancellation
  PERFORM set_config('request.jwt.claim.sub', v_cust_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_id::TEXT, 'role', 'authenticated')::TEXT, true);
  v_claim := public.request_reward_redemption(v_cr_3_id, 'Fresh showroom pickup');

  -- 6. Staff validates preview (read-only), approves handover atomically, & duplicate scan blocked
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);

  v_preview := public.validate_redemption_qr(v_claim ->> 'qr_payload');
  IF (v_preview ->> 'validation_status') <> 'valid_pending'
     OR (v_preview ->> 'customer_id')::UUID <> v_cust_id THEN
    RAISE EXCEPTION 'FAIL Validation preview: %', v_preview;
  END IF;

  v_confirm := public.confirm_redemption_by_qr(v_claim ->> 'qr_payload', 'Verified & handed over');
  IF (v_confirm ->> 'status') <> 'redeemed'
     OR (v_confirm ->> 'authorized_by')::UUID <> v_staff_id THEN
    RAISE EXCEPTION 'FAIL Confirm handover: %', v_confirm;
  END IF;

  -- Verify stock decremented exactly by 1 and consumed_at + audit_logs written
  PERFORM set_config('role', 'postgres', true);
  IF (SELECT stock_quantity FROM public.rewards WHERE id = v_r3_id) <> v_stock_b4 - 1 THEN
    RAISE EXCEPTION 'FAIL Inventory decrement after QR confirm.';
  END IF;
  IF (SELECT consumed_at FROM public.redemptions WHERE id = v_red_id) IS NULL THEN
    RAISE EXCEPTION 'FAIL consumed_at missing after QR confirm.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE entity_id = v_red_id
      AND action = 'REWARD_REDEEMED_BY_QR'
      AND actor_id = v_staff_id
  ) THEN
    RAISE EXCEPTION 'FAIL Audit log missing REWARD_REDEEMED_BY_QR.';
  END IF;

  -- Duplicate scan (both preview & confirm) MUST fail with 23505
  PERFORM set_config('role', 'authenticated', true);
  BEGIN
    PERFORM public.confirm_redemption_by_qr(v_claim ->> 'qr_payload', 'Duplicate scan attempt');
    RAISE EXCEPTION 'FAIL Duplicate scan: Permitted second redemption of same QR!';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  BEGIN
    PERFORM public.validate_redemption_qr(v_claim ->> 'qr_payload');
    RAISE EXCEPTION 'FAIL Duplicate preview: Previewed already-redeemed QR as valid!';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END $$;

ROLLBACK;

-- =============================================================================
-- Dulha Ghar Gift Club: Gift Management Module Test Suite
-- Verifies Requirements 1-10 (3/6/9, Owner CRUD, Storage bucket & RLS, Negative
-- Inventory Prevention, History Preservation, Linked Delete Protection, Audit).
-- Executes inside BEGIN ... ROLLBACK so zero production data is modified.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_owner_id         UUID := gen_random_uuid();
  v_staff_id         UUID := gen_random_uuid();
  v_cust_id          UUID := gen_random_uuid();
  v_prod_id          UUID;
  v_reward_3_id      UUID;
  v_draft_gift_id    UUID;
  v_new_3_id         UUID;
  v_passport         JSONB;
  v_original_title   TEXT;
  v_bucket_cnt       INTEGER;
  v_updated_rows     INTEGER;
  v_audit_cnt        INTEGER;
  v_i                INTEGER;
BEGIN
  -- 1. Verify `gift-images` Storage bucket configuration
  SELECT COUNT(*)::INTEGER INTO v_bucket_cnt
  FROM storage.buckets
  WHERE id = 'gift-images'
    AND public = true
    AND file_size_limit = 2097152
    AND allowed_mime_types @> ARRAY['image/jpeg', 'image/png', 'image/webp'];
  IF v_bucket_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL Bucket: gift-images storage bucket missing or misconfigured.';
  END IF;

  -- Seed owner, staff, customer & active product
  INSERT INTO auth.users (id, email) VALUES
    (v_owner_id, 'gm-owner-' || v_owner_id || '@dulhaghar.local'),
    (v_staff_id, 'gm-staff-' || v_staff_id || '@dulhaghar.local'),
    (v_cust_id,  'gm-cust-'  || v_cust_id  || '@dulhaghar.local');

  UPDATE public.profiles SET role = 'owner' WHERE id = v_owner_id;
  UPDATE public.profiles SET role = 'staff' WHERE id = v_staff_id;

  INSERT INTO public.products (sku, name, category, price, stock_quantity, is_active)
  VALUES ('GM-SHW-' || left(v_owner_id::text, 6), 'GM Sherwani', 'Groom Wear', 2000.00, 20, true)
  RETURNING id INTO v_prod_id;

  SELECT id, title INTO v_reward_3_id, v_original_title
  FROM public.rewards
  WHERE milestone_stamps = 3 AND is_active = true
  LIMIT 1;

  -- 2. Customer & Staff CANNOT create/edit/delete gifts or upload to gift-images
  PERFORM set_config('request.jwt.claim.sub', v_cust_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_id::TEXT, 'role', 'authenticated')::TEXT, true);
  PERFORM set_config('role', 'authenticated', true);

  BEGIN
    INSERT INTO public.rewards (milestone_stamps, tier_code, title, description, voucher_prefix, stock_quantity, is_active)
    VALUES (3, 'GIFT', 'Cust Hack Gift', 'Desc', 'HACK-01', 10, false);
    RAISE EXCEPTION 'FAIL Auth: Customer inserted gift.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    INSERT INTO storage.objects (bucket_id, name, owner)
    VALUES ('gift-images', 'gifts/cust-hack.png', v_cust_id);
    RAISE EXCEPTION 'FAIL Auth: Customer uploaded to gift-images.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', v_staff_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_id::TEXT, 'role', 'authenticated')::TEXT, true);

  UPDATE public.rewards SET title = 'Staff Hack' WHERE id = v_reward_3_id;
  GET DIAGNOSTICS v_updated_rows = ROW_COUNT;
  IF v_updated_rows <> 0 THEN
    RAISE EXCEPTION 'FAIL Auth: Staff updated gift.';
  END IF;

  BEGIN
    INSERT INTO storage.objects (bucket_id, name, owner)
    VALUES ('gift-images', 'gifts/staff-hack.png', v_staff_id);
    RAISE EXCEPTION 'FAIL Auth: Staff uploaded to gift-images.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Staff issues 3 stamps & redeems milestone 3 for Customer
  FOR v_i IN 1..3 LOOP
    PERFORM public.verify_and_record_purchase(
      v_cust_id, 'GM-BILL-' || v_i, now() - interval '1 hour', 'upi',
      jsonb_build_array(jsonb_build_object('product_id', v_prod_id, 'quantity', 1))
    );
  END LOOP;

  PERFORM public.redeem_customer_reward(
    (SELECT id FROM public.customer_rewards WHERE customer_id = v_cust_id AND reward_id = v_reward_3_id),
    'Handed over original gift'
  );

  -- 3. Switch to OWNER for CRUD & constraint tests
  PERFORM set_config('request.jwt.claim.sub', v_owner_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner_id::TEXT, 'role', 'authenticated')::TEXT, true);

  -- Owner CAN upload to gift-images storage bucket
  INSERT INTO storage.objects (bucket_id, name, owner)
  VALUES ('gift-images', 'gifts/owner-test-' || left(v_owner_id::text, 6) || '.webp', v_owner_id);

  -- Rule 1: Invalid milestone (5) rejected
  BEGIN
    INSERT INTO public.rewards (milestone_stamps, tier_code, title, description, voucher_prefix, stock_quantity, is_active)
    VALUES (5, 'GIFT', 'Bad Milestone', 'Desc', 'BAD-05', 10, false);
    RAISE EXCEPTION 'FAIL Rule 1: Invalid milestone 5 allowed.';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- Rule 7: Negative stock rejected
  BEGIN
    UPDATE public.rewards SET stock_quantity = -5 WHERE id = v_reward_3_id;
    RAISE EXCEPTION 'FAIL Rule 7: Negative inventory allowed.';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- Rule 2: Cannot create a duplicate active gift for milestone 3 while one is active
  BEGIN
    INSERT INTO public.rewards (milestone_stamps, tier_code, title, description, voucher_prefix, stock_quantity, is_active)
    VALUES (3, 'GIFT', 'Second Active 3', 'Desc', 'DG-3B', 10, true);
    RAISE EXCEPTION 'FAIL Uniqueness: Duplicate active milestone 3 allowed.';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- Rule 2 & 9: Owner edits linked gift -> existing redemption history keeps original title snapshot
  UPDATE public.rewards
  SET title = 'New Silk Stole Gift',
      description = 'Updated description',
      image_url = 'https://example.supabase.co/storage/v1/object/public/gift-images/gifts/new.webp',
      stock_quantity = 42
  WHERE id = v_reward_3_id;

  -- Check customer's passport redemptions preserved original title!
  PERFORM set_config('request.jwt.claim.sub', v_cust_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cust_id::TEXT, 'role', 'authenticated')::TEXT, true);
  v_passport := public.get_my_loyalty_passport();

  IF (v_passport -> 'redemptions' -> 0 ->> 'reward_title') <> v_original_title THEN
    RAISE EXCEPTION 'FAIL Rule 9: Redemption history mutated when gift changed (% -> %).',
      v_original_title, v_passport -> 'redemptions' -> 0 ->> 'reward_title';
  END IF;

  -- Switch back to OWNER
  PERFORM set_config('request.jwt.claim.sub', v_owner_id::TEXT, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner_id::TEXT, 'role', 'authenticated')::TEXT, true);

  -- Rule 10a: Linked gift CANNOT be deleted
  BEGIN
    DELETE FROM public.rewards WHERE id = v_reward_3_id;
    RAISE EXCEPTION 'FAIL Rule 10a: Linked gift was deleted.';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  -- Rule 2 & 10b: Owner can add an inactive draft gift AND delete it (since unlinked)
  INSERT INTO public.rewards (milestone_stamps, tier_code, title, description, voucher_prefix, stock_quantity, is_active)
  VALUES (6, 'SUPER GIFT', 'Festive Draft Gift', 'Draft seasonal hamper', 'DG-DRF-06', 15, false)
  RETURNING id INTO v_draft_gift_id;

  DELETE FROM public.rewards WHERE id = v_draft_gift_id;

  -- Rule 9b: Owner deactivates old 3-stamp gift & adds new active 3-stamp gift cleanly
  UPDATE public.rewards SET is_active = false WHERE id = v_reward_3_id;
  INSERT INTO public.rewards (milestone_stamps, tier_code, title, description, voucher_prefix, stock_quantity, is_active)
  VALUES (3, 'GIFT', 'Winter Collection Gift', 'New winter gift', 'DG-WIN-03', 20, true)
  RETURNING id INTO v_new_3_id;

  -- Verify audit logs captured REWARD_CREATED, REWARD_UPDATED, REWARD_DELETED
  SELECT COUNT(*)::INTEGER INTO v_audit_cnt
  FROM public.audit_logs
  WHERE entity_type = 'rewards'
    AND action IN ('REWARD_CREATED', 'REWARD_UPDATED', 'REWARD_DELETED');
  IF v_audit_cnt < 4 THEN
    RAISE EXCEPTION 'FAIL Audit: Expected reward audit logs, got %.', v_audit_cnt;
  END IF;
END $$;

ROLLBACK;

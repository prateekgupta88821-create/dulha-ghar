-- =============================================================================
-- Migration 0007: Secure Transactional Purchase Verification & Stamp Issuance
-- =============================================================================
-- Enforces server-authoritative pricing, discount & bill calculation, atomic
-- purchase + items + 1 stamp creation, normalized unique bill numbers, and
-- rich confirmation & audit metadata.
-- =============================================================================

-- 1. Extend purchases with subtotal_amount & discount_amount while enforcing net total
ALTER TABLE public.purchases
  ADD COLUMN IF NOT EXISTS subtotal_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00;

UPDATE public.purchases
SET subtotal_amount = total_amount + discount_amount
WHERE subtotal_amount = 0.00
  AND (total_amount > 0.00 OR discount_amount > 0.00);

ALTER TABLE public.purchases DROP CONSTRAINT IF EXISTS chk_purchases_subtotal;
ALTER TABLE public.purchases DROP CONSTRAINT IF EXISTS chk_purchases_discount;
ALTER TABLE public.purchases DROP CONSTRAINT IF EXISTS chk_purchases_net_total;
ALTER TABLE public.purchases DROP CONSTRAINT IF EXISTS chk_purchases_bill_number_nonempty;

ALTER TABLE public.purchases
  ADD CONSTRAINT chk_purchases_subtotal CHECK (subtotal_amount >= 0),
  ADD CONSTRAINT chk_purchases_discount CHECK (discount_amount >= 0 AND discount_amount <= subtotal_amount),
  ADD CONSTRAINT chk_purchases_net_total CHECK (total_amount = round(subtotal_amount - discount_amount, 2)),
  ADD CONSTRAINT chk_purchases_bill_number_nonempty CHECK (char_length(trim(bill_number)) >= 2);

-- Case-insensitive, whitespace-trimmed uniqueness for bill numbers
CREATE UNIQUE INDEX IF NOT EXISTS uq_purchases_bill_number_normalized
  ON public.purchases (upper(trim(bill_number)));

-- 2. Prevent voided stamps from ever being reactivated for cancelled/refunded bills
CREATE OR REPLACE FUNCTION public.validate_stamp_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_purchase_status TEXT;
BEGIN
  IF NEW.purchase_id IS DISTINCT FROM OLD.purchase_id
     OR NEW.customer_id IS DISTINCT FROM OLD.customer_id THEN
    RAISE EXCEPTION 'Stamp purchase_id and customer_id cannot be reassigned.';
  END IF;

  IF NEW.status = 'active' AND OLD.status = 'voided' THEN
    SELECT status INTO v_purchase_status
    FROM public.purchases
    WHERE id = NEW.purchase_id;

    IF v_purchase_status IS DISTINCT FROM 'verified' THEN
      RAISE EXCEPTION 'Cancelled or refunded bills cannot earn or retain active stamps.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_stamp_update ON public.stamps;
CREATE TRIGGER trg_validate_stamp_update
  BEFORE UPDATE ON public.stamps
  FOR EACH ROW EXECUTE FUNCTION public.validate_stamp_update();

-- 3. Keep legacy create_purchase_with_items compliant with subtotal_amount & discount_amount
CREATE OR REPLACE FUNCTION public.create_purchase_with_items(
  p_bill_number TEXT,
  p_customer_id UUID,
  p_payment_method TEXT,
  p_items JSONB,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.purchases
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_customer_role TEXT;
  v_purchase public.purchases%ROWTYPE;
  v_item JSONB;
  v_product public.products%ROWTYPE;
  v_qty INTEGER;
  v_total NUMERIC(12, 2) := 0.00;
BEGIN
  IF v_caller_role NOT IN ('staff', 'owner') THEN
    RAISE EXCEPTION 'Only active staff or owners may create purchases.';
  END IF;

  SELECT role INTO v_customer_role
  FROM public.profiles
  WHERE id = p_customer_id AND is_active = true;

  IF v_customer_role IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'Target profile must be an active customer.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Purchase must include at least one item.';
  END IF;

  INSERT INTO public.purchases (
    bill_number,
    customer_id,
    subtotal_amount,
    discount_amount,
    total_amount,
    payment_method,
    status,
    notes
  ) VALUES (
    upper(trim(p_bill_number)),
    p_customer_id,
    0.00,
    0.00,
    0.00,
    p_payment_method,
    'pending',
    p_notes
  )
  RETURNING * INTO v_purchase;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item ->> 'quantity')::INTEGER;
    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Item quantity must be greater than zero.';
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item ->> 'product_id')::UUID
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product % not found or inactive.', v_item ->> 'product_id';
    END IF;

    IF v_product.stock_quantity < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for product "%".', v_product.name;
    END IF;

    UPDATE public.products
    SET stock_quantity = stock_quantity - v_qty,
        updated_at = now()
    WHERE id = v_product.id;

    INSERT INTO public.purchase_items (
      purchase_id,
      product_id,
      quantity,
      unit_price
    ) VALUES (
      v_purchase.id,
      v_product.id,
      v_qty,
      v_product.price
    );

    v_total := v_total + round(v_qty * v_product.price, 2);
  END LOOP;

  UPDATE public.purchases
  SET subtotal_amount = v_total,
      discount_amount = 0.00,
      total_amount = v_total,
      updated_at = now()
  WHERE id = v_purchase.id
  RETURNING * INTO v_purchase;

  INSERT INTO public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    metadata
  ) VALUES (
    v_caller_id,
    v_caller_role,
    'PURCHASE_CREATED',
    'purchases',
    v_purchase.id,
    jsonb_build_object('bill_number', v_purchase.bill_number, 'total_amount', v_purchase.total_amount)
  );

  RETURN v_purchase;
END;
$$;

-- 4. Primary Atomic Purchase Verification + Stamp Issuance RPC
CREATE OR REPLACE FUNCTION public.verify_and_record_purchase(
  p_customer_id UUID,
  p_bill_number TEXT,
  p_bill_date TIMESTAMPTZ,
  p_payment_method TEXT,
  p_items JSONB,
  p_discount_amount NUMERIC DEFAULT 0.00,
  p_client_final_amount NUMERIC DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_customer RECORD;
  v_clean_bill_number TEXT;
  v_payment_method TEXT;
  v_discount NUMERIC(12, 2);
  v_subtotal NUMERIC(12, 2) := 0.00;
  v_server_total NUMERIC(12, 2) := 0.00;
  v_client_mismatch BOOLEAN := false;
  v_purchase public.purchases%ROWTYPE;
  v_item JSONB;
  v_raw_product_id TEXT;
  v_product_id UUID;
  v_raw_qty TEXT;
  v_qty INTEGER;
  v_raw_unit_price TEXT;
  v_client_unit_price NUMERIC;
  v_product public.products%ROWTYPE;
  v_line_rows JSONB := '[]'::jsonb;
  v_stamp_id UUID;
  v_active_stamps INTEGER;
  v_unlocked_rewards JSONB;
  v_verified_at TIMESTAMPTZ := now();
BEGIN
  -- Rule 12: Authenticated active staff or owner only
  IF v_caller_id IS NULL OR v_caller_role NOT IN ('staff', 'owner') THEN
    RAISE EXCEPTION 'Only authenticated active staff or owner accounts may verify purchases.'
      USING ERRCODE = '42501';
  END IF;

  -- Rule 1: Customer must exist, have role 'customer', and be active (row lock serializes loyalty updates)
  IF p_customer_id IS NULL THEN
    RAISE EXCEPTION 'Customer selection is required.';
  END IF;

  SELECT id, member_code, full_name, email, role, is_active
  INTO v_customer
  FROM public.profiles
  WHERE id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND OR v_customer.is_active IS NOT TRUE OR v_customer.role <> 'customer' THEN
    RAISE EXCEPTION 'Customer must exist and be an active Gift Club member.';
  END IF;

  -- Rule 2: Bill number must be non-empty and unique (case-insensitive & trimmed)
  v_clean_bill_number := upper(trim(COALESCE(p_bill_number, '')));
  IF char_length(v_clean_bill_number) < 2 THEN
    RAISE EXCEPTION 'Bill number is required (minimum 2 characters).';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.purchases
    WHERE upper(trim(bill_number)) = v_clean_bill_number
  ) THEN
    RAISE EXCEPTION 'Bill number "%" has already been recorded. Duplicate bill numbers are not allowed.', v_clean_bill_number
      USING ERRCODE = '23505';
  END IF;

  -- Rule 13: Valid bill date
  IF p_bill_date IS NULL THEN
    RAISE EXCEPTION 'Bill date is required.';
  END IF;

  IF p_bill_date > now() + interval '1 day' THEN
    RAISE EXCEPTION 'Bill date cannot be in the future.';
  END IF;

  v_payment_method := lower(trim(COALESCE(p_payment_method, '')));
  IF v_payment_method NOT IN ('cash', 'card', 'upi', 'other') THEN
    RAISE EXCEPTION 'Payment method must be one of: cash, card, upi, other.';
  END IF;

  -- Rule 5: Non-negative monetary discount & client amount sanity checks
  IF p_discount_amount IS NULL OR p_discount_amount < 0 THEN
    RAISE EXCEPTION 'Discount amount must be a valid non-negative monetary value.';
  END IF;
  v_discount := round(p_discount_amount, 2);

  IF p_client_final_amount IS NOT NULL AND p_client_final_amount < 0 THEN
    RAISE EXCEPTION 'Final bill amount must be a valid non-negative monetary value.';
  END IF;

  -- Rules 3, 4, 5, 6, 7: Validate items, use authoritative DB prices, calculate total on server
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one showroom product must be selected.';
  END IF;

  -- Create verified shell only after pricing checks, OR accumulate line details first before insert
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_raw_product_id := trim(COALESCE(v_item ->> 'product_id', ''));
    IF v_raw_product_id = '' THEN
      RAISE EXCEPTION 'Each line item must specify a product.';
    END IF;
    IF v_raw_product_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'Invalid product identifier provided.';
    END IF;
    v_product_id := v_raw_product_id::UUID;

    v_raw_qty := trim(COALESCE(v_item ->> 'quantity', ''));
    IF v_raw_qty !~ '^\d{1,6}$' THEN
      RAISE EXCEPTION 'Product quantities must be positive whole numbers.';
    END IF;
    v_qty := v_raw_qty::INTEGER;

    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Product quantities must be greater than zero.';
    END IF;

    -- Validate optional client-supplied unit_price is non-negative, but NEVER trust it for totals
    v_raw_unit_price := NULLIF(trim(COALESCE(v_item ->> 'unit_price', '')), '');
    IF v_raw_unit_price IS NOT NULL THEN
      IF v_raw_unit_price !~ '^-?\d+(\.\d+)?$' THEN
        RAISE EXCEPTION 'Product unit price must be a valid numeric monetary value.';
      END IF;
      v_client_unit_price := v_raw_unit_price::NUMERIC;
      IF v_client_unit_price < 0 THEN
        RAISE EXCEPTION 'Product unit price cannot be negative.';
      END IF;
    END IF;

    -- Rule 3: Every selected product must exist and be active
    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_product_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected product (%) does not exist.', v_product_id;
    END IF;

    IF v_product.is_active IS NOT TRUE THEN
      RAISE EXCEPTION 'Selected product "%" is inactive and cannot be added to a verified bill.', v_product.name;
    END IF;

    IF v_product.price < 0 THEN
      RAISE EXCEPTION 'Product "%" has an invalid negative price.', v_product.name;
    END IF;

    IF v_product.stock_quantity < v_qty THEN
      RAISE EXCEPTION 'Insufficient showroom stock for "%" (available: %, requested: %).',
        v_product.name, v_product.stock_quantity, v_qty;
    END IF;

    UPDATE public.products
    SET stock_quantity = stock_quantity - v_qty,
        updated_at = now()
    WHERE id = v_product.id;

    v_subtotal := v_subtotal + round(v_qty * v_product.price, 2);

    v_line_rows := v_line_rows || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'product_name', v_product.name,
        'sku', v_product.sku,
        'quantity', v_qty,
        'unit_price', v_product.price,
        'line_total', round(v_qty * v_product.price, 2)
      )
    );
  END LOOP;

  IF v_discount > v_subtotal THEN
    RAISE EXCEPTION 'Discount (INR %) cannot exceed the items subtotal (INR %).', v_discount, v_subtotal;
  END IF;

  -- Rules 6 & 7: Server calculates final eligible total ignoring client-submitted totals
  v_server_total := round(v_subtotal - v_discount, 2);
  v_client_mismatch := (
    p_client_final_amount IS NOT NULL
    AND round(p_client_final_amount, 2) <> v_server_total
  );

  -- Rule 8: Final eligible bill amount must be at least INR 1000.00
  IF v_server_total < 1000.00 THEN
    RAISE EXCEPTION 'Final eligible bill amount (INR %) must be at least INR 1,000.00 to verify and earn a stamp.', v_server_total;
  END IF;

  -- Rules 9, 12, 13: Insert purchase directly in 'verified' state with staff & timestamps
  INSERT INTO public.purchases (
    bill_number,
    customer_id,
    verified_by,
    subtotal_amount,
    discount_amount,
    total_amount,
    payment_method,
    status,
    purchased_at,
    verified_at,
    notes
  ) VALUES (
    v_clean_bill_number,
    v_customer.id,
    v_caller_id,
    v_subtotal,
    v_discount,
    v_server_total,
    v_payment_method,
    'verified',
    p_bill_date,
    v_verified_at,
    NULLIF(trim(COALESCE(p_notes, '')), '')
  )
  RETURNING * INTO v_purchase;

  -- Insert line items using authoritative DB prices
  INSERT INTO public.purchase_items (
    purchase_id,
    product_id,
    quantity,
    unit_price
  )
  SELECT
    v_purchase.id,
    (elem ->> 'product_id')::UUID,
    (elem ->> 'quantity')::INTEGER,
    (elem ->> 'unit_price')::NUMERIC(12, 2)
  FROM jsonb_array_elements(v_line_rows) AS elem;

  -- Rules 10 & 11: Issue exactly ONE stamp linked to this purchase and customer
  -- Trigger trg_unlock_lifetime_milestones automatically recalculates reward eligibility
  INSERT INTO public.stamps (
    customer_id,
    purchase_id,
    issued_by,
    status
  ) VALUES (
    v_customer.id,
    v_purchase.id,
    v_caller_id,
    'active'
  )
  RETURNING id INTO v_stamp_id;

  -- Audit trail for both purchase verification and stamp issuance
  INSERT INTO public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    metadata
  ) VALUES (
    v_caller_id,
    v_caller_role,
    'PURCHASE_VERIFIED',
    'purchases',
    v_purchase.id,
    jsonb_build_object(
      'bill_number', v_purchase.bill_number,
      'bill_date', v_purchase.purchased_at,
      'customer_id', v_customer.id,
      'member_code', v_customer.member_code,
      'subtotal_amount', v_subtotal,
      'discount_amount', v_discount,
      'server_total_amount', v_server_total,
      'client_submitted_amount', p_client_final_amount,
      'client_amount_overridden', v_client_mismatch,
      'payment_method', v_payment_method,
      'items', v_line_rows
    )
  );

  INSERT INTO public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    metadata
  ) VALUES (
    v_caller_id,
    v_caller_role,
    'STAMP_ISSUED',
    'stamps',
    v_stamp_id,
    jsonb_build_object(
      'purchase_id', v_purchase.id,
      'bill_number', v_purchase.bill_number,
      'customer_id', v_customer.id,
      'verified_total_inr', v_server_total
    )
  );

  SELECT COUNT(*)::INTEGER INTO v_active_stamps
  FROM public.stamps
  WHERE customer_id = v_customer.id
    AND status = 'active';

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'customer_reward_id', cr.id,
        'milestone_stamps', r.milestone_stamps,
        'tier_code', r.tier_code,
        'title', r.title,
        'voucher_code', cr.voucher_code,
        'status', cr.status
      )
      ORDER BY r.milestone_stamps ASC
    ),
    '[]'::jsonb
  ) INTO v_unlocked_rewards
  FROM public.customer_rewards cr
  JOIN public.rewards r ON r.id = cr.reward_id
  WHERE cr.customer_id = v_customer.id
    AND cr.status = 'unlocked';

  RETURN jsonb_build_object(
    'purchase_id', v_purchase.id,
    'bill_number', v_purchase.bill_number,
    'bill_date', v_purchase.purchased_at,
    'customer_id', v_customer.id,
    'customer_name', v_customer.full_name,
    'member_code', v_customer.member_code,
    'subtotal_amount', v_subtotal,
    'discount_amount', v_discount,
    'final_amount', v_server_total,
    'client_amount_overridden', v_client_mismatch,
    'payment_method', v_payment_method,
    'status', v_purchase.status,
    'verified_by', v_caller_id,
    'verified_at', v_verified_at,
    'stamp_issued', true,
    'stamp_id', v_stamp_id,
    'active_stamps', v_active_stamps,
    'unlocked_rewards', v_unlocked_rewards
  );
END;
$$;

-- 5. Enhance verify_purchase_and_issue_stamp with explicit reversal rejection & reward summary
CREATE OR REPLACE FUNCTION public.verify_purchase_and_issue_stamp(p_purchase_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_purchase public.purchases%ROWTYPE;
  v_stamp_id UUID := NULL;
  v_active_stamps INTEGER;
  v_unlocked_rewards JSONB;
BEGIN
  IF v_caller_role NOT IN ('staff', 'owner') THEN
    RAISE EXCEPTION 'Only active staff or owners may verify purchases.';
  END IF;

  SELECT * INTO v_purchase
  FROM public.purchases
  WHERE id = p_purchase_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase % not found.', p_purchase_id;
  END IF;

  IF v_purchase.status IN ('cancelled', 'refunded') THEN
    RAISE EXCEPTION 'Cancelled or refunded bills cannot be verified or earn stamps.';
  END IF;

  IF v_purchase.status <> 'pending' THEN
    RAISE EXCEPTION 'Purchase % cannot be verified from status "%".', p_purchase_id, v_purchase.status;
  END IF;

  UPDATE public.purchases
  SET status = 'verified',
      verified_by = v_caller_id,
      verified_at = now(),
      updated_at = now()
  WHERE id = v_purchase.id
  RETURNING * INTO v_purchase;

  INSERT INTO public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    metadata
  ) VALUES (
    v_caller_id,
    v_caller_role,
    'PURCHASE_VERIFIED',
    'purchases',
    v_purchase.id,
    jsonb_build_object('bill_number', v_purchase.bill_number, 'total_amount', v_purchase.total_amount)
  );

  IF v_purchase.total_amount >= 1000.00 THEN
    INSERT INTO public.stamps (
      customer_id,
      purchase_id,
      issued_by,
      status
    ) VALUES (
      v_purchase.customer_id,
      v_purchase.id,
      v_caller_id,
      'active'
    )
    RETURNING id INTO v_stamp_id;

    INSERT INTO public.audit_logs (
      actor_id,
      actor_role,
      action,
      entity_type,
      entity_id,
      metadata
    ) VALUES (
      v_caller_id,
      v_caller_role,
      'STAMP_ISSUED',
      'stamps',
      v_stamp_id,
      jsonb_build_object('purchase_id', v_purchase.id, 'customer_id', v_purchase.customer_id)
    );
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_active_stamps
  FROM public.stamps
  WHERE customer_id = v_purchase.customer_id
    AND status = 'active';

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'customer_reward_id', cr.id,
        'milestone_stamps', r.milestone_stamps,
        'tier_code', r.tier_code,
        'title', r.title,
        'voucher_code', cr.voucher_code,
        'status', cr.status
      )
      ORDER BY r.milestone_stamps ASC
    ),
    '[]'::jsonb
  ) INTO v_unlocked_rewards
  FROM public.customer_rewards cr
  JOIN public.rewards r ON r.id = cr.reward_id
  WHERE cr.customer_id = v_purchase.customer_id
    AND cr.status = 'unlocked';

  RETURN jsonb_build_object(
    'purchase_id', v_purchase.id,
    'bill_number', v_purchase.bill_number,
    'final_amount', v_purchase.total_amount,
    'status', v_purchase.status,
    'verified_by', v_purchase.verified_by,
    'verified_at', v_purchase.verified_at,
    'stamp_issued', (v_stamp_id IS NOT NULL),
    'stamp_id', v_stamp_id,
    'active_stamps', v_active_stamps,
    'unlocked_rewards', v_unlocked_rewards
  );
END;
$$;

-- Restrict RPC execution strictly to authenticated users
REVOKE ALL ON FUNCTION public.verify_and_record_purchase(UUID, TEXT, TIMESTAMPTZ, TEXT, JSONB, NUMERIC, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_and_record_purchase(UUID, TEXT, TIMESTAMPTZ, TEXT, JSONB, NUMERIC, NUMERIC, TEXT) TO authenticated;

-- 6. Seed Dulha Ghar showroom product catalog (non-customer catalog items, idempotent)
INSERT INTO public.products (sku, name, category, price, stock_quantity, is_active)
VALUES
  ('DG-KUR-014', 'Ivory Raw Silk Kurta Pajama', 'Menswear', 6500.00, 24, true),
  ('DG-SHW-008', 'Navy & Zari Wedding Sherwani', 'Groom Wear', 24500.00, 7, true),
  ('DG-SAR-022', 'Banarasi Silk Festive Saree', 'Womenswear', 14900.00, 18, true),
  ('DG-KID-019', 'Royal Gold Velvet Kids Bandhgala', 'Kids Wear', 4200.00, 15, true),
  ('DG-ACC-003', 'Embroidered Silk Pocket Square Set', 'Accessories', 1450.00, 32, true),
  ('DG-ACC-009', 'Handcrafted Safa & Kalgi Brooch', 'Accessories', 650.00, 40, true)
ON CONFLICT (sku) DO NOTHING;

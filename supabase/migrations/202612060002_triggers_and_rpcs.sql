-- =============================================================================
-- Migration 0002: Triggers & Transactional RPC Functions
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helper functions for RLS & Role Checks
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = auth.uid()
    AND is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_staff_or_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() IN ('staff', 'owner'), false);
$$;

CREATE OR REPLACE FUNCTION public.is_active_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() = 'owner', false);
$$;

-- -----------------------------------------------------------------------------
-- Trigger 1: Automatic updated_at maintenance
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_purchases_updated_at ON public.purchases;
CREATE TRIGGER trg_purchases_updated_at
  BEFORE UPDATE ON public.purchases
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_rewards_updated_at ON public.rewards;
CREATE TRIGGER trg_rewards_updated_at
  BEFORE UPDATE ON public.rewards
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_customer_rewards_updated_at ON public.customer_rewards;
CREATE TRIGGER trg_customer_rewards_updated_at
  BEFORE UPDATE ON public.customer_rewards
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Trigger 2: Create customer profile automatically on auth.users signup
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member_code TEXT;
  v_full_name TEXT;
  v_email TEXT;
  v_mobile TEXT;
BEGIN
  v_member_code := 'DG-' || to_char(now(), 'YYYY') || '-' ||
    lpad(nextval('public.member_code_seq')::TEXT, 4, '0');

  v_full_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    'Valued Guest'
  );

  v_email := lower(COALESCE(NULLIF(trim(NEW.email), ''), NEW.id::TEXT || '@pending.local'));

  v_mobile := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'mobile_number'), ''),
    'PENDING-' || replace(NEW.id::TEXT, '-', '')
  );

  INSERT INTO public.profiles (
    id,
    member_code,
    full_name,
    email,
    mobile_number,
    role,
    is_active
  ) VALUES (
    NEW.id,
    v_member_code,
    v_full_name,
    v_email,
    v_mobile,
    'customer',
    true
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- -----------------------------------------------------------------------------
-- Trigger 3: Prevent profile role/privilege escalation by non-owners
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_profile_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role TEXT;
BEGIN
  -- Allow direct SQL superuser/migration runs where auth.uid() is NULL
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  v_caller_role := public.current_user_role();

  IF v_caller_role <> 'owner' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
       OR NEW.member_code IS DISTINCT FROM OLD.member_code
       OR NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Only an active owner may modify roles, activation status, or member codes.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_escalation ON public.profiles;
CREATE TRIGGER trg_guard_profile_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_privilege_escalation();

-- -----------------------------------------------------------------------------
-- Trigger 4: Validate stamp issuance rules (verified, >= INR 1000, staff/owner)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_stamp_issuance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_purchase public.purchases%ROWTYPE;
  v_customer_role TEXT;
  v_issuer RECORD;
BEGIN
  SELECT * INTO v_purchase
  FROM public.purchases
  WHERE id = NEW.purchase_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase % not found.', NEW.purchase_id;
  END IF;

  IF v_purchase.status <> 'verified' THEN
    RAISE EXCEPTION 'Cannot issue stamp: purchase % has status "%". Only verified purchases qualify.', NEW.purchase_id, v_purchase.status;
  END IF;

  IF v_purchase.total_amount < 1000.00 THEN
    RAISE EXCEPTION 'Cannot issue stamp: bill total INR % is below the minimum qualifying amount of INR 1000.00.', v_purchase.total_amount;
  END IF;

  IF v_purchase.customer_id <> NEW.customer_id THEN
    RAISE EXCEPTION 'Stamp customer_id does not match purchase customer_id.';
  END IF;

  SELECT role INTO v_customer_role
  FROM public.profiles
  WHERE id = NEW.customer_id AND is_active = true;

  IF v_customer_role IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'Stamps may only be issued to active customer profiles.';
  END IF;

  SELECT role, is_active INTO v_issuer
  FROM public.profiles
  WHERE id = NEW.issued_by;

  IF NOT FOUND OR v_issuer.is_active IS NOT TRUE OR v_issuer.role NOT IN ('staff', 'owner') THEN
    RAISE EXCEPTION 'Only active staff or owner accounts may issue stamps.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_stamp_issuance ON public.stamps;
CREATE TRIGGER trg_validate_stamp_issuance
  BEFORE INSERT ON public.stamps
  FOR EACH ROW EXECUTE FUNCTION public.validate_stamp_issuance();

-- -----------------------------------------------------------------------------
-- Trigger 5: Unlock once-per-lifetime milestones (3, 6, 9) without deducting stamps
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.unlock_lifetime_milestones()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_active_stamps INTEGER;
  v_reward RECORD;
  v_voucher TEXT;
BEGIN
  IF NEW.status <> 'active' THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_active_stamps
  FROM public.stamps
  WHERE customer_id = NEW.customer_id
    AND status = 'active';

  FOR v_reward IN
    SELECT id, voucher_prefix
    FROM public.rewards
    WHERE is_active = true
      AND milestone_stamps <= v_active_stamps
    ORDER BY milestone_stamps ASC
  LOOP
    v_voucher := v_reward.voucher_prefix || '-' ||
      upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 6));

    INSERT INTO public.customer_rewards (
      customer_id,
      reward_id,
      voucher_code,
      status
    ) VALUES (
      NEW.customer_id,
      v_reward.id,
      v_voucher,
      'unlocked'
    )
    ON CONFLICT (customer_id, reward_id) DO UPDATE
      SET status = 'unlocked',
          unlocked_at = now(),
          updated_at = now()
      WHERE public.customer_rewards.status = 'revoked';
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_unlock_lifetime_milestones ON public.stamps;
CREATE TRIGGER trg_unlock_lifetime_milestones
  AFTER INSERT ON public.stamps
  FOR EACH ROW EXECUTE FUNCTION public.unlock_lifetime_milestones();

-- -----------------------------------------------------------------------------
-- Trigger 6: Safe refund/cancellation stamp reversal & unredeemed reward revocation
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_purchase_reversal()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_voided_stamp_id UUID;
  v_active_stamps INTEGER;
  v_cr RECORD;
BEGIN
  IF OLD.status = 'verified' AND NEW.status IN ('cancelled', 'refunded') THEN
    UPDATE public.stamps
    SET status = 'voided',
        voided_at = now(),
        void_reason = COALESCE(NULLIF(trim(NEW.notes), ''), 'Purchase ' || NEW.status)
    WHERE purchase_id = NEW.id
      AND status = 'active'
    RETURNING id INTO v_voided_stamp_id;

    IF v_voided_stamp_id IS NOT NULL THEN
      INSERT INTO public.audit_logs (
        actor_id,
        actor_role,
        action,
        entity_type,
        entity_id,
        metadata
      ) VALUES (
        auth.uid(),
        public.current_user_role(),
        'STAMP_VOIDED',
        'stamps',
        v_voided_stamp_id,
        jsonb_build_object(
          'purchase_id', NEW.id,
          'bill_number', NEW.bill_number,
          'purchase_status', NEW.status
        )
      );
    END IF;

    SELECT COUNT(*)::INTEGER INTO v_active_stamps
    FROM public.stamps
    WHERE customer_id = NEW.customer_id
      AND status = 'active';

    FOR v_cr IN
      SELECT cr.id, cr.status, r.milestone_stamps, r.tier_code
      FROM public.customer_rewards cr
      JOIN public.rewards r ON r.id = cr.reward_id
      WHERE cr.customer_id = NEW.customer_id
        AND r.milestone_stamps > v_active_stamps
      FOR UPDATE OF cr
    LOOP
      IF v_cr.status = 'unlocked' THEN
        UPDATE public.customer_rewards
        SET status = 'revoked',
            updated_at = now()
        WHERE id = v_cr.id;

        INSERT INTO public.audit_logs (
          actor_id,
          actor_role,
          action,
          entity_type,
          entity_id,
          metadata
        ) VALUES (
          auth.uid(),
          public.current_user_role(),
          'REWARD_REVOKED',
          'customer_rewards',
          v_cr.id,
          jsonb_build_object(
            'purchase_id', NEW.id,
            'milestone_stamps', v_cr.milestone_stamps,
            'remaining_active_stamps', v_active_stamps
          )
        );
      ELSIF v_cr.status = 'redeemed' THEN
        INSERT INTO public.audit_logs (
          actor_id,
          actor_role,
          action,
          entity_type,
          entity_id,
          metadata
        ) VALUES (
          auth.uid(),
          public.current_user_role(),
          'REFUND_AFTER_REWARD_REDEMPTION',
          'customer_rewards',
          v_cr.id,
          jsonb_build_object(
            'purchase_id', NEW.id,
            'milestone_stamps', v_cr.milestone_stamps,
            'tier_code', v_cr.tier_code,
            'remaining_active_stamps', v_active_stamps
          )
        );
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_handle_purchase_reversal ON public.purchases;
CREATE TRIGGER trg_handle_purchase_reversal
  AFTER UPDATE OF status ON public.purchases
  FOR EACH ROW EXECUTE FUNCTION public.handle_purchase_reversal();

-- -----------------------------------------------------------------------------
-- Trigger 7: Validate staff-authorized redemption & gift stock before insert
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_redemption_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_authorizer RECORD;
  v_cr public.customer_rewards%ROWTYPE;
  v_reward public.rewards%ROWTYPE;
  v_active_stamps INTEGER;
BEGIN
  SELECT role, is_active INTO v_authorizer
  FROM public.profiles
  WHERE id = NEW.authorized_by;

  IF NOT FOUND OR v_authorizer.is_active IS NOT TRUE OR v_authorizer.role NOT IN ('staff', 'owner') THEN
    RAISE EXCEPTION 'Redemption must be authorized by an active staff member or owner.';
  END IF;

  SELECT * INTO v_cr
  FROM public.customer_rewards
  WHERE id = NEW.customer_reward_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer reward % not found.', NEW.customer_reward_id;
  END IF;

  IF v_cr.customer_id <> NEW.customer_id OR v_cr.reward_id <> NEW.reward_id THEN
    RAISE EXCEPTION 'Redemption customer_id or reward_id does not match customer_rewards.';
  END IF;

  IF v_cr.status <> 'unlocked' THEN
    RAISE EXCEPTION 'Reward milestone is not eligible for redemption (current status: "%").', v_cr.status;
  END IF;

  SELECT * INTO v_reward
  FROM public.rewards
  WHERE id = NEW.reward_id
  FOR UPDATE;

  IF NOT FOUND OR v_reward.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Reward tier is inactive or missing.';
  END IF;

  IF v_reward.stock_quantity <= 0 THEN
    RAISE EXCEPTION 'Gift inventory out of stock for %.', v_reward.tier_code;
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_active_stamps
  FROM public.stamps
  WHERE customer_id = NEW.customer_id
    AND status = 'active';

  IF v_active_stamps < v_reward.milestone_stamps THEN
    RAISE EXCEPTION 'Customer has % active stamps but % are required.', v_active_stamps, v_reward.milestone_stamps;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_redemption_insert ON public.redemptions;
CREATE TRIGGER trg_validate_redemption_insert
  BEFORE INSERT ON public.redemptions
  FOR EACH ROW EXECUTE FUNCTION public.validate_redemption_insert();

-- =============================================================================
-- Transactional RPC Functions (SECURITY DEFINER)
-- =============================================================================

-- 1. Create purchase + line items using authoritative product prices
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
    total_amount,
    payment_method,
    status,
    notes
  ) VALUES (
    trim(p_bill_number),
    p_customer_id,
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

    v_total := v_total + (v_qty * v_product.price);
  END LOOP;

  UPDATE public.purchases
  SET total_amount = v_total,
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

-- 2. Verify purchase and issue 1 stamp if total_amount >= INR 1000.00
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

  RETURN jsonb_build_object(
    'purchase_id', v_purchase.id,
    'bill_number', v_purchase.bill_number,
    'status', v_purchase.status,
    'stamp_issued', (v_stamp_id IS NOT NULL),
    'stamp_id', v_stamp_id
  );
END;
$$;

-- 3. Cancel or refund purchase safely (restores product stock & voids stamps)
CREATE OR REPLACE FUNCTION public.reverse_purchase(
  p_purchase_id UUID,
  p_new_status TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS public.purchases
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_purchase public.purchases%ROWTYPE;
  v_line RECORD;
BEGIN
  IF v_caller_role NOT IN ('staff', 'owner') THEN
    RAISE EXCEPTION 'Only active staff or owners may cancel or refund purchases.';
  END IF;

  IF p_new_status NOT IN ('cancelled', 'refunded') THEN
    RAISE EXCEPTION 'Target reversal status must be cancelled or refunded.';
  END IF;

  SELECT * INTO v_purchase
  FROM public.purchases
  WHERE id = p_purchase_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase % not found.', p_purchase_id;
  END IF;

  IF v_purchase.status IN ('cancelled', 'refunded') THEN
    RAISE EXCEPTION 'Purchase % is already %.', p_purchase_id, v_purchase.status;
  END IF;

  -- Restore product inventory
  FOR v_line IN
    SELECT product_id, quantity
    FROM public.purchase_items
    WHERE purchase_id = v_purchase.id
  LOOP
    UPDATE public.products
    SET stock_quantity = stock_quantity + v_line.quantity,
        updated_at = now()
    WHERE id = v_line.product_id;
  END LOOP;

  UPDATE public.purchases
  SET status = p_new_status,
      notes = COALESCE(NULLIF(trim(p_reason), ''), notes),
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
    'PURCHASE_REVERSED',
    'purchases',
    v_purchase.id,
    jsonb_build_object('bill_number', v_purchase.bill_number, 'new_status', p_new_status, 'reason', p_reason)
  );

  RETURN v_purchase;
END;
$$;

-- 4. Staff-authorized reward redemption (row-locked, decrements gift stock, never deducts stamps)
CREATE OR REPLACE FUNCTION public.redeem_customer_reward(
  p_customer_reward_id UUID,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.redemptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_cr public.customer_rewards%ROWTYPE;
  v_redemption public.redemptions%ROWTYPE;
BEGIN
  IF v_caller_role NOT IN ('staff', 'owner') THEN
    RAISE EXCEPTION 'Only active staff or owners may authorize gift redemptions.';
  END IF;

  SELECT * INTO v_cr
  FROM public.customer_rewards
  WHERE id = p_customer_reward_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer reward % not found.', p_customer_reward_id;
  END IF;

  -- Trigger validate_redemption_insert locks rewards row & checks stock/stamps/status
  INSERT INTO public.redemptions (
    customer_reward_id,
    customer_id,
    reward_id,
    authorized_by,
    notes
  ) VALUES (
    v_cr.id,
    v_cr.customer_id,
    v_cr.reward_id,
    v_caller_id,
    p_notes
  )
  RETURNING * INTO v_redemption;

  UPDATE public.customer_rewards
  SET status = 'redeemed',
      updated_at = now()
  WHERE id = v_cr.id;

  UPDATE public.rewards
  SET stock_quantity = stock_quantity - 1,
      updated_at = now()
  WHERE id = v_cr.reward_id
    AND stock_quantity > 0;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gift inventory could not be decremented.';
  END IF;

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
    'REWARD_REDEEMED',
    'redemptions',
    v_redemption.id,
    jsonb_build_object(
      'customer_reward_id', v_cr.id,
      'customer_id', v_cr.customer_id,
      'reward_id', v_cr.reward_id
    )
  );

  RETURN v_redemption;
END;
$$;

-- 5. Owner-only staff/role management
CREATE OR REPLACE FUNCTION public.set_staff_role(
  p_target_profile_id UUID,
  p_new_role TEXT,
  p_is_active BOOLEAN DEFAULT true
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_target public.profiles%ROWTYPE;
  v_other_owners INTEGER;
BEGIN
  IF v_caller_role <> 'owner' THEN
    RAISE EXCEPTION 'Only an active owner may manage staff roles.';
  END IF;

  IF p_new_role NOT IN ('customer', 'staff', 'owner') THEN
    RAISE EXCEPTION 'Invalid role "%".', p_new_role;
  END IF;

  SELECT * INTO v_target
  FROM public.profiles
  WHERE id = p_target_profile_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target profile % not found.', p_target_profile_id;
  END IF;

  IF v_target.role = 'owner' AND (p_new_role <> 'owner' OR p_is_active IS NOT TRUE) THEN
    SELECT COUNT(*)::INTEGER INTO v_other_owners
    FROM public.profiles
    WHERE role = 'owner' AND is_active = true AND id <> p_target_profile_id;

    IF v_other_owners = 0 THEN
      RAISE EXCEPTION 'Cannot demote or deactivate the last active owner.';
    END IF;
  END IF;

  UPDATE public.profiles
  SET role = p_new_role,
      is_active = p_is_active,
      updated_at = now()
  WHERE id = p_target_profile_id
  RETURNING * INTO v_target;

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
    'ROLE_UPDATED',
    'profiles',
    v_target.id,
    jsonb_build_object('new_role', p_new_role, 'is_active', p_is_active)
  );

  RETURN v_target;
END;
$$;

-- Restrict RPC execution to authenticated Supabase users
REVOKE ALL ON FUNCTION public.create_purchase_with_items(TEXT, UUID, TEXT, JSONB, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_purchase_and_issue_stamp(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reverse_purchase(UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.redeem_customer_reward(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_staff_role(UUID, TEXT, BOOLEAN) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_purchase_with_items(TEXT, UUID, TEXT, JSONB, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_purchase_and_issue_stamp(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_purchase(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_customer_reward(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_staff_role(UUID, TEXT, BOOLEAN) TO authenticated;

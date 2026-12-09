-- =============================================================================
-- Migration 0016: Admin Product Management, Storage Bucket & Audit Trail
-- =============================================================================
-- 1. Safely extends existing `public.products` with `description`,
--    `original_price`, `image_url`, and `image_path` without altering billing,
--    stamps, or existing catalog rows.
-- 2. Enforces normalized SKU uniqueness and safe non-negative constraints.
-- 3. Blocks hard deletion of products referenced by `public.purchase_items`
--    with a clear error message (preserves historical showroom bills).
-- 4. Updates RLS on `public.products` so active staff and owners can create
--    and update/archive products, permanent DELETE remains owner-only, and
--    customers can only read active catalog records.
-- 5. Audits all product INSERT/UPDATE/DELETE operations to `public.audit_logs`.
-- 6. Creates the `product-images` Supabase Storage bucket (2 MB, JPG/PNG/WebP)
--    with staff/owner write & delete access.
-- =============================================================================

-- 1. Extend existing public.products table safely
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS original_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS image_path TEXT;

ALTER TABLE public.products DROP CONSTRAINT IF EXISTS chk_products_sku_nonempty;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS chk_products_name_nonempty;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS chk_products_category_nonempty;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS chk_products_original_price;

ALTER TABLE public.products
  ADD CONSTRAINT chk_products_sku_nonempty CHECK (char_length(trim(sku)) >= 2),
  ADD CONSTRAINT chk_products_name_nonempty CHECK (char_length(trim(name)) >= 2),
  ADD CONSTRAINT chk_products_category_nonempty CHECK (char_length(trim(category)) >= 2),
  ADD CONSTRAINT chk_products_original_price CHECK (original_price IS NULL OR original_price >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS uq_products_sku_normalized
  ON public.products (upper(trim(sku)));

-- 2. Normalize SKU, name, category, and optional description on write
CREATE OR REPLACE FUNCTION public.normalize_product_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.sku := upper(trim(NEW.sku));
  NEW.name := trim(NEW.name);
  NEW.category := trim(NEW.category);
  NEW.description := NULLIF(trim(COALESCE(NEW.description, '')), '');
  NEW.image_url := NULLIF(trim(COALESCE(NEW.image_url, '')), '');
  NEW.image_path := NULLIF(trim(COALESCE(NEW.image_path, '')), '');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_product_fields ON public.products;
CREATE TRIGGER trg_normalize_product_fields
  BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.normalize_product_fields();

-- 3. Prevent hard deletion of products linked to purchase_items
CREATE OR REPLACE FUNCTION public.prevent_delete_linked_product()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.purchase_items WHERE product_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'Cannot delete product "%": it is already linked to showroom bill records. Archive it instead to preserve billing history.', OLD.name
      USING ERRCODE = '23503';
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_delete_linked_product ON public.products;
CREATE TRIGGER trg_prevent_delete_linked_product
  BEFORE DELETE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.prevent_delete_linked_product();

-- 4. Append-only audit logging for product CRUD
CREATE OR REPLACE FUNCTION public.audit_product_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action TEXT;
  v_entity_id UUID;
  v_metadata JSONB;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'PRODUCT_CREATED';
    v_entity_id := NEW.id;
    v_metadata := jsonb_build_object(
      'sku', NEW.sku,
      'name', NEW.name,
      'category', NEW.category,
      'price', NEW.price,
      'original_price', NEW.original_price,
      'stock_quantity', NEW.stock_quantity,
      'is_active', NEW.is_active
    );
  ELSIF TG_OP = 'UPDATE' THEN
    v_action := 'PRODUCT_UPDATED';
    v_entity_id := NEW.id;
    v_metadata := jsonb_build_object(
      'sku', NEW.sku,
      'name', NEW.name,
      'category', NEW.category,
      'previous_price', OLD.price,
      'new_price', NEW.price,
      'previous_original_price', OLD.original_price,
      'new_original_price', NEW.original_price,
      'previous_stock', OLD.stock_quantity,
      'new_stock', NEW.stock_quantity,
      'previous_active', OLD.is_active,
      'new_active', NEW.is_active
    );
  ELSE
    v_action := 'PRODUCT_DELETED';
    v_entity_id := OLD.id;
    v_metadata := jsonb_build_object(
      'sku', OLD.sku,
      'name', OLD.name,
      'category', OLD.category
    );
  END IF;

  INSERT INTO public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    metadata
  ) VALUES (
    auth.uid(),
    COALESCE(public.current_user_role(), 'system'),
    v_action,
    'products',
    v_entity_id,
    v_metadata
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_product_changes ON public.products;
CREATE TRIGGER trg_audit_product_changes
  AFTER INSERT OR UPDATE OR DELETE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.audit_product_changes();

REVOKE ALL ON FUNCTION public.prevent_delete_linked_product() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.audit_product_changes() FROM PUBLIC, anon, authenticated;

-- 5. Least-privilege table grants & RLS policies on public.products
REVOKE ALL ON public.products FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;

DROP POLICY IF EXISTS products_select_customer ON public.products;
CREATE POLICY products_select_customer ON public.products
  FOR SELECT TO authenticated
  USING (is_active = true OR (SELECT public.is_active_staff_or_owner()));

DROP POLICY IF EXISTS products_insert_owner ON public.products;
DROP POLICY IF EXISTS products_insert_staff_or_owner ON public.products;
CREATE POLICY products_insert_staff_or_owner ON public.products
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_active_staff_or_owner()));

DROP POLICY IF EXISTS products_update_owner ON public.products;
DROP POLICY IF EXISTS products_update_staff_or_owner ON public.products;
CREATE POLICY products_update_staff_or_owner ON public.products
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_active_staff_or_owner()))
  WITH CHECK ((SELECT public.is_active_staff_or_owner()));

DROP POLICY IF EXISTS products_delete_owner ON public.products;
CREATE POLICY products_delete_owner ON public.products
  FOR DELETE TO authenticated
  USING ((SELECT public.is_active_owner()));

-- 6. Dedicated Supabase Storage bucket `product-images` (2 MB, JPEG/PNG/WebP)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
  SET public = true,
      file_size_limit = 2097152,
      allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS product_images_select_public ON storage.objects;
CREATE POLICY product_images_select_public ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS product_images_insert_staff_or_owner ON storage.objects;
CREATE POLICY product_images_insert_staff_or_owner ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'product-images'
    AND (SELECT public.is_active_staff_or_owner())
  );

DROP POLICY IF EXISTS product_images_update_staff_or_owner ON storage.objects;
CREATE POLICY product_images_update_staff_or_owner ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'product-images'
    AND (SELECT public.is_active_staff_or_owner())
  )
  WITH CHECK (
    bucket_id = 'product-images'
    AND (SELECT public.is_active_staff_or_owner())
  );

DROP POLICY IF EXISTS product_images_delete_staff_or_owner ON storage.objects;
CREATE POLICY product_images_delete_staff_or_owner ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'product-images'
    AND (SELECT public.is_active_staff_or_owner())
  );

-- =============================================================================
-- Migration 0006: Strict RLS Write Enforcement via Validated RPCs
-- Ensures inactive users cannot update profiles and all purchase/item writes
-- flow exclusively through validated SECURITY DEFINER transactional RPCs.
-- =============================================================================

-- Require active profile for self-update (owners may still manage any profile)
DROP POLICY IF EXISTS profiles_update_policy ON public.profiles;
CREATE POLICY profiles_update_policy ON public.profiles
  FOR UPDATE TO authenticated
  USING (
    (id = (SELECT auth.uid()) AND is_active = true)
    OR (SELECT public.is_active_owner())
  )
  WITH CHECK (
    (id = (SELECT auth.uid()) AND is_active = true)
    OR (SELECT public.is_active_owner())
  );

-- Enforce that purchases & purchase_items mutations go through RPCs only
DROP POLICY IF EXISTS purchases_insert_staff_owner ON public.purchases;
DROP POLICY IF EXISTS purchases_update_staff_owner ON public.purchases;
DROP POLICY IF EXISTS purchase_items_insert_staff_owner ON public.purchase_items;

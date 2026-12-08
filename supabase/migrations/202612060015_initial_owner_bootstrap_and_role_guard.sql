-- =============================================================================
-- Migration 0015: Hardened Role-Escalation Trigger & Initial Owner Bootstrap
-- =============================================================================

-- 1. Hardened privilege-escalation trigger (SECURITY INVOKER so current_user is authentic)
CREATE OR REPLACE FUNCTION public.guard_profile_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $guard_fn$
DECLARE
  v_caller_role         TEXT;
  v_is_trusted_db_admin BOOLEAN := false;
  v_jwt_role            TEXT := COALESCE(auth.role(), '');
BEGIN
  -- Verify a genuine direct database-admin / migration context:
  -- 1. True executing role is postgres or supabase_admin (never masked by SECURITY DEFINER)
  -- 2. Underlying connection is NOT the PostgREST 'authenticator' pool
  -- 3. No client JWT user ID or client JWT role ('anon' / 'authenticated') is attached
  v_is_trusted_db_admin := (
    current_user IN ('postgres', 'supabase_admin')
    AND session_user IN ('postgres', 'supabase_admin')
    AND auth.uid() IS NULL
    AND v_jwt_role NOT IN ('anon', 'authenticated')
  );

  IF v_is_trusted_db_admin THEN
    RETURN NEW;
  END IF;

  -- Unauthenticated / anonymous / missing-UID callers are never trusted for protected columns
  IF current_user = 'anon' OR v_jwt_role = 'anon' OR auth.uid() IS NULL THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
       OR NEW.member_code IS DISTINCT FROM OLD.member_code
       OR NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Unauthorized request cannot modify protected profile fields.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- Authenticated browser / API requests: check active database role via SECURITY DEFINER helper
  v_caller_role := public.current_user_role();

  IF v_caller_role IS DISTINCT FROM 'owner' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
       OR NEW.member_code IS DISTINCT FROM OLD.member_code
       OR NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Only an active owner may modify roles, activation status, or member codes.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$guard_fn$;

REVOKE ALL ON FUNCTION public.guard_profile_privilege_escalation()
  FROM PUBLIC, anon, authenticated;

-- 2. Initial Owner Bootstrap Function (SECURITY INVOKER; restricted strictly to DB admins)
CREATE OR REPLACE FUNCTION public.bootstrap_initial_owner(
  p_email     TEXT,
  p_full_name TEXT DEFAULT NULL
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $bootstrap_fn$
DECLARE
  v_normalized_email TEXT := lower(trim(COALESCE(p_email, '')));
  v_clean_name       TEXT := NULLIF(trim(COALESCE(p_full_name, '')), '');
  v_jwt_role         TEXT := COALESCE(auth.role(), '');
  v_auth_user        RECORD;
  v_existing_profile public.profiles%ROWTYPE;
  v_updated_profile  public.profiles%ROWTYPE;
BEGIN
  -- True executing role & connection check (SECURITY INVOKER ensures authentic current_user)
  IF current_user NOT IN ('postgres', 'supabase_admin')
     OR session_user NOT IN ('postgres', 'supabase_admin')
     OR auth.uid() IS NOT NULL
     OR v_jwt_role IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'Initial owner bootstrap is restricted strictly to trusted database-admin sessions.'
      USING ERRCODE = '42501';
  END IF;

  IF v_normalized_email = '' THEN
    RAISE EXCEPTION 'Target owner email is required.';
  END IF;

  IF v_clean_name IS NOT NULL AND char_length(v_clean_name) < 2 THEN
    RAISE EXCEPTION 'Full name must be at least 2 characters.';
  END IF;

  -- Serialize concurrent bootstrap calls across transactions
  PERFORM pg_advisory_xact_lock(hashtext('public.bootstrap_initial_owner'));

  -- Single initial owner invariant: permanently fails once an active owner exists
  IF EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE role = 'owner'
      AND is_active = true
  ) THEN
    RAISE EXCEPTION 'An active owner account already exists. Initial owner bootstrap can only run once.';
  END IF;

  -- Require existing, email-confirmed Supabase Auth user (never creates a new user)
  SELECT id, email, email_confirmed_at
  INTO v_auth_user
  FROM auth.users
  WHERE lower(email) = v_normalized_email
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No Supabase Auth user found with email "%".', v_normalized_email;
  END IF;

  IF v_auth_user.email_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Auth user "%" has not confirmed their email yet.', v_normalized_email;
  END IF;

  SELECT *
  INTO v_existing_profile
  FROM public.profiles
  WHERE id = v_auth_user.id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile row missing for Auth user %.', v_auth_user.id;
  END IF;

  -- Promote existing profile in place, preserving id (592ac822-3a58-487d-a3f1-6ab84edcb594) and member_code (DG-2026-0045)
  UPDATE public.profiles
  SET role = 'owner',
      is_active = true,
      full_name = COALESCE(v_clean_name, v_existing_profile.full_name),
      updated_at = now()
  WHERE id = v_existing_profile.id
  RETURNING * INTO v_updated_profile;

  -- Audit log record
  INSERT INTO public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    metadata
  ) VALUES (
    v_updated_profile.id,
    'owner',
    'INITIAL_OWNER_PROVISIONED',
    'profiles',
    v_updated_profile.id,
    jsonb_build_object(
      'email', v_updated_profile.email,
      'member_code', v_updated_profile.member_code,
      'previous_role', v_existing_profile.role,
      'new_role', v_updated_profile.role,
      'db_current_user', current_user,
      'db_session_user', session_user
    )
  );

  RETURN v_updated_profile;
END;
$bootstrap_fn$;

-- 3. Revoke execute from all client and API roles
REVOKE ALL ON FUNCTION public.bootstrap_initial_owner(TEXT, TEXT)
  FROM PUBLIC, anon, authenticated, service_role;

-- 4. Promote existing confirmed account in place (preserves ID & member_code DG-2026-0045)
SELECT public.bootstrap_initial_owner('prateekgupta88821@gmail.com');

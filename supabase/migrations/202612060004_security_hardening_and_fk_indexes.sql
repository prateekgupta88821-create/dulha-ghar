-- =============================================================================
-- Migration 0004: Function Privilege Hardening & Covering FK Indexes
-- =============================================================================

-- Add covering indexes for remaining foreign keys
CREATE INDEX IF NOT EXISTS idx_customer_rewards_reward_id
  ON public.customer_rewards (reward_id);

CREATE INDEX IF NOT EXISTS idx_redemptions_reward_id
  ON public.redemptions (reward_id);

CREATE INDEX IF NOT EXISTS idx_stamps_issued_by
  ON public.stamps (issued_by);

-- Revoke anon/public execution on all trigger functions (triggers run internally)
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_profile_privilege_escalation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_stamp_issuance() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.unlock_lifetime_milestones() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_purchase_reversal() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_redemption_insert() FROM PUBLIC, anon, authenticated;

-- Revoke anon/public execution on RLS helpers and transactional RPCs
REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_active_staff_or_owner() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_active_owner() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_purchase_with_items(TEXT, UUID, TEXT, JSONB, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.verify_purchase_and_issue_stamp(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reverse_purchase(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.redeem_customer_reward(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_staff_role(UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_staff_or_owner() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_owner() TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_purchase_with_items(TEXT, UUID, TEXT, JSONB, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_purchase_and_issue_stamp(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_purchase(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_customer_reward(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_staff_role(UUID, TEXT, BOOLEAN) TO authenticated;

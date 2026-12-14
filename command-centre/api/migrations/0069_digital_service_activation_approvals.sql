-- Put digital-service activation proposals into the Admin-only approval queue.
-- Existing pending proposals are backfilled without changing their service status.
BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS uq_pending_digital_service_activation_approval
  ON approvals (organisation_id, resource_type, resource_id)
  WHERE resource_type = 'digital_service_activation' AND status = 'pending';

INSERT INTO approval_policies
  (id, organisation_id, approval_type, approver_roles, escalation_hours, active, created_by_user_id, updated_by_user_id)
SELECT
  md5('digital-service-activation-policy:' || o.id::text)::uuid,
  o.id, 'digital_service_activation', ARRAY['super_admin']::text[], 24, true, u.id, u.id
FROM organisations o
JOIN organisation_memberships m ON m.organisation_id = o.id AND m.membership_status = 'active'
JOIN platform_users u ON u.id = m.user_id AND u.is_active = true
JOIN user_roles r ON r.user_id = u.id AND r.role = 'super_admin'
WHERE o.slug = 'arftech-limited' AND o.status = 'active'
ORDER BY u.created_at
LIMIT 1
ON CONFLICT (organisation_id, approval_type) DO NOTHING;

INSERT INTO approval_policy_stages
  (id, organisation_id, approval_type, stage_number, approver_roles, assigned_to_user_id)
SELECT
  md5('digital-service-activation-policy-stage:' || p.organisation_id::text)::uuid,
  p.organisation_id, p.approval_type, 1, ARRAY['super_admin']::text[], NULL
FROM approval_policies p
WHERE p.approval_type = 'digital_service_activation'
  AND p.active = true
  AND p.approver_roles = ARRAY['super_admin']::text[]
ON CONFLICT (organisation_id, approval_type, stage_number) DO NOTHING;

INSERT INTO approvals
  (id, organisation_id, requested_by_user_id, approval_type, resource_type, resource_id, summary)
SELECT
  md5('digital-service-activation:' || s.service_code)::uuid,
  o.id, requester.id, 'digital_service_activation', 'digital_service_activation',
  s.service_code, s.display_name || ' activation · ' || s.provider_code
FROM digital_service_catalog s
JOIN organisations o ON o.slug = 'arftech-limited' AND o.status = 'active'
JOIN platform_users requester ON requester.identity_subject = s.activation_proposed_by AND requester.is_active = true
JOIN organisation_memberships m ON m.organisation_id = o.id AND m.user_id = requester.id AND m.membership_status = 'active'
-- Preserve already-submitted proposals from active organisation members. This
-- historical backfill is not the Staff proposal endpoint; new proposals remain
-- Staff-only and decisions remain Super Admin-only.
JOIN approval_policies p ON p.organisation_id = o.id
  AND p.approval_type = 'digital_service_activation' AND p.active = true
WHERE s.category_code = 'DATA' AND s.status = 'pending'
  AND s.activation_proposed_by IS NOT NULL AND s.activation_proposed_at IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM approvals a
    WHERE a.organisation_id = o.id AND a.resource_type = 'digital_service_activation'
      AND a.resource_id = s.service_code AND a.status = 'pending'
  )
ON CONFLICT DO NOTHING;

INSERT INTO approval_stages
  (id, organisation_id, approval_id, stage_number, approver_roles, assigned_to_user_id)
SELECT
  md5('digital-service-activation-stage:' || a.id::text)::uuid,
  a.organisation_id, a.id, ps.stage_number, ps.approver_roles, ps.assigned_to_user_id
FROM approvals a
JOIN approval_policy_stages ps ON ps.organisation_id = a.organisation_id
  AND ps.approval_type = a.approval_type
WHERE a.resource_type = 'digital_service_activation'
  AND a.approval_type = 'digital_service_activation'
  AND a.status = 'pending'
ON CONFLICT (organisation_id, approval_id, stage_number) DO NOTHING;

INSERT INTO approval_history
  (id, organisation_id, approval_id, event_type, actor_user_id, metadata)
SELECT
  md5('digital-service-activation-history:' || a.id::text)::uuid,
  a.organisation_id, a.id, 'submitted', a.requested_by_user_id,
  jsonb_build_object('approvalType', a.approval_type, 'serviceCode', a.resource_id, 'backfilled', true)
FROM approvals a
WHERE a.resource_type = 'digital_service_activation'
  AND a.approval_type = 'digital_service_activation'
  AND a.status = 'pending'
  AND NOT EXISTS (
    SELECT 1 FROM approval_history h WHERE h.approval_id = a.id AND h.event_type = 'submitted'
  )
ON CONFLICT DO NOTHING;

INSERT INTO audit_events
  (id, organisation_id, actor_user_id, action, resource_type, resource_id, outcome, request_id, metadata)
SELECT
  md5('digital-service-activation-audit:' || a.id::text)::uuid,
  a.organisation_id, a.requested_by_user_id, 'approval.submitted',
  'digital_service_activation', a.resource_id, 'success',
  md5('digital-service-activation-request:' || a.id::text),
  jsonb_build_object('approvalId', a.id, 'backfilled', true)
FROM approvals a
WHERE a.resource_type = 'digital_service_activation'
  AND a.approval_type = 'digital_service_activation'
  AND a.status = 'pending'
  AND NOT EXISTS (
    SELECT 1 FROM audit_events e WHERE e.action = 'approval.submitted'
      AND e.resource_type = 'digital_service_activation' AND e.resource_id = a.resource_id
  )
ON CONFLICT DO NOTHING;

COMMIT;

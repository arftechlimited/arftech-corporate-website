-- Dedicated pricing permissions. Existing roles and assignments remain unchanged.
BEGIN;

ALTER TABLE user_roles DROP CONSTRAINT IF EXISTS user_roles_role_check;
ALTER TABLE user_roles ADD CONSTRAINT user_roles_role_check CHECK (role IN (
  'super_admin', 'executive', 'division_lead', 'project_manager',
  'finance', 'staff', 'client_partner', 'pricing_editor', 'pricing_approver'
));

COMMIT;

-- Database-level tenant isolation regression tests.
-- Run after all migrations against a disposable PostgreSQL database.
BEGIN;

INSERT INTO organisations (id, legal_name, slug) VALUES
  ('10000000-0000-4000-8000-000000000001', 'ARFTECH Test Tenant A', 'test-tenant-a'),
  ('10000000-0000-4000-8000-000000000002', 'ARFTECH Test Tenant B', 'test-tenant-b');

INSERT INTO platform_users (id, identity_provider, identity_subject, display_name, email) VALUES
  ('20000000-0000-4000-8000-000000000001', 'test', 'tenant-a-user', 'Tenant A User', 'tenant-a@example.invalid'),
  ('20000000-0000-4000-8000-000000000002', 'test', 'tenant-b-user', 'Tenant B User', 'tenant-b@example.invalid');

INSERT INTO organisation_memberships (organisation_id, user_id, membership_status, joined_at) VALUES
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'active', now()),
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'active', now());

INSERT INTO projects (id, organisation_id, division_id, reference_code, title, status) VALUES
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'software-engineering-digital-platforms', 'TENANT-A-PROJECT', 'Tenant A project', 'planned'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'software-engineering-digital-platforms', 'TENANT-B-PROJECT', 'Tenant B project', 'planned');

INSERT INTO partnership_opportunities (id, organisation_id, division_id, reference_code, title)
VALUES
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'software-engineering-digital-platforms', 'TENANT-A-OPP', 'Tenant A opportunity'),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'software-engineering-digital-platforms', 'TENANT-B-OPP', 'Tenant B opportunity');

INSERT INTO proposals (id, organisation_id, opportunity_id, reference_code, title, created_by_user_id)
VALUES
  ('50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'TENANT-A-PROP', 'Tenant A proposal', '20000000-0000-4000-8000-000000000001');

INSERT INTO suppliers (id, organisation_id, name, created_by_user_id)
VALUES ('80000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000001',
        'Tenant A supplier', '20000000-0000-4000-8000-000000000001');

INSERT INTO approvals (
  id, organisation_id, requested_by_user_id, approval_type, resource_type, resource_id, summary
) VALUES (
  '90000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  'test', 'test', 'tenant-a-resource', 'Tenant A approval'
);

DO $$
BEGIN
  BEGIN
    INSERT INTO tasks (id, organisation_id, division_id, project_id, title, created_by_user_id)
    VALUES ('60000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002',
      'software-engineering-digital-platforms', '30000000-0000-4000-8000-000000000001',
      'Cross-tenant project reference must fail', '20000000-0000-4000-8000-000000000002');
    RAISE EXCEPTION 'Tenant isolation regression: task accepted a project from another organisation';
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE NOTICE 'PASS: task cannot reference another organisation project';
  END;

  BEGIN
    INSERT INTO commercial_contracts (
      id, organisation_id, opportunity_id, proposal_id, division_id, reference_code,
      counterparty_name, title, contract_type, owner_user_id
    ) VALUES (
      '70000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000002',
      '40000000-0000-4000-8000-000000000002',
      '50000000-0000-4000-8000-000000000001',
      'software-engineering-digital-platforms', 'TENANT-B-CROSS-PROP',
      'Test counterparty', 'Cross-tenant proposal must fail', 'service',
      '20000000-0000-4000-8000-000000000002'
    );
    RAISE EXCEPTION 'Tenant isolation regression: contract accepted a proposal from another organisation';
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE NOTICE 'PASS: contract cannot reference another organisation proposal';
  END;
  BEGIN
    INSERT INTO purchase_requisitions (
      id, organisation_id, reference_code, division_id, supplier_id, title, justification,
      amount, currency, requested_by_user_id
    ) VALUES (
      'a0000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000002',
      'TENANT-B-CROSS-SUPPLIER', 'software-engineering-digital-platforms',
      '80000000-0000-4000-8000-000000000001', 'Cross-tenant supplier', 'Isolation test',
      10.00, 'NGN', '20000000-0000-4000-8000-000000000002'
    );
    RAISE EXCEPTION 'Tenant isolation regression: requisition accepted another organisation supplier';
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE NOTICE 'PASS: requisition cannot reference another organisation supplier';
  END;

  BEGIN
    INSERT INTO expenses (
      id, organisation_id, division_id, reference_code, description, amount, currency,
      expense_date, submitted_by_user_id, approval_id
    ) VALUES (
      'b0000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000002',
      'software-engineering-digital-platforms', 'TENANT-B-CROSS-APPROVAL',
      'Cross-tenant approval', 10.00, 'NGN', CURRENT_DATE,
      '20000000-0000-4000-8000-000000000002',
      '90000000-0000-4000-8000-000000000001'
    );
    RAISE EXCEPTION 'Tenant isolation regression: expense accepted another organisation approval';
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE NOTICE 'PASS: expense cannot reference another organisation approval';
  END;

END $$;

ROLLBACK;

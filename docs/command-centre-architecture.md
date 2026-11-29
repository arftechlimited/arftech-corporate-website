# ARFTECH Command Centre — Architecture Blueprint

Status: Planning baseline  
Company: ARFTECH LIMITED  
Public website: https://arftech.com.ng/

## 1. Purpose

The Command Centre is the proposed internal operating platform for coordinating ARFTECH's divisions, clients, projects, partnerships and management reporting. It is separate from the public corporate website.

This document is an architecture baseline, not a claim that an operational admin system or authentication service is already deployed.

## 2. Division structure

The platform must preserve the eight approved capability divisions:

1. Software Engineering & Digital Platforms
2. Artificial Intelligence & Automation
3. Cloud & Enterprise Technology
4. ICT Infrastructure & Technology Supply
5. Digital Commerce & Business Solutions
6. Technology Consulting & Project Delivery
7. Digital Mobility, Logistics & Connected Services
8. Technology Hubs & Digital Enablement

Each division should have a lead, service catalogue, active opportunities, assigned projects, delivery status, resource view and performance indicators. Division access must be scoped by role and assignment.

## 3. Core workspaces

- Executive overview: organisation-wide status, decisions required, risks and approved performance summaries.
- Division workspaces: services, pipeline, delivery plans, assigned people and division-level reporting.
- Client relationship management: enquiries, organisations, contacts, consent and communication history.
- Project delivery: milestones, tasks, ownership, dependencies, risks, documents and acceptance.
- Partnerships and proposals: partner records, opportunity qualification, proposal versions, approvals and outcomes.
- Finance and procurement: budgets, quotations, purchase requests, invoices and payment status; no direct payment initiation in the first release.
- People and administration: staff directory, role assignment, access review and operational policies.
- Reports: controlled operational summaries with export permissions and audit history.
- AI assistant: optional support for drafting, search and summarisation, restricted to the current user's authorised records.

## 4. Roles and access model

Start with least privilege and explicit role assignment:

- Super Administrator: manages platform configuration and access; tightly limited and separately audited.
- Executive: organisation-wide read access to approved dashboards and authorised decision workflows.
- Division Lead: manages one or more assigned divisions.
- Project Manager: manages assigned projects and project teams.
- Finance: accesses approved finance and procurement records.
- Staff: accesses assigned tasks and permitted project material.
- Client/Partner: future external portal role, isolated to their own organisation and explicitly shared records.

Every server-side request must verify identity, role, division/project scope and record ownership. Hiding a button in the browser is not access control.

## 5. Security and privacy requirements

- Use a maintained authentication provider with MFA for privileged accounts.
- Enforce authorisation on the server for every read and write.
- Keep secrets in the hosting provider's secret/environment management; never commit keys to Git.
- Use separate development, staging and production environments.
- Encrypt traffic in transit and use managed encrypted storage at rest.
- Keep immutable audit events for sign-ins, permission changes, approvals, exports and sensitive record access.
- Validate inputs server-side; apply rate limits, secure session handling and CSRF protections where applicable.
- Back up production data and test restoration before launch.
- Collect only necessary personal data and define retention, deletion and incident-response procedures.
- Do not store bank credentials, card data, BVN or NIN in the first release. Any later regulated-data processing requires a separate legal, security and compliance review.

## 6. Recommended delivery sequence

### Phase 0 — Foundation
Confirm workflows, role matrix, data classification, hosting budget, recovery requirements and operational owner.

### Phase 1 — Secure platform foundation
Create the application/backend, managed database, authentication, MFA, server-side permissions, audit log and environment separation. No public registration.

### Phase 2 — Internal operations MVP
Deliver executive overview, division workspaces, client enquiries and project tracking using test data first.

### Phase 3 — Controlled business workflows
Add proposals, partnership pipeline, procurement and finance visibility with maker-checker approvals.

### Phase 4 — External access and intelligence
Only after security review: client/partner portal, integrations, AI assistance and advanced reporting.

## 7. Initial data domains

Organisation; user; role; permission; division; service; client organisation; contact; enquiry; opportunity; proposal; project; milestone; task; document metadata; approval; procurement request; budget; invoice metadata; audit event.

Sensitive file contents and credentials must not be stored in source control.

## 8. Launch gates

The Command Centre must not be described as secure or production-ready until authentication, server-side authorisation, MFA for privileged users, audit logging, backups, restore testing, vulnerability review and privacy notices have been verified.

The public static website remains a separate marketing and information channel. No fake login screen or unauthenticated admin route should be presented as a real control panel.

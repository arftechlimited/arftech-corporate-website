# ARFTECH Command Centre — Executive Console UI Specification

Status: interface specification; not a deployed application.

## Hosting and security boundary

The public corporate website is a Render static site whose current publish path is the repository root (`.`). Consequently, files placed anywhere in this repository may be publicly served. The private Command Centre frontend must not be published through that static-site service.

The console must be deployed as a separately protected application only after:
- a trusted identity provider is selected and configured;
- server-side authentication and role authorization are verified;
- the API is deployed on a private or appropriately protected service;
- the console origin is explicitly allow-listed by the API;
- secrets are stored in server-side environment configuration, never in browser code.

Do not treat `noindex`, hidden navigation, an obscure URL, or client-side role checks as access control.

## Visual direction

- Premium, restrained charcoal interface with warm off-white text and muted green accents.
- Manrope for headings and DM Sans for interface text.
- Desktop sidebar with compact mobile navigation.
- Clear hierarchy, accessible contrast, keyboard focus states, responsive cards and tables.
- No decorative metrics, fake activity, or sample figures presented as company data.

## Executive overview

The initial landing view contains:
- Active projects
- Projects at risk
- Open tasks
- Overdue tasks
- Open enquiries
- Pending approvals
- Eight division summaries
- Recent activity, once a real audit/event feed exists

Every metric must display an explicit unavailable/loading/empty/error state until supplied by a verified organisation-scoped API. Zero is a real value and must not be used to mean unknown or not connected.

## Navigation

1. Executive overview
2. Eight capability divisions
3. Projects and delivery
4. Enquiries and CRM
5. Approvals
6. Reports

Further workspaces may be added after permissions and data ownership are designed.

## Division workspace

Use the approved eight-division catalogue and stable IDs from `command-centre/api/src/domain/divisions.ts`. Division leads see only their assigned divisions; executives and super administrators may see organisation-wide summaries.

## API contract

The executive overview endpoint is `GET /api/executive/overview`. It requires an authenticated executive or super administrator and an organisation ID from trusted identity claims. The response is validated by `ExecutiveOverviewSchema`. The endpoint remains unavailable until a real provider is injected; no demo repository is permitted in production.

## Interaction and accessibility

- All navigation must lead to implemented, permission-checked routes or be clearly disabled.
- Provide loading, empty, error and retry states.
- Use semantic landmarks, labelled controls, visible keyboard focus and responsive layouts.
- Never place tokens, secrets, personal records or privileged data in local storage or client logs.
- Audit privileged actions server-side without logging request bodies, credentials or sensitive payloads.

## Release gates

1. Identity provider and claims mapping approved.
2. API deployed with HTTPS, CORS allow-list, rate limits and security headers.
3. Database schema, migrations, backups and restore test reviewed.
4. Role and division-scope tests pass.
5. Security review and executive acceptance completed.
6. Separate protected console deployment verified before any operational use.

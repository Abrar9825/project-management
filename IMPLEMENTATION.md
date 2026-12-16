# End-to-end implementation

The requested end state is the complete production system described in `PRODUCTION_AUDIT.md`, including every project-detail tab and the shared application experience. The audit remains a historical baseline; it is not a current completion report.

## Product decisions

- Theme: Jira-inspired light workspace, white/slate surfaces, blue actions, restrained semantic status colors, readable tables and consistent forms/dialogs.
- Keep Express, MongoDB, EJS and the KINNOVANCE brand.
- SubAdmin sees projects they created and projects explicitly assigned to them as PM. Leads remain creator-scoped. Assigned PMs manage their project's tasks, operational stages and team.
- SubAdmin can view and edit the quoted price/budget of their own created projects/leads. Assigned PMs who are not creators cannot see that quote. Payment schedules, receipts, payouts and rates remain admin-only, including API responses and client screens.
- Production public origin: `https://crm.kinnovance.com`. Project deep links use `/project-detail?id=<projectId>`.
- Every project tab is in scope: Overview, Tasks, Stages, Client Pay, Dev Pay, Status, Meetings, Assets and Team.
- No automatic deletion of existing financial or audit records. Reconciliation needs a recoverable migration and verified backup.

## Delivery stages

1. In progress: centralized project/resource policy, financial isolation, authentication/session fixes and safe model contracts.
2. Pending: resource guards across all routers, private uploads, dependency upgrades and production startup/security controls.
3. Pending: task/team/stage/lead/conversion/time/document/payment contracts and safe data migration tooling.
4. Pending: reliable email event delivery, correct deep links, templates, invitations/recovery and meeting updates.
5. Pending: shared Jira-inspired shell and complete screen/tab workflows with safe rendering and keyboard support.
6. Pending: isolated end-to-end checks, responsive/accessibility verification, release evidence and deployment runbook.

The active goal stays open until the complete system and required verification are delivered. Partial stages are not a production-ready handoff.

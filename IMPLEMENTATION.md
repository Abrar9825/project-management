# End-to-end implementation

The audit in `PRODUCTION_AUDIT.md` is a historical baseline, not a current completion report. The active goal remains open until the entire requested scope is verified and release gates are resolved.

## Product and access rules

- Keep Express, MongoDB, EJS, native browser components and the KINNOVANCE brand.
- Light operational workspace with restrained violet actions, teal/rose status accents, readable tables, responsive cards and consistent forms. No React migration or decorative graphics.
- SubAdmin sees projects they created and projects explicitly assigned to them as PM. Leads remain creator-scoped.
- Creator SubAdmin can see their own project quote/lead budget. Other assigned PMs cannot. Financial ledgers, payouts, rates and payment timelines remain Admin-only.
- Developers create tasks only in their accessible active projects, only in their assigned discipline, and only assigned to themselves.
- Developer completion submits for PM review. Final completion removes work from the default board and retains it in completed history; no task or time history is deleted.
- Project deletion is reversible archival. Only Admin archives/restores; receipts, tasks, files and audit records remain intact.
- New accounts receive generated temporary credentials and a private password-setup invitation. Temporary credentials expire after 48 hours. The server blocks workspace APIs until a personal password is set.
- Production origin: `https://crm.kinnovance.com`. Query-based deep links retain the project ID.

## Current implementation

- Shared application shell and all nine project tabs, with finance tabs restricted to Admin.
- Project/resource ownership guards, private downloads, financial response projection, session revocation, password recovery, startup validation and dependency hardening.
- Multi-person discipline assignment, task review transitions, stage review/approval, lead conversion, time logging, financial audit trail, deterministic schedules and mail outbox.
- Active-work board with persisted drag/drop and non-drag status controls; list, deadline calendar and completed-history views. Phone board stacks columns; phone calendar becomes an agenda.
- My Work creates tasks after explicit project selection and refreshes its own context after edits/archive.
- Dashboard with latest task creators, scoped history with pagination, monthly delivery reports with CSV export.
- Detailed self/user profile with five recent activities, six membership previews, five created-task previews and View all controls.
- A profile membership opens the person's project contribution view: connected tasks, completion, logged time and recent work notes.
- Admin profile payment history preserves payout status, dates and per-project totals. Scheduler notices are excluded from personal activity.
- Client portal includes visible delivery stages, requests, asset uploads, explicitly invited meetings and shared approved documents.
- Backup-first legacy payment archival tooling and a read-only Admin archive screen.
- Task mutations serialize against project/team/stage changes and preserve audit/outbox atomicity. Approved stages and archived projects are read-only.
- Asset mutations recheck access transactionally; failed uploads remove only their newly created file, and successful deletion removes the referenced file after commit.
- Admin can correct pending client milestone due dates with a required audit reason. Finance previews include View all; archived financial controls are hidden and rejected server-side.

## Verification on 16 December 2026

The latest expanded runtime run used an isolated, uniquely named database and real Chromium:
- 170 API/assert checks and 119 browser assertions; zero browser runtime errors in the last completed expanded database run.
- Developer self-assignment, assignment/role escalation denial, forced first-login password replacement, token invalidation, PM My Work edit/archive.
- Board drag/drop persistence, completed-history separation, calendar/agenda behavior, profile View all history, project contributions and Admin payout timeline.
- Dashboard/history/report phone overflow checks plus profile layouts at 1440/768/375 pixels.
- Every Admin project tab and every permitted SubAdmin/Developer tab checked at desktop and phone widths. Admin archive screen and archive/restore dialogs verified.
- Invited-only client meetings/shared documents and project archive/restore with task preservation.
- Concurrent reassignment/status and stage approval/task creation, approved-stage immutability, audited due-date correction, financial View all and archived read-only controls.
- Private client upload/download, stage visibility restrictions, blocked file types, validation cleanup, injected audit-write failure rollback and post-commit file deletion. Upload fixtures were removed.
- Runtime diagnostics write only disposable databases and send no real emails. Temporary databases were dropped with verified name guards. The separately approved production archive migration is documented below.
- 14 separate archival assertions prove encrypted-backup round-trip, exact record/ID preservation, valid ObjectId/string references retained, key-required write gate and idempotent dry-run.
- Production dependency audit: zero advisories. JavaScript syntax and app-import checks pass.
- Seven additional no-database checks verify development localhost access, production-origin rejection and disabled development mail/background workers.

This is current-source runtime evidence for the named flows, not proof of production deployment or every possible original workflow. Eight final focused browser assertions pass for self-contribution navigation/order, timezone-correct calendar placement/Today highlighting and compact mobile presentation; zero browser errors.

## Approved production legacy archival

- Applied on 16 December 2026 after an encrypted backup covering 18 collections, their indexes and options.
- All 34 orphan client payments were transactionally moved into `legacyarchives.original`, retaining original IDs, values and missing references. No replacement project mappings were invented.
- Separate post-migration read-only verification authenticates/decrypts the backup and canonically compares every archived original with its backed-up source.
- Active client ledger now has 22 records and zero orphan project references. The 34 archived originals remain accessible in the Admin-only archive UI.
- Backup: `backups/legacy-4d58b242-a988-417b-bdad-4bc6f8e32701.backup`, with a matching manifest. Key generated in ignored `.env`; the operator must preserve it separately in a password manager and copy the encrypted backup to durable protected storage.
- Remaining read-only findings: three client payments without due dates; one orphan task; three orphan documents; one orphan meeting; two orphan client requests; one missing team user; one converted lead referencing a missing project. These were not remapped or deleted.

## Remaining release gates

1. SMTP handshake using existing EMAIL_USER passes. Exactly one user-authorized test email was SMTP-accepted; actual inbox arrival awaits confirmation. Rotate the app password exposed in chat.
2. Retain the generated LEGACY_ARCHIVE_BACKUP_KEY separately in a password manager and copy the authenticated encrypted backup to protected durable storage.
3. Reconcile missing due dates and other legacy orphan/membership findings without inventing mappings.
4. Finish reminder delivery/report edge cases and keyboard/accessibility checks against the final source; upload/concurrency regressions and the rendered role/tab matrix above have passed.
5. Document/verify remaining original capability gaps, including recurring meetings and partial receipt accounting, before claiming feature parity.
6. Deployment/restart is handled by the user. No production application deployment or restart has been performed by this work.

## Latest profile, branding and loading fixes

- Profile/account-security forms stay visible instead of hiding inside a closed disclosure. Forms are constructed before insertion, preventing an intermediate render from wiping input. Saving refreshes the visible profile; an incorrect current password produces inline feedback rather than logging the user out.
- Focused real-database verification passed 11 API and 36 browser assertions across all four roles. Current branding uses the supplied `public/images/kinnovance.png`; desktop and phone login screenshots were visually reviewed. Shared edit/remove/archive actions use labeled SVG icons and password fields have visibility toggles.
- Project tabs wrap, boards use four/two/one columns, narrow tables adapt to their container, and dialogs retain a single main scroll region. Intentional long-page/dialog scrolling remains available.
- Profile loading uses one authenticated-user request; the server reuses the middleware-authenticated user instead of reading it twice. Task lists load only in the Tasks tab. Overview requests task totals and activity concurrently, and reads exact totals instead of counting only the first task page. Requests have bounded timeouts and visible retry feedback.
- The latest targeted check passed 54 Chromium assertions with fixture APIs and five authenticated-user response assertions. It covers loading request counts, overview/tasks/stages/team overflow at desktop/tablet/phone widths, profile View all, logo/login, password toggle, and timeout/retry behavior. It does not prove real-world latency.
- Subsequent expanded database/browser runs encountered connection resets. Their exact disposable databases were verified and removed. A full all-nine-tab regression against the latest source remains pending; do not present the older completed run as final-source verification.

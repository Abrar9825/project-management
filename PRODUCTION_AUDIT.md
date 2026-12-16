# Production Readiness Audit — KINNOVANCE Project Control

Audit date: 16 December 2026 (Asia/Calcutta). Source revision: `20668c7`.

**Release decision: not ready for production rollout in its current state.** Financial access, public mutations, credentials, dependency advisories, existing data inconsistencies and core workflows need attention before the visual redesign is considered complete.

This is the requested issue inventory and implementation backlog, not a claim that the issues have been fixed. Application code and database records were not changed. Read-only database access, synthetic controller checks, intercepted email rendering and a browser pointed at synthetic API fixtures were used. No real email was sent, AI request made or production application server started by this audit.

Backlog: **107 items — 12 P0, 70 P1, 23 P2 and 2 P3**, plus **10 release-verification gates**. The counts include confirmed bugs, missing production controls, verification requirements and explicitly labeled product gaps; they are not 107 independently reproduced incidents.

Companion files: [sortable issue backlog](audit/issue-backlog.csv) and [sanitized verification results](audit/verification-results.json). Shared-root-cause rows should be implemented together rather than estimated as unrelated fixes.

## How To Read The Backlog

| Priority | Meaning | Release treatment |
| --- | --- | --- |
| P0 | Critical access, credential, upload or dependency exposure | Block public rollout; contain and verify first |
| P1 | Broken required behavior, financial/data integrity or essential production control | Resolve and verify before launch |
| P2 | Product capability, usability, scalability or maintainability improvement | Plan after P0/P1; promote if required for the first release |
| P3 | Documentation/cleanup or optional later product scope | Schedule explicitly; do not confuse with launch blockers |

Evidence labels: **Confirmed** = directly visible in current source or reproduced offline; **Live data** = observed in the configured database; **Gap** = a missing capability/control in this repository, not a reproduced incident; **Verify** = external environment/release evidence still needed. A dependency advisory is evidence about an affected package version, not proof that every advisory is exploitable through this application.

Several rows describe different consequences of a shared cause. Fix the shared permission, validation, serialization, ledger or component boundary rather than adding a patch for every row.

## Evidence And Coverage

| Area | Evidence obtained | Limit |
| --- | --- | --- |
| Architecture | 13 controllers, 13 route modules, 14 model files representing 16 collections, 4 services, shared API/CSS/navigation | Source review; no production deployment certification |
| Syntax/templates | 50 JavaScript files parsed, including `server.js`; 17 top-level EJS templates rendered; 30 inline scripts parsed | Parsing/rendering is not a functional test suite |
| Routing | 125 API route/method combinations inspected; 85 asynchronous API helpers exercised against a route manifest | Static contract comparison; not 125 live endpoint tests |
| Permissions | Synthetic checks reproduced public admin registration, cross-user task completion, assignee-filter bypass and missing project scope | Used in-memory dependencies; no malicious live requests |
| Browser | Real Chromium, Tailwind loaded, synthetic SubAdmin project at 1440/768/375 CSS px | Project overview/tasks only; not all screens/browsers or assistive technology |
| Browser result | Financial summary visible to SubAdmin; task form hidden; displayed advance INR 25,000 despite fixture receipts INR 10,000 | Single synthetic project/task fixture; no document overflow in these three task layouts |
| Emails | All 9 exported sending functions rendered; both directions of client-task mail tested: 10 cases total; failure injected into mock SMTP | No provider authentication, delivery, DNS or inbox rendering test |
| Dependencies | Successful live `npm.cmd audit --omit=dev --json`: 14 affected dependency entries, 3 critical / 7 high / 4 moderate | Snapshot of the locally resolved production dependency tree |
| Database | Connected read-only; counts/indexes inspected in 16 application collections; 1,176 records across 10 collections checked with current Mongoose schemas | Schema-valid does not mean reference-valid; reads were not one transactional snapshot |
| Database constraints | Current sampled reference checks in tasks/documents/client payments/developer payments/time logs were bounded to 500 records each | Current collection sizes were below that bound; future datasets need full scans |

The first browser attempt using desktop Chrome did not complete. Its temporary audit process was stopped. The successful responsive check used the installed Chromium headless shell with the CDP pipe. Browser measurements above come from that successful run. No finished visual redesign or full accessibility pass is claimed.

## 1. Security And Role Boundaries

| ID | Priority | Evidence | Finding and effect | Required fix / acceptance |
| --- | --- | --- | --- | --- |
| SEC-01 | P0 | Confirmed | A mail account and app-password fallback are hardcoded in tracked source. `services/emailService.js:4` | Rotate/revoke the exposed credential, remove fallbacks, review history/access and use deployment secrets. Never reproduce credentials in the report or logs. |
| SEC-02 | P0 | Confirmed | JWT secrets and complete tokens are logged; database connection logging prints the URI, which may contain credentials. Browser API debug logs also print bearer headers. `middleware/auth.middleware.js:25`, `models/User.model.js:89`, `config/db.js:13`, `public/js/api.js:497` | Redact at the shared logger; rotate any exposed signing/database secrets as appropriate; verify logs contain no credentials. |
| SEC-03 | P0 | Reproduced | Public registration accepts the caller's `role`, including `admin`. `controllers/auth.controller.js:6`, `routes/auth.routes.js:43` | Close public elevated provisioning. Only an authorized admin may create elevated users; anonymous role injection must fail. |
| SEC-04 | P0 | Confirmed | Project list/detail return complete project documents without project membership or role-based financial serialization. UI-only filtering is bypassable. `controllers/project.controller.js:41`, `controllers/project.controller.js:81` | Apply shared project access rules and explicit response projections. SubAdmin/developer responses must omit financial fields and restricted embedded documents. |
| SEC-05 | P0 | Confirmed | `client-view`, `client-overview` and `pdf-data` are public; client enablement and recipient/project ownership are not enforced. `routes/project.routes.js:104` | Bind client access to a user or scoped expiring/revocable link. Disabling access must deny every client endpoint, not merely hide a UI link. |
| SEC-06 | P0 | Confirmed | Client-task read/create/start/complete/delete routes have no auth middleware; caller supplies assignment identity. `routes/clientTask.routes.js:11`, `controllers/clientTask.controller.js:19` | Authenticate and scope every operation; derive actor/direction on the server. Reject cross-project actions and identity spoofing. |
| SEC-07 | P0 | Confirmed | Asset updates/uploads run without `protect`, and allow request-body assignment to the asset. `routes/project.routes.js:124`, `controllers/project.controller.js:1006` | Authorize before accepting bytes; allowlist fields per client/staff action; ensure caller belongs to this project and asset request. |
| SEC-08 | P0 | Reproduced | Task assignee query can override a developer's own-task restriction. Start/complete/reopen do not verify ownership. SubAdmin creation has no PM membership rule. `controllers/task.controller.js:15`, `controllers/task.controller.js:30`, `controllers/task.controller.js:334` | Use shared task/project policy on read, create, edit, delete and transition routes. Test unrelated developer, unrelated SubAdmin, assigned PM and client separately. |
| SEC-09 | P0 | Confirmed | Broad role checks and raw update bodies allow unintended field changes across tasks/documents/meetings/tickets/stages. Generic stage update accepts approval/visibility/payment fields; generic document update accepts approval metadata. `controllers/project.controller.js:342`, `controllers/document.controller.js:88`, `controllers/ticket.controller.js:107` | Enforce object scope plus per-operation field allowlists. Generic edit routes must not grant admin-only approval, visibility, actor or financial powers. |
| SEC-10 | P0 | Reproduced | Task titles, remarks, activities and other user content are concatenated into `innerHTML`; stored HTML injection was reproduced. Tokens are JS-readable in localStorage. `views/project-detail.ejs:816`, `views/project-detail.ejs:1433`, `public/js/api.js:15` | Prefer text nodes; sanitize intentional rich content and validate link schemes. Check all templates/PDF renderers. Add a compatible CSP and review token storage after injection paths are removed. |
| SEC-11 | P0 | Confirmed | Uploads are served directly from the public same-origin directory. Project assets have no content-type filter; lead filtering accepts MIME **or** extension and trusts client metadata. `server.js:43`, `routes/project.routes.js:24`, `controllers/lead.controller.js:31` | Use authenticated downloads/private storage, content validation, safe disposition and quotas; prevent active HTML/SVG/JS execution and unauthorized document reads. |
| SEC-12 | P0 | Live advisory | Installed production dependency tree has 3 critical, 7 high and 4 moderate affected entries. See dependency table below. `package.json:21` | Upgrade compatibly, commit a reproducible lockfile, rerun audit and regression checks. Do not blindly apply a major `audit fix --force`. |
| SEC-13 | P1 | Gap | Logout clears localStorage but does not call the server logout route; password changes do not invalidate older JWTs. `public/js/api.js:63`, `controllers/auth.controller.js:169` | Clear the cookie on logout and define token/session invalidation on password change or account compromise. Verify copied old credentials cannot keep a revoked session alive. |
| SEC-14 | P1 | Gap | Login/register, AI generation, mail-send and upload entry points have no application rate/abuse limits. `server.js:46`, `routes/auth.routes.js:43`, `routes/generator.routes.js:17` | Set user/IP/project limits and bounded payloads appropriate to each action; test throttling and trusted proxy behavior. |
| SEC-15 | P1 | Confirmed / Verify | Actual environment has no `FRONTEND_URL`; CORS falls back to `*` with credentials. Cookie `sameSite`, CSRF strategy and proxy/security policy are not explicit. `server.js:52`, `controllers/auth.controller.js:195` | Configure an origin allowlist, HTTPS/proxy settings and explicit cookie/CSRF policy; test real cookie and bearer flows across intended origins. |

### Dependency Snapshot

| Package entry | Reported severity | Direct dependency | Registry reports a fix |
| --- | --- | --- | --- |
| mongodb | Critical | No | Yes |
| mongoose | Critical | Yes | Yes |
| proxy-addr | Critical | No | Yes |
| body-parser | High | No | Yes |
| brace-expansion | High | No | Yes |
| lodash | High | No | Yes |
| minimatch | High | No | Yes |
| multer | High | Yes | Yes |
| nodemailer | High | Yes | Yes; suggested release is a major upgrade |
| path-to-regexp | High | No | Yes |
| express | Moderate | Yes | Yes |
| morgan | Moderate | Yes | Yes |
| qs | Moderate | No | Yes |
| semver | Moderate | No | Yes |

Installed versions checked: Express 4.22.1, Mongoose 8.22.1, MongoDB driver 6.20.0, Multer 2.0.2, Nodemailer 8.0.1. Counts are affected dependency entries, not unique vulnerabilities. Exploit applicability depends on features/configuration; version upgrades still require compatibility testing.

## 2. Main Application Logic

| ID | Priority | Evidence | Finding and effect | Required fix / acceptance |
| --- | --- | --- | --- | --- |
| LOG-01 | P1 | Browser + source | SubAdmin PM cannot see task creation because the assignment form is `admin-only`, despite the API allowing SubAdmin. `views/project-detail.ejs:242` | Render from project capabilities. Assigned PM can create/manage tasks in that project; unrelated SubAdmin cannot. |
| LOG-02 | P1 | Reproduced schema / source | Database team arrays allow multiple same-role people, but create/edit uses one select per role. Edit flattens existing same-role members and can drop them. `views/add-project.ejs:1169`, `views/add-project.ejs:1349` | Use repeatable members or multi-select groups. Create, edit, reload and task assignment must preserve 2+ frontend/backend developers. |
| LOG-03 | P1 | Confirmed | Public asset update saves the project, then dereferences absent `req.user.id` and returns 500. A user may see failure after a persisted change. `controllers/project.controller.js:1040` | Apply SEC-07 and use the validated actor; ensure a failed response cannot hide a committed mutation. |
| LOG-04 | P1 | Reproduced | Team/UI use `QA Engineer`; task schema/validator use `QA`. QA task creation fails validation. `models/Task.model.js:24`, `routes/task.routes.js:26`, `views/project-detail.ejs:256` | Use one canonical role vocabulary across UI, model, validator and existing data. |
| LOG-05 | P1 | Confirmed | Figma/requirement URLs are absent from allowed stage update fields and from the mapped frontend stage object. Save may appear successful but reload loses the value. `controllers/project.controller.js:342`, `views/project-detail.ejs:1462`, `views/project-detail.ejs:1808` | Persist and hydrate allowed URL fields, with scheme validation; reload must show the saved links. Include multi-member stage assignments in the same contract review. |
| LOG-06 | P1 | Confirmed | PDF-data route calls `getClientView` first; that handler sends a response and never calls `next()`, so the actual PDF-data controller is unreachable. `routes/project.routes.js:128` | Run an authorization middleware followed by the intended data handler. Check technical/client PDF payload shape and access independently. |
| LOG-07 | P1 | Confirmed | UI stage approval calls generic stage update instead of the dedicated review/final-approval pipeline. Associated next-stage/document automation is skipped. `views/project-detail.ejs:1680`, `controllers/project.controller.js:746` | Route approval through one enforced workflow, with rejection/resubmission states and exactly-once side effects. |
| LOG-08 | P1 | Confirmed | Task assignees are not verified as active project members with a valid role. Reassignment does not refresh `assigneeName`/project snapshots reliably. `controllers/task.controller.js:110`, `controllers/task.controller.js:197` | Validate membership at write time; keep displayed assignee consistent with the authoritative ID; handle removed/unassigned users safely. |
| LOG-09 | P2 | Confirmed / Gap | Completion/reopen transitions and duration use inconsistent rules; reopening retains old start time and calendar span can be presented as work time. `controllers/task.controller.js:381`, `controllers/task.controller.js:425`, `models/Task.model.js:80` | Define allowed transitions and distinguish elapsed span from logged effort. Verify reopen, blocked, completed and unassigned cases. |
| LOG-10 | P1 | Reproduced | A valid 200-character task title can exceed the 200-character Activity action limit after surrounding text is added. Task insert succeeds, activity fails and API returns 500. `models/Task.model.js:16`, `models/Activity.model.js:18`, `controllers/task.controller.js:127` | Avoid primary-write failure caused by derived log formatting; validate or structure activity payloads and test maximum-length input. |
| LOG-11 | P1 | Confirmed | Lead conversion UI creates a project, then calls an endpoint that creates another project; conversion is not idempotent. `views/add-project.ejs:1211`, `views/add-project.ejs:1221`, `controllers/lead.controller.js:523` | One conversion operation should create/link one project and payment schedule. Repeat/retry must return the same conversion. |
| LOG-12 | P1 | Confirmed policy gap | Lead visibility checks only `createdBy`, ignoring `assignedTo`; an assigned SubAdmin can be unable to see the assigned lead. `controllers/lead.controller.js:56`, `controllers/lead.controller.js:73` | Define creator vs assignee rights explicitly, then align list/detail/update/upload/delete/conversion policies. |
| LOG-13 | P1 | Confirmed | Client login redirects to `/client-portal` without a project ID, while portal init requires one. No user-to-project client binding exists, and staff user creation validator excludes `client`. `views/login.ejs:157`, `views/client-portal.ejs:319`, `routes/user.routes.js:29` | Implement admin invite/provisioning and server-authorized project resolution; support clients with one or multiple projects. |
| LOG-14 | P1 | Confirmed | Create Order only constructs a local object, shows success and redirects. No persistence/upload/API operation occurs. Orders/detail routes reference absent views. `views/create-order.ejs:371`, `server.js:101` | Either complete the authorized order flow with persistence/error handling or remove it from the release scope and navigation. Never claim a saved order without a server result. |
| LOG-15 | P1 | Contract check | Ten shared API helpers have missing/wrong methods or paths. Some are latent/dead callers today. `public/js/api.js:227` | Repair/remove helpers using the contract table below; exercise real callers so future features do not inherit silent 404s. |
| LOG-16 | P1 | Confirmed | GET health saves health and may pause a project; blocker reads also save derived state. Opening overview may trigger AI summarization and a write. `controllers/project.controller.js:598`, `controllers/project.controller.js:933`, `views/project-detail.ejs:1513` | Make reads side-effect-free; run authorized, observable derived-state jobs/commands. Page views must not unexpectedly pause projects or spend AI credits. |
| LOG-17 | P2 | Confirmed source | User save hook calls `next()` for an unchanged password but continues into hashing instead of returning. `models/User.model.js:75` | Return immediately on unchanged passwords and test existing-user save, login bookkeeping and password update without double hashing or hashing undefined. |
| LOG-18 | P2 | Confirmed | Login UI trims the password, changing valid passwords with leading/trailing spaces. `views/login.ejs:145` | Preserve password bytes exactly; trim only appropriate identifiers. Test password-manager paste. |
| LOG-19 | P2 | Confirmed | User/lead schema email regex limits top-level domains to 2–3 characters while request validation accepts modern longer domains. `models/User.model.js:16`, `models/Lead.model.js:23` | Use a consistent email policy at both boundaries; test modern valid domains and normalization. |

### Broken Shared API Contracts

| Helper | Current request | Existing contract / action |
| --- | --- | --- |
| computeBlockers | POST `/api/projects/:id/blockers` | Only GET exists; redesign mutation/read contract with LOG-16 |
| getPayments | GET `/api/payments` | No generic payment listing; select client/developer endpoint explicitly |
| createPayment | POST `/api/payments` | Use the intended client/developer endpoint |
| updatePayment | PUT `/api/payments/:id` | Use the intended client/developer endpoint |
| updateTimeLog | PUT `/api/timelogs/:id` | No update route exists |
| getDocuments | GET `/api/documents` | Existing listing is `/api/documents/project/:projectId` |
| getTickets | GET `/api/tickets` | Existing listing is `/api/tickets/project/:projectId` |
| getTicketStats | GET `/api/tickets/stats/:projectId` | Existing route is `/api/tickets/project/:projectId/stats` |
| startTimer | POST `/api/timelogs/start` | No timer-start route exists |
| stopTimer | PUT `/api/timelogs/:id/stop` | No timer-stop route exists |

## 3. Payments, Money And Reconciliation

| ID | Priority | Evidence | Finding and effect | Required fix / acceptance |
| --- | --- | --- | --- | --- |
| PAY-01 | P1 | Browser + source | Overview labels configured advance percentage as `Advance Paid`, independently of received transactions. Synthetic receipts 10,000 displayed as 25,000. `views/project-detail.ejs:1578` | Derive received/pending from the authoritative ledger and label scheduled advance separately. Hide financial data by capability at API and UI. |
| PAY-02 | P1 | Live data | 26 pending client-payment records have no due date. Current schema allows this. `models/Payment.model.js:29` | Reconcile dates from agreements/milestones; define legacy/unknown-date state. Do not invent dates or silently mark these overdue/paid. |
| PAY-03 | P1 | Confirmed | UI custom milestone percentages are not sent/persisted; backend generates equal installments. `views/add-project.ejs:1101`, `views/add-project.ejs:1190`, `controllers/project.controller.js:155` | Persist the agreed schedule; validate sum/ranges and reconcile exact minor-unit totals before save. |
| PAY-04 | P1 | Confirmed | Overdue/status/report code alternates between payment `date` and `dueDate`; zero advance falls back to 25%; some due dates use today rather than selected start date. Pause timing is inconsistent with the configured late-payment policy. `controllers/project.controller.js:157`, `controllers/project.controller.js:1251`, `services/automationEngine.js:51` | Separate due date, receipt date, grace period and schedule baseline. Preserve legitimate zero values; use a single policy/date service. |
| PAY-05 | P1 | Confirmed | Developer totals and some summary calculations sum records without consistently excluding pending/cancelled states. `controllers/payment.controller.js:315`, `controllers/user.controller.js:434`, `views/project-detail.ejs:1230` | Define earned/scheduled/paid/cancelled totals separately; reconcile filters and charts against status-aware totals. |
| PAY-06 | P1 | Live data + source | Three existing projects have active client-payment schedule sums different from `totalAmount`. Editing project finances does not reconcile prior payment records. `controllers/project.controller.js:243` | Preserve received history; reconcile outstanding schedule through an explicit versioned action. Review the three current discrepancies individually. |
| PAY-07 | P1 | Confirmed / Gap | Currency is hardcoded inconsistently as INR/USD/rupee variants; no currency metadata or explicit precision policy exists. Whole-rupee rounding can lose agreed fractional amounts. `models/Payment.model.js:19`, `views/add-project.ejs:1071`, `public/js/api.js:889` | Establish project currency and precision, use exact minor-unit/decimal arithmetic and one formatter across screen, PDF and email. |
| PAY-08 | P1 | Gap | Financial records can be edited/deleted without a durable correction/reversal trail; update paths do not consistently record actor/reason. `controllers/payment.controller.js:169`, `controllers/payment.controller.js:430` | Retain original financial events; record auditable corrections and restrict deletion of settled records. Verify reconciliation after correction. |
| PAY-09 | P1 | Confirmed race risk | Schedule generation checks for existing records, then inserts without atomic uniqueness/idempotency. Concurrent requests can both pass. `controllers/payment.controller.js:17` | Guard schedule generation with an atomic project/version operation; retries/concurrent requests must not duplicate installments. |
| PAY-10 | P1 | UI requirement | Client/developer payment tabs use different cards/forms/actions; financial summary, receipt state and developer grouping do not form one consistent workflow. `views/project-detail.ejs:288`, `views/project-detail.ejs:330` | Build shared ledger/table patterns: amount, status, due/paid dates, party, note and permitted actions; reconcile totals visibly and provide clear correction dialogs. |
| PAY-11 | P2 | Gap | Reconciliation/export/filter controls are incomplete for finance operations; per-person and per-project totals need comparable date/status filters. `views/project-detail.ejs:1224`, `views/user-detail.ejs:1` | Add the agreed reporting/export scope after ledger correctness; exports must enforce the same financial permissions and totals. |

## 4. Database Integrity And Write Safety

| ID | Priority | Evidence | Finding and effect | Required fix / acceptance |
| --- | --- | --- | --- | --- |
| DB-01 | P1 | Live data | Missing project parents: 34 client payments, 1 task and 3 documents. `controllers/project.controller.js:284` deletes only the project. | Reconcile/restore/archive parents and dependent records. Financial orphans must not be blindly deleted. Choose and enforce project archive/deletion semantics. |
| DB-02 | P1 | Live data | Missing project parents also affect 2 client tasks, 1 meeting and 1 converted lead reference; 1 current project contains a missing team user. | Reconcile affected references and prevent future orphan writes/deletes. UI must tolerate historical removed actors without crashing. |
| DB-03 | P2 | Live data | 97 activities reference missing projects and 16 reference missing users. Some may be historical effects of deletion rather than invalid business events. | Preserve audit history; define retained entity/actor snapshots and tombstones. Do not erase history just to remove missing-reference counts. |
| DB-04 | P1 | Confirmed | Project/payment/activity/document/report operations span multiple writes without transactions or reliable compensation. A later failure can return 500 after earlier data is saved. `controllers/project.controller.js:130`, `controllers/task.controller.js:127`, `controllers/generator.controller.js:242` | Identify atomic business units, use supported transactions or explicit recoverable workflow states and make retries safe. Test failures at each write boundary. |
| DB-05 | P1 | Confirmed risk | Full team/stage arrays are read, modified and replaced without optimistic concurrency checks. Concurrent PM/admin edits can overwrite each other. `views/project-detail.ejs:2884`, `controllers/project.controller.js:254` | Use targeted updates/version checks and a conflict UI; concurrent changes must merge safely or produce a recoverable conflict. |
| DB-06 | P2 | Gap | Required ownership/access queries lack targeted indexes: project `team.user`, user/lead `createdBy`, client-task project/time and overdue scan status/dueDate. `models/Project.model.js:379`, `models/Lead.model.js:146`, `models/ClientTask.model.js:1` | Add indexes based on corrected access queries and measured `explain` results; avoid speculative indexes. |
| DB-07 | P1 | Confirmed / Gap | Request ID/type/range/date-order validation is incomplete. Project amount/advance/milestone fields lack sufficient bounds; Mongoose references do not enforce related-record existence. `models/Project.model.js:222`, `routes/project.routes.js:70` | Validate object IDs, active references, monetary ranges, finite durations and project/task date relationships at writes; return useful 4xx responses. |
| DB-08 | P1 | Confirmed / Gap | Monthly report month/year lack range/identity constraints; repeated generation can create duplicates. Generic project updates bypass the save hook that calculates progress. `models/MonthlyReport.model.js:14`, `controllers/generator.controller.js:218`, `controllers/project.controller.js:254` | Validate reporting periods, define report versions/idempotency and enforce progress consistency across every update path. |

### Read-Only Database Snapshot

| Collection | Estimated documents | Collection | Estimated documents |
| --- | ---: | --- | ---: |
| users | 8 | projects | 7 |
| tasks | 13 | clientpayments | 56 |
| developerpayments | 33 | timelogs | 0 |
| documents | 7 | activities | 1,041 |
| remarks | 0 | leads | 7 |
| clienttasks | 7 | meetings | 4 |
| supporttickets | 0 | feedbacks | 1 |
| monthlyreports | 0 | fulfillments | 0 |

Other observations: current users comprise 3 admins, 3 SubAdmins and 2 developers; no client user exists in this snapshot. No default `admin@company.com` record was found. The checked records passed current schema validation; no current negative project totals, completed tasks missing completion timestamps, duplicate same-user/same-role team entries or saved progress mismatches were found. Two referenced uploads were present locally. These passing checks do not resolve the orphan, schedule or permission findings.

## 5. Time Tracking, Documents, Reports And AI

| ID | Priority | Evidence | Finding and effect | Required fix / acceptance |
| --- | --- | --- | --- | --- |
| DOC-01 | P1 | Confirmed | Regeneration deletes every old document of a type before validating/generating a replacement. A failed/unsupported request can remove historical/approved documents. `controllers/generator.controller.js:97` | Validate first, generate safely, then publish a new version; preserve sent/approved history and roll back on failure. |
| DOC-02 | P1 | Confirmed | Generated documents are saved as `final`; client listing exposes `final` as well as `sent`, so generation can publish content before staff review/send. `services/documentGenerator.js:101`, `controllers/generator.controller.js:199` | Define draft/review/approved/published permissions; generation alone must not expose unapproved financial or contractual material. |
| DOC-03 | P1 | Reproduced + source | Document context reads `TimeLog.hours` although schema stores seconds in `duration`; task fields are `stageName`/`assignee` but generator selects `stage`/`assignedTo`. Stage completion fields are also not computed consistently. `services/documentGenerator.js:21`, `services/documentGenerator.js:24` | Map authoritative fields and compute units once. A one-hour log must generate one reported hour; stage reports must include the correct tasks. |
| DOC-04 | P1 | Confirmed | Monthly documents use all-time context; monthly-record summaries mix all-time counts/payments with period-filtered completions/logs. Users with identical names are grouped together. `services/documentGenerator.js:325`, `controllers/generator.controller.js:224` | Define period vs cumulative metrics explicitly, filter correctly and group by stable user IDs. Test month boundaries/timezone/end-of-month precision. |
| DOC-05 | P1 | Reproduced / source | `timeSpent` is updated by time-log controllers but absent from Task schema. Project time stats instantiate ObjectId without `new`, which throws on the installed driver. `controllers/timeLog.controller.js:84`, `controllers/timeLog.controller.js:259` | Choose one authoritative time ledger, correct aggregation and verify create/delete/stats/timer behavior plus authorization. |
| DOC-06 | P1 | Confirmed / Gap | AI-generated money, dates and contractual fields are accepted as arbitrary JSON and marked final; quotation prompts ask for generated pricing. `services/aiService.js:278`, `services/documentGenerator.js:121` | Keep agreed monetary/date facts deterministic; validate output shape and require authorized review before approval/publication. Do not let generated estimates replace agreed project totals. |
| DOC-07 | P1 | Gap | AI requests lack explicit timeouts, bounded input context, cost quotas and validated output contracts. Full task/payment/client context can be sent to the provider. `services/aiService.js:16`, `services/documentGenerator.js:19` | Bound requests, validate response, minimize data and expose cancellation/fallback state. Define authorized provider/data-handling settings without invoking AI on ordinary reads. |
| DOC-08 | P2 | Confirmed architecture | Embedded `Project.documents`, standalone Documents, MonthlyReports and Fulfillment models have overlapping representations without a clear source of truth/version policy. Fulfillment generation writes a document rather than a live Fulfillment record. `models/Project.model.js:279`, `models/Fulfillment.model.js:1`, `services/documentGenerator.js:286` | Decide which records power editable operational state and which are immutable exports; remove duplicate authority and document synchronization. |
| DOC-09 | P1 | Confirmed | User model stores `hourRate`; controllers/profile read/write `hourlyRate`. Rates can be silently discarded or displayed as zero. `models/User.model.js:48`, `controllers/user.controller.js:191`, `views/profile.ejs:309` | Choose one field, migrate legacy records and verify create/edit/profile/report calculations. |

## 6. Email Setup, Delivery And Templates

| ID | Priority | Evidence | Finding and effect | Required fix / acceptance |
| --- | --- | --- | --- | --- |
| MAIL-01 | P1 | Confirmed | `.env.example` documents `SMTP_*`/`FROM_*`, but transport uses only Gmail `EMAIL_USER`/`EMAIL_PASS`; custom sender/transport values are ignored. `.env.example:25`, `services/emailService.js:4` | Use a single validated environment contract for host/port/TLS/auth/from/reply-to and document the actual supported setup. Remove credential fallbacks under SEC-01. |
| MAIL-02 | P1 | Live config + template capture | Actual `FRONTEND_URL` is absent, so current mail base falls back to localhost. Client links omit `?id=...`; staff/meeting links use `/project-detail/:id`, which has no view route. `services/emailService.js:20`, `services/emailService.js:304`, `services/emailService.js:625` | Configure a public HTTPS app URL and one route builder. Every CTA must open the correct authorized project/task/document after login. |
| MAIL-03 | P1 | Reproduced | Mail helpers catch failures and return `false`; callers still report/log success. Overdue scheduler increments sent count and suppresses retry using a misleading activity. `services/emailService.js:119`, `controllers/document.controller.js:338`, `services/automationEngine.js:236` | Persist actual queued/sent/failed status; handle unsuccessful results, provider rejection and partial recipient failure. Never record `sent` when SMTP failed. |
| MAIL-04 | P1 | Confirmed | Generator `sendToClient` changes status and activity only; it sends no email. `controllers/generator.controller.js:169` | Separate publish vs notify or perform both reliably. UI text must match the operation and show delivery status. |
| MAIL-05 | P1 | Gap | Event sends are mostly fire-and-forget, with no durable outbox, retry/backoff, idempotency key or delivery history. `controllers/task.controller.js:142`, `controllers/meeting.controller.js:125` | Commit notification intent with the business change, then deliver/retry safely. Duplicate events must not send repeated mail. |
| MAIL-06 | P1 | Confirmed risk | Daily reminder timers run in each web process, depend on host timezone, have no distributed lock and do not recover missed schedules. Some automation methods are not wired to callers. `server.js:140`, `services/automationEngine.js:154` | Use a durable scheduled job with explicit business timezone, catch-up policy and atomic per-payment/date deduplication; test restarts and two instances. |
| MAIL-07 | P1 | Reproduced | User content and caller-provided notification links enter email HTML unescaped. Synthetic markup survived rendering. `services/emailService.js:85`, `services/emailService.js:172` | Escape text, validate URLs and constrain recipient/subject/body fields to authorized business events. Test special characters and unsafe links. |
| MAIL-08 | P2 | Template capture | All 10 captured cases lack a text alternative; templates use inconsistent generic branding, gradient-heavy styling and flex layouts. No inbox-client rendering evidence exists. `services/emailService.js:24`, `services/emailService.js:56` | Use shared branded, responsive, email-compatible layout, plain text, preheader, accessible contrast and a consistent sender/reply-to. Preview Outlook/Gmail/mobile; avoid claiming browser HTML equals email compatibility. |
| MAIL-09 | P2 | Confirmed / Gap | Meeting update/cancel does not send revised invitations; rendered meeting mail has no calendar attachment, explicit timezone or calendar lifecycle. `controllers/meeting.controller.js:162`, `services/emailService.js:528` | Define event UID/timezone and send create/update/cancel notifications with usable calendar details if meeting scheduling ships. |
| MAIL-10 | P2 | Gap | Task completion/review/rejection, due-soon and overdue-task events lack a defined recipient/notification policy and complete template coverage. `controllers/task.controller.js:381` | Use the template/event matrix below; define recipients, preferences and deduplication before enabling new notifications. |
| MAIL-11 | P1 | Gap | Staff/client invite, account activation and password recovery flows/templates are missing. Public registration is not a replacement for controlled provisioning. `routes/auth.routes.js:1`, `routes/user.routes.js:29` | Add expiring single-use invitations/recovery tokens, safe reset confirmation and project-scoped client onboarding. |
| MAIL-12 | P1 | Verify | SMTP credentials exist, but sender-domain ownership/authentication, delivery limits, SPF/DKIM/DMARC alignment, bounces and inbox delivery were not validated. | Verify against the selected provider/domain. Do not send test mail to real users without an approved recipient. Follow provider requirements, distinguishing transactional from marketing/bulk mail. |

### Template And Event Inventory

| Template/event | Current state | Priority | Production requirement |
| --- | --- | --- | --- |
| Task assigned / reassigned | Exists; generic My Work CTA | P1 | Task/project deep link, role-safe context, accurate recipient and reliable send state |
| Document shared | Exists; generic Documents CTA | P1 | Authorized document link; usable by intended staff/client recipient |
| Generic notification | Exists; caller-controlled content/link | P1 | Restrict to authorized events, escaped content and trusted links |
| Project welcome | Exists; generic dashboard CTA | P1 | Client provisioning/access link and clear project context |
| Team-to-client task | Exists; portal link lacks ID | P1 | Authorized project/client-task link |
| Client-to-team request | Exists; invalid path-style detail link | P1 | Correct PM/admin recipient and request link |
| Stage completed | Exists; generic portal CTA | P1 | Correct project, actual approved state and next required action |
| Payment overdue | Exists; scheduler present | P1 | Correct due date/grace policy, recipient, amount/currency and deduplication |
| Meeting scheduled | Exists; invalid project detail URL | P1 | Correct project and join link, explicit timezone; see MAIL-09 |
| Asset requested | Exists; generic portal CTA | P1 | Authorized project/stage/asset link and upload state |
| Invite / activation / reset / reset confirmation | Missing | P1 | Single-use expiring secure flow with appropriate templates |
| Receipt / payment recorded or corrected | Missing | P2 | Status-aware amount/currency/reference, with duplicate prevention |
| Task due-soon / overdue / review / rework | Missing | P2 | Recipient/preference rules, exact task link, suppression after resolution |
| Meeting updated / cancelled / reminder | Missing from operational flow | P2 | Same event identity and authoritative time/status |

Primary setup references: [Nodemailer SMTP options](https://nodemailer.com/smtp), [Gmail sender requirements](https://support.google.com/mail/answer/81126?hl=en). SPF/DKIM/DMARC and unsubscribe requirements depend on sender/provider/volume/message category; no blanket marketing rule is imposed on transactional task mail here.

## 7. UI, Accessibility And Consistency

| ID | Priority | Evidence | Finding and effect | Required fix / acceptance |
| --- | --- | --- | --- | --- |
| UI-01 | P1 | Source review | Shared design system exists, but page-specific tokens/styles/inline components override it inconsistently. `public/css/design-system.css:8`, `views/my-work.ejs:14`, `views/projects.ejs:10` | One coherent app shell and reusable EJS/CSS/JS patterns for buttons, fields, status, tables, dialogs and feedback. Preserve the current stack and brand. |
| UI-02 | P1 | Source review | Project detail contains 82 occurrences of 9–11px text classes, very faint metadata, 21 gradient classes and 29 `transition-all` uses. Counted patterns are not individual bugs, but show inconsistent density/hierarchy. `views/project-detail.ejs:1` | Use readable text roles, measured contrast, a consistent spacing scale and restrained surfaces. Check computed contrast rather than only token names. |
| UI-03 | P1 | Source + browser | Project detail mixes repeated overview cards, stage forms, financial cards and unrelated action styles. It lacks a clear workspace hierarchy across every tab. `views/project-detail.ejs:132` | Implement the per-tab specification below with a stable project header, clear primary action and role-aware secondary actions. |
| UI-04 | P1 | Gap / requested | Project tasks are a simple list with no project-level Board/List workspace, meaningful filters/sort or useful priority visibility. `views/project-detail.ejs:278`, `views/project-detail.ejs:794` | Ship the agreed Jira-like task experience: clear list/board views, assignee/status/priority filters, readable rows and a task detail panel. Do not add decorative dashboard cards in place of workflow. |
| UI-05 | P1 | Confirmed source | Tabs lack tablist/tab/tabpanel semantics, selected-state attributes and arrow-key behavior. `views/project-detail.ejs:73`, `views/project-detail.ejs:759` | Implement accessible tabs and URL-backed active state where useful. Verify keyboard and screen-reader names/states. |
| UI-06 | P1 | Confirmed source | Custom dialogs do not consistently implement dialog semantics, initial/contained focus, Escape, return focus and background inertness. `views/project-detail.ejs:822`, `views/documents.ejs:253` | Shared accessible modal/drawer behavior, including validation and unsaved changes. |
| UI-07 | P1 | Confirmed source | Task form relies on placeholders/options instead of associated visible labels; validation often uses `alert()`. `views/project-detail.ejs:251`, `views/project-detail.ejs:1891` | Visible labels, accessible descriptions, field-level errors/error summary and preserved input; consistent required/optional treatment. |
| UI-08 | P1 | Confirmed source | Some handlers announce success after `api.*` returns `success:false`; some reads silently replace failures with empty arrays. `views/document-center.ejs:247`, `views/client-portal.ejs:889`, `views/project-detail.ejs:1630` | Centralize response/error handling. Distinguish loading, empty, forbidden, failed and success; preserve retry context and never clear data after a failed save. |
| UI-09 | P1 | Confirmed source | Clickable task/stage/card `div`s and icon controls are not consistently keyboard-operable or accessibly named. `views/project-detail.ejs:816`, `views/partials/nav.ejs:20` | Semantic controls, focus visibility, usable target size and keyboard alternatives. Test all actions without a pointer. |
| UI-10 | P1 | Confirmed risk | Async create/payment/task actions do not consistently disable while pending or prevent repeat submission. `views/project-detail.ejs:1883`, `views/project-detail.ejs:2010` | Pending states and server idempotency together; double click/network retry must not create duplicates. |
| UI-11 | P2 | Confirmed / Gap | Role checks are distributed across localStorage-driven page init, shared nav and dynamic renderers; some forbidden calls still run, and direct URLs/refresh lose context. `views/partials/nav.ejs:46`, `public/js/api.js:1200`, `views/project-detail.ejs:3010` | Resolve capabilities centrally; do not request restricted data; present consistent no-access/not-found/session-expired states and stable deep links. |
| UI-12 | P2 | Confirmed source | No consistent reduced-motion policy; pulsing indicators and broad transitions do not consistently communicate live meaning. `views/project-detail.ejs:47`, `public/css/design-system.css:1` | Respect reduced motion, remove purposeless loops and use explicit short property transitions. |
| UI-13 | P2 | Verify | Three single-task responsive layouts had no document overflow, but dense finance/team/dialog/long-list states and all other screens remain untested at mobile/zoom extremes. | Verify 375/768/1024/1440 widths, 200% zoom, long names, large amounts, empty/error/loading and keyboard states. Treat failures as bugs, not permission to hide essential columns. |
| UI-14 | P2 | Confirmed source | Projects page has its own night-mode treatment while other screens rely on unrelated light styles. `views/projects.ejs:985` | Choose a consistent supported theme scope; either provide full accessible theme tokens or avoid a partial cross-page theme promise. |

Primary accessibility reference consulted: [W3C APG tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/). Design skills, Astryx reference and 21st table/board catalog were consulted; no React/StyleX/component packages were installed. Hairline illustration was considered and is not needed for the daily task workspace.

### Screen-By-Screen Work List

All 17 existing top-level templates were rendered syntactically. The following is the source-based redesign/verification scope, not a claim that all 17 screens received browser interaction testing.

| Screen/template | Priority | Required work |
| --- | --- | --- |
| `login.ejs` | P1 | Secure login/recovery/invite handling; preserve passwords, session failure states and project-aware client routing |
| `my-work.ejs` | P1 | Clear assigned-work view; truthful effort/timers; actionable status/priority/deadline filters; consistent task details |
| `projects.ejs` | P1 | Backend-scoped project list, consistent list/cards, meaningful status/health, role-safe actions and states |
| `add-project.ejs` | P1 | Repeatable team members, safe edit round-trip, real milestone schedule, coherent date/currency validation and conversion |
| `project-detail.ejs` | P1 | All tabs in next table; central capability handling and stable project/task context |
| `users.ejs` | P1 | Role-safe provisioning, real rates, coherent member table/actions and invite/status feedback |
| `user-detail.ejs` | P1 | Preserve existing basic/financial visibility distinction; correct paid/effort totals; reliable project/payment history |
| `profile.ejs` | P1 | Correct hourly rate/time/payment data; consistent personal projects, activity and account controls |
| `leads.ejs` | P1 | Creator/assignee policy, consistent filters/table, upload and conversion state feedback |
| `create-lead.ejs` | P1 | Consistent form patterns, MIME/size/count validation and retry-safe submit; retain entered data on error |
| `lead-detail.ejs` | P1 | Authorized status/assignment/conversion, private file access and unambiguous converted-project link |
| `documents.ejs` | P1 | Safe generation/content rendering, correct API results, review/share state and aligned type/action permissions |
| `document-center.ejs` | P1 | Version-preserving regeneration, publication vs delivery, reliable PDF/preview and error feedback |
| `client-portal.ejs` | P1 | Authenticated project selection/access, scoped assets/documents/feedback, correct task identities and payment visibility |
| `client-panel.ejs` | P2 | Resolve overlap with portal; retain one supported client experience, currency and navigation policy |
| `create-order.ejs` | P1 | Decide release scope; current success is fake and no persistence exists |
| `index.ejs` | P3 | Verify whether this template is used or obsolete; align with the actual root redirect |
| Shared `partials/nav.ejs` | P1 | Consistent capabilities, active states, keyboard mobile menu, session/logout and responsive shell |

### Project Detail: Every Tab

| Tab | Priority | Intended production behavior |
| --- | --- | --- |
| Overview | P1 | Project scope, owners, dates, stage/task progress and actionable blockers; no financial data for SubAdmin/developer |
| Tasks | P1 | Board/List workspace; assigned PM can create; stable task ID, title, assignee, status, priority, due date; safe detail/edit/review flow |
| Stages | P1 | Readable stage list; multi-member assignment; persistent links/checklists/assets; enforced review/final approval; correct blockers and holder |
| Team | P1 | Multiple members in the same technology, clear PM/discipline roles, safe add/remove/edit with concurrency protection |
| Assets | P1 | Authenticated requests/uploads, file metadata and status; private downloads; visible upload/error/retry states |
| Meetings | P1 | Clear date/time/timezone, join link, participants and agenda; authorized edit/cancel and accurate notifications |
| Client Payments | P1 | Admin-only ledger; real received/pending/overdue totals, due vs received date, currency, correction history and reconciliation |
| Developer Payments | P1 | Admin-only project payout ledger; valid project members, status-aware per-person totals and clear payment history |
| Work Status / client tasks | P1 | Clear team-to-client vs client-to-team requests with authorized actor, owner, status and project context |
| Remarks / activity sections | P1 | Safe text, truthful durable events, coherent history and clear empty/error state; no invented successful actions |

### Proposed Permission Invariants

| Capability | Admin | SubAdmin assigned as project PM | Developer | Client |
| --- | --- | --- | --- | --- |
| Project access | All authorized internal projects | Assigned project scope | Assigned project/task scope | Explicitly authorized client project(s) |
| Client/project finances | Allowed | Denied by default, including API payloads | Denied | Only own approved client-facing amounts |
| Developer project-wide payouts | Allowed | Denied | Only own payout view if retained | Denied |
| Task create/manage | Allowed | Allowed in managed project | Own-task transitions; other actions explicitly scoped | Only client-request flow |
| Team membership changes | Allowed | Decide and enforce managed-project policy | Denied | Denied |
| Stage review | Allowed | Managed-project review | Submit assigned work if included in workflow | Client approval only when explicitly requested |
| Final internal approval / financial changes | Allowed | Denied | Denied | Denied |
| Client files/documents | Authorized project access | Managed-project nonfinancial scope | Explicit work scope | Only published/authorized client items |

The PM's exact team-edit authority and client financial visibility should be established as product policy during implementation. They are not reasons to leave task creation or financial isolation broken. Global account role and project team role are separate concepts; assigning `Project Manager` must create scoped capabilities, not grant global admin powers.

## 8. Production Operations, Testing And Maintainability

| ID | Priority | Evidence | Finding and effect | Required fix / acceptance |
| --- | --- | --- | --- | --- |
| OPS-01 | P1 | Confirmed | Lockfile exists locally but is ignored/untracked, and package versions use ranges. Fresh deployment can resolve a different dependency tree. `.gitignore:10`, `package.json:21` | Track a reviewed lockfile and use deterministic CI/deployment installs; verify the clean checkout's dependency/audit result. |
| OPS-02 | P1 | Gap | No test/lint/check scripts or CI workflow exist. Parsing is the only broad automated check performed here. `package.json:6` | Establish meaningful role/resource, financial, conversion, workflow, upload and email-failure checks plus browser smoke gates in the project’s release process. |
| OPS-03 | P1 | Confirmed / Gap | Environment configuration is not validated at startup; example differs from real mail/AI settings. Actual environment already uses `NODE_ENV=production` without public app URL. `server.js:13`, `.env.example:1` | Fail fast for missing critical settings; separate dev/test/prod credentials and document required vs optional capabilities. |
| OPS-04 | P1 | Confirmed | `connectDB()` is not awaited before listening; health endpoint always reports healthy without DB/mail/job readiness. `server.js:23`, `server.js:105` | Start only when required dependencies are ready; separate liveness from readiness and return meaningful failure status. |
| OPS-05 | P1 | Gap | No graceful SIGTERM/SIGINT shutdown or controlled draining of requests, DB connections and scheduled work is implemented. `server.js:136` | Add bounded shutdown and safe restart behavior; verify no duplicate scheduled work or partial in-flight writes. |
| OPS-06 | P1 | Gap / Verify | Security headers/CSP, reverse-proxy trust, HTTPS and platform resource limits are not established in the repository. | Verify hosting/proxy controls and add compatible app controls; test cookies, host/origin handling, file responses and rate limits in staging. |
| OPS-07 | P2 | Confirmed | Most lists fetch unbounded documents, including embedded content; project/user counts scan wider collections than needed. Time logs hard-limit 100 without a pagination contract. `controllers/project.controller.js:60`, `controllers/user.controller.js:40`, `controllers/timeLog.controller.js:108` | Add scoped pagination/projections, aggregates and measured query indexes. Document total/next-page behavior so summaries do not silently use truncated data. |
| OPS-08 | P1 | Gap | Error responses expose raw internal messages; logs lack consistent redaction, request correlation, actionable metrics and mail/job failure visibility. `server.js:116`, `middleware/validation.middleware.js:5` | Standardize safe 4xx/5xx responses and validation errors; log internal details with correlation IDs and redaction; monitor critical business failures. |
| OPS-09 | P1 | Confirmed / Verify | Uploads depend on local process storage; lead filenames use timestamp+extension and can collide in a multi-file upload; authorization/validation failures can leave files behind. `controllers/lead.controller.js:23`, `routes/project.routes.js:11` | Use collision-safe identifiers, authorized private durable storage and cleanup/retention. Verify uploads survive deployment and multiple instances. |
| OPS-10 | P1 | Verify | Backups, point-in-time recovery, a tested restore, data migration rollback and deployment rollback evidence are absent from the repo/audit. | Obtain and rehearse recovery in an isolated environment before any orphan cleanup, ledger migration or destructive deployment. This is an external gate, not proof that hosting has no backups. |
| OPS-11 | P2 | Confirmed | Runtime version is not pinned; DB connection uses deprecated driver options. Locally these options are accepted with warnings, not a proven connection failure. `config/db.js:8`, `package.json:1` | Pin a supported Node/package runtime and remove deprecated options during verified dependency upgrades. |
| OPS-12 | P3 | Confirmed | README describes a smaller/older API, missing seeder is advertised, and orders routes reference absent templates. `README.md:1`, `package.json:9`, `server.js:101` | Align setup/API/deployment docs with shipped scope; remove broken commands/routes or complete them. Do not publish demo credentials as real deployment guidance. |
| OPS-13 | P2 | Confirmed / Verify | Two uploaded assets are tracked in Git; upload retention/privacy and repository hygiene need review. | Determine whether tracked assets are intentional fixtures. Keep live customer uploads out of source history and define retention/deletion policy. |

## 9. Jira-Like Product Backlog

These are explicitly labeled product gaps, not accusations that a simple CRUD implementation is malfunctioning. The requested task workspace should prioritize the first release's actual workflows rather than copy all of Jira.

| ID | Priority | Evidence | Capability | Acceptance |
| --- | --- | --- | --- | --- |
| TASK-01 | P2 | Gap | Stable human-readable task keys and task types | Task references remain usable in UI, URLs, activity, search and email; old links continue to resolve. |
| TASK-02 | P2 | Gap | Explicit review/rework workflow | Define To do / In progress / Review / Done and blocked behavior with authorized transitions; migrate existing statuses deliberately. |
| TASK-03 | P2 | Gap | Task discussion, attachments and activity | Scope comments/files/history to the task and project; escape/sanitize content; make unread/notification behavior explicit. |
| TASK-04 | P2 | Gap | Subtasks/dependencies/backlog organization | Add only the relationships needed by the team; guard dependency cycles and blocked state; preserve existing tasks. |
| TASK-05 | P2 | Gap | Saved filters, multi-select and safe bulk actions | Reuse scoped list/board filters; authorize each selected record and show partial failures clearly. |
| TASK-06 | P3 | Gap | Watchers, notification preferences and optional advanced planning | Make later capabilities opt-in; define requirements before adding sprints/epics/automation or extra infrastructure. |

The requested clean Board/List and PM/multiple-developer fixes are already P1 in UI-04 and LOG-01/02. They must not be deferred because optional Jira-like enhancements are P2/P3.

## 10. Verification Still Required Before Release

| Gate | Priority | Required evidence |
| --- | --- | --- |
| GATE-01 | P0 | After permission fixes: anonymous/admin/assigned PM/unrelated SubAdmin/assigned developer/unrelated developer/client matrix on every resource and operation, including direct API calls and financial response inspection |
| GATE-02 | P1 | Isolated database migration rehearsal reconciling current orphans, missing due dates and schedule totals; before/after counts, preserved receipts/history and rollback |
| GATE-03 | P1 | End-to-end lifecycle: invite/login → lead → single project conversion → multi-member team → task/review/stage → payments → client assets/documents → delivery/maintenance |
| GATE-04 | P1 | Authorized SMTP test recipient, DNS/provider setup, failure/retry/deduplication and real inbox rendering for all shipping templates; no silent success |
| GATE-05 | P1 | Payment edge cases: zero advance, fractional currency, cancelled/pending records, edits after receipts, late-payment grace, concurrent generation and exports |
| GATE-06 | P1 | Upload tests: ownership, active content, false MIME/extensions, size/count limits, interrupted upload, durable storage and private downloads |
| GATE-07 | P1 | Full-screen browser checks across supported browsers, 375–1440 widths/200% zoom, long/large datasets, keyboard/modal/tab behavior and accessible labels/contrast |
| GATE-08 | P1 | Staging startup/readiness, session/cookie/CORS/HTTPS behavior, graceful restart, two-instance job execution and safe deployment rollback |
| GATE-09 | P1 | Fresh deterministic install and dependency audit, with compatible upgrade tests and accepted residual-risk documentation |
| GATE-10 | P1 | Backup restore rehearsal, production monitoring/alerts and an operator runbook for payment, mail, upload and database incidents |

These gates are unfinished release work. The audit deliverable is the evidence-backed inventory; it does not authorize a production deployment or claim production behavior has already passed.

## Recommended Execution Order

1. Contain P0: rotate exposed secrets, close registration/public mutation paths, enforce project/task/financial scope, remove injection/public-active-upload paths and upgrade affected dependencies.
2. Protect existing data: take/verify a backup; reconcile orphan records, 26 missing due dates, three schedule mismatches and deleted-user references through a reviewed migration.
3. Repair core contracts: PM capabilities, multi-member team round-trip, QA/link/PDF contracts, conversion, time tracking, approval and safe document versions.
4. Make money and delivery trustworthy: authoritative ledger/formatting, auditable corrections, real email outcomes, valid deep links and durable jobs.
5. Implement one shared professional UI system; redesign every project-detail tab, then apply the same table/form/dialog/state patterns to the other screens.
6. Run the release gates in isolation/staging, record evidence, then prepare a deployment decision.

No production records should be deleted automatically to make audit counts look clean. Existing financial and audit records need business reconciliation, not cosmetic cleanup.

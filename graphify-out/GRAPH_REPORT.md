# Graph Report - project-management  (2026-12-21)

## Corpus Check
- 107 files · ~154,048 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: (none) 2, .example 1, .csv 1)

## Summary
- 1232 nodes · 2861 edges · 62 communities (57 shown, 5 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 63 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `9a743fc4`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- document.routes.js
- emailService.js
- workspace.js
- profile.ejs
- lead.controller.js
- client-portal.ejs
- project.routes.js
- my-work.ejs
- fail
- task.controller.js
- leads.js
- project-detail.ejs
- document-center.ejs
- leads.ejs
- projects.ejs
- accessPolicy.js
- documents.ejs
- lead-detail.ejs
- user-detail.ejs
- users.ejs
- user.controller.js
- profile.ejs
- addLocalActivity
- server.js
- meeting.routes.js
- Production Readiness Audit — KINNOVANCE Project Control
- timeLog.routes.js
- api.js
- payment.routes.js
- mongoose
- ticket.routes.js
- showToast
- workspace.routes.js
- package.json
- Activity.model.js
- express
- client-profile.test.js
- mailQueue.js
- feedback.routes.js
- task-calendar.test.js
- developer-payout-email.test.js
- loadPayments
- init
- task-scope.test.js
- auth.middleware.js
- End-to-end implementation
- Kinnovance Project Workspace
- client-panel.ejs
- loadProject
- canManageProject
- project-client-edit.test.js
- Project.model.js
- User.model.js
- login.ejs
- dotenv
- scripts
- Fulfillment.model.js
- stageWorkflow.js
- helmet

## God Nodes (most connected - your core abstractions)
1. `fail()` - 66 edges
2. `mongoose` - 47 edges
3. `getId()` - 34 edges
4. `canManageProject()` - 33 edges
5. `request()` - 30 edges
6. `validateId()` - 29 edges
7. `addLocalActivity()` - 23 edges
8. `pick()` - 20 edges
9. `Activity` - 19 edges
10. `DocumentGenerator` - 18 edges

## Surprising Connections (you probably didn't know these)
- `6. Email Setup, Delivery And Templates` --references--> `sendToClient()`  [INFERRED]
  PRODUCTION_AUDIT.md → controllers/generator.controller.js
- `8. Production Operations, Testing And Maintainability` --references--> `connectDB()`  [INFERRED]
  PRODUCTION_AUDIT.md → config/db.js
- `2. Main Application Logic` --references--> `getClientView()`  [INFERRED]
  PRODUCTION_AUDIT.md → controllers/project.controller.js
- `allowedOrigin()` --calls--> `publicOrigin()`  [EXTRACTED]
  server.js → config/publicUrl.js
- `exerciseCreate()` --calls--> `createProject()`  [EXTRACTED]
  tests/client-onboarding.test.js → controllers/project.controller.js

## Import Cycles
- None detected.

## Communities (62 total, 5 thin omitted)

### Community 0 - "document.routes.js"
Cohesion: 0.06
Nodes (44): approveDocument(), createDocument(), deleteDocument(), generateDocumentWithAI(), generateHandover(), generateQuotation(), getDocument(), getDocuments() (+36 more)

### Community 1 - "emailService.js"
Cohesion: 0.07
Nodes (50): projectUrl(), publicOrigin(), safeUrl(), bcrypt, forgotPassword(), getMe(), login(), logout() (+42 more)

### Community 2 - "workspace.js"
Cohesion: 0.08
Nodes (57): activityList(), bootstrap(), drawClientProject(), drawLeads(), drawUsers(), editMeeting(), editTask(), filteredTasks() (+49 more)

### Community 3 - "profile.ejs"
Cohesion: 0.06
Nodes (38): allUsers, createProject(), editProjectId, init(), leadId, loadLeadForConversion(), loadProjectForEdit(), loadUsers() (+30 more)

### Community 4 - "lead.controller.js"
Cohesion: 0.07
Nodes (39): ALLOWED_MIMES, applyLeadVisibilityQuery(), canAccessLead(), CONTENT_TYPES, createLead(), decodeXmlEntities(), deleteDocument(), deleteLead() (+31 more)

### Community 5 - "client-portal.ejs"
Cohesion: 0.10
Nodes (36): clientCompleteTask(), clientFormatSectionTitle(), clientFormatValue(), clientRenderSections(), clientStartTask(), formatWaitDays(), getBadgeKey(), getHolderColor() (+28 more)

### Community 6 - "project.routes.js"
Cohesion: 0.08
Nodes (31): addActivity(), addAssetRequest(), addRemark(), computeBlockers(), enterMaintenanceMode(), getClientOverview(), getClientView(), getProject() (+23 more)

### Community 7 - "my-work.ejs"
Cohesion: 0.10
Nodes (35): applyNightMode(), bindTaskToolbarEvents(), calendarMeetings, changeMonth(), completedItems, completeTask(), currentCalendarDate, currentUser (+27 more)

### Community 8 - "fail"
Cohesion: 0.20
Nodes (26): generateMonthlyReportRecord(), addClientPayment(), addDeveloperPayment(), audit(), cancel(), generatePaymentSchedule(), getClientPayments(), getDeveloperPaymentsByProject() (+18 more)

### Community 9 - "task.controller.js"
Cohesion: 0.10
Nodes (40): createTask(), deleteTask(), editableFields, getMyCompletedTasks(), getMyTasks(), getTask(), getTaskPeople(), getTaskStats() (+32 more)

### Community 10 - "leads.js"
Cohesion: 0.11
Nodes (28): allLeads, capitalize(), closeDetailModal(), closeLeadModal(), createLead(), deleteDocument(), deleteLead(), filterLeads() (+20 more)

### Community 11 - "project-detail.ejs"
Cohesion: 0.07
Nodes (21): activities, clientPayments, confirmDeleteProject(), deleteProject(), devPayments, formatDT(), HEADERS, loadWorkStatus() (+13 more)

### Community 12 - "document-center.ejs"
Cohesion: 0.13
Nodes (29): allDocuments, checkAuth(), closeModal(), deleteDoc(), docTypeLabels, downloadPDF(), filterDocs(), formatPDFValue() (+21 more)

### Community 13 - "leads.ejs"
Cohesion: 0.14
Nodes (27): allLeads, animateCount(), applyFilters(), applyNightMode(), bindEvents(), closeCreateLeadModal(), escapeHtml(), filteredLeads (+19 more)

### Community 14 - "projects.ejs"
Cohesion: 0.14
Nodes (27): animateCount(), applyFilters(), applyNightMode(), escapeHtml(), filteredProjects, formatDate(), formatStageDate(), getOrderedStages() (+19 more)

### Community 15 - "accessPolicy.js"
Cohesion: 0.24
Nodes (8): convertToProject(), projectResponse(), canViewQuote(), capabilities(), financialFields, mongoose, redactFinance(), defaultStages

### Community 16 - "documents.ejs"
Cohesion: 0.13
Nodes (22): approveDoc(), closeModal(), closeViewModal(), documents, downloadDocPDF(), downloadPDF(), filterByType(), formatDate() (+14 more)

### Community 17 - "lead-detail.ejs"
Cohesion: 0.15
Nodes (24): bindEvents(), deleteDocument(), deleteLead(), escapeHtml(), formatCurrency(), formatDate(), formatProjectType(), getLeadName() (+16 more)

### Community 18 - "user-detail.ejs"
Cohesion: 0.17
Nodes (23): closeModal(), createUserFromDetail(), currentPermissions, escapeHtml(), formatCurrency(), formatDate(), formatDateTime(), formatHours() (+15 more)

### Community 19 - "users.ejs"
Cohesion: 0.17
Nodes (22): animateCount(), applyFilters(), applyNightMode(), bindEvents(), closeModal(), createUser(), deleteSelectedUser(), escapeHtml() (+14 more)

### Community 20 - "user.controller.js"
Cohesion: 0.20
Nodes (16): getActivities(), canSubadminAccessUser(), deleteUser(), getCreatorId(), getDevelopers(), getUser(), getUserDetail(), getUsersByRole() (+8 more)

### Community 21 - "profile.ejs"
Cohesion: 0.17
Nodes (19): allTasks, completedTasks, getStatusBadge(), getStatusClass(), init(), loadAllTasks(), loadPayments(), loadProfile() (+11 more)

### Community 22 - "addLocalActivity"
Cohesion: 0.15
Nodes (22): addLocalActivity(), addTask(), approveStage(), cancelTaskEdit(), completeTaskAPI(), deleteTaskAPI(), emojiToSvg(), formatDuration() (+14 more)

### Community 23 - "server.js"
Cohesion: 0.12
Nodes (18): connectDB(), mongoose, 8. Production Operations, Testing And Maintainability, allowedOrigin(), app, checkReminders(), cookieParser, cors (+10 more)

### Community 24 - "meeting.routes.js"
Cohesion: 0.16
Nodes (18): createMeeting(), deleteMeeting(), editableFields, getMeeting(), getMeetings(), getMyMeetings(), getUpcomingMeetings(), meetingView() (+10 more)

### Community 25 - "Production Readiness Audit — KINNOVANCE Project Control"
Cohesion: 0.12
Nodes (16): 10. Verification Still Required Before Release, 1. Security And Role Boundaries, 3. Payments, Money And Reconciliation, 4. Database Integrity And Write Safety, 5. Time Tracking, Documents, Reports And AI, 7. UI, Accessibility And Consistency, 9. Jira-Like Product Backlog, Dependency Snapshot (+8 more)

### Community 26 - "timeLog.routes.js"
Cohesion: 0.22
Nodes (5): getProjectTimeStats(), { body }, createTimeLogValidation, express, router

### Community 27 - "api.js"
Cohesion: 0.12
Nodes (3): api, getDaysUntil(), getDeadlineInfo()

### Community 28 - "payment.routes.js"
Cohesion: 0.14
Nodes (10): getMyPayments(), handleValidation(), { validationResult }, express-validator@^7.0.1, express-validator, { body }, clientPaymentValidation, developerPaymentValidation (+2 more)

### Community 29 - "mongoose"
Cohesion: 0.26
Nodes (9): createProject(), setProjectArchived(), updateAssetRequest(), updateStage(), createUser(), FinancialEventSchema, mongoose, mongoose (+1 more)

### Community 30 - "ticket.routes.js"
Cohesion: 0.19
Nodes (13): addTicketRemark(), createTicket(), deleteTicket(), getTicket(), getTickets(), getTicketStats(), updateTicket(), mongoose (+5 more)

### Community 31 - "showToast"
Cohesion: 0.17
Nodes (16): addClientTask(), addTeamMember(), cancelTeamEdit(), completeClientTaskAction(), copyMeetingLink(), deleteClientTaskAction(), loadClientTasks(), populateTeamUserDropdown() (+8 more)

### Community 32 - "workspace.routes.js"
Cohesion: 0.22
Nodes (7): getProjects(), getUsers(), internalOnly(), express, router, scopeFor(), projectScope()

### Community 33 - "package.json"
Cohesion: 0.12
Nodes (16): author, ejs@^4.0.1, morgan@^1.10.0, description, devDependencies, nodemon@^3.0.2, engines, node (+8 more)

### Community 34 - "Activity.model.js"
Cohesion: 0.18
Nodes (9): MailJobSchema, mongoose, adminId, assert, clientId, exerciseCreate(), mongoose, projectId (+1 more)

### Community 35 - "express"
Cohesion: 0.12
Nodes (16): dependencies, bcryptjs@^2.4.3, cookie-parser@^1.4.6, cors@^2.8.5, express@^4.22.3, express-rate-limit@^8.7.6, jsonwebtoken@^9.0.2, mongoose@^9.13.6 (+8 more)

### Community 36 - "client-profile.test.js"
Cohesion: 0.25
Nodes (3): assert, mongoose, test

### Community 37 - "mailQueue.js"
Cohesion: 0.26
Nodes (11): nodemailer@^10.6.7, nodemailer, shutdown(), { createHash }, createTransport(), isConfigured(), nodemailer, processQueue() (+3 more)

### Community 38 - "feedback.routes.js"
Cohesion: 0.20
Nodes (12): deleteFeedback(), getFeedback(), getFeedbacks(), getFeedbackStats(), respondToFeedback(), submitFeedback(), FeedbackSchema, mongoose (+4 more)

### Community 39 - "task-calendar.test.js"
Cohesion: 0.20
Nodes (3): assert, mongoose, test

### Community 40 - "developer-payout-email.test.js"
Cohesion: 0.17
Nodes (8): Activity, ActivitySchema, mongoose, Remark, RemarkSchema, assert, mongoose, test

### Community 41 - "loadPayments"
Cohesion: 0.18
Nodes (11): addClientPayment(), addDevPayment(), deleteClientPayment(), deleteDevPaymentRow(), generatePaymentSchedule(), loadPayments(), markPaymentReceived(), renderClientPayments() (+3 more)

### Community 42 - "init"
Cohesion: 0.20
Nodes (11): addRemark(), cancelEditMeeting(), deleteMeeting(), formatTimeAgo(), init(), loadActivities(), loadMeetings(), loadRemarks() (+3 more)

### Community 43 - "task-scope.test.js"
Cohesion: 0.18
Nodes (4): getTasks(), assert, mongoose, test

### Community 44 - "auth.middleware.js"
Cohesion: 0.25
Nodes (5): jwt, protect(), express, mongoose, router

### Community 45 - "End-to-end implementation"
Cohesion: 0.25
Nodes (7): Approved production legacy archival, Current implementation, End-to-end implementation, Latest profile, branding and loading fixes, Product and access rules, Remaining release gates, Verification on 16 December 2026

### Community 46 - "Kinnovance Project Workspace"
Cohesion: 0.25
Nodes (7): Configuration, Important contracts, Kinnovance Project Workspace, Legacy preservation, Main pages, Run locally, Validation and release

### Community 47 - "client-panel.ejs"
Cohesion: 0.29
Nodes (6): formatDate(), HEADERS, load(), projectId, TOKEN, USER

### Community 48 - "loadProject"
Cohesion: 0.32
Nodes (8): addAssetRequest(), deleteAssetRequest(), filterAssets(), getAllAssets(), loadProject(), renderAssetsTab(), renderOverview(), sendGlobalAssetRequest()

### Community 49 - "canManageProject"
Cohesion: 0.14
Nodes (16): assetProject(), deleteAssetRequest(), removeAssetFile(), deleteProjectAsset(), listProjectAssets(), mongoose, publishClientUpdate(), uploadProjectAsset() (+8 more)

### Community 50 - "project-client-edit.test.js"
Cohesion: 0.29
Nodes (3): assert, mongoose, test

### Community 51 - "Project.model.js"
Cohesion: 0.33
Nodes (5): ClientUpdateSchema, mongoose, ProjectSchema, StageSchema, TeamMemberSchema

### Community 52 - "User.model.js"
Cohesion: 0.33
Nodes (4): bcrypt, jwt, mongoose, UserSchema

### Community 54 - "dotenv"
Cohesion: 0.40
Nodes (3): dotenv@^16.3.1, dotenv, mongoose

### Community 55 - "scripts"
Cohesion: 0.40
Nodes (5): scripts, data:archive-legacy, data:audit, dev, start

### Community 56 - "Fulfillment.model.js"
Cohesion: 0.50
Nodes (3): FulfillmentItemSchema, FulfillmentSchema, mongoose

### Community 57 - "stageWorkflow.js"
Cohesion: 0.33
Nodes (5): mongoose, TaskSchema, ensureReady(), handler(), mongoose

## Knowledge Gaps
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `mongoose` connect `mongoose` to `document.routes.js`, `emailService.js`, `lead.controller.js`, `project.routes.js`, `fail`, `task.controller.js`, `accessPolicy.js`, `server.js`, `meeting.routes.js`, `ticket.routes.js`, `workspace.routes.js`, `package.json`, `Activity.model.js`, `express`, `client-profile.test.js`, `feedback.routes.js`, `task-calendar.test.js`, `developer-payout-email.test.js`, `task-scope.test.js`, `auth.middleware.js`, `canManageProject`, `project-client-edit.test.js`, `Project.model.js`, `User.model.js`, `dotenv`, `Fulfillment.model.js`, `stageWorkflow.js`?**
  _High betweenness centrality (0.041) - this node is a cross-community bridge._
- **Should `document.routes.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0645933014354067 - nodes in this community are weakly interconnected._
- **Why does `fail()` connect `fail` to `document.routes.js`, `emailService.js`, `project.routes.js`, `task.controller.js`, `auth.middleware.js`, `accessPolicy.js`, `canManageProject`, `user.controller.js`, `meeting.routes.js`, `stageWorkflow.js`, `mongoose`?**
  _High betweenness centrality (0.019) - this node is a cross-community bridge._
- **Should `emailService.js` be split into smaller, more focused modules?**
  _Cohesion score 0.06861239119303636 - nodes in this community are weakly interconnected._
- **Why does `express` connect `express` to `document.routes.js`, `package.json`, `emailService.js`, `workspace.routes.js`, `lead.controller.js`, `feedback.routes.js`, `project.routes.js`, `task.controller.js`, `auth.middleware.js`, `user.controller.js`, `server.js`, `meeting.routes.js`, `timeLog.routes.js`, `payment.routes.js`, `ticket.routes.js`?**
  _High betweenness centrality (0.015) - this node is a cross-community bridge._
- **Should `workspace.js` be split into smaller, more focused modules?**
  _Cohesion score 0.08038914490527393 - nodes in this community are weakly interconnected._
- **Should `profile.ejs` be split into smaller, more focused modules?**
  _Cohesion score 0.0611764705882353 - nodes in this community are weakly interconnected._
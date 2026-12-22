# Graph Report - project-management  (2026-12-22)

## Corpus Check
- 108 files · ~158,986 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: (none) 2, .example 1, .csv 1)

## Summary
- 1249 nodes · 2879 edges · 62 communities (55 shown, 7 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 63 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `7d690cca`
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
- mongoose
- documents.ejs
- add-project.ejs
- user-detail.ejs
- users.ejs
- user.controller.js
- profile.ejs
- addLocalActivity
- server.js
- lead-detail.ejs
- Production Readiness Audit — KINNOVANCE Project Control
- timeLog.routes.js
- api.js
- 2. Module-by-Module Guide
- cookie-parser
- ticket.routes.js
- showToast
- validateId
- package.json
- Activity.model.js
- dependencies
- client-profile.test.js
- clientTask.routes.js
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
- project-client-edit.test.js
- Project.model.js
- User.model.js
- login.ejs
- dotenv
- scripts
- mongoose
- fail
- express
- express-rate-limit

## God Nodes (most connected - your core abstractions)
1. `fail()` - 66 edges
2. `mongoose` - 47 edges
3. `getId()` - 34 edges
4. `canManageProject()` - 33 edges
5. `request()` - 31 edges
6. `validateId()` - 29 edges
7. `addLocalActivity()` - 23 edges
8. `pick()` - 20 edges
9. `bootstrap()` - 19 edges
10. `Activity` - 19 edges

## Surprising Connections (you probably didn't know these)
- `2. Main Application Logic` --references--> `getClientView()`  [INFERRED]
  PRODUCTION_AUDIT.md → controllers/project.controller.js
- `6. Email Setup, Delivery And Templates` --references--> `sendToClient()`  [INFERRED]
  PRODUCTION_AUDIT.md → controllers/generator.controller.js
- `8. Production Operations, Testing And Maintainability` --references--> `connectDB()`  [INFERRED]
  PRODUCTION_AUDIT.md → config/db.js
- `exerciseCreate()` --calls--> `createProject()`  [EXTRACTED]
  tests/client-onboarding.test.js → controllers/project.controller.js
- `allowedOrigin()` --calls--> `publicOrigin()`  [EXTRACTED]
  server.js → config/publicUrl.js

## Import Cycles
- None detected.

## Communities (62 total, 7 thin omitted)

### Community 0 - "document.routes.js"
Cohesion: 0.08
Nodes (38): approveDocument(), createDocument(), deleteDocument(), generateDocumentWithAI(), generateHandover(), generateQuotation(), getDocument(), getDocuments() (+30 more)

### Community 1 - "emailService.js"
Cohesion: 0.07
Nodes (60): projectUrl(), publicOrigin(), safeUrl(), bcrypt, forgotPassword(), getMe(), login(), logout() (+52 more)

### Community 2 - "workspace.js"
Cohesion: 0.08
Nodes (59): activityList(), bootstrap(), drawClientProject(), drawLeads(), drawUsers(), editMeeting(), editTask(), filteredTasks() (+51 more)

### Community 3 - "profile.ejs"
Cohesion: 0.10
Nodes (19): createLead(), handleFileDrop(), handleFileSelect(), handleLeadFormSubmit(), removeFile(), renderFileList(), selectedFiles, showToast() (+11 more)

### Community 4 - "lead.controller.js"
Cohesion: 0.09
Nodes (34): ALLOWED_MIMES, applyLeadVisibilityQuery(), canAccessLead(), CONTENT_TYPES, createLead(), decodeXmlEntities(), deleteDocument(), deleteLead() (+26 more)

### Community 5 - "client-portal.ejs"
Cohesion: 0.10
Nodes (36): clientCompleteTask(), clientFormatSectionTitle(), clientFormatValue(), clientRenderSections(), clientStartTask(), formatWaitDays(), getBadgeKey(), getHolderColor() (+28 more)

### Community 6 - "project.routes.js"
Cohesion: 0.05
Nodes (41): addActivity(), addRemark(), computeBlockers(), deleteAssetRequest(), enterMaintenanceMode(), getClientOverview(), getClientView(), getProject() (+33 more)

### Community 7 - "my-work.ejs"
Cohesion: 0.10
Nodes (35): applyNightMode(), bindTaskToolbarEvents(), calendarMeetings, changeMonth(), completedItems, completeTask(), currentCalendarDate, currentUser (+27 more)

### Community 8 - "fail"
Cohesion: 0.14
Nodes (22): addClientPayment(), addDeveloperPayment(), audit(), cancel(), generatePaymentSchedule(), getClientPayments(), getDeveloperPaymentsByProject(), getDeveloperPaymentStats() (+14 more)

### Community 9 - "task.controller.js"
Cohesion: 0.12
Nodes (23): deleteTask(), editableFields, getMyCompletedTasks(), getMyTasks(), getTask(), getTaskPeople(), getTaskStats(), handle() (+15 more)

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

### Community 15 - "mongoose"
Cohesion: 0.13
Nodes (23): assetProject(), getProjects(), deleteProjectAsset(), listProjectAssets(), mongoose, publishClientUpdate(), uploadProjectAsset(), path (+15 more)

### Community 16 - "documents.ejs"
Cohesion: 0.13
Nodes (22): approveDoc(), closeModal(), closeViewModal(), documents, downloadDocPDF(), downloadPDF(), filterByType(), formatDate() (+14 more)

### Community 17 - "add-project.ejs"
Cohesion: 0.16
Nodes (19): allUsers, createProject(), editProjectId, init(), leadId, loadLeadForConversion(), loadProjectForEdit(), loadUsers() (+11 more)

### Community 18 - "user-detail.ejs"
Cohesion: 0.17
Nodes (23): closeModal(), createUserFromDetail(), currentPermissions, escapeHtml(), formatCurrency(), formatDate(), formatDateTime(), formatHours() (+15 more)

### Community 19 - "users.ejs"
Cohesion: 0.17
Nodes (22): animateCount(), applyFilters(), applyNightMode(), bindEvents(), closeModal(), createUser(), deleteSelectedUser(), escapeHtml() (+14 more)

### Community 20 - "user.controller.js"
Cohesion: 0.19
Nodes (17): getActivities(), canSubadminAccessUser(), deleteUser(), getCreatorId(), getDevelopers(), getUser(), getUserDetail(), getUsers() (+9 more)

### Community 21 - "profile.ejs"
Cohesion: 0.17
Nodes (19): allTasks, completedTasks, getStatusBadge(), getStatusClass(), init(), loadAllTasks(), loadPayments(), loadProfile() (+11 more)

### Community 22 - "addLocalActivity"
Cohesion: 0.15
Nodes (22): addLocalActivity(), addTask(), approveStage(), cancelTaskEdit(), completeTaskAPI(), deleteTaskAPI(), emojiToSvg(), formatDuration() (+14 more)

### Community 23 - "server.js"
Cohesion: 0.10
Nodes (20): connectDB(), mongoose, 8. Production Operations, Testing And Maintainability, allowedOrigin(), app, checkReminders(), cookieParser, cors (+12 more)

### Community 24 - "lead-detail.ejs"
Cohesion: 0.15
Nodes (24): bindEvents(), deleteDocument(), deleteLead(), escapeHtml(), formatCurrency(), formatDate(), formatProjectType(), getLeadName() (+16 more)

### Community 25 - "Production Readiness Audit — KINNOVANCE Project Control"
Cohesion: 0.12
Nodes (16): 10. Verification Still Required Before Release, 1. Security And Role Boundaries, 3. Payments, Money And Reconciliation, 4. Database Integrity And Write Safety, 5. Time Tracking, Documents, Reports And AI, 7. UI, Accessibility And Consistency, 9. Jira-Like Product Backlog, Dependency Snapshot (+8 more)

### Community 26 - "timeLog.routes.js"
Cohesion: 0.15
Nodes (10): getProjectTimeStats(), projectParam(), handleValidation(), { validationResult }, express-validator@^7.0.1, express-validator, { body }, createTimeLogValidation (+2 more)

### Community 27 - "api.js"
Cohesion: 0.12
Nodes (3): api, getDaysUntil(), getDeadlineInfo()

### Community 28 - "2. Module-by-Module Guide"
Cohesion: 0.13
Nodes (14): 1. Roles & Permissions, 2. Module-by-Module Guide, A. Leads (`/leads`, `/create-lead`, `/lead-detail`), B. Projects (`/projects`, `/add-project`, `/project-detail`), C. Tasks (`/my-work` & Project `Tasks` tab), D. Stages & Approval Workflow (`Project → Stages`), E. Assets & Client Asset Requests (`Project → Assets` & `Client Portal → Assets`), F. Client Portal (`/client-portal?id=<projectId>`) (+6 more)

### Community 30 - "ticket.routes.js"
Cohesion: 0.19
Nodes (13): addTicketRemark(), createTicket(), deleteTicket(), getTicket(), getTickets(), getTicketStats(), updateTicket(), mongoose (+5 more)

### Community 31 - "showToast"
Cohesion: 0.17
Nodes (16): addClientTask(), addTeamMember(), cancelTeamEdit(), completeClientTaskAction(), copyMeetingLink(), deleteClientTaskAction(), loadClientTasks(), populateTeamUserDropdown() (+8 more)

### Community 32 - "validateId"
Cohesion: 0.25
Nodes (17): createTask(), notifyAssignment(), resolveAssignee(), updateTask(), createTimeLog(), getMyTimeStats(), handle(), list() (+9 more)

### Community 33 - "package.json"
Cohesion: 0.14
Nodes (14): author, multer@^2.5.0, description, devDependencies, nodemon@^3.0.2, engines, node, keywords (+6 more)

### Community 34 - "Activity.model.js"
Cohesion: 0.15
Nodes (12): Activity, ActivitySchema, mongoose, Remark, RemarkSchema, adminId, assert, clientId (+4 more)

### Community 35 - "dependencies"
Cohesion: 0.12
Nodes (16): dependencies, bcryptjs@^2.4.3, cors@^2.8.5, ejs@^4.0.1, helmet@^9.0.0, jsonwebtoken@^9.0.2, mongoose@^9.13.6, morgan@^1.10.0 (+8 more)

### Community 36 - "client-profile.test.js"
Cohesion: 0.25
Nodes (3): assert, mongoose, test

### Community 37 - "clientTask.routes.js"
Cohesion: 0.26
Nodes (9): completeClientTask(), createClientTask(), deleteClientTask(), getClientTasks(), startClientTask(), ClientTaskSchema, mongoose, express (+1 more)

### Community 38 - "feedback.routes.js"
Cohesion: 0.20
Nodes (12): deleteFeedback(), getFeedback(), getFeedbacks(), getFeedbackStats(), respondToFeedback(), submitFeedback(), FeedbackSchema, mongoose (+4 more)

### Community 39 - "task-calendar.test.js"
Cohesion: 0.15
Nodes (5): mongoose, TaskSchema, assert, mongoose, test

### Community 40 - "developer-payout-email.test.js"
Cohesion: 0.14
Nodes (9): FinancialEventSchema, mongoose, ClientPaymentSchema, DeveloperPayment, DeveloperPaymentSchema, mongoose, assert, mongoose (+1 more)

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
Cohesion: 0.18
Nodes (8): jwt, protect(), internalOnly(), express, mongoose, router, express, router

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

### Community 50 - "project-client-edit.test.js"
Cohesion: 0.20
Nodes (5): MailJobSchema, mongoose, assert, mongoose, test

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

### Community 56 - "mongoose"
Cohesion: 0.17
Nodes (10): updateDetails(), setProjectArchived(), FulfillmentItemSchema, FulfillmentSchema, mongoose, MeetingSchema, mongoose, mongoose (+2 more)

### Community 57 - "fail"
Cohesion: 0.18
Nodes (19): generateMonthlyReportRecord(), convertToProject(), addAssetRequest(), createProject(), updateProject(), updateStage(), deleteTimeLog(), fail() (+11 more)

## Knowledge Gaps
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `mongoose` connect `mongoose` to `document.routes.js`, `emailService.js`, `lead.controller.js`, `project.routes.js`, `fail`, `task.controller.js`, `mongoose`, `server.js`, `ticket.routes.js`, `validateId`, `package.json`, `Activity.model.js`, `dependencies`, `client-profile.test.js`, `clientTask.routes.js`, `feedback.routes.js`, `task-calendar.test.js`, `developer-payout-email.test.js`, `task-scope.test.js`, `auth.middleware.js`, `project-client-edit.test.js`, `Project.model.js`, `User.model.js`, `dotenv`, `fail`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **Should `document.routes.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0763000852514919 - nodes in this community are weakly interconnected._
- **Why does `fail()` connect `fail` to `validateId`, `emailService.js`, `document.routes.js`, `clientTask.routes.js`, `project.routes.js`, `fail`, `task.controller.js`, `auth.middleware.js`, `mongoose`, `user.controller.js`, `mongoose`?**
  _High betweenness centrality (0.024) - this node is a cross-community bridge._
- **Should `emailService.js` be split into smaller, more focused modules?**
  _Cohesion score 0.06519114688128773 - nodes in this community are weakly interconnected._
- **Why does `Production Readiness Audit — KINNOVANCE Project Control` connect `Production Readiness Audit — KINNOVANCE Project Control` to `document.routes.js`, `project.routes.js`, `server.js`?**
  _High betweenness centrality (0.018) - this node is a cross-community bridge._
- **Should `workspace.js` be split into smaller, more focused modules?**
  _Cohesion score 0.07740384615384616 - nodes in this community are weakly interconnected._
- **Should `profile.ejs` be split into smaller, more focused modules?**
  _Cohesion score 0.0960591133004926 - nodes in this community are weakly interconnected._
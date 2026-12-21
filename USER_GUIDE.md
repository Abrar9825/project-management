# Kinnovance Project Management — Complete Module Guide

A clean, end-to-end guide for **Admin**, **SubAdmin (Project Manager)**, **Developer**, and **Client**.

---

## 1. Roles & Permissions

| Role | What they can do |
| --- | --- |
| **Admin** | Full access: Leads, People, Projects, Payments (Client Pay & Dev Pay), Stage Final Approval, Email Delivery, Legacy Archive, Audit Trail, Documents (Approve & Share). |
| **SubAdmin (PM)** | Manage assigned/created projects, Leads they created, Tasks, Stages (Submit & Review), Assets, Team files, Meetings, Client Updates, Draft Documents. No payment configuration. |
| **Developer** | View assigned projects, work on own Tasks (`My work`), log time, upload team files, view meetings & audit for permitted projects. |
| **Client** | Clean tab-wise **Client Portal** for their project: Overview, Stages (shared), Requests & Feedback, Assets (upload/re-upload + view shared files), Meetings, Shared Documents. |

---

## 2. Module-by-Module Guide

### A. Leads (`/leads`, `/create-lead`, `/lead-detail`)
- Capture potential client info (Name, Company, Email, Phone, Project type, Expected budget, Source, Requirements).
- **Documents on Lead**:
  - Allowed formats: **Images** (`JPG`, `JPEG`, `PNG`, `GIF`, `WEBP`), **PDF**, **DOC**, **DOCX**, **TXT** (up to **5 MB** each).
  - **Live Preview (Google Drive-style)**: click any file name or eye icon to open full-screen preview with:
    - Image zoom (`25%` – `300%`)
    - Native embedded PDF viewer
    - Clean paper preview for `TXT`, `DOCX`, and best-effort `.doc`
    - `Prev / Next` buttons & keyboard shortcuts (`←`, `→`, `Esc`)
  - **Edit**: rename document or replace the file (old file is removed safely).
  - **Download**: downloads using the current renamed display name.
  - **Delete**: removes document from both database and disk.
- **Convert to Project**: creates one linked project with lead data pre-filled (retrying opens the same linked project, no duplicates).

---

### B. Projects (`/projects`, `/add-project`, `/project-detail`)
- Create a project, assign **Client** (links existing client account or creates one and emails a one-time setup link), set **Team** members by role (`Project Manager`, `Designer`, `Frontend Dev`, `Backend Dev`, `QA Engineer`, `DevOps`), and configure budget/payment schedule.
- Project tabs:
  - **Overview**: progress, dates, summary, client portal link.
  - **Tasks**: Board / List / Calendar / Completed history.
  - **Stages**: delivery workflow & checklist.
  - **Client Pay / Dev Pay** *(Admin only)*: milestone schedule, record receipts/payouts, financial audit history.
  - **Status**: project mode (`active` / `paused`) & delivery health.
  - **Meetings**: schedule/update/cancel meetings (attaches `.ics` calendar invite in email).
  - **Assets**: **Team files** (visibility: Managers / Team / Team & Client) + **Client asset requests**.
  - **Client updates**: publish short progress updates shown on the Client Portal Overview.
  - **Team**: manage team members and roles.
- **Archive / Restore**: Admin can archive a project (preserves all tasks, files, payments, history) and restore it from the `Archived` filter.

---

### C. Tasks (`/my-work` & Project `Tasks` tab)
- **Statuses (4 columns)**:
  - `Pending` → `In progress` → `In review` → `Done (Completed)`
  - *(Legacy `blocked` status removed from board, filters, model, and API.)*
- **Allowed status flow**:
  - `Pending` → `In progress`
  - `In progress` → `Pending`, `In review`, `Done`
  - `In review` → `In progress`, `Done`
  - `Done` → `In progress` *(Project Manager / Admin only)*
  - Developers submit work to `In review`; PM/Admin marks `Done`.
- **Views & Filters** (fully responsive across desktop, tablet, mobile):
  - Search by task title, assignee, or creator.
  - Filter by `Assigned to` / `Created by` + person + status.
  - Switch between **Board** (drag & drop), **List**, **Calendar**, and **Completed history**.
  - Completed tasks stay on the active board for **24 hours**, then move automatically to **Completed history**.
- **Approved-stage lock**: Removed for tasks — tasks can be created, edited, moved, and updated even on approved stages (only archived projects are read-only).

---

### D. Stages & Approval Workflow (`Project → Stages`)
- Default stages: `Requirement`, `Design`, `Frontend`, `Backend`, `QA Testing`, `Hosting & Deployment`, `Delivery`.
- **Client visibility**: Stages start as **Internal only** (`clientVisible: false`). Click **`Share stage`** on a stage to show it in the Client Portal's **Stages** tab and **Overview → Current work**.
- **3 conditions before submitting a stage for review**:
  1. All checklist items in that stage are checked (`done`).
  2. All requested assets in that stage are **`Under review` (`received`)** or **`Done` (`approved`)**.
  3. All tasks in that stage are **`Done` (`completed`)**.
- **3-step approval flow**:
  1. **Submit for review** — SubAdmin (PM) or Admin.
  2. **Review (Approve / Reject)** — SubAdmin (PM) or Admin. Reject requires a comment.
  3. **Final approval** — **Admin only**. Marks stage `completed`, triggers completion email, and moves the next stage to `in-progress`.

---

### E. Assets & Client Asset Requests (`Project → Assets` & `Client Portal → Assets`)
Complete two-way lifecycle with automatic emails:

| Step | Who acts | Status | Email sent |
| --- | --- | --- | --- |
| 1. Request asset | Admin / PM | `Pending` | **Client** receives asset request email (even if stage is internal) |
| 2. Upload file | Client (or PM) | `Under review` (`received`) | **Project Creator & PMs** receive `"Client uploaded asset"` email |
| 3. Review → Under review | Admin / PM | `Under review` (`received`) | **Client** receives `"Asset under review"` email |
| 4. Review → Done | Admin / PM | `Done` (`approved`) | **Client** receives `"Asset approved (Done)"` email |
| 5. Review → Re-upload needed | Admin / PM | `Re-upload needed` (`rejected`) | **Client** receives email with review note & sees **Re-upload** button |

- Allowed upload types: `.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.txt`, `.doc`, `.docx` (up to **10 MB**).
- Private downloads: only users with access to the project can download asset files.

---

### F. Client Portal (`/client-portal?id=<projectId>`)
Clean **tab-wise** interface for clients:
- **Overview**: Current work card + Latest team update + Earlier updates.
- **Stages (`n`)**: Shared delivery stages with status, progress %, and deadline.
- **Requests (`n`)**: Requests & feedback table + **`New request`** button.
- **Assets (`n`)**: **Assets requested from you** (all statuses + file link + Upload/Re-upload) + **Files shared with you**.
- **Meetings (`n`)**: Only meetings the client is invited to, with join link.
- **Documents (`n`)**: Approved documents shared by the team (read-only).

---

### G. Documents (`/documents`)
- Create internal drafts (`requirement`, `quotation`, `agreement`, `design-brief`, `handover`).
- **Admin** reviews and clicks **Approve** (editing again resets approval).
- **Admin** clicks **Share with client** for shareable document types → becomes visible in Client Portal + queues notification email.

---

### H. Payments & Financial Audit *(Admin only)*
- **Client Pay**: generate payment schedule (advance + milestones), record receipts, update status/due date (with mandatory reason).
- **Dev Pay**: record developer payouts (queues email with payout amount and project total).
- **Financial Audit**: immutable before/after event history for every financial change.
- **Overdue Reminders**: daily automated check at **09:00** in `APP_TIMEZONE` (default `Asia/Kolkata`).

---

### I. People (`/users`, `/user-detail`) & Auth
- Admin creates accounts → emails a **48-hour one-time setup link** (temporary password shown once on creation).
- First login enforces password change before accessing the workspace.
- Password reset flow: `/forgot-password` → `/reset-password`.
- Logout invalidates all active sessions via `tokenVersion`.

---

### J. Email System & Monitoring (`/email-delivery`)
- All emails are queued in MongoDB (`MailJob`) and processed every **10 seconds** by `services/mailQueue.js`.
- Retries on failure with exponential backoff: `1m → 2m → 4m → 8m → 16m` (max **6 attempts**).
- Admin can monitor counts (`Queued`, `Sending`, `SMTP accepted`, `Needs attention`) and click **Retry** on failed unexpired jobs.
- **Important run modes**:
  - `npm start` → uses `.env` directly (email worker & delivery **enabled**).
  - `npm run dev` → loads `config/development.js`, which forces `EMAIL_DELIVERY_ENABLED=false` and `BACKGROUND_JOBS_ENABLED=false` (shows *"Delivery is paused"* banner).
- **Live / Production checklist**:
  - `NODE_ENV=production`
  - `APP_URL` or `FRONTEND_URL` set to HTTPS origin (e.g. `https://crm.kinnovance.com`)
  - `EMAIL_USER` & `EMAIL_PASS` (Gmail App Password) set correctly
  - `EMAIL_DELIVERY_ENABLED` and `BACKGROUND_JOBS_ENABLED` **not** set to `false`
  - Always **restart / redeploy** after changing `.env` (Node reads `.env` only once on startup and caches SMTP transport).

---

### K. Quick Troubleshooting

| Issue | Reason & Fix |
| --- | --- |
| `403 Cross-origin changes are not allowed` on logout/POST locally | `.env` has `NODE_ENV=production`. Set `NODE_ENV=development` locally, **restart `npm start`**, and open `http://localhost:1000` or `http://127.0.0.1:1000`. |
| `"Delivery is paused"` on `/email-delivery` | Running `npm run dev` (loads `config/development.js`) or `EMAIL_DELIVERY_ENABLED=false` on server. Use `npm start` locally or enable it in production env vars. |
| Mail jobs failing with `EAUTH` | Server is running with old `EMAIL_USER`/`EMAIL_PASS` or wasn't restarted after updating `.env`. Update env vars and restart/redeploy. |
| `"This task cannot move from pending to completed"` | Strict status flow requires `pending → in-progress → completed`. |
| `"Receive the requested assets before requesting approval"` | Stage has an asset request still in `Pending` or `Re-upload needed`. Upload/mark it `Under review` or `Done`. |
| Client can't see a stage | Admin must open `Project → Stages` and click **`Share stage`**. |
| Backend code change not visible | Static JS/CSS refreshes in browser; backend edits (`controllers/`, `routes/`, `services/`, `models/`) require `Ctrl + C` → `npm start`. |

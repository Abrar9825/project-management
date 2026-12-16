# Kinnovance Project Workspace

Express, EJS and MongoDB application for project delivery, team tasks, client collaboration and Admin financial operations.

## Run locally

Requires Node.js 22+ and a MongoDB deployment supporting transactions.

```powershell
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run dev
```

Configure the real database and a strong JWT secret locally. Never commit credentials. Do not overwrite an existing `.env`.

For local validation, use a dedicated database. `npm.cmd run dev` explicitly enables development mode and disables background jobs/mail delivery. It accepts the matching localhost/127.0.0.1 origin on `PORT` even while `APP_URL` retains the production email-link origin. Production does not accept this localhost exception.

Use `npm.cmd start` only with the intended production environment. Starting the normal production configuration enables reminder and mail workers; importing `server.js` does not.

## Configuration

- `MONGODB_URI`: MongoDB connection string, including the intended database.
- `JWT_SECRET`: non-placeholder secret of at least 32 characters.
- `APP_URL`: public origin; production requires HTTPS. Current production origin is `https://crm.kinnovance.com`.
- `APP_TIMEZONE`: business timezone, default `Asia/Kolkata`.
- Existing `EMAIL_USER` / `EMAIL_PASS` are supported. SMTP aliases are also supported; do not leave placeholder aliases that override actual credentials.
- `FROM_EMAIL` and `REPLY_TO_EMAIL` default to the authenticated sender when omitted. Use verified addresses.
- `TRUST_PROXY`: actual number of trusted reverse-proxy hops, not an arbitrary enabled flag.
- `AI_ENABLED`: explicit opt-in; deterministic document templates remain available without AI.
- `LEGACY_ARCHIVE_BACKUP_KEY`: separately preserved 32-byte key encoded as 64 hexadecimal characters; needed only for applying legacy archival.

The existing sender's latest SMTP handshake passed after the local credential update. One explicitly authorized test email was SMTP-accepted with no rejected recipient; inbox arrival awaits recipient confirmation. Rotate any app password exposed in chat and update the ignored local `.env`; SMTP acceptance is not proof of inbox delivery.

## Main pages

- `/dashboard`: scoped project overview and latest task creators.
- `/projects`, `/project-detail?id=...`: project delivery workspace and all permitted tabs.
- `/my-work`: assigned work; Board, List, Calendar and Completed history.
- `/profile`, `/user-detail?id=...`: operational profile, membership previews, activity and project contributions.
- `/history`: searchable, paginated activity.
- `/reports`: month-bounded work activity, current progress and CSV export.
- `/client-portal?id=...`: visible stages, requests, assets, invited meetings and approved shared documents.
- `/legacy-archive`: Admin-only preserved financial records.
- `/email-delivery`: Admin outbox status and failed-delivery retry.

## Important contracts

- New accounts use generated temporary passwords, expire after 48 hours and must set a personal password before accessing workspace APIs. Setup links are single-use. Temporary credentials appear only in the creator's immediate response and are not emailed as plaintext.
- Developers may create/self-assign tasks within their own project discipline, but cannot assign others or finalize their own reviews.
- Completed tasks leave the active board automatically and remain available in Completed history.
- Multiple people can share a discipline. Team removal is blocked while work is still assigned.
- Project deletion archives instead of erasing records. Admin can restore archived projects.
- Payment ledgers, payout timelines and rates remain Admin-only. Creator SubAdmin quote/budget access is the documented exception.
- Reports distinguish period activity from the current status snapshot; they do not invent historical month-end progress.
- Outbox delivery is retryable and at-least-once. SMTP acceptance is not guaranteed inbox delivery.

## Legacy preservation

Dry-run is read-only:

```powershell
npm.cmd run data:audit
npm.cmd run data:archive-legacy
```

The user-approved migration preserved all 34 orphan client payments in the legacy archive after authenticated encrypted-backup verification. Post-migration comparison confirms all originals match the backup and no orphan client payments remain in the active ledger. Other legacy findings remain listed in `IMPLEMENTATION.md`.

After securely setting and separately preserving `LEGACY_ARCHIVE_BACKUP_KEY`, and during a maintenance window:

```powershell
npm.cmd run data:archive-legacy -- --apply
```

The tool captures collection documents, indexes and options into an encrypted local backup, decrypts/read-verifies it, then transactionally moves only orphaned client payments to `legacyarchives.original`. Original IDs, references and amounts are retained. Changed source records or restored project references abort the move.

Backups and manifests are written under ignored `backups/`. Copy them to protected durable storage and keep the encryption key separately. The envelope is: 8-byte `KINBACK1`, 12-byte IV, 16-byte AES-256-GCM authentication tag, ciphertext. Decrypted content is gzip-compressed strict MongoDB Extended JSON. Recovery requires the original key; losing it makes the backup unrecoverable. Do not publish backups or key material.

Production archival was applied on 16 December 2026. Its encrypted backup and manifest are under `backups/legacy-4d58b242-a988-417b-bdad-4bc6f8e32701.backup`. The generated key is in the ignored local `.env`; preserve that exact key separately before changing environments. Do not replace it with a different key and discard the original.

## Validation and release

- Syntax: `node --check <file>`; importing `require('./server')` is side-effect-free for database/listeners/jobs.
- Dependencies: `npm.cmd audit --omit=dev`.
- Health: `/api/health` (liveness), `/api/ready` (MongoDB readiness).
- Current implementation, actual verification scope and remaining release gates: `IMPLEMENTATION.md`.
- Historical issue baseline: `PRODUCTION_AUDIT.md`, `audit/issue-backlog.csv`.

No production deployment or real inbox-delivery confirmation is claimed by the local diagnostic evidence.

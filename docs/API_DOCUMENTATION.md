# REZA MANAGEMENT SYSTEM (RMS) — API, Deployment & Operations Documentation

## 1. Authentication & Security
- All protected routes require `Authorization: Bearer <session_token>`.
- Passwords are hashed server-side using `crypto.scrypt` with unique 16-byte salts and timing-safe verification.
- Sensitive employee compensation, bank account, tax ID, and TOTP 2FA secrets are encrypted at rest using AES-256-GCM.
- Optional Two-Factor Authentication (RFC 6238 TOTP) is available per account under Profile & Security.
- Every critical create, update, approval, rejection, archive, role change, login, and backup/restore event is logged in `audit_logs`.

## 2. Core REST API Endpoints
- **Auth & 2FA**: `GET /api/system/branding`, `GET /api/auth/status`, `POST /api/auth/bootstrap`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/2fa/setup`, `POST /api/auth/2fa/verify`, `POST /api/auth/2fa/disable`, `POST /api/auth/change-password`
- **Admin Control Panel**: `GET/PUT /api/admin/settings`, `GET/POST/PUT/DELETE /api/admin/roles`, `GET/POST/PUT /api/admin/users`, `GET /api/admin/audit-logs`, `GET /api/admin/backup`, `POST /api/admin/restore`
- **Organization Hierarchy**: `GET/POST/PUT/DELETE /api/org-units`
- **Reza HR Department (Employees)**: `GET/POST/PUT/DELETE /api/employees`, `GET /api/employees/:id/history`, `POST /api/employees/:id/career-event`, `POST /api/employees/bulk-import`
- **Attendance, Shifts & Holidays**: `GET/POST /api/attendance`, `POST /api/attendance/:id/review`, `GET/POST /api/shifts`, `GET/POST/DELETE /api/holidays`
- **Leave & Permissions**: `GET/POST /api/leave-requests`, `POST /api/leave-requests/:id/review`, `GET/PUT /api/leave-policies`, `GET /api/leave-balances`
- **Salary, Loans & Financial**: `GET/POST /api/salaries`, `GET/POST /api/loans`
- **Centralized Applications**: `GET/POST /api/applications`, `POST /api/applications/:id/review`
- **12 Configurable Activities**: `GET/POST/PUT/DELETE /api/activity-categories`, `GET/POST /api/activity-logs`, `POST /api/activity-logs/:id/review`
- **Qafila & Ijtima**: `GET/POST /api/qafilas`, `POST /api/qafilas/:id/review`, `GET/POST/PUT /api/ijtimas`
- **Tasks, Trainings, Meetings & Calendar**: `GET/POST/PUT /api/tasks`, `GET/POST /api/trainings`, `GET/POST /api/meetings`, `GET/POST /api/calendar`
- **Documents, Feedback, Welfare & Notifications**: `GET/POST/DELETE /api/documents`, `GET /api/documents/:id/download`, `GET/POST/PUT /api/feedbacks`, `GET/POST/PUT /api/welfare`, `GET/POST /api/notifications`
- **Dashboard & AI Analytics**: `GET /api/dashboard/summary`, `POST /api/ai/analyze`

## 3. Deployment, Backup & Restore
- **Local Development**: `npm install && npm run dev` (serves Express API + Vite frontend on port `3000`).
- **Production Build**: `npm run build && npm start`.
- **Database Storage**: Live relational database stored at `data/rms.db` (WAL mode, foreign keys enforced). PostgreSQL Prisma reference schema provided in `prisma/schema.prisma`.
- **Backup & Restore**: Super Admins can export a complete JSON database snapshot via **Admin Control Panel → Backup & Restore** (`GET /api/admin/backup`) and restore atomically (`POST /api/admin/restore`).
- **Environment Secrets**: Configure `GEMINI_API_KEY` (for AI Assistant), optional `RMS_ENCRYPTION_KEY`, and optional `RMS_ADMIN_PASSCODE` via environment secrets.

# REZA MANAGEMENT SYSTEM (RMS) — Database Documentation

## 1. Architecture & Shared Database Model
Both the **RMS Web Application** and **RMS Native Android Application** communicate exclusively with the **Shared RMS Express Backend**, backed by a single normalized relational database (28 tables):
- **Active Runtime Engine**: SQLite (`data/rms.db`) with `WAL` journaling and `PRAGMA foreign_keys = ON` for zero-config ACID persistence.
- **Enterprise PostgreSQL Production Blueprint**: Complete Prisma schema (`/prisma/schema.prisma`) and SQL migration (`/prisma/migrations/0001_init_rms_postgresql.sql`) for horizontal scaling on managed PostgreSQL (Cloud SQL, RDS, Neon, Supabase, or self-hosted Postgres with PgBouncer connection pooling).

## 2. Core Table Relationships (28 Relational Tables)
1. **Identity & Security**: `system_settings`, `roles` (11 seeded + custom), `users` (FK `role_id`, `employee_id`, `scope_org_unit_id`), `sessions` (FK `user_id`), `audit_logs`, `budget_alerts_config`, `api_request_metrics`.
2. **Organizational Hierarchy**: `org_units` (self-referencing recursive tree `parent_id` supporting Central → Department → Division → Zone → District → Upazila → Union → Local Unit + Nigran assignment).
3. **REZA HR DEPARTMENT**: `employees` (encrypted `basic_salary_enc`, `allowances_enc`, `bank_account_enc`, `tax_id_enc`), `employee_history`, `shifts`, `holidays`, `attendance` (UNIQUE `employee_id, attendance_date`), `leave_policies`, `leave_requests`.
4. **Financial & Approvals**: `salaries` (UNIQUE `employee_id, period_month`), `loans_advances`, `applications` (unique `tracking_id`).
5. **Operations & Scheduling**: `activity_categories` (12 configurable multilingual templates), `activity_logs`, `qafilas`, `ijtimas`, `tasks`, `trainings`, `meetings`, `calendar_events`.
6. **Governance & Welfare**: `documents` (path-confined secure vault), `feedbacks` (optional anonymity), `welfare_requests`, `notifications`.

## 3. Indexing, Pagination & Scalability
- Composite indexes are created on high-growth tables (`idx_employees_status`, `idx_employees_org`, `idx_attendance_emp_date`, `idx_leave_emp_status`, `idx_salaries_emp_month`, `idx_activity_logs_emp`, `idx_notifications_user`, `idx_audit_logs_created`, `idx_sessions_user_exp`, `idx_org_units_parent`).
- No artificial maximum caps on users, employees, departments, attendance records, documents, or activities are hardcoded.
- **Object Storage & CDN Recommendation**: For multi-gigabyte document vaults in production, point uploads to an S3/GCS/R2 bucket with pre-signed URLs behind a CDN while storing metadata and access control checks in PostgreSQL.
- **Capacity Monitoring**: Real-time database size, upload bytes, row counts, 24h Web vs Android API request breakdown, and configurable budget alert thresholds are available under **Super Admin → Usage & Alerts** (`GET /api/admin/monitoring`).

## 4. Backup & Recovery Procedure
- **Live JSON Snapshot Export**: Super Admin → **Backup & Restore** (`GET /api/admin/backup`) downloads a complete 28-table JSON snapshot.
- **Atomic Restore**: Super Admin → **Upload & Restore JSON** (`POST /api/admin/restore`) restores all tables inside a single database transaction with column-whitelist verification.
- **PostgreSQL CLI Backup**: `pg_dump --format=custom --file=rms_$(date +%F).dump "$POSTGRES_URL"` and restore via `pg_restore --clean --if-exists --dbname="$POSTGRES_URL" rms_YYYY-MM-DD.dump`.

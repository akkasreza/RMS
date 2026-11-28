import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import QRCode from 'qrcode';
import {
  ALL_ACTIONS,
  ALL_MODULES,
  createBackupSnapshot,
  createNotification,
  db,
  dbPath,
  logAudit,
  restoreBackupSnapshot,
} from '../db.ts';
import { type AuthenticatedRequest, requireAuth, requirePermission } from '../auth.ts';
import {
  buildTotpUri,
  createRateLimiter,
  decryptSensitive,
  encryptSensitive,
  generateSessionToken,
  generateTotpSecret,
  hashPassword,
  verifyPassword,
  verifyTotpCode,
} from '../security.ts';

export const authAndAdminRouter = Router();

const authLimiter = createRateLimiter(30, 15 * 60 * 1000);

// Public branding endpoint for login/setup shell
authAndAdminRouter.get('/system/branding', (_req, res) => {
  const settings = db.prepare('SELECT * FROM system_settings WHERE id = 1').get();
  res.json(settings || {});
});

// Check whether first-run Super Admin claim is required
authAndAdminRouter.get('/auth/status', (_req, res) => {
  const superAdminCount = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM users u JOIN roles r ON r.id = u.role_id WHERE r.slug = 'super_admin'`
      )
      .get() as { c: number }
  ).c;
  const rawPasscode = (process.env.RMS_ADMIN_PASSCODE || '').trim();
  const envPasscodeConfigured = Boolean(rawPasscode && !rawPasscode.startsWith('#') && rawPasscode.length >= 8);
  res.json({
    needsSetup: superAdminCount === 0,
    envPasscodeConfigured,
  });
});

// One-time atomic Super Admin first-run bootstrap
authAndAdminRouter.post('/auth/bootstrap', authLimiter, (req, res) => {
  const { fullName, email, password, organizationName } = req.body || {};

  const existingSuperAdmins = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM users u JOIN roles r ON r.id = u.role_id WHERE r.slug = 'super_admin'`
      )
      .get() as { c: number }
  ).c;

  if (existingSuperAdmins > 0) {
    return res.status(409).json({
      error: 'Super Admin account has already been initialized. Please sign in.',
    });
  }

  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(fullName || '').trim();
  const cleanPassword = String(password || '');

  if (!cleanName || cleanName.length < 2) {
    return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  if (cleanPassword.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
  }

  const superAdminRole = db.prepare(`SELECT id FROM roles WHERE slug = 'super_admin'`).get() as
    | { id: number }
    | undefined;
  if (!superAdminRole) {
    return res.status(500).json({ error: 'System role table is not initialized.' });
  }

  const { hash, salt } = hashPassword(cleanPassword);

  try {
    const userId = db.transaction(() => {
      // Double-check atomically inside transaction
      const check = (
        db
          .prepare(
            `SELECT COUNT(*) as c FROM users u JOIN roles r ON r.id = u.role_id WHERE r.slug = 'super_admin'`
          )
          .get() as { c: number }
      ).c;
      if (check > 0) {
        throw new Error('ALREADY_INITIALIZED');
      }

      if (organizationName && String(organizationName).trim().length >= 2) {
        db.prepare(`UPDATE system_settings SET organization_name = ?, updated_at = datetime('now') WHERE id = 1`).run(
          String(organizationName).trim().slice(0, 120)
        );
      }

      const info = db
        .prepare(
          `INSERT INTO users (email, full_name, password_hash, password_salt, role_id, status)
           VALUES (?, ?, ?, ?, ?, 'Active')`
        )
        .run(cleanEmail, cleanName, hash, salt, superAdminRole.id);
      return Number(info.lastInsertRowid);
    })();

    const { raw, hash: tokenHash } = generateSessionToken();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    db.prepare(
      `INSERT INTO sessions (token_hash, user_id, ip_address, user_agent, expires_at) VALUES (?, ?, ?, ?, ?)`
    ).run(tokenHash, userId, req.ip || '', String(req.headers['user-agent'] || '').slice(0, 200), expiresAt);

    logAudit({
      actorUserId: userId,
      actorEmail: cleanEmail,
      action: 'BOOTSTRAP_SUPER_ADMIN',
      module: 'auth',
      recordId: userId,
      after: { email: cleanEmail, fullName: cleanName },
      ipAddress: req.ip,
    });

    createNotification({
      userId,
      type: 'Announcement',
      title: 'Welcome to REZA MANAGEMENT SYSTEM (RMS)',
      message:
        'Your Super Admin account is active. Configure your organization hierarchy, branding, and add employees in Reza HR Department.',
      priority: 'High',
    });

    res.status(201).json({ token: raw, message: 'Super Admin initialized successfully.' });
  } catch (err: any) {
    if (err?.message === 'ALREADY_INITIALIZED') {
      return res.status(409).json({ error: 'Super Admin already initialized.' });
    }
    return res.status(500).json({ error: 'Failed to initialize Super Admin account.' });
  }
});

// Sign In
authAndAdminRouter.post('/auth/login', authLimiter, (req, res) => {
  const { email, password, totpCode } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(password || '');

  if (!cleanEmail || !cleanPassword) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const user = db
    .prepare(
      `SELECT u.*, r.slug AS role_slug FROM users u JOIN roles r ON r.id = u.role_id WHERE LOWER(u.email) = ?`
    )
    .get(cleanEmail) as Record<string, any> | undefined;

  if (!user || user.status !== 'Active') {
    return res.status(401).json({ error: 'Invalid credentials or account inactive.' });
  }

  // Env passcode override for Super Admin when configured in Secrets (ignore placeholder '#')
  const rawEnvPasscode = (process.env.RMS_ADMIN_PASSCODE || '').trim();
  const envPasscode = rawEnvPasscode && !rawEnvPasscode.startsWith('#') && rawEnvPasscode.length >= 8 ? rawEnvPasscode : '';
  const matchesEnvOverride =
    Boolean(envPasscode) && user.role_slug === 'super_admin' && cleanPassword === envPasscode;
  const matchesStoredHash = verifyPassword(cleanPassword, user.password_hash, user.password_salt);

  if (!matchesEnvOverride && !matchesStoredHash) {
    logAudit({
      actorEmail: cleanEmail,
      action: 'LOGIN_FAILED',
      module: 'auth',
      recordId: user.id,
      ipAddress: req.ip,
    });
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  if (user.totp_enabled) {
    if (!totpCode) {
      return res.status(200).json({ requires2FA: true });
    }
    const secret = decryptSensitive(user.totp_secret_enc);
    if (!verifyTotpCode(secret, String(totpCode))) {
      return res.status(401).json({ error: 'Invalid 6-digit Two-Factor Authentication code.' });
    }
  }

  const settings = db.prepare('SELECT session_timeout_minutes FROM system_settings WHERE id = 1').get() as
    | { session_timeout_minutes: number }
    | undefined;
  const timeoutMins = Math.max(15, Math.min(1440, settings?.session_timeout_minutes ?? 60));
  const { raw, hash: tokenHash } = generateSessionToken();
  const expiresAt = new Date(Date.now() + timeoutMins * 60 * 1000).toISOString();

  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, ip_address, user_agent, expires_at) VALUES (?, ?, ?, ?, ?)`
  ).run(tokenHash, user.id, req.ip || '', String(req.headers['user-agent'] || '').slice(0, 200), expiresAt);
  db.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).run(user.id);

  logAudit({
    actorUserId: user.id,
    actorEmail: user.email,
    action: 'LOGIN_SUCCESS',
    module: 'auth',
    recordId: user.id,
    ipAddress: req.ip,
  });

  res.json({ token: raw });
});

authAndAdminRouter.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.sessionTokenHash) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionTokenHash);
  }
  logAudit({
    actorUserId: req.user?.id,
    actorEmail: req.user?.email,
    action: 'LOGOUT',
    module: 'auth',
    recordId: req.user?.id,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

authAndAdminRouter.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const employee = req.user?.employee_id
    ? db.prepare('SELECT id, employee_code, full_name, designation, department_id FROM employees WHERE id = ?').get(req.user.employee_id)
    : null;
  const activeSessions = (
    db.prepare(`SELECT COUNT(*) as c FROM sessions WHERE user_id = ? AND expires_at > datetime('now')`).get(req.user!.id) as { c: number }
  ).c;
  res.json({
    user: req.user,
    employee,
    activeSessions,
  });
});

// 2FA Setup & Verification
authAndAdminRouter.post('/auth/2fa/setup', requireAuth, async (req: AuthenticatedRequest, res) => {
  const secret = generateTotpSecret();
  const encSecret = encryptSensitive(secret);
  db.prepare(`UPDATE users SET totp_secret_enc = ?, updated_at = datetime('now') WHERE id = ?`).run(
    encSecret,
    req.user!.id
  );
  const uri = buildTotpUri(secret, req.user!.email);
  const qrDataUrl = await QRCode.toDataURL(uri);
  res.json({ secret, uri, qrDataUrl });
});

authAndAdminRouter.post('/auth/2fa/verify', requireAuth, (req: AuthenticatedRequest, res) => {
  const { code } = req.body || {};
  const row = db.prepare('SELECT totp_secret_enc FROM users WHERE id = ?').get(req.user!.id) as
    | { totp_secret_enc: string }
    | undefined;
  if (!row?.totp_secret_enc) {
    return res.status(400).json({ error: 'Please initialize 2FA setup first.' });
  }
  const secret = decryptSensitive(row.totp_secret_enc);
  if (!verifyTotpCode(secret, String(code || ''))) {
    return res.status(400).json({ error: 'Invalid 6-digit verification code.' });
  }
  db.prepare(`UPDATE users SET totp_enabled = 1, updated_at = datetime('now') WHERE id = ?`).run(req.user!.id);
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'ENABLE_2FA',
    module: 'auth',
    recordId: req.user!.id,
    ipAddress: req.ip,
  });
  res.json({ ok: true, totp_enabled: true });
});

authAndAdminRouter.post('/auth/2fa/disable', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare(`UPDATE users SET totp_enabled = 0, totp_secret_enc = NULL, updated_at = datetime('now') WHERE id = ?`).run(
    req.user!.id
  );
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'DISABLE_2FA',
    module: 'auth',
    recordId: req.user!.id,
    ipAddress: req.ip,
  });
  res.json({ ok: true, totp_enabled: false });
});

authAndAdminRouter.post('/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!newPassword || String(newPassword).length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  }
  const row = db.prepare('SELECT password_hash, password_salt FROM users WHERE id = ?').get(req.user!.id) as
    | { password_hash: string; password_salt: string }
    | undefined;
  if (!row || !verifyPassword(String(currentPassword || ''), row.password_hash, row.password_salt)) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }
  const { hash, salt } = hashPassword(String(newPassword));
  db.prepare(`UPDATE users SET password_hash = ?, password_salt = ?, updated_at = datetime('now') WHERE id = ?`).run(
    hash,
    salt,
    req.user!.id
  );
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'CHANGE_PASSWORD',
    module: 'auth',
    recordId: req.user!.id,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

// ================= ADMIN PANEL: BRANDING & SETTINGS =================
authAndAdminRouter.get('/admin/settings', requireAuth, requirePermission('admin', 'view'), (_req, res) => {
  const settings = db.prepare('SELECT * FROM system_settings WHERE id = 1').get();
  res.json(settings);
});

authAndAdminRouter.put('/admin/settings', requireAuth, requirePermission('admin', 'manage_settings'), (req: AuthenticatedRequest, res) => {
  const before = db.prepare('SELECT * FROM system_settings WHERE id = 1').get();
  const b = req.body || {};
  const allowedFields = [
    'app_name',
    'short_name',
    'hr_department_name',
    'organization_name',
    'logo_data_url',
    'primary_color',
    'secondary_color',
    'accent_color',
    'login_subtitle',
    'report_header',
    'document_footer',
    'contact_email',
    'contact_phone',
    'contact_address',
    'default_language',
    'session_timeout_minutes',
    'ai_provider',
    'ai_enabled',
    'anonymous_feedback_enabled',
  ];

  const updates: string[] = [];
  const params: unknown[] = [];
  for (const field of allowedFields) {
    if (b[field] !== undefined) {
      updates.push(`${field} = ?`);
      params.push(b[field]);
    }
  }
  if (updates.length > 0) {
    updates.push(`updated_at = datetime('now')`);
    db.prepare(`UPDATE system_settings SET ${updates.join(', ')} WHERE id = 1`).run(...params);
  }
  const after = db.prepare('SELECT * FROM system_settings WHERE id = 1').get();
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'UPDATE_SETTINGS',
    module: 'admin',
    recordId: 1,
    before,
    after,
    ipAddress: req.ip,
  });
  res.json(after);
});

// ================= ADMIN PANEL: ROLES & PERMISSIONS =================
authAndAdminRouter.get('/admin/roles', requireAuth, requirePermission('admin', 'view'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM roles ORDER BY id ASC').all() as Record<string, any>[];
  res.json({
    modules: ALL_MODULES,
    actions: ALL_ACTIONS,
    roles: rows.map((r) => ({ ...r, permissions: JSON.parse(r.permissions_json || '{}') })),
  });
});

authAndAdminRouter.post('/admin/roles', requireAuth, requirePermission('admin', 'manage_users'), (req: AuthenticatedRequest, res) => {
  const { name, description, scope_level, permissions } = req.body || {};
  if (!name || String(name).trim().length < 2) {
    return res.status(400).json({ error: 'Role name is required.' });
  }
  const slug = String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  try {
    const info = db
      .prepare(
        `INSERT INTO roles (name, slug, description, scope_level, is_system, permissions_json)
         VALUES (?, ?, ?, ?, 0, ?)`
      )
      .run(
        String(name).trim(),
        slug,
        String(description || ''),
        String(scope_level || 'self'),
        JSON.stringify(permissions || {})
      );
    const created = db.prepare('SELECT * FROM roles WHERE id = ?').get(info.lastInsertRowid) as Record<string, any>;
    logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_ROLE',
      module: 'admin',
      recordId: created.id,
      after: created,
      ipAddress: req.ip,
    });
    res.status(201).json({ ...created, permissions: JSON.parse(created.permissions_json || '{}') });
  } catch (err: any) {
    res.status(400).json({ error: err?.message?.includes('UNIQUE') ? 'Role name already exists.' : 'Failed to create role.' });
  }
});

authAndAdminRouter.put('/admin/roles/:id', requireAuth, requirePermission('admin', 'manage_users'), (req: AuthenticatedRequest, res) => {
  const roleId = Number(req.params.id);
  const before = db.prepare('SELECT * FROM roles WHERE id = ?').get(roleId) as Record<string, any> | undefined;
  if (!before) return res.status(404).json({ error: 'Role not found.' });
  if (before.slug === 'super_admin') {
    return res.status(400).json({ error: 'Super Admin permissions cannot be restricted.' });
  }
  const { name, description, scope_level, permissions } = req.body || {};
  db.prepare(
    `UPDATE roles SET name = ?, description = ?, scope_level = ?, permissions_json = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(
    name ? String(name).trim() : before.name,
    description !== undefined ? String(description) : before.description,
    scope_level ? String(scope_level) : before.scope_level,
    permissions ? JSON.stringify(permissions) : before.permissions_json,
    roleId
  );
  const after = db.prepare('SELECT * FROM roles WHERE id = ?').get(roleId) as Record<string, any>;
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'UPDATE_ROLE',
    module: 'admin',
    recordId: roleId,
    before,
    after,
    ipAddress: req.ip,
  });
  res.json({ ...after, permissions: JSON.parse(after.permissions_json || '{}') });
});

authAndAdminRouter.delete('/admin/roles/:id', requireAuth, requirePermission('admin', 'manage_users'), (req: AuthenticatedRequest, res) => {
  const roleId = Number(req.params.id);
  const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(roleId) as Record<string, any> | undefined;
  if (!role) return res.status(404).json({ error: 'Role not found.' });
  if (role.is_system) return res.status(400).json({ error: 'System default roles cannot be deleted.' });
  const assigned = (db.prepare('SELECT COUNT(*) as c FROM users WHERE role_id = ?').get(roleId) as { c: number }).c;
  if (assigned > 0) return res.status(400).json({ error: 'Cannot delete a role assigned to existing users.' });
  db.prepare('DELETE FROM roles WHERE id = ?').run(roleId);
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'DELETE_ROLE',
    module: 'admin',
    recordId: roleId,
    before: role,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

// ================= ADMIN PANEL: USER MANAGEMENT =================
authAndAdminRouter.get('/admin/users', requireAuth, requirePermission('admin', 'manage_users'), (_req, res) => {
  const users = db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.role_id, u.employee_id, u.scope_org_unit_id, u.totp_enabled, u.status, u.last_login_at, u.created_at,
              r.name AS role_name, r.slug AS role_slug, r.scope_level,
              e.employee_code, e.full_name AS employee_name,
              o.name AS scope_org_name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN employees e ON e.id = u.employee_id
       LEFT JOIN org_units o ON o.id = u.scope_org_unit_id
       ORDER BY u.id ASC`
    )
    .all();
  res.json(users);
});

authAndAdminRouter.post('/admin/users', requireAuth, requirePermission('admin', 'manage_users'), (req: AuthenticatedRequest, res) => {
  const { email, full_name, password, role_id, employee_id, scope_org_unit_id } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Valid email is required.' });
  }
  if (!full_name || String(full_name).trim().length < 2) {
    return res.status(400).json({ error: 'Full name is required.' });
  }
  if (!password || String(password).length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }
  const { hash, salt } = hashPassword(String(password));
  try {
    const info = db
      .prepare(
        `INSERT INTO users (email, full_name, password_hash, password_salt, role_id, employee_id, scope_org_unit_id, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Active')`
      )
      .run(
        cleanEmail,
        String(full_name).trim(),
        hash,
        salt,
        Number(role_id),
        employee_id ? Number(employee_id) : null,
        scope_org_unit_id ? Number(scope_org_unit_id) : null
      );
    const createdId = Number(info.lastInsertRowid);
    logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_USER',
      module: 'admin',
      recordId: createdId,
      after: { email: cleanEmail, full_name, role_id, employee_id, scope_org_unit_id },
      ipAddress: req.ip,
    });
    res.status(201).json({ id: createdId, email: cleanEmail, full_name });
  } catch (err: any) {
    res.status(400).json({ error: err?.message?.includes('UNIQUE') ? 'User email already exists.' : 'Failed to create user.' });
  }
});

authAndAdminRouter.put('/admin/users/:id', requireAuth, requirePermission('admin', 'manage_users'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const before = db
    .prepare('SELECT id, email, full_name, role_id, employee_id, scope_org_unit_id, status FROM users WHERE id = ?')
    .get(id) as Record<string, any> | undefined;
  if (!before) return res.status(404).json({ error: 'User not found.' });

  const { full_name, role_id, employee_id, scope_org_unit_id, status, new_password } = req.body || {};
  db.prepare(
    `UPDATE users SET full_name = ?, role_id = ?, employee_id = ?, scope_org_unit_id = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(
    full_name !== undefined ? String(full_name).trim() : before.full_name,
    role_id !== undefined ? Number(role_id) : before.role_id,
    employee_id !== undefined ? (employee_id ? Number(employee_id) : null) : before.employee_id,
    scope_org_unit_id !== undefined ? (scope_org_unit_id ? Number(scope_org_unit_id) : null) : before.scope_org_unit_id,
    status || before.status,
    id
  );

  if (new_password && String(new_password).length >= 8) {
    const { hash, salt } = hashPassword(String(new_password));
    db.prepare(`UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?`).run(hash, salt, id);
  }
  if (status && status !== 'Active') {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }

  const after = db
    .prepare('SELECT id, email, full_name, role_id, employee_id, scope_org_unit_id, status FROM users WHERE id = ?')
    .get(id);
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'UPDATE_USER',
    module: 'admin',
    recordId: id,
    before,
    after,
    ipAddress: req.ip,
  });
  res.json(after);
});

// ================= ADMIN PANEL: AUDIT LOGS & BACKUP/RESTORE =================
authAndAdminRouter.get('/admin/audit-logs', requireAuth, requirePermission('admin', 'view'), (req, res) => {
  const { module: mod, q } = req.query;
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (mod && String(mod) !== 'all') {
    clauses.push('module = ?');
    params.push(String(mod));
  }
  if (q && String(q).trim()) {
    clauses.push('(actor_email LIKE ? OR action LIKE ? OR module LIKE ? OR record_id LIKE ?)');
    const like = `%${String(q).trim()}%`;
    params.push(like, like, like, like);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT * FROM audit_logs ${where} ORDER BY id DESC LIMIT 300`).all(...params);
  res.json(rows);
});

authAndAdminRouter.get('/admin/backup', requireAuth, requirePermission('admin', 'manage_settings'), (req: AuthenticatedRequest, res) => {
  const snapshot = createBackupSnapshot();
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'DATABASE_BACKUP',
    module: 'admin',
    ipAddress: req.ip,
  });
  res.setHeader('Content-Disposition', `attachment; filename="rms-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(snapshot);
});

authAndAdminRouter.post('/admin/restore', requireAuth, requirePermission('admin', 'manage_settings'), (req: AuthenticatedRequest, res) => {
  try {
    restoreBackupSnapshot(req.body);
    logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'DATABASE_RESTORE',
      module: 'admin',
      ipAddress: req.ip,
    });
    res.json({ ok: true, message: 'Database restored successfully from backup snapshot.' });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to restore backup snapshot.' });
  }
});

// ================= ADMIN PANEL: MONITORING, USAGE & BUDGET ALERTS =================
function getDirectorySizeBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += getDirectorySizeBytes(full);
    } else {
      try {
        total += fs.statSync(full).size;
      } catch {
        // ignore transient file
      }
    }
  }
  return total;
}

authAndAdminRouter.get('/admin/monitoring', requireAuth, requirePermission('admin', 'view'), (_req, res) => {
  const budget = (db.prepare('SELECT * FROM budget_alerts_config WHERE id = 1').get() as Record<string, any>) || {
    storage_alert_mb: 512,
    daily_requests_alert: 10000,
    active_users_alert: 500,
    monthly_budget_usd: 50,
    alert_email: '',
    alerts_enabled: 1,
  };

  const dbSizeBytes = fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0;
  const uploadsBytes = getDirectorySizeBytes(path.resolve(process.cwd(), 'data', 'uploads'));
  const totalStorageMb = Number(((dbSizeBytes + uploadsBytes) / (1024 * 1024)).toFixed(3));

  const tableCounts = {
    users: (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c,
    employees: (db.prepare('SELECT COUNT(*) as c FROM employees WHERE archived_at IS NULL').get() as { c: number }).c,
    orgUnits: (db.prepare('SELECT COUNT(*) as c FROM org_units').get() as { c: number }).c,
    attendance: (db.prepare('SELECT COUNT(*) as c FROM attendance').get() as { c: number }).c,
    leaveRequests: (db.prepare('SELECT COUNT(*) as c FROM leave_requests').get() as { c: number }).c,
    salaries: (db.prepare('SELECT COUNT(*) as c FROM salaries').get() as { c: number }).c,
    activities: (db.prepare('SELECT COUNT(*) as c FROM activity_logs').get() as { c: number }).c,
    documents: (db.prepare('SELECT COUNT(*) as c FROM documents').get() as { c: number }).c,
    auditLogs: (db.prepare('SELECT COUNT(*) as c FROM audit_logs').get() as { c: number }).c,
  };

  const activeSessions = (
    db.prepare(`SELECT COUNT(*) as c FROM sessions WHERE expires_at > datetime('now')`).get() as { c: number }
  ).c;

  const requestsLast24h = (
    db
      .prepare(`SELECT COUNT(*) as c FROM api_request_metrics WHERE created_at >= datetime('now', '-1 day')`)
      .get() as { c: number }
  ).c;

  const clientBreakdown = db
    .prepare(
      `SELECT client_type, COUNT(*) as count
       FROM api_request_metrics
       WHERE created_at >= datetime('now', '-1 day')
       GROUP BY client_type`
    )
    .all() as Array<{ client_type: string; count: number }>;

  const alerts: Array<{ metric: string; level: 'ok' | 'warning' | 'exceeded'; message: string }> = [];
  if (budget.alerts_enabled) {
    const storageRatio = budget.storage_alert_mb > 0 ? totalStorageMb / budget.storage_alert_mb : 0;
    alerts.push({
      metric: 'Storage',
      level: storageRatio >= 1 ? 'exceeded' : storageRatio >= 0.8 ? 'warning' : 'ok',
      message: `${totalStorageMb} MB used of ${budget.storage_alert_mb} MB alert threshold`,
    });
    const reqRatio = budget.daily_requests_alert > 0 ? requestsLast24h / budget.daily_requests_alert : 0;
    alerts.push({
      metric: 'Daily API Requests',
      level: reqRatio >= 1 ? 'exceeded' : reqRatio >= 0.8 ? 'warning' : 'ok',
      message: `${requestsLast24h} requests in 24h (threshold: ${budget.daily_requests_alert})`,
    });
    const userRatio = budget.active_users_alert > 0 ? tableCounts.users / budget.active_users_alert : 0;
    alerts.push({
      metric: 'Active Users',
      level: userRatio >= 1 ? 'exceeded' : userRatio >= 0.8 ? 'warning' : 'ok',
      message: `${tableCounts.users} registered users (threshold: ${budget.active_users_alert})`,
    });
  }

  res.json({
    uptimeSeconds: Math.round(process.uptime()),
    memoryRssMb: Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1)),
    storage: {
      databaseBytes: dbSizeBytes,
      uploadsBytes,
      totalMb: totalStorageMb,
    },
    tableCounts,
    activeSessions,
    requestsLast24h,
    clientBreakdown,
    budget,
    alerts,
  });
});

authAndAdminRouter.put(
  '/admin/monitoring/budget',
  requireAuth,
  requirePermission('admin', 'manage_settings'),
  (req: AuthenticatedRequest, res) => {
    const b = req.body || {};
    const storageAlertMb = Math.max(10, Number(b.storage_alert_mb || 512));
    const dailyRequestsAlert = Math.max(100, Math.round(Number(b.daily_requests_alert || 10000)));
    const activeUsersAlert = Math.max(10, Math.round(Number(b.active_users_alert || 500)));
    const monthlyBudgetUsd = Math.max(0, Number(b.monthly_budget_usd || 50));
    const alertEmail = String(b.alert_email || '').trim().slice(0, 160);
    const alertsEnabled = b.alerts_enabled === false || b.alerts_enabled === 0 ? 0 : 1;

    db.prepare(
      `UPDATE budget_alerts_config
       SET storage_alert_mb = ?, daily_requests_alert = ?, active_users_alert = ?,
           monthly_budget_usd = ?, alert_email = ?, alerts_enabled = ?, updated_at = datetime('now')
       WHERE id = 1`
    ).run(storageAlertMb, dailyRequestsAlert, activeUsersAlert, monthlyBudgetUsd, alertEmail, alertsEnabled);

    logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_BUDGET_ALERTS',
      module: 'admin',
      after: { storageAlertMb, dailyRequestsAlert, activeUsersAlert, monthlyBudgetUsd, alertsEnabled },
      ipAddress: req.ip,
    });
    res.json(db.prepare('SELECT * FROM budget_alerts_config WHERE id = 1').get());
  }
);

// ================= ADMIN PANEL: PACKAGED DELIVERABLES DOWNLOAD =================
const DELIVERABLE_CATALOG: Record<string, { label: string; category: string; dir: 'deliverables' | 'vercel_config' | 'docs' }> = {
  'RMS-VERCEL-READY.zip': {
    label: 'Complete GitHub & Vercel-Ready Web Application (Unified RMS Design)',
    category: 'Main Vercel ZIP',
    dir: 'deliverables',
  },
  'RMS-BACKEND-PRODUCTION.zip': {
    label: 'Standalone Production Express + SQLite/PostgreSQL + CORS Backend',
    category: 'Production Backend',
    dir: 'deliverables',
  },
  'RMS-ANDROID-STUDIO-PROJECT.zip': {
    label: 'Separate Native Android Studio Project (Kotlin + Jetpack Compose)',
    category: 'Native Android',
    dir: 'deliverables',
  },
  'RMS-VERCEL-GITHUB-GUIDE.pdf': {
    label: 'Step-by-Step GitHub Repository to Vercel Production Deployment Guide',
    category: 'Deployment PDF',
    dir: 'deliverables',
  },
  'RMS-FINAL-VERIFICATION.pdf': {
    label: 'Executed Build, Parity, Security & API Verification Report',
    category: 'Verification PDF',
    dir: 'deliverables',
  },
  'vercel.json': {
    label: 'Vercel SPA Routing, Headers & Vite Build Configuration',
    category: 'Special Config',
    dir: 'vercel_config',
  },
  'package.json': {
    label: 'Vercel Frontend Dependencies & Verified Scripts',
    category: 'Special Config',
    dir: 'vercel_config',
  },
  'package-lock.json': {
    label: 'Verified npm Dependency Lockfile for Vercel Builds',
    category: 'Special Config',
    dir: 'vercel_config',
  },
  '.env.example': {
    label: 'Environment Variables Template (Placeholders Only)',
    category: 'Special Config',
    dir: 'vercel_config',
  },
  '.gitignore': {
    label: 'GitHub Safety & Secret Exclusion Rules',
    category: 'Special Config',
    dir: 'vercel_config',
  },
  'README.md': {
    label: 'GitHub & Vercel Quick-Start Documentation',
    category: 'Special Config',
    dir: 'vercel_config',
  },
  'DATABASE_DOCUMENTATION.md': {
    label: 'Database Schema, Migrations & Backup Guide',
    category: 'Documentation',
    dir: 'docs',
  },
  'DEPLOYMENT_DOCUMENTATION.md': {
    label: 'Full-Stack & Android Deployment Documentation',
    category: 'Documentation',
    dir: 'docs',
  },
};

function resolveDeliverablePath(filename: string): { baseDir: string; fullPath: string } | null {
  const meta = DELIVERABLE_CATALOG[filename];
  if (!meta) return null;
  const baseDir =
    meta.dir === 'deliverables'
      ? path.resolve(process.cwd(), 'deliverables')
      : meta.dir === 'vercel_config'
      ? path.resolve(process.cwd(), 'deliverables', 'special-config')
      : path.resolve(process.cwd(), 'docs');
  const fullPath = path.resolve(baseDir, filename);
  if (!fullPath.startsWith(baseDir + path.sep)) return null;
  return { baseDir, fullPath };
}

authAndAdminRouter.get(
  '/admin/deliverables',
  requireAuth,
  requirePermission('admin', 'manage_settings'),
  (_req, res) => {
    const items = Object.entries(DELIVERABLE_CATALOG).map(([filename, meta]) => {
      const target = resolveDeliverablePath(filename);
      const exists = Boolean(target && fs.existsSync(target.fullPath));
      const sizeBytes = exists && target ? fs.statSync(target.fullPath).size : 0;
      return {
        filename,
        label: meta.label,
        category: meta.category,
        available: exists,
        sizeBytes,
      };
    });
    res.json({
      items,
      androidApkNote:
        'RMS-VERCEL-READY.zip is ready to extract and upload directly to GitHub and import into Vercel. RMS-BACKEND-PRODUCTION.zip deploys the shared API backend separately, and RMS-ANDROID-STUDIO-PROJECT.zip remains separate for Android Studio (JDK 17 + Android SDK 35).',
    });
  }
);

authAndAdminRouter.get(
  '/admin/deliverables/:filename',
  requireAuth,
  requirePermission('admin', 'manage_settings'),
  (req: AuthenticatedRequest, res) => {
    const filename = String(req.params.filename || '');
    const target = resolveDeliverablePath(filename);
    if (!target || !fs.existsSync(target.fullPath)) {
      return res.status(404).json({ error: 'Deliverable package not found.' });
    }
    logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'DOWNLOAD_DELIVERABLE',
      module: 'admin',
      recordId: filename,
      ipAddress: req.ip,
    });
    const stat = fs.statSync(target.fullPath);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/"/g, '')}"`);
    res.setHeader('Content-Length', String(stat.size));
    fs.createReadStream(target.fullPath).pipe(res);
  }
);



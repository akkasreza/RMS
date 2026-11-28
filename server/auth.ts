import type { NextFunction, Request, Response } from 'express';
import { db, getOrgSubtreeIds, type PermissionMatrix } from './db.ts';
import { hashToken } from './security.ts';

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role_id: number;
  role_name: string;
  role_slug: string;
  scope_level: string;
  permissions: PermissionMatrix;
  employee_id: number | null;
  scope_org_unit_id: number | null;
  allowed_org_ids: number[] | null; // null = global unrestricted
  totp_enabled: boolean;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
}

export function loadUserFromToken(rawToken: string): { user: AuthUser; tokenHash: string } | null {
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `
      SELECT
        s.token_hash, s.expires_at,
        u.id, u.email, u.full_name, u.role_id, u.employee_id, u.scope_org_unit_id, u.totp_enabled, u.status,
        r.name AS role_name, r.slug AS role_slug, r.scope_level, r.permissions_json
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      JOIN roles r ON r.id = u.role_id
      WHERE s.token_hash = ?
    `
    )
    .get(tokenHash) as Record<string, unknown> | undefined;

  if (!row) return null;
  if (row.status !== 'Active') return null;

  const expiresAt = new Date(String(row.expires_at)).getTime();
  if (Number.isNaN(expiresAt) || expiresAt < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  let permissions: PermissionMatrix = {};
  try {
    permissions = JSON.parse(String(row.permissions_json || '{}'));
  } catch {
    permissions = {};
  }

  const scopeLevel = String(row.scope_level || 'self');
  const scopeOrgId = row.scope_org_unit_id ? Number(row.scope_org_unit_id) : null;
  let allowedOrgIds: number[] | null = null;

  if (scopeLevel !== 'global' && scopeLevel !== 'self') {
    allowedOrgIds = scopeOrgId ? getOrgSubtreeIds(scopeOrgId) : [];
  }

  return {
    tokenHash,
    user: {
      id: Number(row.id),
      email: String(row.email),
      full_name: String(row.full_name),
      role_id: Number(row.role_id),
      role_name: String(row.role_name),
      role_slug: String(row.role_slug),
      scope_level: scopeLevel,
      permissions,
      employee_id: row.employee_id ? Number(row.employee_id) : null,
      scope_org_unit_id: scopeOrgId,
      allowed_org_ids: allowedOrgIds,
      totp_enabled: Boolean(row.totp_enabled),
    },
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  const rawToken = header.slice(7).trim();
  if (!rawToken) {
    return res.status(401).json({ error: 'Invalid session token.' });
  }

  const loaded = loadUserFromToken(rawToken);
  if (!loaded) {
    return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }

  // Sliding session refresh based on system_settings.session_timeout_minutes
  const settings = db.prepare('SELECT session_timeout_minutes FROM system_settings WHERE id = 1').get() as
    | { session_timeout_minutes: number }
    | undefined;
  const timeoutMins = Math.max(15, Math.min(1440, settings?.session_timeout_minutes ?? 60));
  const newExpiry = new Date(Date.now() + timeoutMins * 60 * 1000).toISOString();
  db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(newExpiry, loaded.tokenHash);

  req.user = loaded.user;
  req.sessionTokenHash = loaded.tokenHash;
  next();
}

export function hasPermission(user: AuthUser, moduleName: string, action: string): boolean {
  if (user.role_slug === 'super_admin') return true;
  return Boolean(user.permissions?.[moduleName]?.[action]);
}

export function requirePermission(moduleName: string, action: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!hasPermission(req.user, moduleName, action)) {
      return res.status(403).json({
        error: `Access denied: missing '${action}' permission for '${moduleName}'.`,
      });
    }
    next();
  };
}

/**
 * Checks whether the current user is authorized to view/access a given employee record.
 * Enforces organizational isolation (Global -> Org Subtree -> Self).
 */
export function canAccessEmployee(user: AuthUser, emp: Record<string, unknown>): boolean {
  if (user.role_slug === 'super_admin' || user.scope_level === 'global') return true;
  if (user.employee_id && Number(emp.id) === user.employee_id) return true;
  if (user.scope_level === 'self') return false;
  if (!user.allowed_org_ids || user.allowed_org_ids.length === 0) return false;

  const empOrgIds = [
    emp.department_id,
    emp.division_id,
    emp.zone_id,
    emp.district_id,
    emp.upazila_id,
    emp.union_id,
    emp.unit_id,
  ]
    .filter((v) => v !== null && v !== undefined)
    .map((v) => Number(v));

  return empOrgIds.some((id) => user.allowed_org_ids!.includes(id));
}

export function getAuthorizedEmployeeIds(user: AuthUser): number[] | null {
  if (user.role_slug === 'super_admin' || user.scope_level === 'global') return null; // unrestricted
  if (user.scope_level === 'self') {
    return user.employee_id ? [user.employee_id] : [-1];
  }
  const allEmps = db
    .prepare(
      'SELECT id, department_id, division_id, zone_id, district_id, upazila_id, union_id, unit_id FROM employees'
    )
    .all() as Record<string, unknown>[];
  const ids = allEmps.filter((e) => canAccessEmployee(user, e)).map((e) => Number(e.id));
  return ids.length > 0 ? ids : [-1];
}

import { Router } from 'express';
import { createNotification, db, logAudit } from '../db.ts';
import {
  type AuthenticatedRequest,
  canAccessEmployee,
  getAuthorizedEmployeeIds,
  hasPermission,
  requireAuth,
  requirePermission,
} from '../auth.ts';
import { decryptSensitive, encryptSensitive, generateTrackingId } from '../security.ts';

export const hrAndOpsRouter = Router();

function generateEmployeeCode(): string {
  const year = new Date().getFullYear();
  const row = db.prepare('SELECT MAX(id) as maxId FROM employees').get() as { maxId: number | null };
  const nextSeq = (row?.maxId || 0) + 1;
  return `RMS-${year}-${String(nextSeq).padStart(4, '0')}`;
}

function hydrateEmployee(emp: Record<string, any>, includeFinancials: boolean) {
  const {
    basic_salary_enc,
    allowances_enc,
    bank_account_enc,
    tax_id_enc,
    ...rest
  } = emp;
  return {
    ...rest,
    basic_salary: includeFinancials ? Number(decryptSensitive(basic_salary_enc) || 0) : undefined,
    allowances: includeFinancials ? Number(decryptSensitive(allowances_enc) || 0) : undefined,
    bank_account: includeFinancials ? decryptSensitive(bank_account_enc) : undefined,
    tax_id: includeFinancials ? decryptSensitive(tax_id_enc) : undefined,
  };
}

// ================= ORGANIZATIONAL STRUCTURE =================
hrAndOpsRouter.get('/org-units', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT o.*, p.name AS parent_name, e.full_name AS nigran_name, e.employee_code AS nigran_code
       FROM org_units o
       LEFT JOIN org_units p ON p.id = o.parent_id
       LEFT JOIN employees e ON e.id = o.nigran_employee_id
       ORDER BY o.id ASC`
    )
    .all() as Record<string, any>[];

  if (req.user!.allowed_org_ids !== null) {
    const allowed = new Set(req.user!.allowed_org_ids);
    return res.json(rows.filter((r) => allowed.has(Number(r.id))));
  }
  res.json(rows);
});

hrAndOpsRouter.post('/org-units', requireAuth, requirePermission('organization', 'create'), (req: AuthenticatedRequest, res) => {
  const { name, code, level_type, parent_id, nigran_employee_id, description } = req.body || {};
  if (!name || !level_type) {
    return res.status(400).json({ error: 'Unit name and organizational level are required.' });
  }
  const cleanCode =
    String(code || '')
      .trim()
      .toUpperCase() ||
    `${String(level_type).slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-5)}`;
  try {
    const info = db
      .prepare(
        `INSERT INTO org_units (name, code, level_type, parent_id, nigran_employee_id, description)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        String(name).trim(),
        cleanCode,
        String(level_type).trim(),
        parent_id ? Number(parent_id) : null,
        nigran_employee_id ? Number(nigran_employee_id) : null,
        String(description || '')
      );
    const created = db.prepare('SELECT * FROM org_units WHERE id = ?').get(info.lastInsertRowid);
    logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_ORG_UNIT',
      module: 'organization',
      recordId: info.lastInsertRowid as number,
      after: created,
      ipAddress: req.ip,
    });
    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ error: err?.message?.includes('UNIQUE') ? 'Unit code already exists.' : 'Failed to create unit.' });
  }
});

hrAndOpsRouter.put('/org-units/:id', requireAuth, requirePermission('organization', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const before = db.prepare('SELECT * FROM org_units WHERE id = ?').get(id) as Record<string, any> | undefined;
  if (!before) return res.status(404).json({ error: 'Organizational unit not found.' });
  const { name, level_type, parent_id, nigran_employee_id, description, status } = req.body || {};
  db.prepare(
    `UPDATE org_units SET name = ?, level_type = ?, parent_id = ?, nigran_employee_id = ?, description = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(
    name !== undefined ? String(name).trim() : before.name,
    level_type !== undefined ? String(level_type).trim() : before.level_type,
    parent_id !== undefined ? (parent_id ? Number(parent_id) : null) : before.parent_id,
    nigran_employee_id !== undefined ? (nigran_employee_id ? Number(nigran_employee_id) : null) : before.nigran_employee_id,
    description !== undefined ? String(description) : before.description,
    status || before.status,
    id
  );
  const after = db.prepare('SELECT * FROM org_units WHERE id = ?').get(id);
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'UPDATE_ORG_UNIT',
    module: 'organization',
    recordId: id,
    before,
    after,
    ipAddress: req.ip,
  });
  res.json(after);
});

hrAndOpsRouter.delete('/org-units/:id', requireAuth, requirePermission('organization', 'delete'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const before = db.prepare('SELECT * FROM org_units WHERE id = ?').get(id);
  if (!before) return res.status(404).json({ error: 'Unit not found.' });
  db.prepare('DELETE FROM org_units WHERE id = ?').run(id);
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'DELETE_ORG_UNIT',
    module: 'organization',
    recordId: id,
    before,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

// ================= REZA EMPLOYEE MANAGEMENT =================
hrAndOpsRouter.get('/employees', requireAuth, (req: AuthenticatedRequest, res) => {
  const canViewDirectory = hasPermission(req.user!, 'employees', 'view');
  const canViewSalary = hasPermission(req.user!, 'salary', 'view');
  const { q, status, department_id, district_id, zone_id, include_archived } = req.query;

  const rows = db
    .prepare(
      `SELECT e.*,
              d.name AS department_name,
              dv.name AS division_name,
              z.name AS zone_name,
              ds.name AS district_name,
              up.name AS upazila_name,
              un.name AS union_name,
              lu.name AS unit_name,
              sh.name AS shift_name
       FROM employees e
       LEFT JOIN org_units d ON d.id = e.department_id
       LEFT JOIN org_units dv ON dv.id = e.division_id
       LEFT JOIN org_units z ON z.id = e.zone_id
       LEFT JOIN org_units ds ON ds.id = e.district_id
       LEFT JOIN org_units up ON up.id = e.upazila_id
       LEFT JOIN org_units un ON un.id = e.union_id
       LEFT JOIN org_units lu ON lu.id = e.unit_id
       LEFT JOIN shifts sh ON sh.id = e.shift_id
       ORDER BY e.id DESC`
    )
    .all() as Record<string, any>[];

  const filtered = rows.filter((emp) => {
    if (!canViewDirectory && req.user!.employee_id !== emp.id) return false;
    if (!canAccessEmployee(req.user!, emp)) return false;
    if (include_archived !== 'true' && emp.employment_status === 'Archived') return false;
    if (status && String(status) !== 'all' && emp.employment_status !== String(status)) return false;
    if (department_id && String(department_id) !== 'all' && String(emp.department_id) !== String(department_id))
      return false;
    if (zone_id && String(zone_id) !== 'all' && String(emp.zone_id) !== String(zone_id)) return false;
    if (district_id && String(district_id) !== 'all' && String(emp.district_id) !== String(district_id)) return false;
    if (q && String(q).trim()) {
      const term = String(q).trim().toLowerCase();
      const hay = `${emp.employee_code} ${emp.full_name} ${emp.email} ${emp.mobile} ${emp.designation} ${emp.department_name || ''} ${emp.district_name || ''}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });

  res.json(
    filtered.map((emp) =>
      hydrateEmployee(emp, canViewSalary || req.user!.employee_id === emp.id)
    )
  );
});

hrAndOpsRouter.post('/employees', requireAuth, requirePermission('employees', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  if (!b.full_name || String(b.full_name).trim().length < 2) {
    return res.status(400).json({ error: 'Employee full name is required.' });
  }
  const code = String(b.employee_code || '').trim() || generateEmployeeCode();
  const defaultShift = db.prepare('SELECT id FROM shifts WHERE is_default = 1 LIMIT 1').get() as { id: number } | undefined;

  try {
    const info = db
      .prepare(
        `INSERT INTO employees (
          employee_code, full_name, profile_picture, father_name, mother_name, dob,
          mobile, email, present_address, permanent_address, emergency_contact,
          joining_date, designation, department_id, division_id, zone_id, district_id,
          upazila_id, union_id, unit_id, assigned_responsibility, employment_status,
          basic_salary_enc, allowances_enc, bank_account_enc, tax_id_enc, shift_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        code,
        String(b.full_name).trim(),
        String(b.profile_picture || ''),
        String(b.father_name || ''),
        String(b.mother_name || ''),
        String(b.dob || ''),
        String(b.mobile || ''),
        String(b.email || '').trim().toLowerCase(),
        String(b.present_address || ''),
        String(b.permanent_address || ''),
        String(b.emergency_contact || ''),
        String(b.joining_date || new Date().toISOString().slice(0, 10)),
        String(b.designation || ''),
        b.department_id ? Number(b.department_id) : null,
        b.division_id ? Number(b.division_id) : null,
        b.zone_id ? Number(b.zone_id) : null,
        b.district_id ? Number(b.district_id) : null,
        b.upazila_id ? Number(b.upazila_id) : null,
        b.union_id ? Number(b.union_id) : null,
        b.unit_id ? Number(b.unit_id) : null,
        String(b.assigned_responsibility || ''),
        String(b.employment_status || 'Active'),
        encryptSensitive(b.basic_salary !== undefined ? String(b.basic_salary) : '0'),
        encryptSensitive(b.allowances !== undefined ? String(b.allowances) : '0'),
        encryptSensitive(b.bank_account ? String(b.bank_account) : ''),
        encryptSensitive(b.tax_id ? String(b.tax_id) : ''),
        b.shift_id ? Number(b.shift_id) : defaultShift?.id ?? null
      );

    const empId = Number(info.lastInsertRowid);
    db.prepare(
      `INSERT INTO employee_history (employee_id, event_type, to_value, effective_date, notes, recorded_by)
       VALUES (?, 'Joined', ?, ?, 'Initial employee registration', ?)`
    ).run(empId, String(b.designation || 'Employee'), String(b.joining_date || new Date().toISOString().slice(0, 10)), req.user!.id);

    const created = db.prepare('SELECT * FROM employees WHERE id = ?').get(empId) as Record<string, any>;
    logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_EMPLOYEE',
      module: 'employees',
      recordId: empId,
      after: { id: empId, employee_code: code, full_name: b.full_name },
      ipAddress: req.ip,
    });
    res.status(201).json(hydrateEmployee(created, true));
  } catch (err: any) {
    res.status(400).json({ error: err?.message?.includes('UNIQUE') ? 'Employee ID already exists.' : 'Failed to register employee.' });
  }
});

hrAndOpsRouter.put('/employees/:id', requireAuth, requirePermission('employees', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const before = db.prepare('SELECT * FROM employees WHERE id = ?').get(id) as Record<string, any> | undefined;
  if (!before) return res.status(404).json({ error: 'Employee not found.' });
  if (!canAccessEmployee(req.user!, before)) return res.status(403).json({ error: 'Outside your organizational scope.' });

  const b = req.body || {};
  const canEditSalary = hasPermission(req.user!, 'salary', 'edit') || req.user!.role_slug === 'super_admin' || req.user!.role_slug === 'reza_hr_admin';

  db.prepare(
    `UPDATE employees SET
      full_name = ?, profile_picture = ?, father_name = ?, mother_name = ?, dob = ?,
      mobile = ?, email = ?, present_address = ?, permanent_address = ?, emergency_contact = ?,
      joining_date = ?, designation = ?, department_id = ?, division_id = ?, zone_id = ?,
      district_id = ?, upazila_id = ?, union_id = ?, unit_id = ?, assigned_responsibility = ?,
      employment_status = ?, shift_id = ?,
      basic_salary_enc = ?, allowances_enc = ?, bank_account_enc = ?, tax_id_enc = ?,
      updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    b.full_name !== undefined ? String(b.full_name).trim() : before.full_name,
    b.profile_picture !== undefined ? String(b.profile_picture) : before.profile_picture,
    b.father_name !== undefined ? String(b.father_name) : before.father_name,
    b.mother_name !== undefined ? String(b.mother_name) : before.mother_name,
    b.dob !== undefined ? String(b.dob) : before.dob,
    b.mobile !== undefined ? String(b.mobile) : before.mobile,
    b.email !== undefined ? String(b.email).trim().toLowerCase() : before.email,
    b.present_address !== undefined ? String(b.present_address) : before.present_address,
    b.permanent_address !== undefined ? String(b.permanent_address) : before.permanent_address,
    b.emergency_contact !== undefined ? String(b.emergency_contact) : before.emergency_contact,
    b.joining_date !== undefined ? String(b.joining_date) : before.joining_date,
    b.designation !== undefined ? String(b.designation) : before.designation,
    b.department_id !== undefined ? (b.department_id ? Number(b.department_id) : null) : before.department_id,
    b.division_id !== undefined ? (b.division_id ? Number(b.division_id) : null) : before.division_id,
    b.zone_id !== undefined ? (b.zone_id ? Number(b.zone_id) : null) : before.zone_id,
    b.district_id !== undefined ? (b.district_id ? Number(b.district_id) : null) : before.district_id,
    b.upazila_id !== undefined ? (b.upazila_id ? Number(b.upazila_id) : null) : before.upazila_id,
    b.union_id !== undefined ? (b.union_id ? Number(b.union_id) : null) : before.union_id,
    b.unit_id !== undefined ? (b.unit_id ? Number(b.unit_id) : null) : before.unit_id,
    b.assigned_responsibility !== undefined ? String(b.assigned_responsibility) : before.assigned_responsibility,
    b.employment_status !== undefined ? String(b.employment_status) : before.employment_status,
    b.shift_id !== undefined ? (b.shift_id ? Number(b.shift_id) : null) : before.shift_id,
    canEditSalary && b.basic_salary !== undefined ? encryptSensitive(String(b.basic_salary)) : before.basic_salary_enc,
    canEditSalary && b.allowances !== undefined ? encryptSensitive(String(b.allowances)) : before.allowances_enc,
    canEditSalary && b.bank_account !== undefined ? encryptSensitive(String(b.bank_account)) : before.bank_account_enc,
    canEditSalary && b.tax_id !== undefined ? encryptSensitive(String(b.tax_id)) : before.tax_id_enc,
    id
  );

  // Automatically track designation or status changes in employee history
  const today = new Date().toISOString().slice(0, 10);
  if (b.designation && b.designation !== before.designation) {
    db.prepare(
      `INSERT INTO employee_history (employee_id, event_type, from_value, to_value, effective_date, notes, recorded_by)
       VALUES (?, 'Designation Change', ?, ?, ?, 'Updated via employee profile', ?)`
    ).run(id, before.designation || '', b.designation, today, req.user!.id);
  }
  if (b.employment_status && b.employment_status !== before.employment_status) {
    const evtType =
      b.employment_status === 'Resigned'
        ? 'Resignation'
        : b.employment_status === 'Retired'
          ? 'Retirement'
          : 'Status Change';
    db.prepare(
      `INSERT INTO employee_history (employee_id, event_type, from_value, to_value, effective_date, notes, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, evtType, before.employment_status, b.employment_status, today, String(b.status_note || ''), req.user!.id);
  }

  const after = db.prepare('SELECT * FROM employees WHERE id = ?').get(id) as Record<string, any>;
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'UPDATE_EMPLOYEE',
    module: 'employees',
    recordId: id,
    before: { designation: before.designation, status: before.employment_status },
    after: { designation: after.designation, status: after.employment_status },
    ipAddress: req.ip,
  });
  res.json(hydrateEmployee(after, canEditSalary));
});

// Soft-delete / archive employee
hrAndOpsRouter.delete('/employees/:id', requireAuth, requirePermission('employees', 'delete'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const before = db.prepare('SELECT * FROM employees WHERE id = ?').get(id) as Record<string, any> | undefined;
  if (!before) return res.status(404).json({ error: 'Employee not found.' });
  db.prepare(`UPDATE employees SET employment_status = 'Archived', archived_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(id);
  db.prepare(
    `INSERT INTO employee_history (employee_id, event_type, from_value, to_value, effective_date, notes, recorded_by)
     VALUES (?, 'Archived', ?, 'Archived', ?, 'Archived by administrator', ?)`
  ).run(id, before.employment_status, new Date().toISOString().slice(0, 10), req.user!.id);
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'ARCHIVE_EMPLOYEE',
    module: 'employees',
    recordId: id,
    before: { employee_code: before.employee_code, status: before.employment_status },
    after: { status: 'Archived' },
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

hrAndOpsRouter.get('/employees/:id/history', requireAuth, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(id) as Record<string, any> | undefined;
  if (!emp) return res.status(404).json({ error: 'Employee not found.' });
  if (!canAccessEmployee(req.user!, emp)) return res.status(403).json({ error: 'Access denied.' });
  const history = db
    .prepare(
      `SELECT h.*, u.full_name AS recorded_by_name
       FROM employee_history h LEFT JOIN users u ON u.id = h.recorded_by
       WHERE h.employee_id = ? ORDER BY h.id DESC`
    )
    .all(id);
  res.json(history);
});

hrAndOpsRouter.post('/employees/:id/career-event', requireAuth, requirePermission('employees', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(id) as Record<string, any> | undefined;
  if (!emp) return res.status(404).json({ error: 'Employee not found.' });
  const { event_type, from_value, to_value, effective_date, notes, new_designation, new_department_id, new_district_id } =
    req.body || {};
  db.prepare(
    `INSERT INTO employee_history (employee_id, event_type, from_value, to_value, effective_date, notes, recorded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    String(event_type || 'Promotion'),
    String(from_value || ''),
    String(to_value || ''),
    String(effective_date || new Date().toISOString().slice(0, 10)),
    String(notes || ''),
    req.user!.id
  );
  if (new_designation) {
    db.prepare(`UPDATE employees SET designation = ?, updated_at = datetime('now') WHERE id = ?`).run(new_designation, id);
  }
  if (new_department_id) {
    db.prepare(`UPDATE employees SET department_id = ?, updated_at = datetime('now') WHERE id = ?`).run(Number(new_department_id), id);
  }
  if (new_district_id) {
    db.prepare(`UPDATE employees SET district_id = ?, updated_at = datetime('now') WHERE id = ?`).run(Number(new_district_id), id);
  }
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'RECORD_CAREER_EVENT',
    module: 'employees',
    recordId: id,
    after: { event_type, from_value, to_value },
    ipAddress: req.ip,
  });
  res.status(201).json({ ok: true });
});

// Bulk Employee Import with Duplicate Detection
hrAndOpsRouter.post('/employees/bulk-import', requireAuth, requirePermission('employees', 'create'), (req: AuthenticatedRequest, res) => {
  const rows = Array.isArray(req.body?.employees) ? req.body.employees : [];
  if (rows.length === 0) return res.status(400).json({ error: 'No rows provided for import.' });

  const existingEmails = new Set(
    (db.prepare('SELECT LOWER(email) as e FROM employees WHERE email != ""').all() as Array<{ e: string }>).map((r) => r.e)
  );
  const existingMobiles = new Set(
    (db.prepare('SELECT mobile as m FROM employees WHERE mobile != ""').all() as Array<{ m: string }>).map((r) => r.m)
  );

  let imported = 0;
  const duplicates: Array<{ row: number; reason: string; full_name: string }> = [];
  const errors: Array<{ row: number; reason: string }> = [];

  const insertStmt = db.prepare(
    `INSERT INTO employees (employee_code, full_name, email, mobile, designation, joining_date, employment_status, basic_salary_enc, allowances_enc)
     VALUES (?, ?, ?, ?, ?, ?, 'Active', ?, ?)`
  );

  db.transaction(() => {
    rows.forEach((r: Record<string, any>, idx: number) => {
      const fullName = String(r.full_name || r.FullName || r.name || '').trim();
      const email = String(r.email || r.Email || '').trim().toLowerCase();
      const mobile = String(r.mobile || r.Mobile || r.phone || '').trim();
      if (!fullName) {
        errors.push({ row: idx + 1, reason: 'Missing full_name' });
        return;
      }
      if (email && existingEmails.has(email)) {
        duplicates.push({ row: idx + 1, full_name: fullName, reason: `Duplicate email: ${email}` });
        return;
      }
      if (mobile && existingMobiles.has(mobile)) {
        duplicates.push({ row: idx + 1, full_name: fullName, reason: `Duplicate mobile: ${mobile}` });
        return;
      }
      const code = String(r.employee_code || '').trim() || generateEmployeeCode();
      insertStmt.run(
        code,
        fullName,
        email,
        mobile,
        String(r.designation || r.Designation || ''),
        String(r.joining_date || new Date().toISOString().slice(0, 10)),
        encryptSensitive(String(r.basic_salary || 0)),
        encryptSensitive(String(r.allowances || 0))
      );
      if (email) existingEmails.add(email);
      if (mobile) existingMobiles.add(mobile);
      imported++;
    });
  })();

  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'BULK_IMPORT_EMPLOYEES',
    module: 'employees',
    after: { imported, duplicates: duplicates.length, errors: errors.length },
    ipAddress: req.ip,
  });

  res.json({ imported, duplicates, errors });
});

// ================= SHIFTS, HOLIDAYS & ATTENDANCE =================
hrAndOpsRouter.get('/shifts', requireAuth, (_req, res) => {
  res.json(db.prepare('SELECT * FROM shifts ORDER BY id ASC').all());
});

hrAndOpsRouter.post('/shifts', requireAuth, requirePermission('attendance', 'edit'), (req: AuthenticatedRequest, res) => {
  const { name, start_time, end_time, grace_minutes, weekly_off_days } = req.body || {};
  if (!name || !start_time || !end_time) return res.status(400).json({ error: 'Shift name, start time, and end time are required.' });
  const info = db
    .prepare('INSERT INTO shifts (name, start_time, end_time, grace_minutes, weekly_off_days) VALUES (?, ?, ?, ?, ?)')
    .run(String(name).trim(), String(start_time), String(end_time), Number(grace_minutes || 15), String(weekly_off_days || 'Friday'));
  res.status(201).json(db.prepare('SELECT * FROM shifts WHERE id = ?').get(info.lastInsertRowid));
});

hrAndOpsRouter.get('/holidays', requireAuth, (_req, res) => {
  res.json(db.prepare('SELECT * FROM holidays ORDER BY holiday_date ASC').all());
});

hrAndOpsRouter.post('/holidays', requireAuth, requirePermission('attendance', 'edit'), (req: AuthenticatedRequest, res) => {
  const { title, holiday_date, holiday_type, description } = req.body || {};
  if (!title || !holiday_date) return res.status(400).json({ error: 'Holiday title and date are required.' });
  const info = db
    .prepare('INSERT INTO holidays (title, holiday_date, holiday_type, description) VALUES (?, ?, ?, ?)')
    .run(String(title).trim(), String(holiday_date), String(holiday_type || 'Public Holiday'), String(description || ''));
  res.status(201).json(db.prepare('SELECT * FROM holidays WHERE id = ?').get(info.lastInsertRowid));
});

hrAndOpsRouter.delete('/holidays/:id', requireAuth, requirePermission('attendance', 'delete'), (req, res) => {
  db.prepare('DELETE FROM holidays WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

function calcWorkingHours(checkIn?: string, checkOut?: string): { working: number; overtime: number } {
  if (!checkIn || !checkOut) return { working: 0, overtime: 0 };
  const [inH, inM] = checkIn.split(':').map(Number);
  const [outH, outM] = checkOut.split(':').map(Number);
  if ([inH, inM, outH, outM].some((n) => Number.isNaN(n))) return { working: 0, overtime: 0 };
  const diffMins = Math.max(0, outH * 60 + outM - (inH * 60 + inM));
  const working = Number((diffMins / 60).toFixed(2));
  const overtime = working > 8 ? Number((working - 8).toFixed(2)) : 0;
  return { working, overtime };
}

hrAndOpsRouter.get('/attendance', requireAuth, requirePermission('attendance', 'view'), (req: AuthenticatedRequest, res) => {
  const allowedEmpIds = getAuthorizedEmployeeIds(req.user!);
  const { date, month, employee_id, status, approval_status } = req.query;

  const clauses: string[] = [];
  const params: unknown[] = [];

  if (allowedEmpIds !== null) {
    clauses.push(`a.employee_id IN (${allowedEmpIds.map(() => '?').join(',')})`);
    params.push(...allowedEmpIds);
  }
  if (date) {
    clauses.push('a.attendance_date = ?');
    params.push(String(date));
  }
  if (month) {
    clauses.push('a.attendance_date LIKE ?');
    params.push(`${String(month)}%`);
  }
  if (employee_id && String(employee_id) !== 'all') {
    clauses.push('a.employee_id = ?');
    params.push(Number(employee_id));
  }
  if (status && String(status) !== 'all') {
    clauses.push('a.status = ?');
    params.push(String(status));
  }
  if (approval_status && String(approval_status) !== 'all') {
    clauses.push('a.approval_status = ?');
    params.push(String(approval_status));
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT a.*, e.employee_code, e.full_name AS employee_name, e.designation, s.name AS shift_name
       FROM attendance a
       JOIN employees e ON e.id = a.employee_id
       LEFT JOIN shifts s ON s.id = a.shift_id
       ${where}
       ORDER BY a.attendance_date DESC, a.id DESC LIMIT 500`
    )
    .all(...params);
  res.json(rows);
});

hrAndOpsRouter.post('/attendance', requireAuth, requirePermission('attendance', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  const targetEmployeeId =
    req.user!.scope_level === 'self' ? req.user!.employee_id : Number(b.employee_id || req.user!.employee_id);
  if (!targetEmployeeId) {
    return res.status(400).json({ error: 'Employee is required for attendance entry.' });
  }
  const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(targetEmployeeId) as Record<string, any> | undefined;
  if (!emp || !canAccessEmployee(req.user!, emp)) {
    return res.status(403).json({ error: 'Unauthorized employee record.' });
  }

  const attendanceDate = String(b.attendance_date || new Date().toISOString().slice(0, 10));
  const shift = emp.shift_id
    ? (db.prepare('SELECT * FROM shifts WHERE id = ?').get(emp.shift_id) as Record<string, any> | undefined)
    : (db.prepare('SELECT * FROM shifts WHERE is_default = 1 LIMIT 1').get() as Record<string, any> | undefined);

  const checkIn = String(b.check_in_time || '');
  const checkOut = String(b.check_out_time || '');
  const { working, overtime } = calcWorkingHours(checkIn, checkOut);

  // Automatic Late / Early Leave detection when status isn't explicitly overridden
  let computedStatus = String(b.status || 'Present');
  if (computedStatus === 'Present' && checkIn && shift?.start_time) {
    const [sh, sm] = String(shift.start_time).split(':').map(Number);
    const [ch, cm] = checkIn.split(':').map(Number);
    if (ch * 60 + cm > sh * 60 + sm + Number(shift.grace_minutes || 15)) {
      computedStatus = 'Late';
    }
  }
  if ((computedStatus === 'Present' || computedStatus === 'Late') && checkOut && shift?.end_time) {
    const [eh, em] = String(shift.end_time).split(':').map(Number);
    const [oh, om] = checkOut.split(':').map(Number);
    if (oh * 60 + om < eh * 60 + em - 15) {
      computedStatus = 'Early Leave';
    }
  }

  const approvalStatus = b.correction_note
    ? 'Correction Requested'
    : b.approval_status || (checkOut ? 'Complete' : 'Pending');

  db.prepare(
    `INSERT INTO attendance (
      employee_id, attendance_date, shift_id, status, check_in_time, check_out_time,
      permission_in_time, permission_out_time, working_hours, overtime_hours,
      method, gps_lat, gps_lng, location_label, selfie_consent, selfie_verified,
      reason_category, reason_details, approval_status, correction_note
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(employee_id, attendance_date) DO UPDATE SET
      status = excluded.status,
      check_in_time = CASE WHEN excluded.check_in_time != '' THEN excluded.check_in_time ELSE attendance.check_in_time END,
      check_out_time = CASE WHEN excluded.check_out_time != '' THEN excluded.check_out_time ELSE attendance.check_out_time END,
      permission_in_time = CASE WHEN excluded.permission_in_time != '' THEN excluded.permission_in_time ELSE attendance.permission_in_time END,
      permission_out_time = CASE WHEN excluded.permission_out_time != '' THEN excluded.permission_out_time ELSE attendance.permission_out_time END,
      working_hours = excluded.working_hours,
      overtime_hours = excluded.overtime_hours,
      method = excluded.method,
      gps_lat = COALESCE(excluded.gps_lat, attendance.gps_lat),
      gps_lng = COALESCE(excluded.gps_lng, attendance.gps_lng),
      location_label = CASE WHEN excluded.location_label != '' THEN excluded.location_label ELSE attendance.location_label END,
      selfie_consent = excluded.selfie_consent,
      selfie_verified = excluded.selfie_verified,
      reason_category = excluded.reason_category,
      reason_details = excluded.reason_details,
      approval_status = excluded.approval_status,
      correction_note = excluded.correction_note,
      updated_at = datetime('now')`
  ).run(
    targetEmployeeId,
    attendanceDate,
    shift?.id ?? null,
    computedStatus,
    checkIn,
    checkOut,
    String(b.permission_in_time || ''),
    String(b.permission_out_time || ''),
    working,
    overtime,
    String(b.method || 'Manual'),
    b.gps_lat !== undefined && b.gps_lat !== null ? Number(b.gps_lat) : null,
    b.gps_lng !== undefined && b.gps_lng !== null ? Number(b.gps_lng) : null,
    String(b.location_label || ''),
    b.selfie_consent ? 1 : 0,
    b.selfie_verified ? 1 : 0,
    String(b.reason_category || ''),
    String(b.reason_details || ''),
    approvalStatus,
    String(b.correction_note || '')
  );

  // Recalculate working hours if merged check-in & check-out now exist
  const saved = db
    .prepare('SELECT * FROM attendance WHERE employee_id = ? AND attendance_date = ?')
    .get(targetEmployeeId, attendanceDate) as Record<string, any>;
  if (saved?.check_in_time && saved?.check_out_time) {
    const recalc = calcWorkingHours(saved.check_in_time, saved.check_out_time);
    db.prepare(`UPDATE attendance SET working_hours = ?, overtime_hours = ?, approval_status = CASE WHEN approval_status = 'Pending' THEN 'Complete' ELSE approval_status END WHERE id = ?`).run(
      recalc.working,
      recalc.overtime,
      saved.id
    );
  }

  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'RECORD_ATTENDANCE',
    module: 'attendance',
    recordId: saved.id,
    after: { employee_id: targetEmployeeId, attendance_date: attendanceDate, status: computedStatus, method: b.method || 'Manual' },
    ipAddress: req.ip,
  });

  res.status(201).json(db.prepare('SELECT * FROM attendance WHERE id = ?').get(saved.id));
});

hrAndOpsRouter.post('/attendance/:id/review', requireAuth, requirePermission('attendance', 'approve'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { decision, correction_note } = req.body || {};
  const before = db.prepare('SELECT * FROM attendance WHERE id = ?').get(id);
  if (!before) return res.status(404).json({ error: 'Attendance record not found.' });
  const nextStatus = decision === 'Approved' ? 'Approved' : 'Rejected';
  db.prepare(
    `UPDATE attendance SET approval_status = ?, correction_note = COALESCE(?, correction_note), approved_by = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(nextStatus, correction_note || null, req.user!.id, id);
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: `ATTENDANCE_${nextStatus.toUpperCase()}`,
    module: 'attendance',
    recordId: id,
    before,
    after: { approval_status: nextStatus },
    ipAddress: req.ip,
  });
  res.json(db.prepare('SELECT * FROM attendance WHERE id = ?').get(id));
});

// ================= LEAVE & PERMISSION MANAGEMENT =================
hrAndOpsRouter.get('/leave-policies', requireAuth, (_req, res) => {
  res.json(db.prepare('SELECT * FROM leave_policies ORDER BY id ASC').all());
});

hrAndOpsRouter.put('/leave-policies/:id', requireAuth, requirePermission('leave', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { annual_quota_days, carry_forward, requires_document, description } = req.body || {};
  db.prepare(
    `UPDATE leave_policies SET annual_quota_days = ?, carry_forward = ?, requires_document = ?, description = ? WHERE id = ?`
  ).run(Number(annual_quota_days || 0), carry_forward ? 1 : 0, requires_document ? 1 : 0, String(description || ''), id);
  res.json(db.prepare('SELECT * FROM leave_policies WHERE id = ?').get(id));
});

hrAndOpsRouter.get('/leave-balances', requireAuth, (req: AuthenticatedRequest, res) => {
  const empId = req.query.employee_id ? Number(req.query.employee_id) : req.user!.employee_id;
  const policies = db.prepare('SELECT * FROM leave_policies ORDER BY id ASC').all() as Record<string, any>[];
  const year = String(new Date().getFullYear());
  const usedRows = empId
    ? (db
        .prepare(
          `SELECT leave_type, SUM(duration_days) as used_days FROM leave_requests
           WHERE employee_id = ? AND request_kind = 'Leave' AND status = 'Approved' AND start_date LIKE ?
           GROUP BY leave_type`
        )
        .all(empId, `${year}%`) as Array<{ leave_type: string; used_days: number }>)
    : [];
  const usedMap = new Map(usedRows.map((r) => [r.leave_type, Number(r.used_days || 0)]));
  res.json(
    policies.map((p) => {
      const used = usedMap.get(p.leave_type) || 0;
      return {
        ...p,
        used_days: used,
        remaining_days: Math.max(0, Number(p.annual_quota_days) - used),
      };
    })
  );
});

hrAndOpsRouter.get('/leave-requests', requireAuth, requirePermission('leave', 'view'), (req: AuthenticatedRequest, res) => {
  const allowedEmpIds = getAuthorizedEmployeeIds(req.user!);
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (allowedEmpIds !== null) {
    clauses.push(`lr.employee_id IN (${allowedEmpIds.map(() => '?').join(',')})`);
    params.push(...allowedEmpIds);
  }
  if (req.query.status && String(req.query.status) !== 'all') {
    clauses.push('lr.status = ?');
    params.push(String(req.query.status));
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT lr.*, e.employee_code, e.full_name AS employee_name, e.designation, u.full_name AS reviewer_name
       FROM leave_requests lr
       JOIN employees e ON e.id = lr.employee_id
       LEFT JOIN users u ON u.id = lr.reviewer_id
       ${where}
       ORDER BY lr.id DESC`
    )
    .all(...params);
  res.json(rows);
});

hrAndOpsRouter.post('/leave-requests', requireAuth, requirePermission('leave', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  const employeeId = req.user!.scope_level === 'self' ? req.user!.employee_id : Number(b.employee_id || req.user!.employee_id);
  if (!employeeId) return res.status(400).json({ error: 'Employee selection is required.' });
  if (!b.start_date || !b.reason) return res.status(400).json({ error: 'Start date and reason are required.' });

  const start = new Date(String(b.start_date));
  const end = new Date(String(b.end_date || b.start_date));
  const durationDays =
    b.request_kind === 'Permission'
      ? Number(b.duration_days || 0.25)
      : Math.max(1, Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1);

  const trackingId = generateTrackingId(b.request_kind === 'Permission' ? 'PRM' : 'LVE');
  const info = db
    .prepare(
      `INSERT INTO leave_requests (
        tracking_id, employee_id, request_kind, leave_type, permission_type,
        start_date, end_date, duration_days, start_time, end_time, reason, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`
    )
    .run(
      trackingId,
      employeeId,
      String(b.request_kind || 'Leave'),
      String(b.leave_type || ''),
      String(b.permission_type || ''),
      String(b.start_date),
      String(b.end_date || b.start_date),
      durationDays,
      String(b.start_time || ''),
      String(b.end_time || ''),
      String(b.reason).trim()
    );

  // Also mirror into centralized applications for unified tracking
  db.prepare(
    `INSERT INTO applications (tracking_id, employee_id, category, subject, description, status)
     VALUES (?, ?, ?, ?, ?, 'Pending')`
  ).run(
    trackingId,
    employeeId,
    b.request_kind === 'Permission' ? 'Permission' : 'Leave',
    `${b.request_kind === 'Permission' ? b.permission_type : b.leave_type} (${b.start_date})`,
    String(b.reason).trim()
  );

  // Notify HR & Super Admins
  const admins = db
    .prepare(`SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.slug IN ('super_admin', 'reza_hr_admin', 'central_admin')`)
    .all() as Array<{ id: number }>;
  for (const a of admins) {
    createNotification({
      userId: a.id,
      type: 'New Application',
      title: `New ${b.request_kind || 'Leave'} Request (${trackingId})`,
      message: `${b.leave_type || b.permission_type} from ${b.start_date} (${durationDays} day(s)).`,
      priority: 'Normal',
    });
  }

  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'CREATE_LEAVE_REQUEST',
    module: 'leave',
    recordId: info.lastInsertRowid as number,
    after: { tracking_id: trackingId, employee_id: employeeId, duration_days: durationDays },
    ipAddress: req.ip,
  });

  res.status(201).json(db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(info.lastInsertRowid));
});

hrAndOpsRouter.post('/leave-requests/:id/review', requireAuth, requirePermission('leave', 'approve'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { decision, comment } = req.body || {};
  const before = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id) as Record<string, any> | undefined;
  if (!before) return res.status(404).json({ error: 'Leave request not found.' });

  const status = decision === 'Approved' ? 'Approved' : 'Rejected';
  db.prepare(
    `UPDATE leave_requests SET status = ?, reviewer_id = ?, reviewer_comment = ?, reviewed_at = datetime('now') WHERE id = ?`
  ).run(status, req.user!.id, String(comment || ''), id);
  db.prepare(
    `UPDATE applications SET status = ?, reviewer_id = ?, reviewer_comment = ?, reviewed_at = datetime('now') WHERE tracking_id = ?`
  ).run(status, req.user!.id, String(comment || ''), before.tracking_id);

  const empUser = db.prepare('SELECT id FROM users WHERE employee_id = ?').get(before.employee_id) as { id: number } | undefined;
  if (empUser) {
    createNotification({
      userId: empUser.id,
      type: status === 'Approved' ? 'Leave Approval' : 'Leave Rejection',
      title: `${before.request_kind} Request ${status} (${before.tracking_id})`,
      message: comment ? `Reviewer note: ${comment}` : `Your ${before.request_kind.toLowerCase()} request was ${status.toLowerCase()}.`,
      priority: 'High',
    });
  }

  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: `LEAVE_${status.toUpperCase()}`,
    module: 'leave',
    recordId: id,
    before: { status: before.status },
    after: { status, comment },
    ipAddress: req.ip,
  });

  res.json(db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id));
});

// ================= SALARY & FINANCIAL MANAGEMENT =================
hrAndOpsRouter.get('/salaries', requireAuth, requirePermission('salary', 'view'), (req: AuthenticatedRequest, res) => {
  const allowedEmpIds = getAuthorizedEmployeeIds(req.user!);
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (allowedEmpIds !== null) {
    clauses.push(`s.employee_id IN (${allowedEmpIds.map(() => '?').join(',')})`);
    params.push(...allowedEmpIds);
  }
  if (req.query.period_month && String(req.query.period_month) !== 'all') {
    clauses.push('s.period_month = ?');
    params.push(String(req.query.period_month));
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT s.*, e.employee_code, e.full_name AS employee_name, e.designation, d.name AS department_name
       FROM salaries s
       JOIN employees e ON e.id = s.employee_id
       LEFT JOIN org_units d ON d.id = e.department_id
       ${where}
       ORDER BY s.period_month DESC, s.id DESC`
    )
    .all(...params);
  res.json(rows);
});

hrAndOpsRouter.post('/salaries', requireAuth, requirePermission('salary', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  const employeeId = Number(b.employee_id);
  const periodMonth = String(b.period_month || new Date().toISOString().slice(0, 7));
  if (!employeeId) return res.status(400).json({ error: 'Employee is required.' });

  const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(employeeId) as Record<string, any> | undefined;
  if (!emp) return res.status(404).json({ error: 'Employee not found.' });

  const basic = b.basic_salary !== undefined ? Number(b.basic_salary) : Number(decryptSensitive(emp.basic_salary_enc) || 0);
  const allowances = b.allowances !== undefined ? Number(b.allowances) : Number(decryptSensitive(emp.allowances_enc) || 0);
  const bonus = Number(b.bonus || 0);
  const deductions = Number(b.deductions || 0);
  const advanceDed = Number(b.advance_deduction || 0);
  const loanDed = Number(b.loan_deduction || 0);
  const tax = Number(b.tax_amount || 0);
  const welfare = Number(b.welfare_deduction || 0);
  const donation = Number(b.donation_amount || 0);
  const net = Number((basic + allowances + bonus - deductions - advanceDed - loanDed - tax - welfare - donation).toFixed(2));

  db.prepare(
    `INSERT INTO salaries (
      employee_id, period_month, basic_salary, allowances, bonus, deductions,
      advance_deduction, loan_deduction, tax_amount, welfare_deduction, donation_amount,
      net_salary, payment_status, payment_date, payment_method, notes, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(employee_id, period_month) DO UPDATE SET
      basic_salary = excluded.basic_salary,
      allowances = excluded.allowances,
      bonus = excluded.bonus,
      deductions = excluded.deductions,
      advance_deduction = excluded.advance_deduction,
      loan_deduction = excluded.loan_deduction,
      tax_amount = excluded.tax_amount,
      welfare_deduction = excluded.welfare_deduction,
      donation_amount = excluded.donation_amount,
      net_salary = excluded.net_salary,
      payment_status = excluded.payment_status,
      payment_date = excluded.payment_date,
      payment_method = excluded.payment_method,
      notes = excluded.notes`
  ).run(
    employeeId,
    periodMonth,
    basic,
    allowances,
    bonus,
    deductions,
    advanceDed,
    loanDed,
    tax,
    welfare,
    donation,
    net,
    String(b.payment_status || 'Processed'),
    String(b.payment_date || ''),
    String(b.payment_method || 'Bank Transfer'),
    String(b.notes || ''),
    req.user!.id
  );

  const saved = db
    .prepare('SELECT * FROM salaries WHERE employee_id = ? AND period_month = ?')
    .get(employeeId, periodMonth) as Record<string, any>;

  const empUser = db.prepare('SELECT id FROM users WHERE employee_id = ?').get(employeeId) as { id: number } | undefined;
  if (empUser) {
    createNotification({
      userId: empUser.id,
      type: 'Salary Update',
      title: `Salary Slip Generated (${periodMonth})`,
      message: `Your salary record for ${periodMonth} is marked ${saved.payment_status}.`,
      priority: 'Normal',
    });
  }

  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'UPSERT_SALARY',
    module: 'salary',
    recordId: saved.id,
    after: { employee_id: employeeId, period_month: periodMonth, net_salary: net, payment_status: saved.payment_status },
    ipAddress: req.ip,
  });

  res.status(201).json(saved);
});

hrAndOpsRouter.get('/loans', requireAuth, requirePermission('salary', 'view'), (req: AuthenticatedRequest, res) => {
  const allowedEmpIds = getAuthorizedEmployeeIds(req.user!);
  const where = allowedEmpIds !== null ? `WHERE l.employee_id IN (${allowedEmpIds.map(() => '?').join(',')})` : '';
  const rows = db
    .prepare(
      `SELECT l.*, e.employee_code, e.full_name AS employee_name
       FROM loans_advances l JOIN employees e ON e.id = l.employee_id
       ${where} ORDER BY l.id DESC`
    )
    .all(...(allowedEmpIds || []));
  res.json(rows);
});

hrAndOpsRouter.post('/loans', requireAuth, requirePermission('salary', 'create'), (req: AuthenticatedRequest, res) => {
  const { employee_id, kind, amount, monthly_installment, purpose, status } = req.body || {};
  if (!employee_id || !amount) return res.status(400).json({ error: 'Employee and amount are required.' });
  const amt = Number(amount);
  const info = db
    .prepare(
      `INSERT INTO loans_advances (employee_id, kind, amount, monthly_installment, remaining_balance, purpose, status, approved_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      Number(employee_id),
      String(kind || 'Loan'),
      amt,
      Number(monthly_installment || 0),
      amt,
      String(purpose || ''),
      String(status || 'Active'),
      req.user!.id
    );
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'CREATE_LOAN_ADVANCE',
    module: 'salary',
    recordId: info.lastInsertRowid as number,
    after: { employee_id, kind, amount: amt },
    ipAddress: req.ip,
  });
  res.status(201).json(db.prepare('SELECT * FROM loans_advances WHERE id = ?').get(info.lastInsertRowid));
});

// ================= CENTRALIZED APPLICATIONS & REQUESTS =================
hrAndOpsRouter.get('/applications', requireAuth, requirePermission('applications', 'view'), (req: AuthenticatedRequest, res) => {
  const allowedEmpIds = getAuthorizedEmployeeIds(req.user!);
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (allowedEmpIds !== null) {
    clauses.push(`a.employee_id IN (${allowedEmpIds.map(() => '?').join(',')})`);
    params.push(...allowedEmpIds);
  }
  if (req.query.status && String(req.query.status) !== 'all') {
    clauses.push('a.status = ?');
    params.push(String(req.query.status));
  }
  if (req.query.category && String(req.query.category) !== 'all') {
    clauses.push('a.category = ?');
    params.push(String(req.query.category));
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT a.*, e.employee_code, e.full_name AS employee_name, u.full_name AS reviewer_name
       FROM applications a
       JOIN employees e ON e.id = a.employee_id
       LEFT JOIN users u ON u.id = a.reviewer_id
       ${where} ORDER BY a.id DESC`
    )
    .all(...params);
  res.json(rows);
});

hrAndOpsRouter.post('/applications', requireAuth, requirePermission('applications', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  const employeeId = req.user!.scope_level === 'self' ? req.user!.employee_id : Number(b.employee_id || req.user!.employee_id);
  if (!employeeId) return res.status(400).json({ error: 'Employee is required.' });
  if (!b.category || !b.subject || !b.description) {
    return res.status(400).json({ error: 'Category, subject, and description are required.' });
  }
  const trackingId = generateTrackingId('APP');
  const info = db
    .prepare(
      `INSERT INTO applications (tracking_id, employee_id, category, subject, description, payload_json, status)
       VALUES (?, ?, ?, ?, ?, ?, 'Pending')`
    )
    .run(
      trackingId,
      employeeId,
      String(b.category),
      String(b.subject).trim(),
      String(b.description).trim(),
      JSON.stringify(b.payload || {})
    );

  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'SUBMIT_APPLICATION',
    module: 'applications',
    recordId: info.lastInsertRowid as number,
    after: { tracking_id: trackingId, category: b.category, subject: b.subject },
    ipAddress: req.ip,
  });

  res.status(201).json(db.prepare('SELECT * FROM applications WHERE id = ?').get(info.lastInsertRowid));
});

hrAndOpsRouter.post('/applications/:id/review', requireAuth, requirePermission('applications', 'approve'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { decision, comment } = req.body || {};
  const before = db.prepare('SELECT * FROM applications WHERE id = ?').get(id) as Record<string, any> | undefined;
  if (!before) return res.status(404).json({ error: 'Application not found.' });
  const status = decision === 'Approved' ? 'Approved' : 'Rejected';

  db.prepare(
    `UPDATE applications SET status = ?, reviewer_id = ?, reviewer_comment = ?, reviewed_at = datetime('now') WHERE id = ?`
  ).run(status, req.user!.id, String(comment || ''), id);

  // Sync linked leave request if any
  db.prepare(
    `UPDATE leave_requests SET status = ?, reviewer_id = ?, reviewer_comment = ?, reviewed_at = datetime('now') WHERE tracking_id = ?`
  ).run(status, req.user!.id, String(comment || ''), before.tracking_id);

  const empUser = db.prepare('SELECT id FROM users WHERE employee_id = ?').get(before.employee_id) as { id: number } | undefined;
  if (empUser) {
    createNotification({
      userId: empUser.id,
      type: 'New Application',
      title: `Application ${status} (${before.tracking_id})`,
      message: `${before.subject}${comment ? ` — ${comment}` : ''}`,
      priority: 'High',
    });
  }

  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: `APPLICATION_${status.toUpperCase()}`,
    module: 'applications',
    recordId: id,
    before: { status: before.status },
    after: { status, comment },
    ipAddress: req.ip,
  });

  res.json(db.prepare('SELECT * FROM applications WHERE id = ?').get(id));
});

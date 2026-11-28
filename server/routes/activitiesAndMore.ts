import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import { Router } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { createNotification, db, logAudit } from '../db.ts';
import {
  type AuthenticatedRequest,
  getAuthorizedEmployeeIds,
  hasPermission,
  requireAuth,
  requirePermission,
} from '../auth.ts';
import { createRateLimiter, generateTrackingId } from '../security.ts';

export const activitiesAndMoreRouter = Router();

const aiLimiter = createRateLimiter(20, 10 * 60 * 1000);

// Secure uploads directory with strict MIME/size validation
const uploadDir = path.resolve(process.cwd(), 'data', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '');
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Allowed: PDF, PNG, JPG, WEBP, CSV, XLSX.'));
    }
  },
});

// ================= 12 CONFIGURABLE ACTIVITIES =================
activitiesAndMoreRouter.get('/activity-categories', requireAuth, (_req, res) => {
  res.json(db.prepare('SELECT * FROM activity_categories ORDER BY sort_order ASC, id ASC').all());
});

activitiesAndMoreRouter.post('/activity-categories', requireAuth, requirePermission('admin', 'manage_settings'), (req: AuthenticatedRequest, res) => {
  const { code, name, name_bn, name_ur, description, sort_order, default_monthly_target, requires_approval } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Category name is required.' });
  const cleanCode = String(code || `ACT-${Date.now().toString().slice(-4)}`).toUpperCase();
  const info = db
    .prepare(
      `INSERT INTO activity_categories (code, name, name_bn, name_ur, description, sort_order, default_monthly_target, requires_approval)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      cleanCode,
      String(name).trim(),
      String(name_bn || ''),
      String(name_ur || ''),
      String(description || ''),
      Number(sort_order || 13),
      Number(default_monthly_target || 0),
      requires_approval === false ? 0 : 1
    );
  const created = db.prepare('SELECT * FROM activity_categories WHERE id = ?').get(info.lastInsertRowid);
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'CREATE_ACTIVITY_CATEGORY',
    module: 'activities',
    recordId: info.lastInsertRowid as number,
    after: created,
    ipAddress: req.ip,
  });
  res.status(201).json(created);
});

activitiesAndMoreRouter.put('/activity-categories/:id', requireAuth, requirePermission('admin', 'manage_settings'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const before = db.prepare('SELECT * FROM activity_categories WHERE id = ?').get(id) as Record<string, any> | undefined;
  if (!before) return res.status(404).json({ error: 'Category not found.' });
  const b = req.body || {};
  db.prepare(
    `UPDATE activity_categories SET
      name = ?, name_bn = ?, name_ur = ?, description = ?, sort_order = ?,
      default_monthly_target = ?, requires_approval = ?, is_active = ?
     WHERE id = ?`
  ).run(
    b.name !== undefined ? String(b.name).trim() : before.name,
    b.name_bn !== undefined ? String(b.name_bn) : before.name_bn,
    b.name_ur !== undefined ? String(b.name_ur) : before.name_ur,
    b.description !== undefined ? String(b.description) : before.description,
    b.sort_order !== undefined ? Number(b.sort_order) : before.sort_order,
    b.default_monthly_target !== undefined ? Number(b.default_monthly_target) : before.default_monthly_target,
    b.requires_approval !== undefined ? (b.requires_approval ? 1 : 0) : before.requires_approval,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : before.is_active,
    id
  );
  const after = db.prepare('SELECT * FROM activity_categories WHERE id = ?').get(id);
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'UPDATE_ACTIVITY_CATEGORY',
    module: 'activities',
    recordId: id,
    before,
    after,
    ipAddress: req.ip,
  });
  res.json(after);
});

activitiesAndMoreRouter.delete('/activity-categories/:id', requireAuth, requirePermission('admin', 'manage_settings'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM activity_categories WHERE id = ?').run(id);
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'DELETE_ACTIVITY_CATEGORY',
    module: 'activities',
    recordId: id,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

activitiesAndMoreRouter.get('/activity-logs', requireAuth, requirePermission('activities', 'view'), (req: AuthenticatedRequest, res) => {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (req.user!.allowed_org_ids !== null && req.user!.allowed_org_ids.length > 0) {
    clauses.push(`(al.org_unit_id IN (${req.user!.allowed_org_ids.map(() => '?').join(',')}) OR al.employee_id = ?)`);
    params.push(...req.user!.allowed_org_ids, req.user!.employee_id || -1);
  } else if (req.user!.scope_level === 'self') {
    clauses.push('al.employee_id = ?');
    params.push(req.user!.employee_id || -1);
  }
  if (req.query.category_id && String(req.query.category_id) !== 'all') {
    clauses.push('al.category_id = ?');
    params.push(Number(req.query.category_id));
  }
  if (req.query.period_type && String(req.query.period_type) !== 'all') {
    clauses.push('al.period_type = ?');
    params.push(String(req.query.period_type));
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT al.*, ac.name AS category_name, ac.name_bn AS category_name_bn, ac.name_ur AS category_name_ur, ac.code AS category_code,
              e.full_name AS employee_name, e.employee_code, o.name AS org_unit_name, o.level_type AS org_level
       FROM activity_logs al
       JOIN activity_categories ac ON ac.id = al.category_id
       LEFT JOIN employees e ON e.id = al.employee_id
       LEFT JOIN org_units o ON o.id = al.org_unit_id
       ${where}
       ORDER BY al.report_date DESC, al.id DESC`
    )
    .all(...params);
  res.json(rows);
});

activitiesAndMoreRouter.post('/activity-logs', requireAuth, requirePermission('activities', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  if (!b.category_id || !b.report_date) {
    return res.status(400).json({ error: 'Activity category and report date are required.' });
  }
  const info = db
    .prepare(
      `INSERT INTO activity_logs (
        category_id, employee_id, org_unit_id, period_type, report_date,
        target_count, achieved_count, participants_count, notes, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted')`
    )
    .run(
      Number(b.category_id),
      b.employee_id ? Number(b.employee_id) : req.user!.employee_id,
      b.org_unit_id ? Number(b.org_unit_id) : req.user!.scope_org_unit_id,
      String(b.period_type || 'Monthly'),
      String(b.report_date),
      Number(b.target_count || 0),
      Number(b.achieved_count || 0),
      Number(b.participants_count || 0),
      String(b.notes || '')
    );
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'CREATE_ACTIVITY_LOG',
    module: 'activities',
    recordId: info.lastInsertRowid as number,
    after: b,
    ipAddress: req.ip,
  });
  res.status(201).json(db.prepare('SELECT * FROM activity_logs WHERE id = ?').get(info.lastInsertRowid));
});

activitiesAndMoreRouter.post('/activity-logs/:id/review', requireAuth, requirePermission('activities', 'approve'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const status = req.body?.decision === 'Approved' ? 'Approved' : 'Rejected';
  db.prepare('UPDATE activity_logs SET status = ?, approved_by = ? WHERE id = ?').run(status, req.user!.id, id);
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: `ACTIVITY_${status.toUpperCase()}`,
    module: 'activities',
    recordId: id,
    after: { status },
    ipAddress: req.ip,
  });
  res.json(db.prepare('SELECT * FROM activity_logs WHERE id = ?').get(id));
});

// ================= QAFILA MANAGEMENT =================
activitiesAndMoreRouter.get('/qafilas', requireAuth, requirePermission('qafila', 'view'), (req: AuthenticatedRequest, res) => {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (req.user!.allowed_org_ids !== null && req.user!.allowed_org_ids.length > 0) {
    clauses.push(`q.org_unit_id IN (${req.user!.allowed_org_ids.map(() => '?').join(',')})`);
    params.push(...req.user!.allowed_org_ids);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT q.*, e.full_name AS leader_name, o.name AS org_unit_name
       FROM qafilas q
       LEFT JOIN employees e ON e.id = q.leader_employee_id
       LEFT JOIN org_units o ON o.id = q.org_unit_id
       ${where} ORDER BY q.start_date DESC, q.id DESC`
    )
    .all(...params) as Record<string, any>[];
  res.json(rows.map((r) => ({ ...r, members: JSON.parse(r.member_names_json || '[]') })));
});

activitiesAndMoreRouter.post('/qafilas', requireAuth, requirePermission('qafila', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  if (!b.title || !b.destination || !b.start_date || !b.end_date) {
    return res.status(400).json({ error: 'Title, destination, start date, and end date are required.' });
  }
  const start = new Date(String(b.start_date));
  const end = new Date(String(b.end_date));
  const duration = Math.max(1, Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1);
  const members = Array.isArray(b.members)
    ? b.members
    : String(b.members_text || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

  const info = db
    .prepare(
      `INSERT INTO qafilas (
        title, qafila_type, leader_employee_id, org_unit_id, destination,
        start_date, end_date, duration_days, member_names_json, participant_count,
        attendance_count, status, achievement_notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?)`
    )
    .run(
      String(b.title).trim(),
      String(b.qafila_type || 'Three-Day'),
      b.leader_employee_id ? Number(b.leader_employee_id) : req.user!.employee_id,
      b.org_unit_id ? Number(b.org_unit_id) : req.user!.scope_org_unit_id,
      String(b.destination).trim(),
      String(b.start_date),
      String(b.end_date),
      duration,
      JSON.stringify(members),
      Number(b.participant_count || members.length || 1),
      Number(b.attendance_count || 0),
      String(b.achievement_notes || '')
    );
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'CREATE_QAFILA',
    module: 'qafila',
    recordId: info.lastInsertRowid as number,
    after: { title: b.title, destination: b.destination },
    ipAddress: req.ip,
  });
  res.status(201).json(db.prepare('SELECT * FROM qafilas WHERE id = ?').get(info.lastInsertRowid));
});

activitiesAndMoreRouter.post('/qafilas/:id/review', requireAuth, requirePermission('qafila', 'approve'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || 'Approved');
  db.prepare('UPDATE qafilas SET status = ?, attendance_count = COALESCE(?, attendance_count), achievement_notes = COALESCE(?, achievement_notes), approved_by = ? WHERE id = ?').run(
    status,
    req.body?.attendance_count !== undefined ? Number(req.body.attendance_count) : null,
    req.body?.achievement_notes !== undefined ? String(req.body.achievement_notes) : null,
    req.user!.id,
    id
  );
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'UPDATE_QAFILA_STATUS',
    module: 'qafila',
    recordId: id,
    after: { status },
    ipAddress: req.ip,
  });
  res.json(db.prepare('SELECT * FROM qafilas WHERE id = ?').get(id));
});

// ================= IJTIMA MANAGEMENT =================
activitiesAndMoreRouter.get('/ijtimas', requireAuth, requirePermission('ijtima', 'view'), (req: AuthenticatedRequest, res) => {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (req.user!.allowed_org_ids !== null && req.user!.allowed_org_ids.length > 0) {
    clauses.push(`i.org_unit_id IN (${req.user!.allowed_org_ids.map(() => '?').join(',')})`);
    params.push(...req.user!.allowed_org_ids);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT i.*, e.full_name AS responsible_name, o.name AS org_unit_name
       FROM ijtimas i
       LEFT JOIN employees e ON e.id = i.responsible_employee_id
       LEFT JOIN org_units o ON o.id = i.org_unit_id
       ${where} ORDER BY i.event_date DESC, i.id DESC`
    )
    .all(...params);
  res.json(rows);
});

activitiesAndMoreRouter.post('/ijtimas', requireAuth, requirePermission('ijtima', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  if (!b.title || !b.event_date || !b.location) {
    return res.status(400).json({ error: 'Ijtima title, date, and location are required.' });
  }
  const info = db
    .prepare(
      `INSERT INTO ijtimas (
        title, ijtima_type, event_date, event_time, location, org_unit_id,
        responsible_employee_id, participant_count, attendance_count,
        tilawat_details, naat_details, bayan_details, dua_details, media_notes, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(b.title).trim(),
      String(b.ijtima_type || 'Weekly'),
      String(b.event_date),
      String(b.event_time || ''),
      String(b.location).trim(),
      b.org_unit_id ? Number(b.org_unit_id) : req.user!.scope_org_unit_id,
      b.responsible_employee_id ? Number(b.responsible_employee_id) : req.user!.employee_id,
      Number(b.participant_count || 0),
      Number(b.attendance_count || 0),
      String(b.tilawat_details || ''),
      String(b.naat_details || ''),
      String(b.bayan_details || ''),
      String(b.dua_details || ''),
      String(b.media_notes || ''),
      String(b.status || 'Scheduled')
    );
  logAudit({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'CREATE_IJTIMA',
    module: 'ijtima',
    recordId: info.lastInsertRowid as number,
    after: { title: b.title, event_date: b.event_date },
    ipAddress: req.ip,
  });
  res.status(201).json(db.prepare('SELECT * FROM ijtimas WHERE id = ?').get(info.lastInsertRowid));
});

activitiesAndMoreRouter.put('/ijtimas/:id', requireAuth, requirePermission('ijtima', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const before = db.prepare('SELECT * FROM ijtimas WHERE id = ?').get(id) as Record<string, any> | undefined;
  if (!before) return res.status(404).json({ error: 'Ijtima record not found.' });
  const b = req.body || {};
  db.prepare(
    `UPDATE ijtimas SET participant_count = ?, attendance_count = ?, status = ?, bayan_details = ?, dua_details = ? WHERE id = ?`
  ).run(
    b.participant_count !== undefined ? Number(b.participant_count) : before.participant_count,
    b.attendance_count !== undefined ? Number(b.attendance_count) : before.attendance_count,
    b.status || before.status,
    b.bayan_details !== undefined ? String(b.bayan_details) : before.bayan_details,
    b.dua_details !== undefined ? String(b.dua_details) : before.dua_details,
    id
  );
  res.json(db.prepare('SELECT * FROM ijtimas WHERE id = ?').get(id));
});

// ================= TASK & TARGET MANAGEMENT =================
activitiesAndMoreRouter.get('/tasks', requireAuth, requirePermission('tasks', 'view'), (req: AuthenticatedRequest, res) => {
  const allowedEmpIds = getAuthorizedEmployeeIds(req.user!);
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (allowedEmpIds !== null) {
    clauses.push(`(t.assignee_employee_id IN (${allowedEmpIds.map(() => '?').join(',')}) OR t.assigned_by_user_id = ?)`);
    params.push(...allowedEmpIds, req.user!.id);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT t.*, e.full_name AS assignee_name, e.employee_code, u.full_name AS assigned_by_name, o.name AS org_unit_name
       FROM tasks t
       LEFT JOIN employees e ON e.id = t.assignee_employee_id
       LEFT JOIN users u ON u.id = t.assigned_by_user_id
       LEFT JOIN org_units o ON o.id = t.org_unit_id
       ${where} ORDER BY t.id DESC`
    )
    .all(...params);
  res.json(rows);
});

activitiesAndMoreRouter.post('/tasks', requireAuth, requirePermission('tasks', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  if (!b.title) return res.status(400).json({ error: 'Task title is required.' });
  const info = db
    .prepare(
      `INSERT INTO tasks (
        title, description, assignee_employee_id, assigned_by_user_id, org_unit_id,
        deadline, priority, target_period, target_value, achieved_value, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`
    )
    .run(
      String(b.title).trim(),
      String(b.description || ''),
      b.assignee_employee_id ? Number(b.assignee_employee_id) : null,
      req.user!.id,
      b.org_unit_id ? Number(b.org_unit_id) : req.user!.scope_org_unit_id,
      String(b.deadline || ''),
      String(b.priority || 'Medium'),
      String(b.target_period || 'Monthly'),
      Number(b.target_value || 0),
      Number(b.achieved_value || 0)
    );

  if (b.assignee_employee_id) {
    const empUser = db.prepare('SELECT id FROM users WHERE employee_id = ?').get(Number(b.assignee_employee_id)) as
      | { id: number }
      | undefined;
    if (empUser) {
      createNotification({
        userId: empUser.id,
        type: 'Task Assignment',
        title: `New Task Assigned: ${b.title}`,
        message: b.deadline ? `Deadline: ${b.deadline} · Priority: ${b.priority || 'Medium'}` : 'Check your task board for details.',
        priority: b.priority === 'Urgent' ? 'Urgent' : 'Normal',
      });
    }
  }
  res.status(201).json(db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid));
});

activitiesAndMoreRouter.put('/tasks/:id', requireAuth, requirePermission('tasks', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const before = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Record<string, any> | undefined;
  if (!before) return res.status(404).json({ error: 'Task not found.' });
  const b = req.body || {};
  db.prepare(
    `UPDATE tasks SET status = ?, achieved_value = ?, approval_comment = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(
    b.status || before.status,
    b.achieved_value !== undefined ? Number(b.achieved_value) : before.achieved_value,
    b.approval_comment !== undefined ? String(b.approval_comment) : before.approval_comment,
    id
  );
  res.json(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id));
});

// ================= TRAINING & MEETINGS =================
activitiesAndMoreRouter.get('/trainings', requireAuth, requirePermission('training_meetings', 'view'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM trainings ORDER BY schedule_date DESC, id DESC').all() as Record<string, any>[];
  res.json(rows.map((r) => ({ ...r, participants: JSON.parse(r.participants_json || '[]') })));
});

activitiesAndMoreRouter.post('/trainings', requireAuth, requirePermission('training_meetings', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  if (!b.title || !b.schedule_date) return res.status(400).json({ error: 'Training title and schedule date are required.' });
  const participants = String(b.participants_text || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const info = db
    .prepare(
      `INSERT INTO trainings (title, trainer_name, schedule_date, location, materials_note, participants_json, attendance_count, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(b.title).trim(),
      String(b.trainer_name || ''),
      String(b.schedule_date),
      String(b.location || ''),
      String(b.materials_note || ''),
      JSON.stringify(participants),
      Number(b.attendance_count || participants.length),
      String(b.status || 'Scheduled')
    );
  res.status(201).json(db.prepare('SELECT * FROM trainings WHERE id = ?').get(info.lastInsertRowid));
});

activitiesAndMoreRouter.get('/meetings', requireAuth, requirePermission('training_meetings', 'view'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM meetings ORDER BY meeting_date DESC, id DESC').all() as Record<string, any>[];
  res.json(rows.map((r) => ({ ...r, participants: JSON.parse(r.participants_json || '[]') })));
});

activitiesAndMoreRouter.post('/meetings', requireAuth, requirePermission('training_meetings', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  if (!b.title || !b.meeting_date) return res.status(400).json({ error: 'Meeting title and date are required.' });
  const participants = String(b.participants_text || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const info = db
    .prepare(
      `INSERT INTO meetings (title, meeting_date, location, agenda, participants_json, notes, decisions, action_items, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(b.title).trim(),
      String(b.meeting_date),
      String(b.location || ''),
      String(b.agenda || ''),
      JSON.stringify(participants),
      String(b.notes || ''),
      String(b.decisions || ''),
      String(b.action_items || ''),
      String(b.status || 'Scheduled')
    );
  res.status(201).json(db.prepare('SELECT * FROM meetings WHERE id = ?').get(info.lastInsertRowid));
});

// ================= CALENDAR (UNIFIED ORGANIZATIONAL EVENTS) =================
activitiesAndMoreRouter.get('/calendar', requireAuth, requirePermission('calendar', 'view'), (_req, res) => {
  const customEvents = db.prepare('SELECT id, title, event_type, start_date, end_date, location, description FROM calendar_events').all() as Record<string, any>[];
  const ijtimas = db.prepare('SELECT id, title, event_date AS start_date, event_date AS end_date, location FROM ijtimas').all() as Record<string, any>[];
  const qafilas = db.prepare('SELECT id, title, start_date, end_date, destination AS location FROM qafilas').all() as Record<string, any>[];
  const holidays = db.prepare('SELECT id, title, holiday_date AS start_date, holiday_date AS end_date, description FROM holidays').all() as Record<string, any>[];
  const trainings = db.prepare('SELECT id, title, schedule_date AS start_date, schedule_date AS end_date, location FROM trainings').all() as Record<string, any>[];
  const meetings = db.prepare('SELECT id, title, meeting_date AS start_date, meeting_date AS end_date, location FROM meetings').all() as Record<string, any>[];

  const unified: Record<string, any>[] = [
    ...customEvents.map((e) => ({ ...e, source: 'calendar' })),
    ...ijtimas.map((e) => ({ ...e, event_type: 'Weekly Ijtima', source: 'ijtima' })),
    ...qafilas.map((e) => ({ ...e, event_type: 'Qafila Schedule', source: 'qafila' })),
    ...holidays.map((e) => ({ ...e, event_type: 'Official Holiday', source: 'holiday' })),
    ...trainings.map((e) => ({ ...e, event_type: 'Training Program', source: 'training' })),
    ...meetings.map((e) => ({ ...e, event_type: 'Monthly Meeting', source: 'meeting' })),
  ];
  unified.sort((a, b) => String(a.start_date || '').localeCompare(String(b.start_date || '')));

  res.json(unified);
});

activitiesAndMoreRouter.post('/calendar', requireAuth, requirePermission('calendar', 'create'), (req: AuthenticatedRequest, res) => {
  const { title, event_type, start_date, end_date, location, description } = req.body || {};
  if (!title || !start_date) return res.status(400).json({ error: 'Event title and date are required.' });
  const info = db
    .prepare(
      `INSERT INTO calendar_events (title, event_type, start_date, end_date, location, description, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(title).trim(),
      String(event_type || 'Important Event'),
      String(start_date),
      String(end_date || start_date),
      String(location || ''),
      String(description || ''),
      req.user!.id
    );
  res.status(201).json(db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(info.lastInsertRowid));
});

// ================= DOCUMENT MANAGEMENT =================
activitiesAndMoreRouter.get('/documents', requireAuth, requirePermission('documents', 'view'), (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT d.id, d.title, d.category, d.employee_id, d.file_name, d.mime_type, d.file_size, d.access_level, d.created_at,
              u.full_name AS uploaded_by_name, e.full_name AS employee_name
       FROM documents d
       LEFT JOIN users u ON u.id = d.uploaded_by
       LEFT JOIN employees e ON e.id = d.employee_id
       ORDER BY d.id DESC`
    )
    .all() as Record<string, any>[];

  const isHrOrAdmin = ['super_admin', 'central_admin', 'reza_hr_admin'].includes(req.user!.role_slug);
  const visible = rows.filter((doc) => {
    if (isHrOrAdmin) return true;
    if (doc.access_level === 'HR Only') return false;
    if (doc.access_level === 'Owner Only') {
      return doc.employee_id === req.user!.employee_id;
    }
    return true;
  });
  res.json(visible);
});

activitiesAndMoreRouter.post(
  '/documents',
  requireAuth,
  requirePermission('documents', 'create'),
  upload.single('file'),
  (req: AuthenticatedRequest, res) => {
    if (!req.file) return res.status(400).json({ error: 'Please select a valid file (PDF, image, CSV, XLSX).' });
    const { title, category, employee_id, access_level } = req.body || {};
    const info = db
      .prepare(
        `INSERT INTO documents (title, category, employee_id, file_name, mime_type, file_size, stored_path, access_level, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        String(title || req.file.originalname).trim(),
        String(category || 'Official Document'),
        employee_id ? Number(employee_id) : req.user!.employee_id,
        req.file.originalname,
        req.file.mimetype,
        req.file.size,
        req.file.filename,
        String(access_level || 'Internal'),
        req.user!.id
      );
    logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPLOAD_DOCUMENT',
      module: 'documents',
      recordId: info.lastInsertRowid as number,
      after: { title: title || req.file.originalname, file_name: req.file.originalname },
      ipAddress: req.ip,
    });
    res.status(201).json(db.prepare('SELECT * FROM documents WHERE id = ?').get(info.lastInsertRowid));
  }
);

activitiesAndMoreRouter.get('/documents/:id/download', requireAuth, requirePermission('documents', 'view'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as Record<string, any> | undefined;
  if (!doc) return res.status(404).json({ error: 'Document not found.' });

  const isHrOrAdmin = ['super_admin', 'central_admin', 'reza_hr_admin'].includes(req.user!.role_slug);
  if (!isHrOrAdmin && doc.access_level === 'HR Only') return res.status(403).json({ error: 'Access denied.' });
  if (!isHrOrAdmin && doc.access_level === 'Owner Only' && doc.employee_id !== req.user!.employee_id) {
    return res.status(403).json({ error: 'Access denied.' });
  }

  const resolved = path.resolve(uploadDir, path.basename(String(doc.stored_path)));
  if (!resolved.startsWith(uploadDir + path.sep) || !fs.existsSync(resolved)) {
    return res.status(404).json({ error: 'Stored file not found.' });
  }
  res.setHeader('Content-Type', doc.mime_type);
  res.setHeader('Content-Disposition', `inline; filename="${String(doc.file_name).replace(/"/g, '')}"`);
  fs.createReadStream(resolved).pipe(res);
});

activitiesAndMoreRouter.delete('/documents/:id', requireAuth, requirePermission('documents', 'delete'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as Record<string, any> | undefined;
  if (!doc) return res.status(404).json({ error: 'Document not found.' });
  const resolved = path.resolve(uploadDir, path.basename(String(doc.stored_path)));
  if (resolved.startsWith(uploadDir + path.sep) && fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
  }
  db.prepare('DELETE FROM documents WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ================= FEEDBACK & WELFARE =================
activitiesAndMoreRouter.get('/feedbacks', requireAuth, requirePermission('feedback_welfare', 'view'), (req: AuthenticatedRequest, res) => {
  const isManager = hasPermission(req.user!, 'feedback_welfare', 'approve') || req.user!.role_slug === 'super_admin';
  const rows = db
    .prepare(
      `SELECT f.*, CASE WHEN f.is_anonymous = 1 THEN 'Anonymous' ELSE COALESCE(e.full_name, 'Staff Member') END AS author_name,
              u.full_name AS responder_name
       FROM feedbacks f
       LEFT JOIN employees e ON e.id = f.employee_id
       LEFT JOIN users u ON u.id = f.responded_by
       ${isManager ? '' : 'WHERE f.employee_id = ?'}
       ORDER BY f.id DESC`
    )
    .all(...(isManager ? [] : [req.user!.employee_id || -1]));
  res.json(rows);
});

activitiesAndMoreRouter.post('/feedbacks', requireAuth, requirePermission('feedback_welfare', 'create'), (req: AuthenticatedRequest, res) => {
  const { kind, subject, message, is_anonymous } = req.body || {};
  if (!subject || !message) return res.status(400).json({ error: 'Subject and message are required.' });
  const info = db
    .prepare(
      `INSERT INTO feedbacks (employee_id, kind, subject, message, is_anonymous, status)
       VALUES (?, ?, ?, ?, ?, 'Open')`
    )
    .run(req.user!.employee_id, String(kind || 'Feedback'), String(subject).trim(), String(message).trim(), is_anonymous ? 1 : 0);
  res.status(201).json(db.prepare('SELECT * FROM feedbacks WHERE id = ?').get(info.lastInsertRowid));
});

activitiesAndMoreRouter.put('/feedbacks/:id', requireAuth, requirePermission('feedback_welfare', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { status, response_text } = req.body || {};
  db.prepare(
    `UPDATE feedbacks SET status = ?, response_text = ?, responded_by = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(String(status || 'Resolved'), String(response_text || ''), req.user!.id, id);
  res.json(db.prepare('SELECT * FROM feedbacks WHERE id = ?').get(id));
});

activitiesAndMoreRouter.get('/welfare', requireAuth, requirePermission('feedback_welfare', 'view'), (req: AuthenticatedRequest, res) => {
  const allowedEmpIds = getAuthorizedEmployeeIds(req.user!);
  const where = allowedEmpIds !== null ? `WHERE w.employee_id IN (${allowedEmpIds.map(() => '?').join(',')})` : '';
  const rows = db
    .prepare(
      `SELECT w.*, e.employee_code, e.full_name AS employee_name
       FROM welfare_requests w JOIN employees e ON e.id = w.employee_id
       ${where} ORDER BY w.id DESC`
    )
    .all(...(allowedEmpIds || []));
  res.json(rows);
});

activitiesAndMoreRouter.post('/welfare', requireAuth, requirePermission('feedback_welfare', 'create'), (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  const employeeId = req.user!.scope_level === 'self' ? req.user!.employee_id : Number(b.employee_id || req.user!.employee_id);
  if (!employeeId || !b.reason) return res.status(400).json({ error: 'Employee and reason are required.' });
  const trackingId = generateTrackingId('WLF');
  const info = db
    .prepare(
      `INSERT INTO welfare_requests (tracking_id, employee_id, request_type, amount_requested, reason, status)
       VALUES (?, ?, ?, ?, ?, 'Pending')`
    )
    .run(trackingId, employeeId, String(b.request_type || 'Medical Assistance'), Number(b.amount_requested || 0), String(b.reason).trim());
  res.status(201).json(db.prepare('SELECT * FROM welfare_requests WHERE id = ?').get(info.lastInsertRowid));
});

activitiesAndMoreRouter.put('/welfare/:id', requireAuth, requirePermission('feedback_welfare', 'approve'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { status, amount_approved, reviewer_comment } = req.body || {};
  db.prepare(
    `UPDATE welfare_requests SET status = ?, amount_approved = ?, reviewer_comment = ?, reviewed_by = ? WHERE id = ?`
  ).run(String(status || 'Approved'), Number(amount_approved || 0), String(reviewer_comment || ''), req.user!.id, id);
  res.json(db.prepare('SELECT * FROM welfare_requests WHERE id = ?').get(id));
});

// ================= NOTIFICATION CENTER =================
activitiesAndMoreRouter.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT * FROM notifications WHERE user_id = ? OR user_id IS NULL ORDER BY id DESC LIMIT 100`
    )
    .all(req.user!.id);
  res.json(rows);
});

activitiesAndMoreRouter.post('/notifications', requireAuth, requirePermission('notifications', 'create'), (req: AuthenticatedRequest, res) => {
  const { user_id, type, title, message, priority } = req.body || {};
  if (!title || !message) return res.status(400).json({ error: 'Title and message are required.' });
  createNotification({
    userId: user_id ? Number(user_id) : null,
    type: String(type || 'Important Announcement'),
    title: String(title).trim(),
    message: String(message).trim(),
    priority: (priority as 'Normal' | 'High' | 'Urgent') || 'Normal',
  });
  res.status(201).json({ ok: true });
});

activitiesAndMoreRouter.put('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND (user_id = ? OR user_id IS NULL)').run(
    Number(req.params.id),
    req.user!.id
  );
  res.json({ ok: true });
});

activitiesAndMoreRouter.post('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? OR user_id IS NULL').run(req.user!.id);
  res.json({ ok: true });
});

// ================= EXECUTIVE DASHBOARD & ANALYTICS =================
activitiesAndMoreRouter.get('/dashboard/summary', requireAuth, (req: AuthenticatedRequest, res) => {
  const allowedEmpIds = getAuthorizedEmployeeIds(req.user!);
  const empFilter = allowedEmpIds !== null ? `AND id IN (${allowedEmpIds.map(() => '?').join(',')})` : '';
  const empParams = allowedEmpIds || [];
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);

  const totalEmployees = (db.prepare(`SELECT COUNT(*) as c FROM employees WHERE employment_status != 'Archived' ${empFilter}`).get(...empParams) as { c: number }).c;
  const activeEmployees = (db.prepare(`SELECT COUNT(*) as c FROM employees WHERE employment_status = 'Active' ${empFilter}`).get(...empParams) as { c: number }).c;

  const attFilter = allowedEmpIds !== null ? `AND employee_id IN (${allowedEmpIds.map(() => '?').join(',')})` : '';
  const presentToday = (db.prepare(`SELECT COUNT(*) as c FROM attendance WHERE attendance_date = ? AND status IN ('Present', 'Late', 'Early Leave') ${attFilter}`).get(today, ...empParams) as { c: number }).c;
  const absentToday = (db.prepare(`SELECT COUNT(*) as c FROM attendance WHERE attendance_date = ? AND status = 'Absent' ${attFilter}`).get(today, ...empParams) as { c: number }).c;
  const lateToday = (db.prepare(`SELECT COUNT(*) as c FROM attendance WHERE attendance_date = ? AND status = 'Late' ${attFilter}`).get(today, ...empParams) as { c: number }).c;

  const pendingApplications = (db.prepare(`SELECT COUNT(*) as c FROM applications WHERE status = 'Pending' ${attFilter}`).get(...empParams) as { c: number }).c;
  const totalLeaveRequests = (db.prepare(`SELECT COUNT(*) as c FROM leave_requests WHERE 1=1 ${attFilter}`).get(...empParams) as { c: number }).c;

  const canViewSalary = hasPermission(req.user!, 'salary', 'view');
  const salarySummary = canViewSalary
    ? (db.prepare(`SELECT COALESCE(SUM(net_salary), 0) as total_net, COUNT(*) as slips FROM salaries WHERE period_month = ? ${attFilter}`).get(month, ...empParams) as { total_net: number; slips: number })
    : { total_net: null, slips: 0 };

  const actStats = db
    .prepare(
      `SELECT COUNT(*) as total_logs, COALESCE(SUM(target_count), 0) as total_target, COALESCE(SUM(achieved_count), 0) as total_achieved
       FROM activity_logs WHERE report_date LIKE ?`
    )
    .get(`${month}%`) as { total_logs: number; total_target: number; total_achieved: number };

  const totalQafila = (db.prepare('SELECT COUNT(*) as c FROM qafilas').get() as { c: number }).c;
  const totalIjtima = (db.prepare('SELECT COUNT(*) as c FROM ijtimas').get() as { c: number }).c;
  const pendingTasks = (db.prepare(`SELECT COUNT(*) as c FROM tasks WHERE status IN ('Pending', 'In Progress')`).get() as { c: number }).c;

  // Real chart series: Attendance by date (last 14 days present in DB)
  const attendanceTrend = db
    .prepare(
      `SELECT attendance_date AS date,
              SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present,
              SUM(CASE WHEN status = 'Late' THEN 1 ELSE 0 END) AS late,
              SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) AS absent
       FROM attendance WHERE 1=1 ${attFilter}
       GROUP BY attendance_date ORDER BY attendance_date DESC LIMIT 14`
    )
    .all(...empParams)
    .reverse();

  // Real chart series: Activity Category Achievement vs Target
  const activityPerformance = db
    .prepare(
      `SELECT ac.name, COALESCE(SUM(al.target_count), 0) AS target, COALESCE(SUM(al.achieved_count), 0) AS achieved
       FROM activity_categories ac
       LEFT JOIN activity_logs al ON al.category_id = ac.id
       WHERE ac.is_active = 1
       GROUP BY ac.id ORDER BY ac.sort_order ASC LIMIT 12`
    )
    .all();

  // Real chart series: Org unit headcount breakdown
  const departmentDistribution = db
    .prepare(
      `SELECT COALESCE(o.name, 'Unassigned') AS name, COUNT(e.id) AS count
       FROM employees e LEFT JOIN org_units o ON o.id = e.department_id
       WHERE e.employment_status != 'Archived' ${allowedEmpIds !== null ? `AND e.id IN (${allowedEmpIds.map(() => '?').join(',')})` : ''}
       GROUP BY o.name ORDER BY count DESC LIMIT 8`
    )
    .all(...empParams);

  const targetAchievementPct =
    actStats.total_target > 0 ? Math.round((actStats.total_achieved / actStats.total_target) * 100) : 0;

  res.json({
    month,
    kpis: {
      totalEmployees,
      activeEmployees,
      presentToday,
      absentToday,
      lateToday,
      pendingApplications,
      totalLeaveRequests,
      monthlySalaryTotal: salarySummary.total_net,
      monthlySalarySlips: salarySummary.slips,
      totalActivities: actStats.total_logs,
      monthlyTarget: actStats.total_target,
      monthlyAchieved: actStats.total_achieved,
      targetAchievementPct,
      totalQafila,
      totalIjtima,
      pendingTasks,
    },
    charts: {
      attendanceTrend,
      activityPerformance,
      departmentDistribution,
    },
  });
});

// ================= SERVER-SIDE GEMINI AI ASSISTANT =================
activitiesAndMoreRouter.post('/ai/analyze', requireAuth, requirePermission('ai', 'view'), aiLimiter, async (req: AuthenticatedRequest, res) => {
  const question = String(req.body?.question || '').trim();
  const language = String(req.body?.language || 'en');
  if (!question) return res.status(400).json({ error: 'Please enter a question for the AI Assistant.' });

  const settings = db.prepare('SELECT ai_enabled, organization_name, app_name FROM system_settings WHERE id = 1').get() as
    | { ai_enabled: number; organization_name: string; app_name: string }
    | undefined;
  if (settings && !settings.ai_enabled) {
    return res.status(403).json({ error: 'AI Assistant is currently disabled in Admin Settings.' });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return res.status(503).json({
      error: 'GEMINI_API_KEY is not configured in server environment secrets. Please configure it in Settings > Secrets.',
    });
  }

  // Build strictly authorized, verifiable database context based on caller's RBAC & org scope
  const allowedEmpIds = getAuthorizedEmployeeIds(req.user!);
  const empFilter = allowedEmpIds !== null ? `AND id IN (${allowedEmpIds.map(() => '?').join(',')})` : '';
  const attFilter = allowedEmpIds !== null ? `AND employee_id IN (${allowedEmpIds.map(() => '?').join(',')})` : '';
  const empParams = allowedEmpIds || [];
  const month = new Date().toISOString().slice(0, 7);

  const employees = db
    .prepare(
      `SELECT e.employee_code, e.full_name, e.designation, e.employment_status,
              d.name AS department, z.name AS zone, ds.name AS district
       FROM employees e
       LEFT JOIN org_units d ON d.id = e.department_id
       LEFT JOIN org_units z ON z.id = e.zone_id
       LEFT JOIN org_units ds ON ds.id = e.district_id
       WHERE e.employment_status != 'Archived' ${empFilter} LIMIT 200`
    )
    .all(...empParams);

  const attendanceSummary = db
    .prepare(
      `SELECT e.employee_code, e.full_name,
              COUNT(a.id) AS total_days,
              SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present_days,
              SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END) AS late_days,
              SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absent_days
       FROM attendance a JOIN employees e ON e.id = a.employee_id
       WHERE a.attendance_date LIKE ? ${attFilter}
       GROUP BY a.employee_id`
    )
    .all(`${month}%`, ...empParams);

  const activityByOrg = db
    .prepare(
      `SELECT COALESCE(o.name, 'Unassigned') AS org_unit, o.level_type,
              ac.name AS category,
              SUM(al.target_count) AS target,
              SUM(al.achieved_count) AS achieved,
              SUM(al.participants_count) AS participants
       FROM activity_logs al
       JOIN activity_categories ac ON ac.id = al.category_id
       LEFT JOIN org_units o ON o.id = al.org_unit_id
       GROUP BY o.id, ac.id LIMIT 150`
    )
    .all();

  const qafilaStats = db
    .prepare(
      `SELECT q.qafila_type, q.status, COUNT(*) AS count, SUM(q.participant_count) AS participants, SUM(q.duration_days) AS total_days
       FROM qafilas q GROUP BY q.qafila_type, q.status`
    )
    .all();

  const ijtimaStats = db
    .prepare(
      `SELECT i.ijtima_type, COUNT(*) AS count, SUM(i.participant_count) AS total_participants, AVG(i.participant_count) AS avg_participants
       FROM ijtimas i GROUP BY i.ijtima_type`
    )
    .all();

  const taskSummary = db
    .prepare(`SELECT status, priority, COUNT(*) AS count FROM tasks GROUP BY status, priority`)
    .all();

  // Never include sensitive payroll data unless user explicitly has salary:view permission
  const canViewSalary = hasPermission(req.user!, 'salary', 'view');
  const salaryStats = canViewSalary
    ? db
        .prepare(
          `SELECT period_month, COUNT(*) AS employee_count, SUM(net_salary) AS total_net, SUM(bonus) AS total_bonus, SUM(deductions) AS total_deductions
           FROM salaries WHERE 1=1 ${attFilter} GROUP BY period_month ORDER BY period_month DESC LIMIT 6`
        )
        .all(...empParams)
    : 'REDACTED_UNAUTHORIZED';

  const contextPayload = {
    currentMonth: month,
    userRole: req.user!.role_name,
    scopeLevel: req.user!.scope_level,
    counts: {
      employees: employees.length,
      attendanceRecordsThisMonth: attendanceSummary.length,
    },
    employees,
    attendanceThisMonth: attendanceSummary,
    activitiesByOrgAndCategory: activityByOrg,
    qafilaStats,
    ijtimaStats,
    taskSummary,
    salarySummary: salaryStats,
  };

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    const langHint =
      language === 'bn'
        ? 'Respond in clear, professional Bengali (বাংলা).'
        : language === 'ur'
          ? 'Respond in clear, professional Urdu (اردو).'
          : 'Respond in clear, concise executive English.';

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Authorized Database Snapshot (JSON):\n${JSON.stringify(contextPayload)}\n\nUser Question: ${question}`,
      config: {
        systemInstruction: `You are the analytical AI Assistant inside REZA MANAGEMENT SYSTEM (RMS) for ${settings?.organization_name || 'Reza Management'}.
STRICT RULES:
1. Answer ONLY using the verifiable database records provided in the Authorized Database Snapshot JSON.
2. NEVER invent, guess, or hallucinate employee names, numbers, salaries, attendance counts, districts, or targets that are not in the JSON.
3. If the database snapshot has 0 records for the asked topic, clearly state that no records exist yet in the database and guide the user on which module to enter data into.
4. Cite concrete numbers, IDs, or names from the JSON when making analytical claims.
5. Respect data isolation: if salarySummary says REDACTED_UNAUTHORIZED, state that financial data is restricted for the current role.
6. ${langHint}`,
      },
    });

    logAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'AI_QUERY',
      module: 'ai',
      after: { question: question.slice(0, 200) },
      ipAddress: req.ip,
    });

    res.json({
      answer: response.text || 'No analytical output was generated.',
      verifiedSources: {
        employeesCount: employees.length,
        attendanceCount: attendanceSummary.length,
        activityGroups: activityByOrg.length,
        qafilaGroups: qafilaStats.length,
        ijtimaGroups: ijtimaStats.length,
        salaryIncluded: canViewSalary,
      },
    });
  } catch (err: any) {
    console.error('Gemini AI error:', err);
    res.status(502).json({
      error: err?.message || 'AI Assistant could not complete the request. Verify GEMINI_API_KEY in Settings > Secrets.',
    });
  }
});

import React, { useEffect, useState } from 'react';
import { Building2, CalendarDays, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AuthUser, Employee, OrgUnit } from '../types';

interface OrgAndTasksModuleProps {
  mode: 'organization' | 'tasks' | 'calendar' | 'training_meetings';
  user: AuthUser;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const ORG_LEVELS = ['Central', 'Department', 'Division', 'Zone', 'District', 'Upazila', 'Union', 'Local Unit'];

export const OrgAndTasksModule: React.FC<OrgAndTasksModuleProps> = ({ mode, user, onNotify }) => {
  const [orgUnits, setOrgUnits] = useState<OrgUnit[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [trainings, setTrainings] = useState<any[]>([]);
  const [meetings, setMeetings] = useState<any[]>([]);

  const [orgForm, setOrgForm] = useState({
    name: '',
    code: '',
    level_type: 'Department',
    custom_level: '',
    parent_id: '',
    nigran_employee_id: '',
    description: '',
  });

  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    assignee_employee_id: '',
    org_unit_id: '',
    deadline: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    priority: 'Medium',
    target_period: 'Monthly',
    target_value: 10,
  });

  const [eventForm, setEventForm] = useState({
    title: '',
    event_type: 'Important Event',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    location: '',
    description: '',
  });

  const [tmTab, setTmTab] = useState<'trainings' | 'meetings'>('trainings');
  const [trainingForm, setTrainingForm] = useState({
    title: '',
    trainer_name: '',
    schedule_date: new Date().toISOString().slice(0, 10),
    location: '',
    materials_note: '',
    participants_text: '',
  });
  const [meetingForm, setMeetingForm] = useState({
    title: '',
    meeting_date: new Date().toISOString().slice(0, 10),
    location: '',
    agenda: '',
    participants_text: '',
    notes: '',
    decisions: '',
    action_items: '',
  });

  async function loadAll() {
    try {
      const [units, emps] = await Promise.all([
        apiFetch<OrgUnit[]>('/org-units').catch(() => []),
        apiFetch<Employee[]>('/employees').catch(() => []),
      ]);
      setOrgUnits(units);
      setEmployees(emps);
      if (mode === 'tasks') setTasks(await apiFetch<any[]>('/tasks'));
      if (mode === 'calendar') setEvents(await apiFetch<any[]>('/calendar'));
      if (mode === 'training_meetings') {
        const [tr, mt] = await Promise.all([apiFetch<any[]>('/trainings'), apiFetch<any[]>('/meetings')]);
        setTrainings(tr);
        setMeetings(mt);
      }
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load data.', 'error');
    }
  }

  useEffect(() => {
    loadAll();
  }, [mode]);

  // ==================== ORGANIZATION TREE ====================
  if (mode === 'organization') {
    const canCreate = user.role_slug === 'super_admin' || user.permissions?.organization?.create;
    const canDelete = user.role_slug === 'super_admin' || user.permissions?.organization?.delete;

    async function handleCreateOrg(e: React.FormEvent) {
      e.preventDefault();
      try {
        await apiFetch('/org-units', {
          method: 'POST',
          body: JSON.stringify({
            ...orgForm,
            level_type: orgForm.level_type === 'Custom' ? orgForm.custom_level || 'Custom Unit' : orgForm.level_type,
          }),
        });
        onNotify('Organizational unit created.');
        setOrgForm({ name: '', code: '', level_type: 'Department', custom_level: '', parent_id: '', nigran_employee_id: '', description: '' });
        loadAll();
      } catch (err: any) {
        onNotify(err?.message || 'Failed to create unit.', 'error');
      }
    }

    function renderTree(parentId: number | null, depth = 0): React.ReactNode {
      const children = orgUnits.filter((u) => (u.parent_id ?? null) === parentId);
      if (children.length === 0) return null;
      return (
        <div className={depth > 0 ? 'ms-6 ps-4 border-s border-slate-200 dark:border-slate-800 space-y-2 mt-2' : 'space-y-2'}>
          {children.map((unit) => (
            <div key={unit.id}>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <Building2 className="w-3.5 h-3.5 text-[#0F5132]" />
                    <span>{unit.name}</span>
                    <span className="text-xs font-mono-num font-normal text-slate-400">· {unit.code}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {unit.level_type}
                    {unit.nigran_name ? ` · Nigran: ${unit.nigran_name}` : ''}
                    {unit.description ? ` · ${unit.description}` : ''}
                  </div>
                </div>
                {canDelete && (
                  <button
                    onClick={async () => {
                      await apiFetch(`/org-units/${unit.id}`, { method: 'DELETE' });
                      onNotify('Unit removed.');
                      loadAll();
                    }}
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                    title="Delete Unit"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {renderTree(unit.id, depth + 1)}
            </div>
          ))}
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            Organizational Structure & Hierarchy Tree
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Central → Department → Division → Zone → District → Upazila → Union → Local Unit (or custom levels)
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canCreate && (
            <form onSubmit={handleCreateOrg} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 h-fit">
              <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-[#0F5132]" /> Add Organizational Unit
              </h3>
              <input
                required
                placeholder="Unit Name (e.g. Dhaka Zone, Finance Dept) *"
                value={orgForm.name}
                onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={orgForm.level_type}
                  onChange={(e) => setOrgForm({ ...orgForm, level_type: e.target.value })}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {ORG_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                  <option value="Custom">Custom Level...</option>
                </select>
                <input
                  placeholder="Code (auto if blank)"
                  value={orgForm.code}
                  onChange={(e) => setOrgForm({ ...orgForm, code: e.target.value })}
                  className="px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              {orgForm.level_type === 'Custom' && (
                <input
                  required
                  placeholder="Custom Level Name *"
                  value={orgForm.custom_level}
                  onChange={(e) => setOrgForm({ ...orgForm, custom_level: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              )}
              <select
                value={orgForm.parent_id}
                onChange={(e) => setOrgForm({ ...orgForm, parent_id: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Root Level (No Parent)</option>
                {orgUnits.map((u) => (
                  <option key={u.id} value={u.id}>{u.level_type}: {u.name}</option>
                ))}
              </select>
              <select
                value={orgForm.nigran_employee_id}
                onChange={(e) => setOrgForm({ ...orgForm, nigran_employee_id: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Assign Nigran / Unit Head (Optional)</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>
                ))}
              </select>
              <input
                placeholder="Description / Jurisdiction Notes"
                value={orgForm.description}
                onChange={(e) => setOrgForm({ ...orgForm, description: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
                Create Organizational Unit
              </button>
            </form>
          )}

          <div className={`${canCreate ? 'lg:col-span-8' : 'lg:col-span-12'} p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900`}>
            <h3 className="font-display font-bold text-sm mb-4">Interactive Hierarchy Tree ({orgUnits.length} units)</h3>
            {orgUnits.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                No organizational units defined yet. Create your Central office, Departments, Divisions, Zones, and Districts to enable hierarchical RBAC isolation.
              </div>
            ) : (
              renderTree(null)
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== TASKS & TARGETS ====================
  if (mode === 'tasks') {
    const canCreateTask = user.role_slug === 'super_admin' || user.permissions?.tasks?.create;
    async function handleCreateTask(e: React.FormEvent) {
      e.preventDefault();
      try {
        await apiFetch('/tasks', { method: 'POST', body: JSON.stringify(taskForm) });
        onNotify('Task and target assigned.');
        setTaskForm((f) => ({ ...f, title: '', description: '' }));
        loadAll();
      } catch (err: any) {
        onNotify(err?.message || 'Failed to create task.', 'error');
      }
    }

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">Task & Target Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Assign tasks with deadlines, priorities, and measurable Daily/Weekly/Monthly/Quarterly/Annual targets
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canCreateTask && (
            <form onSubmit={handleCreateTask} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 h-fit">
              <h3 className="font-display font-bold text-sm">Create Task / Target</h3>
              <input
                required
                placeholder="Task Title *"
                value={taskForm.title}
                onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <textarea
                rows={2}
                placeholder="Instructions & Deliverables"
                value={taskForm.description}
                onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <select
                value={taskForm.assignee_employee_id}
                onChange={(e) => setTaskForm({ ...taskForm, assignee_employee_id: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Assign Employee</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="date"
                  value={taskForm.deadline}
                  onChange={(e) => setTaskForm({ ...taskForm, deadline: e.target.value })}
                  className="px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <select
                  value={taskForm.priority}
                  onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Low">Low Priority</option>
                  <option value="Medium">Medium Priority</option>
                  <option value="High">High Priority</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={taskForm.target_period}
                  onChange={(e) => setTaskForm({ ...taskForm, target_period: e.target.value })}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Daily">Daily Target</option>
                  <option value="Weekly">Weekly Target</option>
                  <option value="Monthly">Monthly Target</option>
                  <option value="Quarterly">Quarterly Target</option>
                  <option value="Annual">Annual Target</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={taskForm.target_value}
                  onChange={(e) => setTaskForm({ ...taskForm, target_value: Number(e.target.value) })}
                  placeholder="Target Value"
                  className="px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
                Assign Task
              </button>
            </form>
          )}

          <div className={`${canCreateTask ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-3`}>
            {tasks.length === 0 ? (
              <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-slate-400 text-xs">
                No tasks or targets assigned yet.
              </div>
            ) : (
              tasks.map((tk) => {
                const pct = tk.target_value > 0 ? Math.min(100, Math.round((tk.achieved_value / tk.target_value) * 100)) : 0;
                return (
                  <div key={tk.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1 flex-1">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                        <span>{tk.title}</span>
                        <span className="text-xs font-normal text-slate-400">· {tk.priority} · {tk.target_period}</span>
                      </div>
                      <div className="text-xs text-slate-500">
                        Assignee: {tk.assignee_name || 'Unassigned'} · Deadline: <span className="font-mono-num">{tk.deadline || '—'}</span>
                      </div>
                      {tk.target_value > 0 && (
                        <div className="pt-1 max-w-sm">
                          <div className="flex justify-between text-[11px] font-mono-num text-slate-500 mb-1">
                            <span>Progress: {tk.achieved_value} / {tk.target_value}</span>
                            <span>{pct}%</span>
                          </div>
                          <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div className="h-full bg-[#0F5132]" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={tk.status}
                        onChange={async (e) => {
                          await apiFetch(`/tasks/${tk.id}`, {
                            method: 'PUT',
                            body: JSON.stringify({
                              status: e.target.value,
                              achieved_value: e.target.value === 'Completed' ? tk.target_value : tk.achieved_value,
                            }),
                          });
                          loadAll();
                        }}
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      >
                        <option value="Pending">Pending</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Submitted">Submitted</option>
                        <option value="Completed">Completed</option>
                      </select>
                      {tk.status === 'Completed' && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== UNIFIED CALENDAR ====================
  if (mode === 'calendar') {
    async function handleCreateEvent(e: React.FormEvent) {
      e.preventDefault();
      try {
        await apiFetch('/calendar', { method: 'POST', body: JSON.stringify(eventForm) });
        onNotify('Event added to organizational calendar.');
        setEventForm((f) => ({ ...f, title: '', location: '', description: '' }));
        loadAll();
      } catch (err: any) {
        onNotify(err?.message || 'Failed to add event.', 'error');
      }
    }

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            Smart Organizational Calendar
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Unified timeline aggregating Weekly Ijtima, Qafila schedules, Holidays, Meetings, Trainings, and custom events
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleCreateEvent} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 h-fit">
            <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
              <CalendarDays className="w-4 h-4 text-[#0F5132]" /> Schedule Calendar Event
            </h3>
            <input
              required
              placeholder="Event Title *"
              value={eventForm.title}
              onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={eventForm.event_type}
              onChange={(e) => setEventForm({ ...eventForm, event_type: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Important Event">Important Event</option>
              <option value="Weekly Ijtima">Weekly Ijtima</option>
              <option value="Monthly Meeting">Monthly Meeting</option>
              <option value="Training Program">Training Program</option>
              <option value="Qafila Schedule">Qafila Schedule</option>
              <option value="Official Holiday">Official Holiday</option>
            </select>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="date"
                required
                value={eventForm.start_date}
                onChange={(e) => setEventForm({ ...eventForm, start_date: e.target.value, end_date: e.target.value })}
                className="px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="date"
                required
                value={eventForm.end_date}
                onChange={(e) => setEventForm({ ...eventForm, end_date: e.target.value })}
                className="px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <input
              placeholder="Location"
              value={eventForm.location}
              onChange={(e) => setEventForm({ ...eventForm, location: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
              Add to Calendar
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            {events.length === 0 ? (
              <div className="p-10 text-center text-slate-400 text-xs">
                No upcoming events. Schedule events here or add Ijtima, Qafila, Holidays, or Meetings.
              </div>
            ) : (
              events.map((ev, idx) => (
                <div key={`${ev.source}-${ev.id}-${idx}`} className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-medium text-[#0F5132] dark:text-emerald-400">{ev.event_type}</div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-white">{ev.title}</div>
                    {ev.location && <div className="text-xs text-slate-400">{ev.location}</div>}
                  </div>
                  <div className="text-end font-mono-num text-xs text-slate-500 shrink-0">
                    {ev.start_date}{ev.end_date && ev.end_date !== ev.start_date ? ` → ${ev.end_date}` : ''}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== TRAINING & MEETINGS ====================
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">Training & Meeting Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Training schedules, trainer rosters, meeting agendas, decisions, and action items
          </p>
        </div>
        <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(['trainings', 'meetings'] as const).map((k) => (
            <button
              key={k}
              onClick={() => setTmTab(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize ${
                tmTab === k ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
              }`}
            >
              {k}
            </button>
          ))}
        </div>
      </div>

      {tmTab === 'trainings' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/trainings', { method: 'POST', body: JSON.stringify(trainingForm) });
              onNotify('Training program scheduled.');
              setTrainingForm({ title: '', trainer_name: '', schedule_date: new Date().toISOString().slice(0, 10), location: '', materials_note: '', participants_text: '' });
              loadAll();
            }}
            className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 h-fit"
          >
            <h3 className="font-display font-bold text-sm">Schedule Training Program</h3>
            <input required placeholder="Training Title *" value={trainingForm.title} onChange={(e) => setTrainingForm({ ...trainingForm, title: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input placeholder="Trainer Name" value={trainingForm.trainer_name} onChange={(e) => setTrainingForm({ ...trainingForm, trainer_name: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input type="date" required value={trainingForm.schedule_date} onChange={(e) => setTrainingForm({ ...trainingForm, schedule_date: e.target.value })} className="w-full px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input placeholder="Location" value={trainingForm.location} onChange={(e) => setTrainingForm({ ...trainingForm, location: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input placeholder="Participants (comma separated)" value={trainingForm.participants_text} onChange={(e) => setTrainingForm({ ...trainingForm, participants_text: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">Save Training</button>
          </form>
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            {trainings.length === 0 ? (
              <div className="p-10 text-center text-slate-400 text-xs">No training sessions scheduled yet.</div>
            ) : (
              trainings.map((tr) => (
                <div key={tr.id} className="p-4 flex justify-between items-start gap-4">
                  <div>
                    <div className="font-semibold text-sm">{tr.title}</div>
                    <div className="text-xs text-slate-500">Trainer: {tr.trainer_name || '—'} · Location: {tr.location || '—'}</div>
                    <div className="text-xs text-slate-400 mt-0.5">Participants: {tr.attendance_count}</div>
                  </div>
                  <div className="font-mono-num text-xs text-slate-400">{tr.schedule_date}</div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/meetings', { method: 'POST', body: JSON.stringify(meetingForm) });
              onNotify('Meeting record saved.');
              setMeetingForm({ title: '', meeting_date: new Date().toISOString().slice(0, 10), location: '', agenda: '', participants_text: '', notes: '', decisions: '', action_items: '' });
              loadAll();
            }}
            className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 h-fit"
          >
            <h3 className="font-display font-bold text-sm">Schedule / Log Meeting</h3>
            <input required placeholder="Meeting Title *" value={meetingForm.title} onChange={(e) => setMeetingForm({ ...meetingForm, title: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input type="date" required value={meetingForm.meeting_date} onChange={(e) => setMeetingForm({ ...meetingForm, meeting_date: e.target.value })} className="w-full px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input placeholder="Agenda" value={meetingForm.agenda} onChange={(e) => setMeetingForm({ ...meetingForm, agenda: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <textarea rows={2} placeholder="Decisions & Action Items" value={meetingForm.decisions} onChange={(e) => setMeetingForm({ ...meetingForm, decisions: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">Save Meeting</button>
          </form>
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            {meetings.length === 0 ? (
              <div className="p-10 text-center text-slate-400 text-xs">No meetings logged yet.</div>
            ) : (
              meetings.map((mt) => (
                <div key={mt.id} className="p-4 flex justify-between items-start gap-4">
                  <div>
                    <div className="font-semibold text-sm">{mt.title}</div>
                    <div className="text-xs text-slate-500">Agenda: {mt.agenda || '—'}</div>
                    {mt.decisions && <div className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">Decisions: {mt.decisions}</div>}
                  </div>
                  <div className="font-mono-num text-xs text-slate-400">{mt.meeting_date}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Check, FileSpreadsheet, Plus, Settings2, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { exportToExcel } from '../lib/exports';
import type { AuthUser, Employee, LanguageCode, OrgUnit } from '../types';

interface ActivitiesOpsModuleProps {
  mode: 'activities' | 'qafila' | 'ijtima';
  user: AuthUser;
  language: LanguageCode;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const ActivitiesOpsModule: React.FC<ActivitiesOpsModuleProps> = ({ mode, user, language, onNotify }) => {
  const [categories, setCategories] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [qafilas, setQafilas] = useState<any[]>([]);
  const [ijtimas, setIjtimas] = useState<any[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [orgUnits, setOrgUnits] = useState<OrgUnit[]>([]);
  const [showCatManager, setShowCatManager] = useState(false);

  const [logForm, setLogForm] = useState({
    category_id: '',
    employee_id: user.employee_id ? String(user.employee_id) : '',
    org_unit_id: user.scope_org_unit_id ? String(user.scope_org_unit_id) : '',
    period_type: 'Monthly',
    report_date: new Date().toISOString().slice(0, 10),
    target_count: 100,
    achieved_count: 0,
    participants_count: 0,
    notes: '',
  });

  const [newCatForm, setNewCatForm] = useState({
    name: '',
    name_bn: '',
    name_ur: '',
    default_monthly_target: 0,
    description: '',
  });

  const [qafilaForm, setQafilaForm] = useState({
    title: '',
    qafila_type: 'Three-Day',
    leader_employee_id: '',
    org_unit_id: '',
    destination: '',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    members_text: '',
    participant_count: 5,
    achievement_notes: '',
  });

  const [ijtimaForm, setIjtimaForm] = useState({
    title: '',
    ijtima_type: 'Weekly',
    event_date: new Date().toISOString().slice(0, 10),
    event_time: '19:30',
    location: '',
    org_unit_id: '',
    responsible_employee_id: '',
    participant_count: 0,
    attendance_count: 0,
    tilawat_details: '',
    naat_details: '',
    bayan_details: '',
    dua_details: '',
    status: 'Scheduled',
  });

  const canManageCategories = user.role_slug === 'super_admin' || user.permissions?.admin?.manage_settings;
  const canApproveAct = user.role_slug === 'super_admin' || user.permissions?.activities?.approve;
  const canApproveQafila = user.role_slug === 'super_admin' || user.permissions?.qafila?.approve;

  async function loadAll() {
    try {
      const [emps, units] = await Promise.all([
        apiFetch<Employee[]>('/employees').catch(() => []),
        apiFetch<OrgUnit[]>('/org-units').catch(() => []),
      ]);
      setEmployees(emps);
      setOrgUnits(units);

      if (mode === 'activities') {
        const [cats, lgs] = await Promise.all([
          apiFetch<any[]>('/activity-categories'),
          apiFetch<any[]>('/activity-logs'),
        ]);
        setCategories(cats);
        setLogs(lgs);
        if (!logForm.category_id && cats.length > 0) {
          setLogForm((f) => ({ ...f, category_id: String(cats[0].id) }));
        }
      } else if (mode === 'qafila') {
        setQafilas(await apiFetch<any[]>('/qafilas'));
      } else if (mode === 'ijtima') {
        setIjtimas(await apiFetch<any[]>('/ijtimas'));
      }
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load operational records.', 'error');
    }
  }

  useEffect(() => {
    loadAll();
  }, [mode]);

  function getCategoryLabel(cat: any) {
    if (language === 'bn' && cat.name_bn) return cat.name_bn;
    if (language === 'ur' && cat.name_ur) return cat.name_ur;
    return cat.name;
  }

  async function handleLogActivity(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/activity-logs', { method: 'POST', body: JSON.stringify(logForm) });
      onNotify('Operational activity report recorded.');
      setLogForm((f) => ({ ...f, achieved_count: 0, participants_count: 0, notes: '' }));
      loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to record activity.', 'error');
    }
  }

  async function handleRenameCategory(cat: any, updates: Record<string, any>) {
    try {
      await apiFetch(`/activity-categories/${cat.id}`, { method: 'PUT', body: JSON.stringify(updates) });
      onNotify('Activity category configuration updated.');
      loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Update failed.', 'error');
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/activity-categories', { method: 'POST', body: JSON.stringify(newCatForm) });
      onNotify('Custom activity category added.');
      setNewCatForm({ name: '', name_bn: '', name_ur: '', default_monthly_target: 0, description: '' });
      loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to add category.', 'error');
    }
  }

  async function handleCreateQafila(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/qafilas', { method: 'POST', body: JSON.stringify(qafilaForm) });
      onNotify('Qafila registered.');
      setQafilaForm((f) => ({ ...f, title: '', destination: '', members_text: '', achievement_notes: '' }));
      loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to register Qafila.', 'error');
    }
  }

  async function handleCreateIjtima(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/ijtimas', { method: 'POST', body: JSON.stringify(ijtimaForm) });
      onNotify('Ijtima event recorded.');
      setIjtimaForm((f) => ({
        ...f,
        title: '',
        location: '',
        tilawat_details: '',
        naat_details: '',
        bayan_details: '',
        dua_details: '',
      }));
      loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to register Ijtima.', 'error');
    }
  }

  // ==================== 12 CONFIGURABLE ACTIVITIES ====================
  if (mode === 'activities') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              Reza Operational Activities (12 Configurable Categories)
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Smart target tracking, automatic achievement %, zone/district rollups, and Super Admin category customization
            </p>
          </div>
          <div className="flex items-center gap-2">
            {canManageCategories && (
              <button
                onClick={() => setShowCatManager((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg"
              >
                <Settings2 className="w-3.5 h-3.5" /> {showCatManager ? 'Close Configurator' : 'Configure 12 Categories'}
              </button>
            )}
            <button
              onClick={() => exportToExcel(logs, 'RMS-Activities-Report')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel
            </button>
          </div>
        </div>

        {/* Category Progress Cards (12 configurable categories) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {categories
            .filter((c) => c.is_active)
            .map((cat) => {
              const catLogs = logs.filter((l) => l.category_id === cat.id);
              const totalTarget = catLogs.reduce((s, l) => s + Number(l.target_count || 0), 0);
              const totalAchieved = catLogs.reduce((s, l) => s + Number(l.achieved_count || 0), 0);
              const pct = totalTarget > 0 ? Math.min(100, Math.round((totalAchieved / totalTarget) * 100)) : 0;
              return (
                <div key={cat.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <div className="flex items-center justify-between text-xs text-slate-400 font-mono-num">
                    <span>{cat.code}</span>
                    <span>{pct}%</span>
                  </div>
                  <div className="mt-1 font-semibold text-sm text-slate-900 dark:text-white truncate">
                    {getCategoryLabel(cat)}
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[#0F5132] dark:bg-emerald-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] font-mono-num text-slate-500">
                    <span>Achieved: {totalAchieved}</span>
                    <span>Target: {totalTarget}</span>
                  </div>
                </div>
              );
            })}
        </div>

        {/* Super Admin Category Configurator */}
        {showCatManager && canManageCategories && (
          <div className="p-5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 space-y-4">
            <h3 className="font-display font-bold text-sm">Configure Activity Categories (Editable Labels & Targets)</h3>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {categories.map((cat) => (
                <div key={cat.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-xs border-b border-slate-100 dark:border-slate-800 pb-2">
                  <span className="sm:col-span-1 font-mono-num text-slate-400">{cat.code}</span>
                  <input
                    defaultValue={cat.name}
                    onBlur={(e) => e.target.value !== cat.name && handleRenameCategory(cat, { name: e.target.value })}
                    className="sm:col-span-3 px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    placeholder="English Name"
                  />
                  <input
                    defaultValue={cat.name_bn}
                    onBlur={(e) => e.target.value !== cat.name_bn && handleRenameCategory(cat, { name_bn: e.target.value })}
                    className="sm:col-span-3 px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    placeholder="বাংলা নাম"
                  />
                  <input
                    defaultValue={cat.name_ur}
                    onBlur={(e) => e.target.value !== cat.name_ur && handleRenameCategory(cat, { name_ur: e.target.value })}
                    className="sm:col-span-3 px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    placeholder="اردو نام"
                  />
                  <button
                    type="button"
                    onClick={() => handleRenameCategory(cat, { is_active: !cat.is_active })}
                    className={`sm:col-span-2 px-2 py-1.5 rounded font-medium ${
                      cat.is_active ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {cat.is_active ? 'Active' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddCategory} className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2">
              <input
                required
                placeholder="New Category (EN)"
                value={newCatForm.name}
                onChange={(e) => setNewCatForm({ ...newCatForm, name: e.target.value })}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder="Bengali Label (বাংলা)"
                value={newCatForm.name_bn}
                onChange={(e) => setNewCatForm({ ...newCatForm, name_bn: e.target.value })}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder="Urdu Label (اردو)"
                value={newCatForm.name_ur}
                onChange={(e) => setNewCatForm({ ...newCatForm, name_ur: e.target.value })}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button type="submit" className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
                Add Custom Category
              </button>
            </form>
          </div>
        )}

        {/* Activity Entry & Logs */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleLogActivity} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 h-fit">
            <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#0F5132]" /> Log Activity Achievement
            </h3>
            <select
              required
              value={logForm.category_id}
              onChange={(e) => setLogForm({ ...logForm, category_id: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {categories.filter((c) => c.is_active).map((c) => (
                <option key={c.id} value={c.id}>{c.code} — {getCategoryLabel(c)}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={logForm.period_type}
                onChange={(e) => setLogForm({ ...logForm, period_type: e.target.value })}
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Daily">Daily Report</option>
                <option value="Weekly">Weekly Report</option>
                <option value="Monthly">Monthly Report</option>
                <option value="Yearly">Yearly Report</option>
              </select>
              <input
                type="date"
                required
                value={logForm.report_date}
                onChange={(e) => setLogForm({ ...logForm, report_date: e.target.value })}
                className="px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <select
              value={logForm.org_unit_id}
              onChange={(e) => setLogForm({ ...logForm, org_unit_id: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">Select Zone / District / Department</option>
              {orgUnits.map((u) => (
                <option key={u.id} value={u.id}>{u.level_type}: {u.name}</option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Target</label>
                <input
                  type="number"
                  min={0}
                  value={logForm.target_count}
                  onChange={(e) => setLogForm({ ...logForm, target_count: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Achieved</label>
                <input
                  type="number"
                  min={0}
                  value={logForm.achieved_count}
                  onChange={(e) => setLogForm({ ...logForm, achieved_count: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Participants</label>
                <input
                  type="number"
                  min={0}
                  value={logForm.participants_count}
                  onChange={(e) => setLogForm({ ...logForm, participants_count: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="text-xs font-mono-num text-[#0F5132] dark:text-emerald-400">
              Auto Progress: {logForm.target_count > 0 ? Math.round((logForm.achieved_count / logForm.target_count) * 100) : 0}%
            </div>
            <textarea
              rows={2}
              placeholder="Field observations / notes"
              value={logForm.notes}
              onChange={(e) => setLogForm({ ...logForm, notes: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
              Submit Activity Report
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs">
                <tr>
                  <th className="px-4 py-3 text-start">Date & Period</th>
                  <th className="px-4 py-3 text-start">Activity & Org Unit</th>
                  <th className="px-4 py-3 text-end">Achieved / Target</th>
                  <th className="px-4 py-3 text-start">Status</th>
                  <th className="px-4 py-3 text-end">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400 text-xs">
                      No operational activity reports logged yet.
                    </td>
                  </tr>
                ) : (
                  logs.map((l) => {
                    const pct = l.target_count > 0 ? Math.round((l.achieved_count / l.target_count) * 100) : 0;
                    return (
                      <tr key={l.id}>
                        <td className="px-4 py-3 text-xs font-mono-num">
                          <div>{l.report_date}</div>
                          <div className="text-slate-400">{l.period_type}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-sm">{l.category_name}</div>
                          <div className="text-xs text-slate-400">{l.org_unit_name || 'Central'} · {l.participants_count} participants</div>
                        </td>
                        <td className="px-4 py-3 text-end font-mono-num text-xs">
                          <span className="font-semibold text-[#0F5132] dark:text-emerald-400">{l.achieved_count}</span> / {l.target_count} ({pct}%)
                        </td>
                        <td className="px-4 py-3 text-xs font-medium">{l.status}</td>
                        <td className="px-4 py-3 text-end">
                          {canApproveAct && l.status === 'Submitted' && (
                            <div className="inline-flex gap-1">
                              <button
                                onClick={async () => {
                                  await apiFetch(`/activity-logs/${l.id}/review`, { method: 'POST', body: JSON.stringify({ decision: 'Approved' }) });
                                  loadAll();
                                }}
                                className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                onClick={async () => {
                                  await apiFetch(`/activity-logs/${l.id}/review`, { method: 'POST', body: JSON.stringify({ decision: 'Rejected' }) });
                                  loadAll();
                                }}
                                className="p-1 text-red-600 hover:bg-red-50 rounded"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // ==================== QAFILA MANAGEMENT ====================
  if (mode === 'qafila') {
    const totalParticipants = qafilas.reduce((s, q) => s + Number(q.participant_count || 0), 0);
    const totalDays = qafilas.reduce((s, q) => s + Number(q.duration_days || 0), 0);
    const threeDayCount = qafilas.filter((q) => q.qafila_type === 'Three-Day').length;

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">Qafila Management</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Qafila registration, leaders, member rosters, duration analytics, and approval workflow
            </p>
          </div>
          <button
            onClick={() => exportToExcel(qafilas, 'RMS-Qafila-Report')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg self-start"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="text-xs text-slate-500">Total Qafila</div>
            <div className="text-2xl font-mono-num font-bold mt-1">{qafilas.length}</div>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="text-xs text-slate-500">Total Participants</div>
            <div className="text-2xl font-mono-num font-bold text-[#0F5132] dark:text-emerald-400 mt-1">{totalParticipants}</div>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="text-xs text-slate-500">Total Qafila Days</div>
            <div className="text-2xl font-mono-num font-bold mt-1">{totalDays}</div>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="text-xs text-slate-500">Three-Day / Long Duration</div>
            <div className="text-2xl font-mono-num font-bold mt-1">{threeDayCount} / {qafilas.length - threeDayCount}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleCreateQafila} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 h-fit">
            <h3 className="font-display font-bold text-sm">Register New Qafila</h3>
            <input
              required
              placeholder="Qafila Title *"
              value={qafilaForm.title}
              onChange={(e) => setQafilaForm({ ...qafilaForm, title: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={qafilaForm.qafila_type}
                onChange={(e) => setQafilaForm({ ...qafilaForm, qafila_type: e.target.value })}
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Three-Day">Three-Day</option>
                <option value="Twelve-Day">Twelve-Day</option>
                <option value="One-Month">One-Month</option>
                <option value="Special">Special Duration</option>
              </select>
              <input
                required
                placeholder="Destination *"
                value={qafilaForm.destination}
                onChange={(e) => setQafilaForm({ ...qafilaForm, destination: e.target.value })}
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="date"
                required
                value={qafilaForm.start_date}
                onChange={(e) => setQafilaForm({ ...qafilaForm, start_date: e.target.value })}
                className="px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="date"
                required
                value={qafilaForm.end_date}
                onChange={(e) => setQafilaForm({ ...qafilaForm, end_date: e.target.value })}
                className="px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <select
              value={qafilaForm.leader_employee_id}
              onChange={(e) => setQafilaForm({ ...qafilaForm, leader_employee_id: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">Select Qafila Leader</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name} ({e.employee_code})</option>)}
            </select>
            <select
              value={qafilaForm.org_unit_id}
              onChange={(e) => setQafilaForm({ ...qafilaForm, org_unit_id: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">Select District / Zone</option>
              {orgUnits.map((u) => <option key={u.id} value={u.id}>{u.level_type}: {u.name}</option>)}
            </select>
            <input
              placeholder="Member Names (comma separated)"
              value={qafilaForm.members_text}
              onChange={(e) => setQafilaForm({ ...qafilaForm, members_text: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="number"
              min={1}
              placeholder="Participant Count"
              value={qafilaForm.participant_count}
              onChange={(e) => setQafilaForm({ ...qafilaForm, participant_count: Number(e.target.value) })}
              className="w-full px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
              Submit Qafila Registration
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs">
                <tr>
                  <th className="px-4 py-3 text-start">Qafila & Destination</th>
                  <th className="px-4 py-3 text-start">Dates & Duration</th>
                  <th className="px-4 py-3 text-start">Leader / Unit</th>
                  <th className="px-4 py-3 text-end">Participants</th>
                  <th className="px-4 py-3 text-end">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {qafilas.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400 text-xs">No Qafila registered yet.</td>
                  </tr>
                ) : (
                  qafilas.map((q) => (
                    <tr key={q.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium">{q.title}</div>
                        <div className="text-xs text-slate-400">{q.qafila_type} · {q.destination}</div>
                      </td>
                      <td className="px-4 py-3 font-mono-num text-xs">
                        {q.start_date} → {q.end_date} ({q.duration_days}d)
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div>{q.leader_name || '—'}</div>
                        <div className="text-slate-400">{q.org_unit_name || 'Central'}</div>
                      </td>
                      <td className="px-4 py-3 text-end font-mono-num text-xs">{q.participant_count}</td>
                      <td className="px-4 py-3 text-end text-xs">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-semibold">{q.status}</span>
                          {canApproveQafila && q.status === 'Pending' && (
                            <>
                              <button
                                onClick={async () => {
                                  await apiFetch(`/qafilas/${q.id}/review`, { method: 'POST', body: JSON.stringify({ status: 'Approved' }) });
                                  loadAll();
                                }}
                                className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                onClick={async () => {
                                  await apiFetch(`/qafilas/${q.id}/review`, { method: 'POST', body: JSON.stringify({ status: 'Rejected' }) });
                                  loadAll();
                                }}
                                className="p-1 text-red-600 hover:bg-red-50 rounded"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // ==================== IJTIMA MANAGEMENT ====================
  const totalIjtimaParticipants = ijtimas.reduce((s, i) => s + Number(i.participant_count || 0), 0);
  const avgAttendance = ijtimas.length > 0 ? Math.round(totalIjtimaParticipants / ijtimas.length) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">Ijtima & Event Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Weekly, monthly, and special Ijtima schedules, program details (Tilawat, Naat, Bayan, Dua), and attendance analytics
          </p>
        </div>
        <button
          onClick={() => exportToExcel(ijtimas, 'RMS-Ijtima-Report')}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg self-start"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel
        </button>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Total Ijtima</div>
          <div className="text-2xl font-mono-num font-bold mt-1">{ijtimas.length}</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Total Participants</div>
          <div className="text-2xl font-mono-num font-bold text-[#0F5132] dark:text-emerald-400 mt-1">{totalIjtimaParticipants}</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Average Attendance</div>
          <div className="text-2xl font-mono-num font-bold mt-1">{avgAttendance}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleCreateIjtima} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 h-fit">
          <h3 className="font-display font-bold text-sm">Register Ijtima Event</h3>
          <input
            required
            placeholder="Ijtima Title *"
            value={ijtimaForm.title}
            onChange={(e) => setIjtimaForm({ ...ijtimaForm, title: e.target.value })}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={ijtimaForm.ijtima_type}
              onChange={(e) => setIjtimaForm({ ...ijtimaForm, ijtima_type: e.target.value })}
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Weekly">Weekly Ijtima</option>
              <option value="Monthly">Monthly Ijtima</option>
              <option value="Special">Special Ijtima</option>
            </select>
            <input
              type="date"
              required
              value={ijtimaForm.event_date}
              onChange={(e) => setIjtimaForm({ ...ijtimaForm, event_date: e.target.value })}
              className="px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="time"
              value={ijtimaForm.event_time}
              onChange={(e) => setIjtimaForm({ ...ijtimaForm, event_time: e.target.value })}
              className="px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              required
              placeholder="Location *"
              value={ijtimaForm.location}
              onChange={(e) => setIjtimaForm({ ...ijtimaForm, location: e.target.value })}
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="number"
              min={0}
              placeholder="Participant Count"
              value={ijtimaForm.participant_count}
              onChange={(e) => setIjtimaForm({ ...ijtimaForm, participant_count: Number(e.target.value) })}
              className="px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={ijtimaForm.status}
              onChange={(e) => setIjtimaForm({ ...ijtimaForm, status: e.target.value })}
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Scheduled">Scheduled</option>
              <option value="Completed">Completed</option>
            </select>
          </div>
          <input
            placeholder="Tilawat Details"
            value={ijtimaForm.tilawat_details}
            onChange={(e) => setIjtimaForm({ ...ijtimaForm, tilawat_details: e.target.value })}
            className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            placeholder="Naat / Manqabat Details"
            value={ijtimaForm.naat_details}
            onChange={(e) => setIjtimaForm({ ...ijtimaForm, naat_details: e.target.value })}
            className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            placeholder="Bayan Topic & Speaker"
            value={ijtimaForm.bayan_details}
            onChange={(e) => setIjtimaForm({ ...ijtimaForm, bayan_details: e.target.value })}
            className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            placeholder="Dua Details"
            value={ijtimaForm.dua_details}
            onChange={(e) => setIjtimaForm({ ...ijtimaForm, dua_details: e.target.value })}
            className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
            Save Ijtima Event
          </button>
        </form>

        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs">
              <tr>
                <th className="px-4 py-3 text-start">Event & Schedule</th>
                <th className="px-4 py-3 text-start">Location</th>
                <th className="px-4 py-3 text-start">Program (Tilawat / Bayan)</th>
                <th className="px-4 py-3 text-end">Participants</th>
                <th className="px-4 py-3 text-end">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ijtimas.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-400 text-xs">No Ijtima events registered yet.</td>
                </tr>
              ) : (
                ijtimas.map((ij) => (
                  <tr key={ij.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium">{ij.title}</div>
                      <div className="text-xs font-mono-num text-slate-400">
                        {ij.ijtima_type} · {ij.event_date} {ij.event_time}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">{ij.location}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {[ij.tilawat_details, ij.bayan_details].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-end font-mono-num text-xs font-semibold">{ij.participant_count}</td>
                    <td className="px-4 py-3 text-end text-xs font-medium">{ij.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

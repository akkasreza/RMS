import React, { useEffect, useState } from 'react';
import { Check, FileSpreadsheet, Plus, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { exportToExcel } from '../lib/exports';
import type { AuthUser, Employee } from '../types';

interface LeaveAndAppsModuleProps {
  mode: 'leave' | 'applications';
  user: AuthUser;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const LEAVE_TYPES = ['Annual Leave', 'Casual Leave', 'Sick Leave', 'Emergency Leave', 'Special Leave', 'Unpaid Leave'];
const PERMISSION_TYPES = [
  'Late Arrival Permission',
  'Early Departure Permission',
  'Short Leave',
  'Official Duty Permission',
  'Emergency Permission',
];
const APP_CATEGORIES = [
  'Leave',
  'Salary Advance',
  'Loan',
  'Transfer',
  'Permission',
  'Employee Information Update',
  'Welfare Assistance',
  'Other Requests',
];

export const LeaveAndAppsModule: React.FC<LeaveAndAppsModuleProps> = ({ mode, user, onNotify }) => {
  const [leaveRequests, setLeaveRequests] = useState<any[]>([]);
  const [balances, setBalances] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [reviewComment, setReviewComment] = useState<Record<number, string>>({});

  const [leaveForm, setLeaveForm] = useState({
    employee_id: user.employee_id ? String(user.employee_id) : '',
    request_kind: 'Leave',
    leave_type: 'Annual Leave',
    permission_type: 'Late Arrival Permission',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    start_time: '09:00',
    end_time: '11:00',
    reason: '',
  });

  const [appForm, setAppForm] = useState({
    employee_id: user.employee_id ? String(user.employee_id) : '',
    category: 'Salary Advance',
    subject: '',
    description: '',
  });

  const canApproveLeave = user.role_slug === 'super_admin' || user.permissions?.leave?.approve;
  const canApproveApps = user.role_slug === 'super_admin' || user.permissions?.applications?.approve;

  async function loadAll() {
    try {
      const qs = statusFilter !== 'all' ? `?status=${statusFilter}` : '';
      const [emps, lvs, bals, apps] = await Promise.all([
        apiFetch<Employee[]>('/employees').catch(() => []),
        mode === 'leave' ? apiFetch<any[]>(`/leave-requests${qs}`) : Promise.resolve([]),
        mode === 'leave' ? apiFetch<any[]>('/leave-balances') : Promise.resolve([]),
        mode === 'applications' ? apiFetch<any[]>(`/applications${qs}`) : Promise.resolve([]),
      ]);
      setEmployees(emps);
      setLeaveRequests(lvs);
      setBalances(bals);
      setApplications(apps);
      if (!leaveForm.employee_id && emps.length > 0) {
        const defaultId = String(user.employee_id || emps[0].id);
        setLeaveForm((f) => ({ ...f, employee_id: defaultId }));
        setAppForm((f) => ({ ...f, employee_id: defaultId }));
      }
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load requests.', 'error');
    }
  }

  useEffect(() => {
    loadAll();
  }, [mode, statusFilter]);

  async function submitLeave(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/leave-requests', { method: 'POST', body: JSON.stringify(leaveForm) });
      onNotify('Leave/Permission application submitted with unique tracking ID.');
      setLeaveForm((f) => ({ ...f, reason: '' }));
      loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Submission failed.', 'error');
    }
  }

  async function reviewLeave(id: number, decision: 'Approved' | 'Rejected') {
    try {
      await apiFetch(`/leave-requests/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, comment: reviewComment[id] || '' }),
      });
      onNotify(`Request ${decision}.`);
      loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Action failed.', 'error');
    }
  }

  async function submitApplication(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/applications', { method: 'POST', body: JSON.stringify(appForm) });
      onNotify('Application submitted with unique Tracking ID.');
      setAppForm((f) => ({ ...f, subject: '', description: '' }));
      loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Submission failed.', 'error');
    }
  }

  async function reviewApplication(id: number, decision: 'Approved' | 'Rejected') {
    try {
      await apiFetch(`/applications/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, comment: reviewComment[id] || '' }),
      });
      onNotify(`Application ${decision}.`);
      loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Action failed.', 'error');
    }
  }

  const computedDays = (() => {
    const s = new Date(leaveForm.start_date);
    const e = new Date(leaveForm.end_date || leaveForm.start_date);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 1;
    return Math.max(1, Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1);
  })();

  if (mode === 'leave') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              Leave & Permission Management
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Leave balances, automatic duration calculation, short permissions, and audited approvals
            </p>
          </div>
          <button
            onClick={() => exportToExcel(leaveRequests, 'RMS-Leave-Requests')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg self-start"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel
          </button>
        </div>

        {/* Leave Balances Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {balances.map((b) => (
            <div key={b.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">{b.leave_type}</div>
              <div className="mt-1 text-xl font-mono-num font-bold text-slate-900 dark:text-white">
                {b.remaining_days}
                <span className="text-xs font-normal text-slate-400"> / {b.annual_quota_days}d</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">Used: {b.used_days}d</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Submit Leave / Permission Form */}
          <form onSubmit={submitLeave} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3.5 h-fit">
            <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#0F5132]" /> New Leave / Permission Request
            </h3>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['Leave', 'Permission'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setLeaveForm({ ...leaveForm, request_kind: k })}
                  className={`py-1.5 text-xs font-medium rounded-md ${
                    leaveForm.request_kind === k
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Employee *</label>
              <select
                required
                value={leaveForm.employee_id}
                onChange={(e) => setLeaveForm({ ...leaveForm, employee_id: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Select Employee</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>
                ))}
              </select>
            </div>
            {leaveForm.request_kind === 'Leave' ? (
              <div>
                <label className="block text-xs text-slate-500 mb-1">Leave Type</label>
                <select
                  value={leaveForm.leave_type}
                  onChange={(e) => setLeaveForm({ ...leaveForm, leave_type: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {LEAVE_TYPES.map((lt) => <option key={lt} value={lt}>{lt}</option>)}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs text-slate-500 mb-1">Permission Type</label>
                <select
                  value={leaveForm.permission_type}
                  onChange={(e) => setLeaveForm({ ...leaveForm, permission_type: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {PERMISSION_TYPES.map((pt) => <option key={pt} value={pt}>{pt}</option>)}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Start Date</label>
                <input
                  type="date"
                  required
                  value={leaveForm.start_date}
                  onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">End Date</label>
                <input
                  type="date"
                  required
                  value={leaveForm.end_date}
                  onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            {leaveForm.request_kind === 'Leave' && (
              <div className="text-xs font-mono-num text-[#0F5132] dark:text-emerald-400">
                Calculated Duration: {computedDays} day(s)
              </div>
            )}
            <div>
              <label className="block text-xs text-slate-500 mb-1">Reason *</label>
              <textarea
                required
                rows={3}
                value={leaveForm.reason}
                onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                placeholder="State reason for leave or permission..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <button type="submit" className="w-full py-2.5 text-xs font-semibold text-white bg-[#0F5132] hover:bg-[#0c4228] rounded-lg">
              Submit Request
            </button>
          </form>

          {/* Requests Table */}
          <div className="lg:col-span-8 space-y-3">
            <div className="flex items-center gap-2">
              {['all', 'Pending', 'Approved', 'Rejected'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
                    statusFilter === st
                      ? 'bg-[#0F2942] text-white border-[#0F2942]'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {st === 'all' ? 'All' : st}
                </button>
              ))}
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs">
                  <tr>
                    <th className="px-4 py-3 text-start">Tracking ID</th>
                    <th className="px-4 py-3 text-start">Employee</th>
                    <th className="px-4 py-3 text-start">Type & Dates</th>
                    <th className="px-4 py-3 text-start">Status</th>
                    <th className="px-4 py-3 text-end">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {leaveRequests.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-400 text-xs">
                        No leave or permission requests found.
                      </td>
                    </tr>
                  ) : (
                    leaveRequests.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-mono-num text-xs font-semibold">{r.tracking_id}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{r.employee_name}</div>
                          <div className="text-xs text-slate-400">{r.reason}</div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-medium">{r.leave_type || r.permission_type}</div>
                          <div className="font-mono-num text-slate-400">
                            {r.start_date} → {r.end_date} ({r.duration_days}d)
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          <span
                            className={
                              r.status === 'Approved'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : r.status === 'Rejected'
                                  ? 'text-red-600'
                                  : 'text-amber-600'
                            }
                          >
                            {r.status}
                          </span>
                          {r.reviewer_comment && <div className="font-normal text-slate-400">{r.reviewer_comment}</div>}
                        </td>
                        <td className="px-4 py-3 text-end">
                          {canApproveLeave && r.status === 'Pending' && (
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                placeholder="Comment"
                                value={reviewComment[r.id] || ''}
                                onChange={(e) => setReviewComment({ ...reviewComment, [r.id]: e.target.value })}
                                className="w-28 px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                              />
                              <button
                                onClick={() => reviewLeave(r.id, 'Approved')}
                                className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded"
                                title="Approve"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => reviewLeave(r.id, 'Rejected')}
                                className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                                title="Reject"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Centralized Applications View
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
          Centralized Application & Request Center
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Submit, track by unique Tracking ID, and process official employee requests
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={submitApplication} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3.5 h-fit">
          <h3 className="font-display font-bold text-sm">Submit Official Application</h3>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Employee *</label>
            <select
              required
              value={appForm.employee_id}
              onChange={(e) => setAppForm({ ...appForm, employee_id: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">Select Employee</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Category</label>
            <select
              value={appForm.category}
              onChange={(e) => setAppForm({ ...appForm, category: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {APP_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Subject *</label>
            <input
              required
              value={appForm.subject}
              onChange={(e) => setAppForm({ ...appForm, subject: e.target.value })}
              placeholder="Brief subject line"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Details *</label>
            <textarea
              required
              rows={4}
              value={appForm.description}
              onChange={(e) => setAppForm({ ...appForm, description: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <button type="submit" className="w-full py-2.5 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
            Submit Application
          </button>
        </form>

        <div className="lg:col-span-8 space-y-3">
          <div className="flex items-center gap-2">
            {['all', 'Pending', 'Approved', 'Rejected'].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
                  statusFilter === st
                    ? 'bg-[#0F2942] text-white border-[#0F2942]'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {st === 'all' ? 'All' : st}
              </button>
            ))}
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs">
                <tr>
                  <th className="px-4 py-3 text-start">Tracking ID</th>
                  <th className="px-4 py-3 text-start">Applicant</th>
                  <th className="px-4 py-3 text-start">Category & Subject</th>
                  <th className="px-4 py-3 text-start">Status</th>
                  <th className="px-4 py-3 text-end">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {applications.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400 text-xs">
                      No applications submitted yet.
                    </td>
                  </tr>
                ) : (
                  applications.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3 font-mono-num text-xs font-semibold text-[#0F5132] dark:text-emerald-400">
                        {a.tracking_id}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{a.employee_name}</div>
                        <div className="text-xs font-mono-num text-slate-400">{a.employee_code}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs text-slate-400">{a.category}</div>
                        <div className="font-medium">{a.subject}</div>
                        <div className="text-xs text-slate-500 line-clamp-1">{a.description}</div>
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        <span
                          className={
                            a.status === 'Approved'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : a.status === 'Rejected'
                                ? 'text-red-600'
                                : 'text-amber-600'
                          }
                        >
                          {a.status}
                        </span>
                        {a.reviewer_comment && <div className="font-normal text-slate-400">{a.reviewer_comment}</div>}
                      </td>
                      <td className="px-4 py-3 text-end">
                        {canApproveApps && a.status === 'Pending' && (
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              placeholder="Note"
                              value={reviewComment[a.id] || ''}
                              onChange={(e) => setReviewComment({ ...reviewComment, [a.id]: e.target.value })}
                              className="w-24 px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                            <button
                              onClick={() => reviewApplication(a.id, 'Approved')}
                              className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => reviewApplication(a.id, 'Rejected')}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

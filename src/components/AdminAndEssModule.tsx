import React, { useEffect, useState } from 'react';
import {
  Activity,
  Database,
  Download,
  FileText,
  KeyRound,
  Lock,
  Package,
  Plus,
  ShieldCheck,
  Smartphone,
  Upload,
  UserCheck,
} from 'lucide-react';
import { apiFetch, downloadProtectedFile } from '../lib/api';
import { generateSalarySlipPdf } from '../lib/exports';
import type { AuthUser, BrandingSettings, Employee, OrgUnit } from '../types';

interface AdminAndEssModuleProps {
  mode: 'ess' | 'security' | 'admin';
  user: AuthUser;
  branding: BrandingSettings;
  onBrandingUpdated: (b: BrandingSettings) => void;
  onRefreshUser: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const AdminAndEssModule: React.FC<AdminAndEssModuleProps> = ({
  mode,
  user,
  branding,
  onBrandingUpdated,
  onRefreshUser,
  onNotify,
}) => {
  // ESS State
  const [myAttendance, setMyAttendance] = useState<any[]>([]);
  const [myLeaves, setMyLeaves] = useState<any[]>([]);
  const [mySalaries, setMySalaries] = useState<any[]>([]);
  const [myTasks, setMyTasks] = useState<any[]>([]);
  const [myApps, setMyApps] = useState<any[]>([]);

  // Security / 2FA State
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [twoFaQr, setTwoFaQr] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [twoFaCode, setTwoFaCode] = useState('');

  // Admin Panel State
  const [adminTab, setAdminTab] = useState<'branding' | 'roles' | 'users' | 'audit' | 'monitoring' | 'deliverables' | 'backup'>('branding');
  const [settingsForm, setSettingsForm] = useState<BrandingSettings>(branding);
  const [rolesData, setRolesData] = useState<{ modules: string[]; actions: string[]; roles: any[] }>({
    modules: [],
    actions: [],
    roles: [],
  });
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [newRoleForm, setNewRoleForm] = useState({ name: '', description: '', scope_level: 'district' });
  const [usersList, setUsersList] = useState<any[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [orgUnits, setOrgUnits] = useState<OrgUnit[]>([]);
  const [newUserForm, setNewUserForm] = useState({
    full_name: '',
    email: '',
    password: '',
    role_id: '',
    employee_id: '',
    scope_org_unit_id: '',
  });
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [monitoring, setMonitoring] = useState<any | null>(null);
  const [budgetForm, setBudgetForm] = useState({
    storage_alert_mb: 512,
    daily_requests_alert: 10000,
    active_users_alert: 500,
    monthly_budget_usd: 50,
    alert_email: '',
    alerts_enabled: true,
  });
  const [deliverables, setDeliverables] = useState<{ items: any[]; androidApkNote?: string }>({ items: [] });

  useEffect(() => {
    setSettingsForm(branding);
  }, [branding]);

  async function loadEss() {
    try {
      const [att, lv, sal, tsk, app] = await Promise.all([
        apiFetch<any[]>('/attendance').catch(() => []),
        apiFetch<any[]>('/leave-balances').catch(() => []),
        apiFetch<any[]>('/salaries').catch(() => []),
        apiFetch<any[]>('/tasks').catch(() => []),
        apiFetch<any[]>('/applications').catch(() => []),
      ]);
      setMyAttendance(att.slice(0, 10));
      setMyLeaves(lv);
      setMySalaries(sal.slice(0, 6));
      setMyTasks(tsk.slice(0, 8));
      setMyApps(app.slice(0, 8));
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load self-service data.', 'error');
    }
  }

  async function loadAdmin() {
    try {
      const [rData, usrs, emps, units, aud, mon, deliv] = await Promise.all([
        apiFetch<{ modules: string[]; actions: string[]; roles: any[] }>('/admin/roles'),
        apiFetch<any[]>('/admin/users').catch(() => []),
        apiFetch<Employee[]>('/employees').catch(() => []),
        apiFetch<OrgUnit[]>('/org-units').catch(() => []),
        apiFetch<any[]>(`/admin/audit-logs${auditSearch ? `?q=${encodeURIComponent(auditSearch)}` : ''}`),
        apiFetch<any>('/admin/monitoring').catch(() => null),
        apiFetch<{ items: any[]; androidApkNote?: string }>('/admin/deliverables').catch(() => ({ items: [] })),
      ]);
      setRolesData(rData);
      if (!selectedRoleId && rData.roles.length > 0) setSelectedRoleId(rData.roles[0].id);
      setUsersList(usrs);
      setEmployees(emps);
      setOrgUnits(units);
      setAuditLogs(aud);
      if (mon) {
        setMonitoring(mon);
        if (mon.budget) {
          setBudgetForm({
            storage_alert_mb: mon.budget.storage_alert_mb ?? 512,
            daily_requests_alert: mon.budget.daily_requests_alert ?? 10000,
            active_users_alert: mon.budget.active_users_alert ?? 500,
            monthly_budget_usd: mon.budget.monthly_budget_usd ?? 50,
            alert_email: mon.budget.alert_email || '',
            alerts_enabled: Boolean(mon.budget.alerts_enabled),
          });
        }
      }
      setDeliverables(deliv);
      if (!newUserForm.role_id && rData.roles.length > 0) {
        const empRole = rData.roles.find((r) => r.slug === 'employee') || rData.roles[0];
        setNewUserForm((f) => ({ ...f, role_id: String(empRole.id) }));
      }
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load admin console.', 'error');
    }
  }

  async function saveBudgetAlerts(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/admin/monitoring/budget', {
        method: 'PUT',
        body: JSON.stringify(budgetForm),
      });
      onNotify('Usage monitoring and budget alert thresholds updated.');
      loadAdmin();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to save budget alert settings.', 'error');
    }
  }

  useEffect(() => {
    if (mode === 'ess') loadEss();
    if (mode === 'admin') loadAdmin();
  }, [mode]);

  // ==================== EMPLOYEE SELF SERVICE (ESS) ====================
  if (mode === 'ess') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            {branding.hr_department_name || 'REZA HR DEPARTMENT'} — Employee Self Service
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Personal dashboard for {user.full_name} ({user.email}) · Role: {user.role_name}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <h3 className="font-display font-bold text-sm">My Leave Balances</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {myLeaves.map((l) => (
                <div key={l.id} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                  <div className="text-xs text-slate-500 truncate">{l.leave_type}</div>
                  <div className="text-lg font-mono-num font-bold mt-0.5">
                    {l.remaining_days}<span className="text-xs font-normal text-slate-400">/{l.annual_quota_days}d</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <h3 className="font-display font-bold text-sm">My Recent Salary Slips</h3>
            {mySalaries.length === 0 ? (
              <p className="text-xs text-slate-400">No salary slips issued for your linked employee profile yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {mySalaries.map((s) => (
                  <div key={s.id} className="py-2 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-mono-num font-semibold">{s.period_month}</span>
                      <span className="text-slate-400"> · {s.payment_status}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono-num font-bold text-[#0F5132] dark:text-emerald-400">
                        {Number(s.net_salary).toLocaleString()}
                      </span>
                      <button
                        onClick={() => generateSalarySlipPdf(s, branding)}
                        className="inline-flex items-center gap-1 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <FileText className="w-3 h-3" /> PDF
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-6 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <h3 className="font-display font-bold text-sm">Recent Attendance History</h3>
            {myAttendance.length === 0 ? (
              <p className="text-xs text-slate-400">No attendance entries recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {myAttendance.map((a) => (
                  <div key={a.id} className="py-2 flex items-center justify-between">
                    <span className="font-mono-num">{a.attendance_date}</span>
                    <span>{a.status}</span>
                    <span className="font-mono-num text-slate-400">
                      {a.check_in_time || '—'} → {a.check_out_time || '—'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-6 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <h3 className="font-display font-bold text-sm">Assigned Tasks & Application Status</h3>
            {myTasks.length === 0 && myApps.length === 0 ? (
              <p className="text-xs text-slate-400">No active tasks or applications.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {myTasks.map((tk) => (
                  <div key={`t-${tk.id}`} className="py-2 flex justify-between">
                    <span>Task: {tk.title}</span>
                    <span className="font-medium text-[#0F5132] dark:text-emerald-400">{tk.status}</span>
                  </div>
                ))}
                {myApps.map((ap) => (
                  <div key={`a-${ap.id}`} className="py-2 flex justify-between">
                    <span>{ap.tracking_id} — {ap.subject}</span>
                    <span className="font-medium">{ap.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== PROFILE & 2FA SECURITY ====================
  if (mode === 'security') {
    return (
      <div className="space-y-6 max-w-4xl">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            Account Security & Two-Factor Authentication
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {user.full_name} · {user.email} · Role: {user.role_name}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (pwForm.newPassword !== pwForm.confirm) return onNotify('New passwords do not match.', 'error');
              try {
                await apiFetch('/auth/change-password', {
                  method: 'POST',
                  body: JSON.stringify({ currentPassword: pwForm.currentPassword, newPassword: pwForm.newPassword }),
                });
                onNotify('Password updated securely with scrypt hashing.');
                setPwForm({ currentPassword: '', newPassword: '', confirm: '' });
              } catch (err: any) {
                onNotify(err?.message || 'Password update failed.', 'error');
              }
            }}
            className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3.5"
          >
            <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-[#0F5132]" /> Change Password
            </h3>
            <input
              type="password"
              required
              placeholder="Current Password"
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="New Password (min 8 characters)"
              value={pwForm.newPassword}
              onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="Confirm New Password"
              value={pwForm.confirm}
              onChange={(e) => setPwForm({ ...pwForm, confirm: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
              Update Password
            </button>
          </form>

          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0F5132]" /> Two-Factor Authentication (TOTP)
            </h3>
            <p className="text-xs text-slate-500">
              Status: <strong className={user.totp_enabled ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'}>
                {user.totp_enabled ? 'Enabled' : 'Disabled'}
              </strong>
            </p>
            {user.totp_enabled ? (
              <button
                onClick={async () => {
                  await apiFetch('/auth/2fa/disable', { method: 'POST' });
                  onNotify('Two-Factor Authentication disabled.');
                  onRefreshUser();
                }}
                className="px-4 py-2 text-xs font-medium text-red-600 border border-red-200 dark:border-red-900 rounded-lg"
              >
                Disable 2FA
              </button>
            ) : !twoFaQr ? (
              <button
                onClick={async () => {
                  const res = await apiFetch<{ secret: string; qrDataUrl: string }>('/auth/2fa/setup', { method: 'POST' });
                  setTwoFaQr(res);
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F2942] rounded-lg"
              >
                Initialize Authenticator QR
              </button>
            ) : (
              <div className="space-y-3">
                <img src={twoFaQr.qrDataUrl} alt="TOTP 2FA QR Code" className="w-40 h-40 rounded-lg border p-1 bg-white" />
                <div className="text-[11px] font-mono-num text-slate-500 break-all">Secret: {twoFaQr.secret}</div>
                <div className="flex gap-2">
                  <input
                    maxLength={6}
                    placeholder="Enter 6-digit code"
                    value={twoFaCode}
                    onChange={(e) => setTwoFaCode(e.target.value.replace(/\D/g, ''))}
                    className="flex-1 px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button
                    onClick={async () => {
                      try {
                        await apiFetch('/auth/2fa/verify', { method: 'POST', body: JSON.stringify({ code: twoFaCode }) });
                        onNotify('2FA verified and enabled.');
                        setTwoFaQr(null);
                        setTwoFaCode('');
                        onRefreshUser();
                      } catch (err: any) {
                        onNotify(err?.message || 'Invalid code.', 'error');
                      }
                    }}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg"
                  >
                    Verify
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== SUPER ADMIN CONTROL PANEL ====================
  const activeRole = rolesData.roles.find((r) => r.id === selectedRoleId);

  function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      return onNotify('Logo image must be under 1MB.', 'error');
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSettingsForm((s) => ({ ...s, logo_data_url: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
  }

  async function saveBranding(e: React.FormEvent) {
    e.preventDefault();
    try {
      const updated = await apiFetch<BrandingSettings>('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(settingsForm),
      });
      onBrandingUpdated(updated);
      onNotify('Branding and system configuration saved.');
    } catch (err: any) {
      onNotify(err?.message || 'Failed to save settings.', 'error');
    }
  }

  async function togglePermission(mod: string, act: string) {
    if (!activeRole || activeRole.slug === 'super_admin') return;
    const nextPerms = {
      ...activeRole.permissions,
      [mod]: {
        ...(activeRole.permissions?.[mod] || {}),
        [act]: !activeRole.permissions?.[mod]?.[act],
      },
    };
    try {
      await apiFetch(`/admin/roles/${activeRole.id}`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: nextPerms }),
      });
      loadAdmin();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to update role permission.', 'error');
    }
  }

  async function handleRestoreBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      await apiFetch('/admin/restore', { method: 'POST', body: JSON.stringify(json) });
      onNotify('Database restored atomically from backup file.');
      loadAdmin();
    } catch (err: any) {
      onNotify(err?.message || 'Restore failed.', 'error');
    } finally {
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            Super Admin Control Panel
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Configure organization branding, RBAC roles & permissions, user accounts, audit logs, and database backup/restore
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
          {(
            [
              ['branding', 'Branding & System'],
              ['roles', 'RBAC Roles'],
              ['users', 'Users'],
              ['audit', 'Audit Logs'],
              ['monitoring', 'Usage & Alerts'],
              ['deliverables', 'Android & Packages'],
              ['backup', 'Backup & Restore'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setAdminTab(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                adminTab === k ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: BRANDING & SYSTEM */}
      {adminTab === 'branding' && (
        <form onSubmit={saveBranding} className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5 max-w-4xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Product Name</label>
              <input value={settingsForm.app_name} onChange={(e) => setSettingsForm({ ...settingsForm, app_name: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">HR Department Name</label>
              <input value={settingsForm.hr_department_name} onChange={(e) => setSettingsForm({ ...settingsForm, hr_department_name: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Organization Name (Configurable)</label>
              <input value={settingsForm.organization_name} onChange={(e) => setSettingsForm({ ...settingsForm, organization_name: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Custom Organization Logo</label>
              <div className="flex items-center gap-2">
                <input type="file" accept="image/*" onChange={handleLogoUpload} className="text-xs flex-1" />
                {settingsForm.logo_data_url && (
                  <button type="button" onClick={() => setSettingsForm({ ...settingsForm, logo_data_url: '' })} className="text-xs text-red-600">Reset</button>
                )}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Official Report Header</label>
              <input value={settingsForm.report_header} onChange={(e) => setSettingsForm({ ...settingsForm, report_header: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Login Subtitle</label>
              <input value={settingsForm.login_subtitle} onChange={(e) => setSettingsForm({ ...settingsForm, login_subtitle: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Primary Color</label>
                <input type="color" value={settingsForm.primary_color} onChange={(e) => setSettingsForm({ ...settingsForm, primary_color: e.target.value })} className="w-full h-9 rounded border" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Secondary</label>
                <input type="color" value={settingsForm.secondary_color} onChange={(e) => setSettingsForm({ ...settingsForm, secondary_color: e.target.value })} className="w-full h-9 rounded border" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Gold Accent</label>
                <input type="color" value={settingsForm.accent_color} onChange={(e) => setSettingsForm({ ...settingsForm, accent_color: e.target.value })} className="w-full h-9 rounded border" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Session Timeout (Minutes)</label>
              <input type="number" min={15} max={1440} value={settingsForm.session_timeout_minutes} onChange={(e) => setSettingsForm({ ...settingsForm, session_timeout_minutes: Number(e.target.value) })} className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
          </div>
          <div className="flex flex-wrap gap-6 pt-2 text-xs">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={Boolean(settingsForm.ai_enabled)} onChange={(e) => setSettingsForm({ ...settingsForm, ai_enabled: e.target.checked ? 1 : 0 })} />
              Enable Server-Side AI Assistant
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={Boolean(settingsForm.anonymous_feedback_enabled)} onChange={(e) => setSettingsForm({ ...settingsForm, anonymous_feedback_enabled: e.target.checked ? 1 : 0 })} />
              Allow Anonymous Employee Feedback
            </label>
          </div>
          <button type="submit" className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
            Save Brand & System Settings
          </button>
        </form>
      )}

      {/* TAB 2: RBAC ROLES & PERMISSIONS */}
      {adminTab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5">
              <h3 className="font-display font-bold text-xs text-slate-500 mb-2">System & Custom Roles</h3>
              {rolesData.roles.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setSelectedRoleId(r.id)}
                  className={`w-full text-start px-3 py-2 rounded-lg text-xs flex items-center justify-between ${
                    selectedRoleId === r.id
                      ? 'bg-[#0F5132] text-white font-semibold'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span>{r.name}</span>
                  <span className="opacity-70">{r.scope_level}</span>
                </button>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch('/admin/roles', { method: 'POST', body: JSON.stringify(newRoleForm) });
                  onNotify('Custom role created.');
                  setNewRoleForm({ name: '', description: '', scope_level: 'district' });
                  loadAdmin();
                } catch (err: any) {
                  onNotify(err?.message || 'Role creation failed.', 'error');
                }
              }}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5"
            >
              <h3 className="font-display font-bold text-xs flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Create Custom Role</h3>
              <input required placeholder="Role Name" value={newRoleForm.name} onChange={(e) => setNewRoleForm({ ...newRoleForm, name: e.target.value })} className="w-full px-3 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <select value={newRoleForm.scope_level} onChange={(e) => setNewRoleForm({ ...newRoleForm, scope_level: e.target.value })} className="w-full px-3 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="global">Global Scope</option>
                <option value="department">Department Scope</option>
                <option value="division">Division Scope</option>
                <option value="zone">Zone Scope</option>
                <option value="district">District Scope</option>
                <option value="upazila">Upazila Scope</option>
                <option value="union">Union Scope</option>
                <option value="self">Self-Only Scope</option>
              </select>
              <button type="submit" className="w-full py-1.5 text-xs font-semibold text-white bg-[#0F2942] rounded-lg">Add Role</button>
            </form>
          </div>

          <div className="lg:col-span-8 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            {activeRole && (
              <>
                <div className="mb-4">
                  <h3 className="font-display font-bold text-base">{activeRole.name}</h3>
                  <p className="text-xs text-slate-500">{activeRole.description} · Scope: {activeRole.scope_level}</p>
                </div>
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-3 py-2 text-start">Module</th>
                      {rolesData.actions.slice(0, 7).map((act) => (
                        <th key={act} className="px-2 py-2 text-center capitalize">{act}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rolesData.modules.map((mod) => (
                      <tr key={mod}>
                        <td className="px-3 py-2 font-medium capitalize">{mod.replace(/_/g, ' ')}</td>
                        {rolesData.actions.slice(0, 7).map((act) => (
                          <td key={act} className="px-2 py-2 text-center">
                            <input
                              type="checkbox"
                              disabled={activeRole.slug === 'super_admin'}
                              checked={activeRole.slug === 'super_admin' || Boolean(activeRole.permissions?.[mod]?.[act])}
                              onChange={() => togglePermission(mod, act)}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: USER ACCOUNT MANAGEMENT */}
      {adminTab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiFetch('/admin/users', { method: 'POST', body: JSON.stringify(newUserForm) });
                onNotify('User account created with RBAC & organizational scope.');
                setNewUserForm((f) => ({ ...f, full_name: '', email: '', password: '' }));
                loadAdmin();
              } catch (err: any) {
                onNotify(err?.message || 'Failed to create user.', 'error');
              }
            }}
            className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 h-fit"
          >
            <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-[#0F5132]" /> Create User Account
            </h3>
            <input required placeholder="Full Name *" value={newUserForm.full_name} onChange={(e) => setNewUserForm({ ...newUserForm, full_name: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input type="email" required placeholder="Login Email *" value={newUserForm.email} onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input type="password" required minLength={8} placeholder="Temporary Password (min 8 chars) *" value={newUserForm.password} onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <select required value={newUserForm.role_id} onChange={(e) => setNewUserForm({ ...newUserForm, role_id: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {rolesData.roles.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.scope_level})</option>)}
            </select>
            <select value={newUserForm.employee_id} onChange={(e) => setNewUserForm({ ...newUserForm, employee_id: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="">Link to Employee Record (Optional)</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>)}
            </select>
            <select value={newUserForm.scope_org_unit_id} onChange={(e) => setNewUserForm({ ...newUserForm, scope_org_unit_id: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="">Assign Org Scope (for District/Zone/Dept isolation)</option>
              {orgUnits.map((u) => <option key={u.id} value={u.id}>{u.level_type}: {u.name}</option>)}
            </select>
            <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">Create User</button>
          </form>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 text-start">User</th>
                  <th className="px-4 py-3 text-start">Role & Scope</th>
                  <th className="px-4 py-3 text-start">2FA</th>
                  <th className="px-4 py-3 text-end">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {usersList.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-sm">{u.full_name}</div>
                      <div className="text-slate-400">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{u.role_name}</div>
                      <div className="text-slate-400">{u.scope_org_name || u.scope_level}</div>
                    </td>
                    <td className="px-4 py-3">{u.totp_enabled ? 'Enabled' : 'Off'}</td>
                    <td className="px-4 py-3 text-end">
                      <button
                        disabled={u.id === user.id}
                        onClick={async () => {
                          await apiFetch(`/admin/users/${u.id}`, {
                            method: 'PUT',
                            body: JSON.stringify({ status: u.status === 'Active' ? 'Suspended' : 'Active' }),
                          });
                          loadAdmin();
                        }}
                        className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                      >
                        {u.status}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: AUDIT LOGS */}
      {adminTab === 'audit' && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              placeholder="Search audit logs by actor email, action, or module..."
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadAdmin()}
              className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <button onClick={loadAdmin} className="px-4 py-2 text-xs font-medium bg-[#0F2942] text-white rounded-lg">Search</button>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 text-start">Timestamp</th>
                  <th className="px-4 py-3 text-start">Actor</th>
                  <th className="px-4 py-3 text-start">Module & Action</th>
                  <th className="px-4 py-3 text-start">Record</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditLogs.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-mono-num text-slate-400 whitespace-nowrap">{a.created_at}</td>
                    <td className="px-4 py-2.5">{a.actor_email || 'System'}</td>
                    <td className="px-4 py-2.5 font-medium">{a.module} · {a.action}</td>
                    <td className="px-4 py-2.5 font-mono-num text-slate-500">#{a.record_id || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: MONITORING, USAGE TRACKING & BUDGET ALERTS */}
      {adminTab === 'monitoring' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-xs text-slate-500">Storage Used (DB + Uploads)</div>
              <div className="text-xl font-mono-num font-bold mt-1">{monitoring?.storage?.totalMb ?? 0} MB</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Threshold: {budgetForm.storage_alert_mb} MB</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-xs text-slate-500">API Requests (Last 24h)</div>
              <div className="text-xl font-mono-num font-bold mt-1">{monitoring?.requestsLast24h ?? 0}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {(monitoring?.clientBreakdown || []).map((c: any) => `${c.client_type}: ${c.count}`).join(' · ') || 'Web & Android shared'}
              </div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-xs text-slate-500">Active Sessions</div>
              <div className="text-xl font-mono-num font-bold mt-1">{monitoring?.activeSessions ?? 0}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Total Users: {monitoring?.tableCounts?.users ?? 0}</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-xs text-slate-500">Process Memory / Uptime</div>
              <div className="text-xl font-mono-num font-bold mt-1">{monitoring?.memoryRssMb ?? 0} MB</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Uptime: {monitoring?.uptimeSeconds ?? 0}s</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <h3 className="font-display font-bold text-sm flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#0F5132]" /> Active Capacity & Budget Alerts
              </h3>
              <div className="space-y-2">
                {(monitoring?.alerts || []).map((al: any, i: number) => (
                  <div
                    key={i}
                    className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
                      al.level === 'exceeded'
                        ? 'border-red-300 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
                        : al.level === 'warning'
                        ? 'border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                        : 'border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300'
                    }`}
                  >
                    <div>
                      <div className="font-semibold">{al.metric}</div>
                      <div className="opacity-90">{al.message}</div>
                    </div>
                    <span className="uppercase font-mono-num text-[10px] font-bold px-2 py-0.5 rounded bg-white/70 dark:bg-slate-900/60">
                      {al.level}
                    </span>
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-xs">
                {Object.entries(monitoring?.tableCounts || {}).map(([k, v]) => (
                  <div key={k} className="p-2 rounded bg-slate-50 dark:bg-slate-800/60">
                    <div className="text-[10px] uppercase text-slate-400">{k}</div>
                    <div className="font-mono-num font-bold">{String(v)}</div>
                  </div>
                ))}
              </div>
            </div>

            <form
              onSubmit={saveBudgetAlerts}
              className="lg:col-span-6 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
            >
              <h3 className="font-display font-bold text-sm">Configure Usage & Budget Alert Thresholds</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">Storage Alert Threshold (MB)</label>
                  <input
                    type="number"
                    min={10}
                    value={budgetForm.storage_alert_mb}
                    onChange={(e) => setBudgetForm({ ...budgetForm, storage_alert_mb: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Daily API Requests Alert</label>
                  <input
                    type="number"
                    min={100}
                    value={budgetForm.daily_requests_alert}
                    onChange={(e) => setBudgetForm({ ...budgetForm, daily_requests_alert: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Registered Users Alert</label>
                  <input
                    type="number"
                    min={10}
                    value={budgetForm.active_users_alert}
                    onChange={(e) => setBudgetForm({ ...budgetForm, active_users_alert: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Monthly Cloud Budget Target (USD)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={budgetForm.monthly_budget_usd}
                    onChange={(e) => setBudgetForm({ ...budgetForm, monthly_budget_usd: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num"
                  />
                </div>
              </div>
              <div className="text-xs">
                <label className="block text-slate-500 mb-1">Alert Notification Email</label>
                <input
                  type="email"
                  placeholder="ops-admin@organization.org"
                  value={budgetForm.alert_email}
                  onChange={(e) => setBudgetForm({ ...budgetForm, alert_email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={budgetForm.alerts_enabled}
                  onChange={(e) => setBudgetForm({ ...budgetForm, alerts_enabled: e.target.checked })}
                />
                Enable proactive capacity & budget alerts
              </label>
              <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
                Save Alert Thresholds
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 6: NATIVE ANDROID & PACKAGED DELIVERABLES */}
      {adminTab === 'deliverables' && (
        <div className="space-y-5 max-w-5xl">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
            <h3 className="font-display font-bold text-sm flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#0F5132]" /> Shared Backend Endpoint for Native Android App
            </h3>
            <p className="text-xs text-slate-500">
              Configure this URL inside the Native Android Studio project (or in the Android app login screen Server Settings) so Web and Android share the exact same live authentication, RBAC permissions, and database:
            </p>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono-num text-xs text-slate-800 dark:text-slate-200 break-all">
              {typeof window !== 'undefined' ? `${window.location.origin}/api/` : '/api/'}
            </div>
            {deliverables.androidApkNote && (
              <p className="text-xs text-amber-700 dark:text-amber-300 pt-1">{deliverables.androidApkNote}</p>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {deliverables.items.map((item) => (
              <div
                key={item.filename}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-[#0F5132] dark:text-emerald-400">
                    {item.category}
                  </div>
                  <div className="font-semibold text-xs text-slate-900 dark:text-white truncate mt-0.5">
                    {item.filename}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{item.label}</div>
                  <div className="text-[10px] font-mono-num text-slate-400 mt-1">
                    {item.available ? `${(item.sizeBytes / 1024).toFixed(1)} KB` : 'Pending build'}
                  </div>
                </div>
                <button
                  disabled={!item.available}
                  onClick={async () => {
                    try {
                      await downloadProtectedFile(
                        `/admin/deliverables/${encodeURIComponent(item.filename)}`,
                        item.filename
                      );
                      onNotify(`Downloaded ${item.filename}`);
                    } catch (err: any) {
                      onNotify(err?.message || `Failed to download ${item.filename}`, 'error');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#0B1E30] disabled:opacity-40 rounded-lg shrink-0"
                >
                  <Package className="w-3.5 h-3.5" /> Download
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 7: DATABASE BACKUP & RESTORE */}
      {adminTab === 'backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl">
          <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <h3 className="font-display font-bold text-sm flex items-center gap-2">
              <Database className="w-4 h-4 text-[#0F5132]" /> Export Complete Database Backup
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Downloads a verified, complete JSON snapshot of all 28 relational tables (employees, attendance, payroll,
              RBAC roles, organizational units, activities, Qafila, Ijtima, budget alerts, and audit logs).
            </p>
            <button
              onClick={async () => {
                try {
                  await downloadProtectedFile(
                    '/admin/backup',
                    `rms-backup-${new Date().toISOString().slice(0, 10)}.json`
                  );
                  onNotify('Database backup snapshot downloaded.');
                } catch (err: any) {
                  onNotify(err?.message || 'Backup download failed.', 'error');
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg"
            >
              <Download className="w-3.5 h-3.5" /> Download Backup Snapshot
            </button>
          </div>
          <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <h3 className="font-display font-bold text-sm flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-600" /> Restore from Backup Snapshot
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Atomically restores all system tables from a previously exported RMS JSON backup file inside a single database transaction.
            </p>
            <label className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F2942] rounded-lg cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Upload & Restore JSON
              <input type="file" accept=".json" onChange={handleRestoreBackup} className="hidden" />
            </label>
          </div>
        </div>
      )}
    </div>
  );
};

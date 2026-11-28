import React, { useEffect, useState } from 'react';
import {
  Archive,
  BadgeCheck,
  Download,
  FileSpreadsheet,
  History,
  Plus,
  Search,
  Upload,
  X,
  Edit3,
  ArrowRightLeft,
} from 'lucide-react';
import { readSheet } from 'read-excel-file/browser';
import { apiFetch } from '../lib/api';
import { exportTableToPdf, exportToExcel, generateEmployeeIdCardPdf } from '../lib/exports';
import type { AuthUser, BrandingSettings, Employee, OrgUnit } from '../types';

interface EmployeesModuleProps {
  user: AuthUser;
  branding: BrandingSettings;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const EMPTY_FORM = {
  full_name: '',
  father_name: '',
  mother_name: '',
  dob: '',
  mobile: '',
  email: '',
  present_address: '',
  permanent_address: '',
  emergency_contact: '',
  joining_date: new Date().toISOString().slice(0, 10),
  designation: '',
  department_id: '',
  division_id: '',
  zone_id: '',
  district_id: '',
  upazila_id: '',
  union_id: '',
  unit_id: '',
  assigned_responsibility: '',
  employment_status: 'Active',
  basic_salary: '0',
  allowances: '0',
  bank_account: '',
  tax_id: '',
};

export const EmployeesModule: React.FC<EmployeesModuleProps> = ({ user, branding, onNotify }) => {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [orgUnits, setOrgUnits] = useState<OrgUnit[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [showArchived, setShowArchived] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(null);
  const [empHistory, setEmpHistory] = useState<any[]>([]);
  const [careerModalEmp, setCareerModalEmp] = useState<Employee | null>(null);
  const [careerForm, setCareerForm] = useState({
    event_type: 'Promotion',
    from_value: '',
    to_value: '',
    effective_date: new Date().toISOString().slice(0, 10),
    new_designation: '',
    new_department_id: '',
    notes: '',
  });

  const canCreate = user.role_slug === 'super_admin' || user.permissions?.employees?.create;
  const canEdit = user.role_slug === 'super_admin' || user.permissions?.employees?.edit;
  const canDelete = user.role_slug === 'super_admin' || user.permissions?.employees?.delete;
  const canSeeSalary = user.role_slug === 'super_admin' || user.permissions?.salary?.view;

  async function loadData() {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (deptFilter !== 'all') qs.set('department_id', deptFilter);
      if (showArchived) qs.set('include_archived', 'true');
      const [emps, units] = await Promise.all([
        apiFetch<Employee[]>(`/employees?${qs.toString()}`),
        apiFetch<OrgUnit[]>('/org-units'),
      ]);
      setEmployees(emps);
      setOrgUnits(units);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load employees.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [statusFilter, deptFilter, showArchived]);

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowModal(true);
  }

  function openEdit(emp: Employee) {
    setEditingId(emp.id);
    setForm({
      full_name: emp.full_name || '',
      father_name: emp.father_name || '',
      mother_name: emp.mother_name || '',
      dob: emp.dob || '',
      mobile: emp.mobile || '',
      email: emp.email || '',
      present_address: emp.present_address || '',
      permanent_address: emp.permanent_address || '',
      emergency_contact: emp.emergency_contact || '',
      joining_date: emp.joining_date || '',
      designation: emp.designation || '',
      department_id: emp.department_id ? String(emp.department_id) : '',
      division_id: emp.division_id ? String(emp.division_id) : '',
      zone_id: emp.zone_id ? String(emp.zone_id) : '',
      district_id: emp.district_id ? String(emp.district_id) : '',
      upazila_id: emp.upazila_id ? String(emp.upazila_id) : '',
      union_id: emp.union_id ? String(emp.union_id) : '',
      unit_id: emp.unit_id ? String(emp.unit_id) : '',
      assigned_responsibility: emp.assigned_responsibility || '',
      employment_status: emp.employment_status || 'Active',
      basic_salary: String(emp.basic_salary ?? 0),
      allowances: String(emp.allowances ?? 0),
      bank_account: emp.bank_account || '',
      tax_id: emp.tax_id || '',
    });
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        basic_salary: Number(form.basic_salary || 0),
        allowances: Number(form.allowances || 0),
      };
      if (editingId) {
        await apiFetch(`/employees/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
        onNotify('Employee profile updated.');
      } else {
        await apiFetch('/employees', { method: 'POST', body: JSON.stringify(payload) });
        onNotify('Employee registered with automatic RMS Employee ID.');
      }
      setShowModal(false);
      loadData();
    } catch (err: any) {
      onNotify(err?.message || 'Save failed.', 'error');
    }
  }

  async function handleArchive(emp: Employee) {
    try {
      await apiFetch(`/employees/${emp.id}`, { method: 'DELETE' });
      onNotify(`${emp.full_name} archived cleanly.`);
      loadData();
    } catch (err: any) {
      onNotify(err?.message || 'Archive failed.', 'error');
    }
  }

  async function openHistory(emp: Employee) {
    setSelectedEmp(emp);
    try {
      const h = await apiFetch<any[]>(`/employees/${emp.id}/history`);
      setEmpHistory(h);
    } catch {
      setEmpHistory([]);
    }
  }

  async function handleCareerEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!careerModalEmp) return;
    try {
      await apiFetch(`/employees/${careerModalEmp.id}/career-event`, {
        method: 'POST',
        body: JSON.stringify(careerForm),
      });
      onNotify(`Recorded ${careerForm.event_type} for ${careerModalEmp.full_name}.`);
      setCareerModalEmp(null);
      loadData();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to record career event.', 'error');
    }
  }

  function parseCsvText(text: string): Record<string, string>[] {
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return [];
    const parseLine = (line: string) => {
      const cells: string[] = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            current += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === ',' && !inQuotes) {
          cells.push(current.trim());
          current = '';
        } else {
          current += ch;
        }
      }
      cells.push(current.trim());
      return cells;
    };
    const headers = parseLine(lines[0]);
    return lines.slice(1).map((line) => {
      const vals = parseLine(line);
      const obj: Record<string, string> = {};
      headers.forEach((h, idx) => {
        if (h) obj[h] = vals[idx] ?? '';
      });
      return obj;
    });
  }

  async function handleBulkImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      let rows: Record<string, unknown>[] = [];
      if (file.name.toLowerCase().endsWith('.csv')) {
        const text = await file.text();
        rows = parseCsvText(text);
      } else {
        const matrix = await readSheet(file);
        if (matrix.length >= 2) {
          const headers = matrix[0].map((h) => String(h ?? '').trim());
          rows = matrix.slice(1).map((row) => {
            const obj: Record<string, unknown> = {};
            headers.forEach((h, idx) => {
              if (h) obj[h] = row[idx] ?? '';
            });
            return obj;
          });
        }
      }
      if (rows.length === 0) {
        onNotify('Import file has no data rows. Please include a header row and at least one employee row.', 'error');
        return;
      }
      const res = await apiFetch<{ imported: number; duplicates: any[]; errors: any[] }>(
        '/employees/bulk-import',
        { method: 'POST', body: JSON.stringify({ employees: rows }) }
      );
      onNotify(
        `Bulk import complete: ${res.imported} imported, ${res.duplicates.length} duplicate(s) skipped, ${res.errors.length} error(s).`
      );
      loadData();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to parse import file. Use .xlsx or .csv format.', 'error');
    } finally {
      e.target.value = '';
    }
  }

  const unitsByLevel = (level: string) => orgUnits.filter((u) => u.level_type === level);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            {branding.hr_department_name || 'REZA HR DEPARTMENT'} — Employee Directory
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Registration, auto ID & QR ID cards, transfers, promotions, bulk import, and career history
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canCreate && (
            <>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" /> Import Excel/CSV
                <input type="file" accept=".xlsx,.csv" onChange={handleBulkImport} className="hidden" />
              </label>
              <button
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F5132] hover:bg-[#0c4228] rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Register Employee
              </button>
            </>
          )}
          <button
            onClick={() =>
              exportToExcel(
                employees.map((e) => ({
                  EmployeeID: e.employee_code,
                  FullName: e.full_name,
                  Designation: e.designation,
                  Department: e.department_name || '',
                  Zone: e.zone_name || '',
                  District: e.district_name || '',
                  Mobile: e.mobile,
                  Email: e.email,
                  JoiningDate: e.joining_date,
                  Status: e.employment_status,
                })),
                'RMS-Employees'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            onClick={() =>
              exportTableToPdf({
                title: 'Employee Directory Report',
                columns: ['ID', 'Full Name', 'Designation', 'Department', 'District', 'Mobile', 'Status'],
                rows: employees.map((e) => [
                  e.employee_code,
                  e.full_name,
                  e.designation,
                  e.department_name || '—',
                  e.district_name || '—',
                  e.mobile,
                  e.employment_status,
                ]),
                branding,
                fileName: 'RMS-Employees-Report',
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadData()}
            placeholder="Search by ID, name, mobile, email, designation..."
            className="w-full ps-9 pe-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F5132]"
          />
        </div>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
        >
          <option value="all">All Departments</option>
          {unitsByLevel('Department').map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
        >
          <option value="all">All Statuses</option>
          <option value="Active">Active</option>
          <option value="On Leave">On Leave</option>
          <option value="Suspended">Suspended</option>
          <option value="Resigned">Resigned</option>
          <option value="Retired">Retired</option>
        </select>
        <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="rounded border-slate-300"
          />
          Show Archived
        </label>
        <button
          onClick={loadData}
          className="px-3 py-2 text-xs font-medium bg-slate-900 dark:bg-slate-700 text-white rounded-lg hover:opacity-90"
        >
          Apply
        </button>
      </div>

      {/* Employee Data Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-start">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 text-start">Employee ID</th>
                <th className="px-4 py-3 text-start">Employee</th>
                <th className="px-4 py-3 text-start">Role & Org Unit</th>
                <th className="px-4 py-3 text-start">Contact</th>
                <th className="px-4 py-3 text-start">Joining Date</th>
                <th className="px-4 py-3 text-start">Status</th>
                <th className="px-4 py-3 text-end">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    Loading employee directory...
                  </td>
                </tr>
              ) : employees.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-500">
                    <p className="font-medium text-slate-700 dark:text-slate-300">No employees found</p>
                    <p className="text-xs text-slate-400 mt-1">
                      Register your first employee or import an Excel/CSV spreadsheet.
                    </p>
                  </td>
                </tr>
              ) : (
                employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 font-mono-num text-xs font-semibold text-[#0F5132] dark:text-emerald-400 whitespace-nowrap">
                      {emp.employee_code}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">{emp.full_name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {emp.designation || 'Unassigned Designation'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      <div>{emp.department_name || 'No Department'}</div>
                      <div className="text-slate-400">
                        {[emp.zone_name, emp.district_name, emp.upazila_name].filter(Boolean).join(' · ') || 'Central'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      <div className="font-mono-num">{emp.mobile || '—'}</div>
                      <div className="text-slate-400">{emp.email || '—'}</div>
                    </td>
                    <td className="px-4 py-3 font-mono-num text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {emp.joining_date || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                      <span
                        className={
                          emp.employment_status === 'Active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : emp.employment_status === 'Archived' || emp.employment_status === 'Resigned'
                              ? 'text-slate-500'
                              : 'text-amber-700 dark:text-amber-400'
                        }
                      >
                        {emp.employment_status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-end whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => generateEmployeeIdCardPdf(emp, branding)}
                          className="p-1.5 text-slate-500 hover:text-[#0F5132] dark:hover:text-emerald-400 rounded-md"
                          title="Download PDF Employee ID Card with QR"
                        >
                          <BadgeCheck className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => openHistory(emp)}
                          className="p-1.5 text-slate-500 hover:text-blue-600 rounded-md"
                          title="View Profile & Career History"
                        >
                          <History className="w-4 h-4" />
                        </button>
                        {canEdit && (
                          <>
                            <button
                              onClick={() => {
                                setCareerModalEmp(emp);
                                setCareerForm({
                                  event_type: 'Promotion',
                                  from_value: emp.designation || '',
                                  to_value: '',
                                  effective_date: new Date().toISOString().slice(0, 10),
                                  new_designation: '',
                                  new_department_id: '',
                                  notes: '',
                                });
                              }}
                              className="p-1.5 text-slate-500 hover:text-amber-600 rounded-md"
                              title="Record Transfer / Promotion"
                            >
                              <ArrowRightLeft className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => openEdit(emp)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-md"
                              title="Edit Employee"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        {canDelete && emp.employment_status !== 'Archived' && (
                          <button
                            onClick={() => handleArchive(emp)}
                            className="p-1.5 text-slate-500 hover:text-red-600 rounded-md"
                            title="Archive Employee"
                          >
                            <Archive className="w-4 h-4" />
                          </button>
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

      {/* Registration / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl my-8">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display font-bold text-slate-900 dark:text-white">
                {editingId ? 'Edit Employee Profile' : 'Register New Employee'}
              </h3>
              <button onClick={() => setShowModal(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Full Name *</label>
                  <input
                    required
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Father Name</label>
                  <input
                    value={form.father_name}
                    onChange={(e) => setForm({ ...form, father_name: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Mother Name</label>
                  <input
                    value={form.mother_name}
                    onChange={(e) => setForm({ ...form, mother_name: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={form.dob}
                    onChange={(e) => setForm({ ...form, dob: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Mobile Number</label>
                  <input
                    value={form.mobile}
                    onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Designation</label>
                  <input
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Joining Date</label>
                  <input
                    type="date"
                    value={form.joining_date}
                    onChange={(e) => setForm({ ...form, joining_date: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Employment Status</label>
                  <select
                    value={form.employment_status}
                    onChange={(e) => setForm({ ...form, employment_status: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Active">Active</option>
                    <option value="On Leave">On Leave</option>
                    <option value="Suspended">Suspended</option>
                    <option value="Resigned">Resigned</option>
                    <option value="Retired">Retired</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Department</label>
                  <select
                    value={form.department_id}
                    onChange={(e) => setForm({ ...form, department_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">Select Department</option>
                    {unitsByLevel('Department').map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Division</label>
                  <select
                    value={form.division_id}
                    onChange={(e) => setForm({ ...form, division_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">Select Division</option>
                    {unitsByLevel('Division').map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Zone</label>
                  <select
                    value={form.zone_id}
                    onChange={(e) => setForm({ ...form, zone_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">Select Zone</option>
                    {unitsByLevel('Zone').map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">District</label>
                  <select
                    value={form.district_id}
                    onChange={(e) => setForm({ ...form, district_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">Select District</option>
                    {unitsByLevel('District').map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Upazila</label>
                  <select
                    value={form.upazila_id}
                    onChange={(e) => setForm({ ...form, upazila_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">Select Upazila</option>
                    {unitsByLevel('Upazila').map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Emergency Contact</label>
                  <input
                    value={form.emergency_contact}
                    onChange={(e) => setForm({ ...form, emergency_contact: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Present Address</label>
                  <input
                    value={form.present_address}
                    onChange={(e) => setForm({ ...form, present_address: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Permanent Address</label>
                  <input
                    value={form.permanent_address}
                    onChange={(e) => setForm({ ...form, permanent_address: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Assigned Responsibility</label>
                <input
                  value={form.assigned_responsibility}
                  onChange={(e) => setForm({ ...form, assigned_responsibility: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              {canSeeSalary && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Basic Salary (Encrypted)</label>
                    <input
                      type="number"
                      min={0}
                      value={form.basic_salary}
                      onChange={(e) => setForm({ ...form, basic_salary: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Allowances (Encrypted)</label>
                    <input
                      type="number"
                      min={0}
                      value={form.allowances}
                      onChange={(e) => setForm({ ...form, allowances: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Bank Account</label>
                    <input
                      value={form.bank_account}
                      onChange={(e) => setForm({ ...form, bank_account: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tax ID (TIN)</label>
                    <input
                      value={form.tax_id}
                      onChange={(e) => setForm({ ...form, tax_id: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F5132] hover:bg-[#0c4228] rounded-lg"
                >
                  {editingId ? 'Save Changes' : 'Register Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Career History Drawer / Modal */}
      {selectedEmp && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-slate-900 dark:text-white">{selectedEmp.full_name}</h3>
                <p className="text-xs text-slate-500 font-mono-num">
                  {selectedEmp.employee_code} · {selectedEmp.designation || 'Staff'}
                </p>
              </div>
              <button onClick={() => setSelectedEmp(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-3 text-xs border-b border-slate-200 dark:border-slate-800 pb-4">
                <div><span className="text-slate-400">Father:</span> {selectedEmp.father_name || '—'}</div>
                <div><span className="text-slate-400">Mother:</span> {selectedEmp.mother_name || '—'}</div>
                <div><span className="text-slate-400">Mobile:</span> {selectedEmp.mobile || '—'}</div>
                <div><span className="text-slate-400">Email:</span> {selectedEmp.email || '—'}</div>
                <div><span className="text-slate-400">Present Address:</span> {selectedEmp.present_address || '—'}</div>
                <div><span className="text-slate-400">Responsibility:</span> {selectedEmp.assigned_responsibility || '—'}</div>
              </div>
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">Employee Lifecycle & Career History</h4>
              {empHistory.length === 0 ? (
                <p className="text-xs text-slate-400">No history events recorded.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {empHistory.map((h) => (
                    <div key={h.id} className="py-2.5 flex items-start justify-between gap-4 text-xs">
                      <div>
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{h.event_type}</div>
                        <div className="text-slate-500">
                          {h.from_value ? `${h.from_value} → ` : ''}{h.to_value}
                        </div>
                        {h.notes && <div className="text-slate-400 mt-0.5">{h.notes}</div>}
                      </div>
                      <div className="text-end font-mono-num text-slate-400 shrink-0">
                        <div>{h.effective_date}</div>
                        <div>{h.recorded_by_name || ''}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Transfer / Promotion Modal */}
      {careerModalEmp && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display font-bold text-sm">Transfer / Promotion — {careerModalEmp.full_name}</h3>
              <button onClick={() => setCareerModalEmp(null)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>
            <form onSubmit={handleCareerEvent} className="p-5 space-y-3 text-sm">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Event Type</label>
                <select
                  value={careerForm.event_type}
                  onChange={(e) => setCareerForm({ ...careerForm, event_type: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Promotion">Promotion</option>
                  <option value="Transfer">Transfer</option>
                  <option value="Designation Change">Designation Change</option>
                  <option value="Department Change">Department Change</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">New Value / Title</label>
                <input
                  required
                  value={careerForm.to_value}
                  onChange={(e) => setCareerForm({ ...careerForm, to_value: e.target.value, new_designation: careerForm.event_type === 'Promotion' || careerForm.event_type === 'Designation Change' ? e.target.value : '' })}
                  placeholder="e.g. Senior Coordinator or Chittagong Zone"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Effective Date</label>
                <input
                  type="date"
                  value={careerForm.effective_date}
                  onChange={(e) => setCareerForm({ ...careerForm, effective_date: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={careerForm.notes}
                  onChange={(e) => setCareerForm({ ...careerForm, notes: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCareerModalEmp(null)} className="px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">Record Event</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

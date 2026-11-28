import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Plus } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { exportTableToPdf, exportToExcel, generateSalarySlipPdf } from '../lib/exports';
import type { AuthUser, BrandingSettings, Employee } from '../types';

interface SalaryModuleProps {
  user: AuthUser;
  branding: BrandingSettings;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const SalaryModule: React.FC<SalaryModuleProps> = ({ user, branding, onNotify }) => {
  const [tab, setTab] = useState<'payroll' | 'loans'>('payroll');
  const [salaries, setSalaries] = useState<any[]>([]);
  const [loans, setLoans] = useState<any[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [monthFilter, setMonthFilter] = useState(new Date().toISOString().slice(0, 7));

  const [salForm, setSalForm] = useState({
    employee_id: '',
    period_month: new Date().toISOString().slice(0, 7),
    basic_salary: 0,
    allowances: 0,
    bonus: 0,
    deductions: 0,
    advance_deduction: 0,
    loan_deduction: 0,
    tax_amount: 0,
    welfare_deduction: 0,
    donation_amount: 0,
    payment_status: 'Processed',
    payment_method: 'Bank Transfer',
    payment_date: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  const [loanForm, setLoanForm] = useState({
    employee_id: '',
    kind: 'Loan',
    amount: 0,
    monthly_installment: 0,
    purpose: '',
  });

  const canCreate = user.role_slug === 'super_admin' || user.permissions?.salary?.create;

  async function loadAll() {
    try {
      const qs = monthFilter ? `?period_month=${monthFilter}` : '';
      const [sals, lns, emps] = await Promise.all([
        apiFetch<any[]>(`/salaries${qs}`),
        apiFetch<any[]>('/loans'),
        apiFetch<Employee[]>('/employees').catch(() => []),
      ]);
      setSalaries(sals);
      setLoans(lns);
      setEmployees(emps);
    } catch (err: any) {
      onNotify(err?.message || 'Unable to load payroll records.', 'error');
    }
  }

  useEffect(() => {
    loadAll();
  }, [monthFilter]);

  function onSelectEmployee(empId: string) {
    const emp = employees.find((e) => String(e.id) === empId);
    setSalForm((f) => ({
      ...f,
      employee_id: empId,
      basic_salary: Number(emp?.basic_salary || 0),
      allowances: Number(emp?.allowances || 0),
    }));
  }

  const computedNet =
    Number(salForm.basic_salary) +
    Number(salForm.allowances) +
    Number(salForm.bonus) -
    Number(salForm.deductions) -
    Number(salForm.advance_deduction) -
    Number(salForm.loan_deduction) -
    Number(salForm.tax_amount) -
    Number(salForm.welfare_deduction) -
    Number(salForm.donation_amount);

  async function handleSaveSalary(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/salaries', { method: 'POST', body: JSON.stringify(salForm) });
      onNotify('Monthly salary calculated and saved.');
      loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to save salary.', 'error');
    }
  }

  async function handleSaveLoan(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/loans', { method: 'POST', body: JSON.stringify(loanForm) });
      onNotify('Loan / Advance record saved.');
      setLoanForm({ employee_id: '', kind: 'Loan', amount: 0, monthly_installment: 0, purpose: '' });
      loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to save loan.', 'error');
    }
  }

  const totals = salaries.reduce(
    (acc, s) => ({
      net: acc.net + Number(s.net_salary || 0),
      bonus: acc.bonus + Number(s.bonus || 0),
      tax: acc.tax + Number(s.tax_amount || 0),
      welfare: acc.welfare + Number(s.welfare_deduction || 0),
    }),
    { net: 0, bonus: 0, tax: 0, welfare: 0 }
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            Salary & Financial Management
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Authorized payroll processing, PDF salary slips, tax, welfare fund, loans, and financial reporting
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              onClick={() => setTab('payroll')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                tab === 'payroll' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
              }`}
            >
              Monthly Payroll
            </button>
            <button
              onClick={() => setTab('loans')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                tab === 'loans' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
              }`}
            >
              Loans & Advances
            </button>
          </div>
          <button
            onClick={() => exportToExcel(salaries, `RMS-Payroll-${monthFilter}`)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            onClick={() =>
              exportTableToPdf({
                title: `Financial Payroll Summary (${monthFilter})`,
                columns: ['ID', 'Employee', 'Basic', 'Allow.', 'Bonus', 'Tax', 'Welfare', 'Net Salary', 'Status'],
                rows: salaries.map((s) => [
                  s.employee_code,
                  s.employee_name,
                  s.basic_salary,
                  s.allowances,
                  s.bonus,
                  s.tax_amount,
                  s.welfare_deduction,
                  s.net_salary,
                  s.payment_status,
                ]),
                branding,
                fileName: `RMS-Payroll-${monthFilter}`,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" /> PDF Report
          </button>
        </div>
      </div>

      {/* Financial Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Total Net Payroll ({monthFilter})</div>
          <div className="text-2xl font-mono-num font-bold text-[#0F5132] dark:text-emerald-400 mt-1">
            {totals.net.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Total Bonuses</div>
          <div className="text-2xl font-mono-num font-bold mt-1">{totals.bonus.toLocaleString()}</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Income Tax Deducted</div>
          <div className="text-2xl font-mono-num font-bold mt-1">{totals.tax.toLocaleString()}</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Employee Welfare Fund</div>
          <div className="text-2xl font-mono-num font-bold mt-1">{totals.welfare.toLocaleString()}</div>
        </div>
      </div>

      {tab === 'payroll' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canCreate && (
            <form onSubmit={handleSaveSalary} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 h-fit">
              <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-[#0F5132]" /> Generate / Update Salary Slip
              </h3>
              <select
                required
                value={salForm.employee_id}
                onChange={(e) => onSelectEmployee(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Select Employee</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Month</label>
                  <input
                    type="month"
                    value={salForm.period_month}
                    onChange={(e) => setSalForm({ ...salForm, period_month: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Payment Status</label>
                  <select
                    value={salForm.payment_status}
                    onChange={(e) => setSalForm({ ...salForm, payment_status: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Draft">Draft</option>
                    <option value="Processed">Processed</option>
                    <option value="Paid">Paid</option>
                  </select>
                </div>
                {[
                  ['basic_salary', 'Basic Salary'],
                  ['allowances', 'Allowances'],
                  ['bonus', 'Bonus'],
                  ['deductions', 'Deductions'],
                  ['advance_deduction', 'Advance Ded.'],
                  ['loan_deduction', 'Loan Inst.'],
                  ['tax_amount', 'Income Tax'],
                  ['welfare_deduction', 'Welfare Fund'],
                  ['donation_amount', 'Donation'],
                ].map(([field, label]) => (
                  <div key={field}>
                    <label className="block text-[11px] text-slate-500 mb-1">{label}</label>
                    <input
                      type="number"
                      min={0}
                      value={(salForm as any)[field]}
                      onChange={(e) => setSalForm({ ...salForm, [field]: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                ))}
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between text-xs font-semibold">
                <span>Calculated Net Salary</span>
                <span className="font-mono-num text-base text-[#0F5132] dark:text-emerald-400">
                  {computedNet.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <button type="submit" className="w-full py-2.5 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
                Save Payroll Record
              </button>
            </form>
          )}

          <div className={`${canCreate ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-3`}>
            <div className="flex items-center gap-3">
              <input
                type="month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="px-3 py-1.5 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs">
                  <tr>
                    <th className="px-4 py-3 text-start">Employee</th>
                    <th className="px-4 py-3 text-start">Period</th>
                    <th className="px-4 py-3 text-end">Basic + Allow.</th>
                    <th className="px-4 py-3 text-end">Deductions</th>
                    <th className="px-4 py-3 text-end">Net Salary</th>
                    <th className="px-4 py-3 text-start">Status</th>
                    <th className="px-4 py-3 text-end">Slip</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {salaries.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-400 text-xs">
                        No payroll slips generated for {monthFilter}.
                      </td>
                    </tr>
                  ) : (
                    salaries.map((s) => {
                      const totalDed =
                        Number(s.deductions) +
                        Number(s.advance_deduction) +
                        Number(s.loan_deduction) +
                        Number(s.tax_amount) +
                        Number(s.welfare_deduction) +
                        Number(s.donation_amount);
                      return (
                        <tr key={s.id}>
                          <td className="px-4 py-3">
                            <div className="font-medium">{s.employee_name}</div>
                            <div className="text-xs font-mono-num text-slate-400">{s.employee_code}</div>
                          </td>
                          <td className="px-4 py-3 font-mono-num text-xs">{s.period_month}</td>
                          <td className="px-4 py-3 font-mono-num text-xs text-end">
                            {(Number(s.basic_salary) + Number(s.allowances) + Number(s.bonus)).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 font-mono-num text-xs text-end text-red-600">
                            -{totalDed.toLocaleString()}
                          </td>
                          <td className="px-4 py-3 font-mono-num text-xs font-bold text-end text-[#0F5132] dark:text-emerald-400">
                            {Number(s.net_salary).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium">{s.payment_status}</td>
                          <td className="px-4 py-3 text-end">
                            <button
                              onClick={() => generateSalarySlipPdf(s, branding)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              <FileText className="w-3.5 h-3.5 text-[#0F5132]" /> PDF Slip
                            </button>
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
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canCreate && (
            <form onSubmit={handleSaveLoan} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 h-fit">
              <h3 className="font-display font-bold text-sm">Record Loan / Advance Salary</h3>
              <select
                required
                value={loanForm.employee_id}
                onChange={(e) => setLoanForm({ ...loanForm, employee_id: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Select Employee</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>)}
              </select>
              <select
                value={loanForm.kind}
                onChange={(e) => setLoanForm({ ...loanForm, kind: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Loan">Employee Loan</option>
                <option value="Advance Salary">Advance Salary</option>
              </select>
              <input
                type="number"
                required
                min={1}
                placeholder="Total Amount"
                value={loanForm.amount || ''}
                onChange={(e) => setLoanForm({ ...loanForm, amount: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="number"
                min={0}
                placeholder="Monthly Installment"
                value={loanForm.monthly_installment || ''}
                onChange={(e) => setLoanForm({ ...loanForm, monthly_installment: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder="Purpose"
                value={loanForm.purpose}
                onChange={(e) => setLoanForm({ ...loanForm, purpose: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
                Save Loan / Advance
              </button>
            </form>
          )}
          <div className={`${canCreate ? 'lg:col-span-8' : 'lg:col-span-12'} rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto`}>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs">
                <tr>
                  <th className="px-4 py-3 text-start">Employee</th>
                  <th className="px-4 py-3 text-start">Kind</th>
                  <th className="px-4 py-3 text-end">Amount</th>
                  <th className="px-4 py-3 text-end">Installment</th>
                  <th className="px-4 py-3 text-end">Remaining</th>
                  <th className="px-4 py-3 text-start">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loans.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400 text-xs">No active loans or advances.</td>
                  </tr>
                ) : (
                  loans.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-3 font-medium">{l.employee_name}</td>
                      <td className="px-4 py-3 text-xs">{l.kind}</td>
                      <td className="px-4 py-3 font-mono-num text-xs text-end">{Number(l.amount).toLocaleString()}</td>
                      <td className="px-4 py-3 font-mono-num text-xs text-end">{Number(l.monthly_installment).toLocaleString()}</td>
                      <td className="px-4 py-3 font-mono-num text-xs text-end">{Number(l.remaining_balance).toLocaleString()}</td>
                      <td className="px-4 py-3 text-xs font-medium">{l.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

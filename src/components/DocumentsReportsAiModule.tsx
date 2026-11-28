import React, { useEffect, useState } from 'react';
import {
  Bot,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch, downloadProtectedFile } from '../lib/api';
import { exportTableToPdf, exportToCsv, exportToExcel } from '../lib/exports';
import type { AuthUser, BrandingSettings, Employee, LanguageCode } from '../types';

interface DocumentsReportsAiModuleProps {
  mode: 'documents' | 'feedback_welfare' | 'reports' | 'ai';
  user: AuthUser;
  branding: BrandingSettings;
  language: LanguageCode;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const DocumentsReportsAiModule: React.FC<DocumentsReportsAiModuleProps> = ({
  mode,
  user,
  branding,
  language,
  onNotify,
}) => {
  const [documents, setDocuments] = useState<any[]>([]);
  const [feedbacks, setFeedbacks] = useState<any[]>([]);
  const [welfareList, setWelfareList] = useState<any[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);

  // Document upload form
  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState('Official Document');
  const [docAccess, setDocAccess] = useState('Internal');
  const [docFile, setDocFile] = useState<File | null>(null);

  // Feedback & Welfare forms
  const [fwTab, setFwTab] = useState<'feedback' | 'welfare'>('feedback');
  const [fbForm, setFbForm] = useState({ kind: 'Feedback', subject: '', message: '', is_anonymous: false });
  const [wfForm, setWfForm] = useState({
    employee_id: user.employee_id ? String(user.employee_id) : '',
    request_type: 'Medical Assistance',
    amount_requested: 0,
    reason: '',
  });

  // Reports Center state
  const [reportType, setReportType] = useState('employees');
  const [reportRows, setReportRows] = useState<any[]>([]);
  const [loadingReport, setLoadingReport] = useState(false);

  // AI Assistant state
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiHistory, setAiHistory] = useState<Array<{ q: string; a: string; sources?: any }>>([]);

  async function loadAll() {
    try {
      if (mode === 'documents') {
        setDocuments(await apiFetch<any[]>('/documents'));
      } else if (mode === 'feedback_welfare') {
        const [fb, wf, emps] = await Promise.all([
          apiFetch<any[]>('/feedbacks'),
          apiFetch<any[]>('/welfare'),
          apiFetch<Employee[]>('/employees').catch(() => []),
        ]);
        setFeedbacks(fb);
        setWelfareList(wf);
        setEmployees(emps);
      } else if (mode === 'reports') {
        await fetchReportData(reportType);
      }
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load data.', 'error');
    }
  }

  async function fetchReportData(type: string) {
    setLoadingReport(true);
    try {
      const endpointMap: Record<string, string> = {
        employees: '/employees',
        attendance: '/attendance',
        leave: '/leave-requests',
        salary: '/salaries',
        activities: '/activity-logs',
        qafila: '/qafilas',
        ijtima: '/ijtimas',
        tasks: '/tasks',
        applications: '/applications',
        welfare: '/welfare',
        organization: '/org-units',
      };
      const rows = await apiFetch<any[]>(endpointMap[type] || '/employees');
      setReportRows(Array.isArray(rows) ? rows : []);
    } catch (err: any) {
      setReportRows([]);
      onNotify(err?.message || 'Report unavailable for your permission level.', 'error');
    } finally {
      setLoadingReport(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [mode]);

  // ==================== DOCUMENT VAULT ====================
  if (mode === 'documents') {
    async function handleUpload(e: React.FormEvent) {
      e.preventDefault();
      if (!docFile) return onNotify('Please select a file.', 'error');
      const fd = new FormData();
      fd.append('file', docFile);
      fd.append('title', docTitle || docFile.name);
      fd.append('category', docCategory);
      fd.append('access_level', docAccess);
      try {
        await apiFetch('/documents', { method: 'POST', body: fd });
        onNotify('Document uploaded and secured.');
        setDocTitle('');
        setDocFile(null);
        loadAll();
      } catch (err: any) {
        onNotify(err?.message || 'Upload failed.', 'error');
      }
    }

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">Secure Document Vault</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Validated PDF, image, CSV, and Excel document uploads with role-based access levels (max 10MB)
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleUpload} className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 h-fit">
            <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
              <Upload className="w-4 h-4 text-[#0F5132]" /> Upload Secure Document
            </h3>
            <input
              required
              placeholder="Document Title *"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={docCategory}
              onChange={(e) => setDocCategory(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Official Document">Official Document</option>
              <option value="Employee Document">Employee Document</option>
              <option value="Policy">Policy & Manual</option>
              <option value="Certificate">Certificate</option>
            </select>
            <select
              value={docAccess}
              onChange={(e) => setDocAccess(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Internal">Internal (Authenticated Users)</option>
              <option value="HR Only">HR & Admin Only</option>
              <option value="Owner Only">Owner & Admin Only</option>
            </select>
            <input
              type="file"
              required
              accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.xlsx"
              onChange={(e) => setDocFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-slate-600 dark:text-slate-300"
            />
            <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
              Upload Document
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs">
                <tr>
                  <th className="px-4 py-3 text-start">Document</th>
                  <th className="px-4 py-3 text-start">Category & Access</th>
                  <th className="px-4 py-3 text-end">Size</th>
                  <th className="px-4 py-3 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {documents.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-slate-400 text-xs">No documents uploaded yet.</td>
                  </tr>
                ) : (
                  documents.map((d) => (
                    <tr key={d.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-[#0F5132]" /> {d.title}
                        </div>
                        <div className="text-xs text-slate-400">{d.file_name}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div>{d.category}</div>
                        <div className="text-slate-400">{d.access_level}</div>
                      </td>
                      <td className="px-4 py-3 text-end font-mono-num text-xs text-slate-500">
                        {(Number(d.file_size || 0) / 1024).toFixed(1)} KB
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <button
                          onClick={() => downloadProtectedFile(`/documents/${d.id}/download`, d.file_name)}
                          className="p-1.5 text-slate-500 hover:text-[#0F5132]"
                          title="Download"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        {(user.role_slug === 'super_admin' || user.permissions?.documents?.delete) && (
                          <button
                            onClick={async () => {
                              await apiFetch(`/documents/${d.id}`, { method: 'DELETE' });
                              loadAll();
                            }}
                            className="p-1.5 text-slate-500 hover:text-red-600"
                            title="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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
    );
  }

  // ==================== FEEDBACK & WELFARE ====================
  if (mode === 'feedback_welfare') {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              Feedback & Employee Welfare Fund
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Suggestions, issue reporting (with optional anonymity), and welfare financial assistance workflows
            </p>
          </div>
          <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['feedback', 'welfare'] as const).map((k) => (
              <button
                key={k}
                onClick={() => setFwTab(k)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize ${
                  fwTab === k ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
                }`}
              >
                {k === 'feedback' ? 'Feedback & Suggestions' : 'Welfare Fund'}
              </button>
            ))}
          </div>
        </div>

        {fwTab === 'feedback' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/feedbacks', { method: 'POST', body: JSON.stringify(fbForm) });
                onNotify('Feedback submitted.');
                setFbForm({ kind: 'Feedback', subject: '', message: '', is_anonymous: false });
                loadAll();
              }}
              className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 h-fit"
            >
              <h3 className="font-display font-bold text-sm">Submit Feedback / Issue</h3>
              <select
                value={fbForm.kind}
                onChange={(e) => setFbForm({ ...fbForm, kind: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Feedback">Feedback</option>
                <option value="Suggestion">Suggestion</option>
                <option value="Complaint">Complaint</option>
                <option value="Issue">Operational Issue</option>
              </select>
              <input required placeholder="Subject *" value={fbForm.subject} onChange={(e) => setFbForm({ ...fbForm, subject: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <textarea required rows={4} placeholder="Message *" value={fbForm.message} onChange={(e) => setFbForm({ ...fbForm, message: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              {Boolean(branding.anonymous_feedback_enabled) && (
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input type="checkbox" checked={fbForm.is_anonymous} onChange={(e) => setFbForm({ ...fbForm, is_anonymous: e.target.checked })} />
                  Submit anonymously
                </label>
              )}
              <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">Submit</button>
            </form>
            <div className="lg:col-span-8 space-y-3">
              {feedbacks.length === 0 ? (
                <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-slate-400 text-xs">No feedback submissions yet.</div>
              ) : (
                feedbacks.map((f) => (
                  <div key={f.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>{f.kind} · {f.author_name}</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">{f.status}</span>
                    </div>
                    <div className="font-semibold text-sm">{f.subject}</div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{f.message}</p>
                    {f.response_text && (
                      <div className="text-xs text-emerald-700 dark:text-emerald-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                        Response: {f.response_text}
                      </div>
                    )}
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
                await apiFetch('/welfare', { method: 'POST', body: JSON.stringify(wfForm) });
                onNotify('Welfare assistance application submitted.');
                setWfForm((f) => ({ ...f, amount_requested: 0, reason: '' }));
                loadAll();
              }}
              className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 h-fit"
            >
              <h3 className="font-display font-bold text-sm">Welfare Assistance Application</h3>
              <select required value={wfForm.employee_id} onChange={(e) => setWfForm({ ...wfForm, employee_id: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="">Select Employee</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>)}
              </select>
              <input placeholder="Assistance Type (e.g. Medical, Family)" value={wfForm.request_type} onChange={(e) => setWfForm({ ...wfForm, request_type: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input type="number" min={0} placeholder="Amount Requested" value={wfForm.amount_requested || ''} onChange={(e) => setWfForm({ ...wfForm, amount_requested: Number(e.target.value) })} className="w-full px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <textarea required rows={3} placeholder="Reason *" value={wfForm.reason} onChange={(e) => setWfForm({ ...wfForm, reason: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">Submit Welfare Request</button>
            </form>
            <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs">
                  <tr>
                    <th className="px-4 py-3 text-start">Tracking ID</th>
                    <th className="px-4 py-3 text-start">Employee & Type</th>
                    <th className="px-4 py-3 text-end">Requested</th>
                    <th className="px-4 py-3 text-end">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {welfareList.length === 0 ? (
                    <tr><td colSpan={4} className="px-4 py-10 text-center text-slate-400 text-xs">No welfare applications submitted.</td></tr>
                  ) : (
                    welfareList.map((w) => (
                      <tr key={w.id}>
                        <td className="px-4 py-3 font-mono-num text-xs font-semibold">{w.tracking_id}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{w.employee_name}</div>
                          <div className="text-xs text-slate-400">{w.request_type} · {w.reason}</div>
                        </td>
                        <td className="px-4 py-3 text-end font-mono-num text-xs">{Number(w.amount_requested).toLocaleString()}</td>
                        <td className="px-4 py-3 text-end text-xs font-medium">{w.status}</td>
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
  }

  // ==================== ADVANCED REPORTS CENTER ====================
  if (mode === 'reports') {
    const columns = reportRows.length > 0 ? Object.keys(reportRows[0]).filter((k) => !k.endsWith('_json')).slice(0, 8) : [];

    return (
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">Advanced Report Center</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Live database reports with PDF, Excel, CSV export, and print support — strictly authorized to your RBAC scope
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => exportToExcel(reportRows, `RMS-${reportType}-Report`)}
              disabled={reportRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg disabled:opacity-40"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
            </button>
            <button
              onClick={() => exportToCsv(reportRows, `RMS-${reportType}-Report`)}
              disabled={reportRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg disabled:opacity-40"
            >
              CSV
            </button>
            <button
              onClick={() =>
                exportTableToPdf({
                  title: `${reportType.toUpperCase()} Report`,
                  columns,
                  rows: reportRows.map((r) => columns.map((c) => r[c] ?? '')),
                  branding,
                  fileName: `RMS-${reportType}-Report`,
                })
              }
              disabled={reportRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" /> PDF
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#0F2942] text-white rounded-lg no-print"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 no-print">
          {[
            ['employees', 'Employee Report'],
            ['attendance', 'Attendance Report'],
            ['leave', 'Leave Report'],
            ['salary', 'Salary & Financial'],
            ['activities', 'Activities Report'],
            ['qafila', 'Qafila Report'],
            ['ijtima', 'Ijtima Report'],
            ['tasks', 'Task & Target Report'],
            ['applications', 'Applications Report'],
            ['welfare', 'Welfare Fund Report'],
            ['organization', 'Organization Units'],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => {
                setReportType(key);
                fetchReportData(key);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                reportType === key
                  ? 'bg-[#0F5132] text-white border-[#0F5132]'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          {loadingReport ? (
            <div className="p-10 text-center text-xs text-slate-400">Querying live database...</div>
          ) : reportRows.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">No records found for this report.</div>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  {columns.map((col) => (
                    <th key={col} className="px-4 py-3 text-start font-semibold capitalize">
                      {col.replace(/_/g, ' ')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {reportRows.map((row, i) => (
                  <tr key={i}>
                    {columns.map((col) => (
                      <td key={col} className="px-4 py-2.5 font-mono-num">
                        {String(row[col] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  }

  // ==================== AI ASSISTANT (SERVER-SIDE GEMINI) ====================
  const sampleQuestions = [
    'Generate an executive monthly summary based strictly on current database records.',
    'How many employees were present, late, or absent this month?',
    'Which organizational unit completed the highest percentage of activity targets?',
    'Summarize Qafila and Ijtima participation statistics recorded in the system.',
  ];

  async function askAi(promptText?: string) {
    const q = (promptText ?? aiQuestion).trim();
    if (!q) return;
    setAiLoading(true);
    setAiQuestion('');
    try {
      const res = await apiFetch<{ answer: string; verifiedSources: any }>('/ai/analyze', {
        method: 'POST',
        body: JSON.stringify({ question: q, language }),
      });
      setAiHistory((prev) => [...prev, { q, a: res.answer, sources: res.verifiedSources }]);
    } catch (err: any) {
      setAiHistory((prev) => [
        ...prev,
        { q, a: `Error: ${err?.message || 'Unable to reach server-side AI service.'}` },
      ]);
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Bot className="w-6 h-6 text-[#0F5132]" /> RMS Analytical AI Assistant
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Natural language insights strictly grounded in your authorized RMS database records (English · বাংলা · اردو)
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {sampleQuestions.map((sq) => (
          <button
            key={sq}
            disabled={aiLoading}
            onClick={() => askAi(sq)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-[#0F5132] text-slate-700 dark:text-slate-300 text-start"
          >
            {sq}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-[420px]">
        <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[520px]">
          {aiHistory.length === 0 ? (
            <div className="py-16 text-center text-slate-400 text-sm max-w-md mx-auto">
              Ask a question about attendance, organizational targets, Qafila, Ijtima, or monthly performance.
              Responses are verified strictly against live database rows accessible to your role ({user.role_name}).
            </div>
          ) : (
            aiHistory.map((item, idx) => (
              <div key={idx} className="space-y-2.5">
                <div className="flex justify-end">
                  <div className="max-w-xl px-4 py-2.5 rounded-xl bg-[#0F2942] text-white text-sm">
                    {item.q}
                  </div>
                </div>
                <div className="flex justify-start">
                  <div className="max-w-2xl px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-sm whitespace-pre-wrap leading-relaxed">
                    {item.a}
                    {item.sources && (
                      <div className="mt-3 pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px] font-mono-num text-slate-400">
                        Verified DB Scope: {item.sources.employeesCount} employees · {item.sources.attendanceCount} attendance rows · {item.sources.activityGroups} activity groups · Salary data: {item.sources.salaryIncluded ? 'Authorized' : 'Redacted'}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
          {aiLoading && <div className="text-xs text-slate-400 animate-pulse">Analyzing authorized database records...</div>}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askAi();
          }}
          className="p-4 border-t border-slate-200 dark:border-slate-800 flex gap-2"
        >
          <input
            value={aiQuestion}
            onChange={(e) => setAiQuestion(e.target.value)}
            placeholder="Ask in English, বাংলা, or اردو..."
            className="flex-1 px-4 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-[#0F5132]"
          />
          <button
            type="submit"
            disabled={aiLoading || !aiQuestion.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F5132] rounded-lg disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" /> Analyze
          </button>
        </form>
      </div>
    </div>
  );
};

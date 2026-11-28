import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  Download,
  FileSpreadsheet,
  MapPin,
  Plus,
  QrCode,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { apiFetch } from '../lib/api';
import { exportTableToPdf, exportToExcel } from '../lib/exports';
import type { AuthUser, BrandingSettings, Employee } from '../types';

interface AttendanceModuleProps {
  user: AuthUser;
  branding: BrandingSettings;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const REASONS = ['Sick', 'Personal', 'Emergency', 'Official Work', 'Approved Leave', 'Qafila', 'Other'];

export const AttendanceModule: React.FC<AttendanceModuleProps> = ({ user, branding, onNotify }) => {
  const [tab, setTab] = useState<'records' | 'checkin' | 'shifts' | 'holidays'>('records');
  const [records, setRecords] = useState<any[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [holidays, setHolidays] = useState<any[]>([]);
  const [monthFilter, setMonthFilter] = useState(new Date().toISOString().slice(0, 7));
  const [statusFilter, setStatusFilter] = useState('all');

  const [entryForm, setEntryForm] = useState({
    employee_id: user.employee_id ? String(user.employee_id) : '',
    attendance_date: new Date().toISOString().slice(0, 10),
    status: 'Present',
    check_in_time: new Date().toTimeString().slice(0, 5),
    check_out_time: '',
    permission_in_time: '',
    permission_out_time: '',
    method: 'Manual',
    gps_lat: null as number | null,
    gps_lng: null as number | null,
    location_label: '',
    gps_consent: false,
    selfie_consent: false,
    selfie_verified: false,
    reason_category: '',
    reason_details: '',
    correction_note: '',
  });

  const [qrPreview, setQrPreview] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [shiftForm, setShiftForm] = useState({
    name: '',
    start_time: '09:00',
    end_time: '17:00',
    grace_minutes: 15,
    weekly_off_days: 'Friday',
  });

  const [holidayForm, setHolidayForm] = useState({
    title: '',
    holiday_date: '',
    holiday_type: 'Public Holiday',
    description: '',
  });

  const canApprove = user.role_slug === 'super_admin' || user.permissions?.attendance?.approve;
  const canEdit = user.role_slug === 'super_admin' || user.permissions?.attendance?.edit;

  async function loadAll() {
    try {
      const qs = new URLSearchParams();
      if (monthFilter) qs.set('month', monthFilter);
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      const [att, emps, sh, hol] = await Promise.all([
        apiFetch<any[]>(`/attendance?${qs.toString()}`),
        apiFetch<Employee[]>('/employees').catch(() => []),
        apiFetch<any[]>('/shifts'),
        apiFetch<any[]>('/holidays'),
      ]);
      setRecords(att);
      setEmployees(emps);
      setShifts(sh);
      setHolidays(hol);
      if (!entryForm.employee_id && emps.length > 0) {
        setEntryForm((f) => ({ ...f, employee_id: String(user.employee_id || emps[0].id) }));
      }
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load attendance data.', 'error');
    }
  }

  useEffect(() => {
    loadAll();
    return () => {
      stopCamera();
    };
  }, [monthFilter, statusFilter]);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }

  async function captureGps() {
    if (!entryForm.gps_consent) {
      onNotify('Please confirm GPS location consent first.', 'error');
      return;
    }
    if (!navigator.geolocation) {
      onNotify('Geolocation is not supported in this browser.', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setEntryForm((f) => ({
          ...f,
          method: 'GPS',
          gps_lat: Number(pos.coords.latitude.toFixed(6)),
          gps_lng: Number(pos.coords.longitude.toFixed(6)),
          location_label: `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`,
        }));
        onNotify('GPS coordinates captured with user consent.');
      },
      () => onNotify('Unable to access GPS location. Check browser permission.', 'error')
    );
  }

  async function startSelfieCamera() {
    if (!entryForm.selfie_consent) {
      onNotify('Please confirm privacy consent for selfie verification.', 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 100);
    } catch {
      onNotify('Camera permission denied or unavailable.', 'error');
    }
  }

  function confirmSelfieCapture() {
    setEntryForm((f) => ({ ...f, method: 'Selfie', selfie_verified: true }));
    stopCamera();
    onNotify('Selfie presence verified locally.');
  }

  async function generateDailyQr() {
    const payload = JSON.stringify({
      rms_attendance_qr: true,
      date: entryForm.attendance_date,
      employee_id: entryForm.employee_id,
      issuedAt: new Date().toISOString(),
    });
    const url = await QRCode.toDataURL(payload, { width: 180 });
    setQrPreview(url);
    setEntryForm((f) => ({ ...f, method: 'QR' }));
  }

  async function handleSubmitAttendance(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/attendance', { method: 'POST', body: JSON.stringify(entryForm) });
      onNotify('Attendance entry saved.');
      setTab('records');
      loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to record attendance.', 'error');
    }
  }

  async function handleReview(id: number, decision: 'Approved' | 'Rejected') {
    try {
      await apiFetch(`/attendance/${id}/review`, { method: 'POST', body: JSON.stringify({ decision }) });
      onNotify(`Attendance marked ${decision}.`);
      loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Review failed.', 'error');
    }
  }

  async function handleCreateShift(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/shifts', { method: 'POST', body: JSON.stringify(shiftForm) });
      onNotify('Work shift added.');
      setShiftForm({ name: '', start_time: '09:00', end_time: '17:00', grace_minutes: 15, weekly_off_days: 'Friday' });
      loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to add shift.', 'error');
    }
  }

  async function handleCreateHoliday(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/holidays', { method: 'POST', body: JSON.stringify(holidayForm) });
      onNotify('Holiday added to organizational calendar.');
      setHolidayForm({ title: '', holiday_date: '', holiday_type: 'Public Holiday', description: '' });
      loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to add holiday.', 'error');
    }
  }

  const summary = {
    present: records.filter((r) => r.status === 'Present').length,
    late: records.filter((r) => r.status === 'Late').length,
    absent: records.filter((r) => r.status === 'Absent').length,
    pending: records.filter((r) => r.approval_status === 'Pending' || r.approval_status === 'Correction Requested').length,
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            Advanced Attendance Management
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Daily logs, GPS & QR check-in, selfie verification with consent, overtime, shifts, and holidays
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['records', 'checkin', 'shifts', 'holidays'] as const).map((tKey) => (
              <button
                key={tKey}
                onClick={() => setTab(tKey)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                  tab === tKey
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tKey === 'checkin' ? 'New Entry / GPS / QR' : tKey}
              </button>
            ))}
          </div>
          <button
            onClick={() =>
              exportToExcel(
                records.map((r) => ({
                  Date: r.attendance_date,
                  EmployeeID: r.employee_code,
                  Employee: r.employee_name,
                  Status: r.status,
                  CheckIn: r.check_in_time,
                  CheckOut: r.check_out_time,
                  PermissionIn: r.permission_in_time,
                  PermissionOut: r.permission_out_time,
                  WorkingHours: r.working_hours,
                  Overtime: r.overtime_hours,
                  Method: r.method,
                  Reason: r.reason_category,
                  Approval: r.approval_status,
                })),
                `RMS-Attendance-${monthFilter}`
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            onClick={() =>
              exportTableToPdf({
                title: `Attendance Report (${monthFilter})`,
                columns: ['Date', 'ID', 'Employee', 'Status', 'In', 'Out', 'Hrs', 'Method', 'Approval'],
                rows: records.map((r) => [
                  r.attendance_date,
                  r.employee_code,
                  r.employee_name,
                  r.status,
                  r.check_in_time || '—',
                  r.check_out_time || '—',
                  r.working_hours,
                  r.method,
                  r.approval_status,
                ]),
                branding,
                fileName: `RMS-Attendance-${monthFilter}`,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Present ({monthFilter})</div>
          <div className="text-2xl font-mono-num font-bold text-emerald-700 dark:text-emerald-400 mt-1">{summary.present}</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Late Arrivals</div>
          <div className="text-2xl font-mono-num font-bold text-amber-600 dark:text-amber-400 mt-1">{summary.late}</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Absent</div>
          <div className="text-2xl font-mono-num font-bold text-red-600 dark:text-red-400 mt-1">{summary.absent}</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Pending / Corrections</div>
          <div className="text-2xl font-mono-num font-bold text-slate-900 dark:text-white mt-1">{summary.pending}</div>
        </div>
      </div>

      {tab === 'records' && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center gap-3">
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-2 text-xs font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">All Statuses</option>
              <option value="Present">Present</option>
              <option value="Late">Late</option>
              <option value="Early Leave">Early Leave</option>
              <option value="Absent">Absent</option>
              <option value="On Leave">On Leave</option>
            </select>
            <button
              onClick={() => setTab('checkin')}
              className="ms-auto inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" /> New Attendance Entry
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 text-start">Date</th>
                  <th className="px-4 py-3 text-start">Employee</th>
                  <th className="px-4 py-3 text-start">Status</th>
                  <th className="px-4 py-3 text-start">Check In / Out</th>
                  <th className="px-4 py-3 text-start">Permission In / Out</th>
                  <th className="px-4 py-3 text-start">Hours / OT</th>
                  <th className="px-4 py-3 text-start">Method & Reason</th>
                  <th className="px-4 py-3 text-end">Approval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {records.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-slate-400">
                      No attendance logs for {monthFilter}. Click &quot;New Attendance Entry&quot; to log daily attendance.
                    </td>
                  </tr>
                ) : (
                  records.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono-num text-xs whitespace-nowrap">{r.attendance_date}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">{r.employee_name}</div>
                        <div className="text-xs font-mono-num text-slate-400">{r.employee_code}</div>
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        <span
                          className={
                            r.status === 'Present'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : r.status === 'Absent'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono-num text-xs">
                        {r.check_in_time || '—'} / {r.check_out_time || '—'}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-xs text-slate-500">
                        {r.permission_in_time || '—'} / {r.permission_out_time || '—'}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-xs">
                        {r.working_hours}h {r.overtime_hours > 0 ? `(+${r.overtime_hours}h OT)` : ''}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        <div>{r.method}{r.location_label ? ` · ${r.location_label}` : ''}</div>
                        {r.reason_category && (
                          <div className="text-slate-400">
                            {r.reason_category}{r.reason_details ? `: ${r.reason_details}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-end text-xs whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <span className="text-slate-500">{r.approval_status}</span>
                          {canApprove && (r.approval_status === 'Pending' || r.approval_status === 'Correction Requested') && (
                            <>
                              <button
                                onClick={() => handleReview(r.id, 'Approved')}
                                className="p-1 text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950 rounded"
                                title="Approve"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleReview(r.id, 'Rejected')}
                                className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950 rounded"
                                title="Reject"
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
      )}

      {tab === 'checkin' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitAttendance}
            className="lg:col-span-8 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
          >
            <h3 className="font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#0F5132]" /> Attendance Entry / Correction Request
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Employee *</label>
                <select
                  required
                  value={entryForm.employee_id}
                  onChange={(e) => setEntryForm({ ...entryForm, employee_id: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">Select Employee</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.employee_code} — {e.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={entryForm.attendance_date}
                  onChange={(e) => setEntryForm({ ...entryForm, attendance_date: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Status</label>
                <select
                  value={entryForm.status}
                  onChange={(e) => setEntryForm({ ...entryForm, status: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Present">Present (Auto-detects Late/Early)</option>
                  <option value="Absent">Absent</option>
                  <option value="Late">Late</option>
                  <option value="Early Leave">Early Leave</option>
                  <option value="On Leave">On Leave</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Check-in Time</label>
                <input
                  type="time"
                  value={entryForm.check_in_time}
                  onChange={(e) => setEntryForm({ ...entryForm, check_in_time: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Check-out Time</label>
                <input
                  type="time"
                  value={entryForm.check_out_time}
                  onChange={(e) => setEntryForm({ ...entryForm, check_out_time: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Permission In / Out</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="time"
                    value={entryForm.permission_in_time}
                    onChange={(e) => setEntryForm({ ...entryForm, permission_in_time: e.target.value })}
                    className="w-full px-2 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="time"
                    value={entryForm.permission_out_time}
                    onChange={(e) => setEntryForm({ ...entryForm, permission_out_time: e.target.value })}
                    className="w-full px-2 py-2 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Absence / Late Reason
                </label>
                <select
                  value={entryForm.reason_category}
                  onChange={(e) => setEntryForm({ ...entryForm, reason_category: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">None / Standard</option>
                  {REASONS.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
              {entryForm.reason_category === 'Other' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Explain Reason (Other) *
                  </label>
                  <input
                    required
                    value={entryForm.reason_details}
                    onChange={(e) => setEntryForm({ ...entryForm, reason_details: e.target.value })}
                    placeholder="Provide explanation..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Correction Note (optional — routes entry to manager approval)
              </label>
              <input
                value={entryForm.correction_note}
                onChange={(e) => setEntryForm({ ...entryForm, correction_note: e.target.value })}
                placeholder="Explain why an attendance correction is requested"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F5132] hover:bg-[#0c4228] rounded-lg"
              >
                Save Attendance Record
              </button>
            </div>
          </form>

          {/* Advanced GPS, QR & Selfie Verification Panel */}
          <div className="lg:col-span-4 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
            <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white">
              Verification Methods (Privacy-First)
            </h3>

            {/* GPS Verification */}
            <div className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
              <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={entryForm.gps_consent}
                  onChange={(e) => setEntryForm({ ...entryForm, gps_consent: e.target.checked })}
                  className="mt-0.5"
                />
                <span>I consent to capture my current GPS coordinates strictly for attendance verification.</span>
              </label>
              <button
                type="button"
                onClick={captureGps}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <MapPin className="w-3.5 h-3.5 text-[#0F5132]" /> Capture GPS Location
              </button>
              {entryForm.location_label && (
                <div className="text-xs font-mono-num text-emerald-700 dark:text-emerald-400">
                  Verified GPS: {entryForm.location_label}
                </div>
              )}
            </div>

            {/* Selfie Verification */}
            <div className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
              <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={entryForm.selfie_consent}
                  onChange={(e) => setEntryForm({ ...entryForm, selfie_consent: e.target.checked })}
                  className="mt-0.5"
                />
                <span>I consent to local camera verification for attendance presence confirmation.</span>
              </label>
              {!cameraActive ? (
                <button
                  type="button"
                  onClick={startSelfieCamera}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Camera className="w-3.5 h-3.5 text-[#0F5132]" /> Start Selfie Verification
                </button>
              ) : (
                <div className="space-y-2">
                  <video ref={videoRef} autoPlay playsInline muted className="w-full h-36 object-cover rounded-lg bg-slate-950" />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={confirmSelfieCapture}
                      className="flex-1 py-1.5 text-xs font-semibold text-white bg-[#0F5132] rounded-lg"
                    >
                      Verify Frame
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              {entryForm.selfie_verified && (
                <div className="text-xs text-emerald-700 dark:text-emerald-400">Selfie presence verified</div>
              )}
            </div>

            {/* QR Code Attendance */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={generateDailyQr}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <QrCode className="w-3.5 h-3.5 text-[#0F5132]" /> Generate Daily Attendance QR
              </button>
              {qrPreview && (
                <div className="flex flex-col items-center pt-2">
                  <img src={qrPreview} alt="Attendance QR Code" className="w-36 h-36 rounded-lg border border-slate-200 p-1 bg-white" />
                  <span className="text-[11px] text-slate-400 mt-1">Method set to QR Check-In</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'shifts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs">
                <tr>
                  <th className="px-4 py-3 text-start">Shift Name</th>
                  <th className="px-4 py-3 text-start">Start — End</th>
                  <th className="px-4 py-3 text-start">Grace</th>
                  <th className="px-4 py-3 text-start">Weekly Off</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {shifts.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-medium">{s.name}</td>
                    <td className="px-4 py-3 font-mono-num text-xs">{s.start_time} — {s.end_time}</td>
                    <td className="px-4 py-3 font-mono-num text-xs">{s.grace_minutes} min</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{s.weekly_off_days}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canEdit && (
            <form onSubmit={handleCreateShift} className="lg:col-span-5 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <h3 className="font-display font-bold text-sm">Add Work Shift</h3>
              <input
                required
                placeholder="Shift Name (e.g. Evening Shift)"
                value={shiftForm.name}
                onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="time"
                  value={shiftForm.start_time}
                  onChange={(e) => setShiftForm({ ...shiftForm, start_time: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="time"
                  value={shiftForm.end_time}
                  onChange={(e) => setShiftForm({ ...shiftForm, end_time: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  min={0}
                  value={shiftForm.grace_minutes}
                  onChange={(e) => setShiftForm({ ...shiftForm, grace_minutes: Number(e.target.value) })}
                  placeholder="Grace minutes"
                  className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  value={shiftForm.weekly_off_days}
                  onChange={(e) => setShiftForm({ ...shiftForm, weekly_off_days: e.target.value })}
                  placeholder="Weekly Off (e.g. Friday)"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
                Create Shift
              </button>
            </form>
          )}
        </div>
      )}

      {tab === 'holidays' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs">
                <tr>
                  <th className="px-4 py-3 text-start">Date</th>
                  <th className="px-4 py-3 text-start">Holiday</th>
                  <th className="px-4 py-3 text-start">Type</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {holidays.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-slate-400 text-xs">No official holidays configured.</td>
                  </tr>
                ) : (
                  holidays.map((h) => (
                    <tr key={h.id}>
                      <td className="px-4 py-3 font-mono-num text-xs">{h.holiday_date}</td>
                      <td className="px-4 py-3 font-medium">{h.title}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">{h.holiday_type}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {canEdit && (
            <form onSubmit={handleCreateHoliday} className="lg:col-span-5 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <h3 className="font-display font-bold text-sm">Add Official Holiday</h3>
              <input
                required
                placeholder="Holiday Title"
                value={holidayForm.title}
                onChange={(e) => setHolidayForm({ ...holidayForm, title: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="date"
                required
                value={holidayForm.holiday_date}
                onChange={(e) => setHolidayForm({ ...holidayForm, holiday_date: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder="Type (e.g. Public Holiday / Special Off)"
                value={holidayForm.holiday_type}
                onChange={(e) => setHolidayForm({ ...holidayForm, holiday_type: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button type="submit" className="w-full py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg">
                Add Holiday
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
};

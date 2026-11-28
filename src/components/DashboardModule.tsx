import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, RefreshCw, Plus } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { t } from '../lib/i18n';
import type { AuthUser, DashboardSummary, LanguageCode } from '../types';

interface DashboardModuleProps {
  user: AuthUser;
  language: LanguageCode;
  onNavigate: (moduleId: string) => void;
}

const PIE_COLORS = ['#0F5132', '#0F2942', '#B48A1E', '#2563EB', '#059669', '#475569'];

export const DashboardModule: React.FC<DashboardModuleProps> = ({ user, language, onNavigate }) => {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadDashboard() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<DashboardSummary>('/dashboard/summary');
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div key={i} className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 flex items-center justify-between">
        <span>{error}</span>
        <button onClick={loadDashboard} className="px-3 py-1.5 text-xs font-medium bg-red-600 text-white rounded-lg">
          Retry
        </button>
      </div>
    );
  }

  const k = data!.kpis;
  const kpiCards = [
    { label: t(language, 'totalEmployees'), value: k.totalEmployees, sub: `${k.activeEmployees} active`, nav: 'employees' },
    { label: t(language, 'presentToday'), value: k.presentToday, sub: `${k.lateToday} late · ${k.absentToday} absent`, nav: 'attendance' },
    { label: t(language, 'pendingApplications'), value: k.pendingApplications, sub: `${k.totalLeaveRequests} leave requests`, nav: 'applications' },
    {
      label: t(language, 'monthlySalarySummary'),
      value: k.monthlySalaryTotal !== null ? k.monthlySalaryTotal.toLocaleString() : 'Restricted',
      sub: k.monthlySalaryTotal !== null ? `${k.monthlySalarySlips} slips (${data!.month})` : 'Role-restricted',
      nav: 'salary',
    },
    { label: t(language, 'targetAchievement'), value: `${k.targetAchievementPct}%`, sub: `${k.monthlyAchieved} / ${k.monthlyTarget} target`, nav: 'activities' },
    { label: t(language, 'totalQafila'), value: k.totalQafila, sub: 'Registered Qafila records', nav: 'qafila' },
    { label: t(language, 'totalIjtima'), value: k.totalIjtima, sub: 'Scheduled & completed', nav: 'ijtima' },
    { label: t(language, 'pendingTasks'), value: k.pendingTasks, sub: `${k.totalActivities} monthly activity logs`, nav: 'tasks' },
  ];

  const isDatabaseEmpty =
    k.totalEmployees === 0 && k.totalActivities === 0 && k.totalQafila === 0 && k.totalIjtima === 0;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            {t(language, 'dashboard')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {user.full_name} · {user.role_name} · Scope: {user.scope_level} · Period {data!.month}
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => onNavigate('employees')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F5132] hover:bg-[#0c4228] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Register Employee
          </button>
          <button
            onClick={() => onNavigate('attendance')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            Record Attendance
          </button>
          <button
            onClick={loadDashboard}
            className="p-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
            title="Refresh live database metrics"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* First-Run Onboarding Guide (when DB has 0 real records yet) */}
      {isDatabaseEmpty && (
        <div className="p-5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-emerald-950 dark:text-emerald-200">
              Live Production Database Initialized — Zero Demo Data
            </div>
            <p className="text-xs text-emerald-900/80 dark:text-emerald-300/80 max-w-2xl">
              All analytics and charts query your real relational database directly. Start by defining your
              organizational hierarchy (Departments, Zones, Districts) and registering your first employee in Reza HR Department.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => onNavigate('organization')}
              className="px-3.5 py-2 text-xs font-semibold text-[#0F5132] bg-white dark:bg-slate-900 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800 rounded-lg hover:bg-emerald-50 whitespace-nowrap"
            >
              1. Setup Organization
            </button>
            <button
              onClick={() => onNavigate('employees')}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F5132] rounded-lg hover:bg-[#0c4228] whitespace-nowrap"
            >
              2. Add Employees
            </button>
          </div>
        </div>
      )}

      {/* 8 Real KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((card) => (
          <button
            key={card.label}
            onClick={() => onNavigate(card.nav)}
            className="text-start p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#0F5132]/50 dark:hover:border-emerald-700 transition-colors group"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{card.label}</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover:text-[#0F5132] dark:group-hover:text-emerald-400 transition-colors" />
            </div>
            <div className="mt-2 text-2xl font-display font-bold font-mono-num text-slate-900 dark:text-white">
              {card.value}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">{card.sub}</div>
          </button>
        ))}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Attendance Trend Line Chart */}
        <div className="lg:col-span-7 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Attendance Trend</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Daily present, late, and absent counts from database</p>
            </div>
          </div>
          {data!.charts.attendanceTrend.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center text-slate-400 text-sm border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
              <p>No attendance records logged yet.</p>
              <button
                onClick={() => onNavigate('attendance')}
                className="mt-3 px-3 py-1.5 text-xs font-medium text-[#0F5132] dark:text-emerald-400 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Log First Attendance
              </button>
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data!.charts.attendanceTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="present" stroke="#0F5132" strokeWidth={2} name="Present" />
                  <Line type="monotone" dataKey="late" stroke="#D97706" strokeWidth={2} name="Late" />
                  <Line type="monotone" dataKey="absent" stroke="#DC2626" strokeWidth={2} name="Absent" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Department Distribution Pie Chart */}
        <div className="lg:col-span-5 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Workforce by Department</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Active employee headcount distribution</p>
          </div>
          {data!.charts.departmentDistribution.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center text-slate-400 text-sm border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
              <p>No active employees registered yet.</p>
              <button
                onClick={() => onNavigate('employees')}
                className="mt-3 px-3 py-1.5 text-xs font-medium text-[#0F5132] dark:text-emerald-400 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Register Employee
              </button>
            </div>
          ) : (
            <div className="h-64 flex items-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data!.charts.departmentDistribution}
                    dataKey="count"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={86}
                    paddingAngle={2}
                  >
                    {data!.charts.departmentDistribution.map((_entry, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* 12 Configurable Activities Target vs Achievement Bar Chart */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Operational Activities — Target vs Achievement
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aggregated progress across active configurable activity categories
            </p>
          </div>
          <button
            onClick={() => onNavigate('activities')}
            className="text-xs font-medium text-[#0F5132] dark:text-emerald-400 hover:underline self-start sm:self-auto"
          >
            Open 12 Activities Module
          </button>
        </div>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data!.charts.activityPerformance} margin={{ bottom: 24 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-18} textAnchor="end" height={56} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="target" fill="#94A3B8" name="Target" radius={[4, 4, 0, 0]} />
              <Bar dataKey="achieved" fill="#0F5132" name="Achieved" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

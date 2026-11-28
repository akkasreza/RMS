export type LanguageCode = 'en' | 'bn' | 'ur';

export interface BrandingSettings {
  app_name: string;
  short_name: string;
  hr_department_name: string;
  organization_name: string;
  logo_data_url: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  login_subtitle: string;
  report_header: string;
  document_footer: string;
  contact_email: string;
  contact_phone: string;
  contact_address: string;
  default_language: LanguageCode;
  session_timeout_minutes: number;
  ai_provider: string;
  ai_enabled: number;
  anonymous_feedback_enabled: number;
}

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role_id: number;
  role_name: string;
  role_slug: string;
  scope_level: string;
  permissions: Record<string, Record<string, boolean>>;
  employee_id: number | null;
  scope_org_unit_id: number | null;
  allowed_org_ids: number[] | null;
  totp_enabled: boolean;
}

export interface OrgUnit {
  id: number;
  name: string;
  code: string;
  level_type: string;
  parent_id: number | null;
  parent_name?: string;
  nigran_employee_id: number | null;
  nigran_name?: string;
  description: string;
  status: string;
}

export interface Employee {
  id: number;
  employee_code: string;
  full_name: string;
  profile_picture: string;
  father_name: string;
  mother_name: string;
  dob: string;
  mobile: string;
  email: string;
  present_address: string;
  permanent_address: string;
  emergency_contact: string;
  joining_date: string;
  designation: string;
  department_id: number | null;
  division_id: number | null;
  zone_id: number | null;
  district_id: number | null;
  upazila_id: number | null;
  union_id: number | null;
  unit_id: number | null;
  department_name?: string;
  division_name?: string;
  zone_name?: string;
  district_name?: string;
  upazila_name?: string;
  union_name?: string;
  unit_name?: string;
  shift_id: number | null;
  shift_name?: string;
  assigned_responsibility: string;
  employment_status: string;
  basic_salary?: number;
  allowances?: number;
  bank_account?: string;
  tax_id?: string;
}

export interface DashboardSummary {
  month: string;
  kpis: {
    totalEmployees: number;
    activeEmployees: number;
    presentToday: number;
    absentToday: number;
    lateToday: number;
    pendingApplications: number;
    totalLeaveRequests: number;
    monthlySalaryTotal: number | null;
    monthlySalarySlips: number;
    totalActivities: number;
    monthlyTarget: number;
    monthlyAchieved: number;
    targetAchievementPct: number;
    totalQafila: number;
    totalIjtima: number;
    pendingTasks: number;
  };
  charts: {
    attendanceTrend: Array<{ date: string; present: number; late: number; absent: number }>;
    activityPerformance: Array<{ name: string; target: number; achieved: number }>;
    departmentDistribution: Array<{ name: string; count: number }>;
  };
}

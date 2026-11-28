import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Globe, Lock, Mail, ShieldCheck, User, Building2, Sun, Moon } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import { LANGUAGES } from '../lib/i18n';
import type { BrandingSettings, LanguageCode } from '../types';
import { RmsLogo } from './RmsLogo';
import heroAtriumImg from '../assets/images/rms_enterprise_hero_1795839662266.jpg';

interface AuthScreenProps {
  branding: BrandingSettings;
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onAuthenticated: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  branding,
  language,
  onLanguageChange,
  darkMode,
  onToggleDarkMode,
  onAuthenticated,
}) => {
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [fullName, setFullName] = useState('');
  const [organizationName, setOrganizationName] = useState(branding.organization_name || 'Reza Management');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [requires2FA, setRequires2FA] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<{ needsSetup: boolean }>('/auth/status')
      .then((res) => setNeedsSetup(res.needsSetup))
      .catch(() => setNeedsSetup(false));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (needsSetup) {
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match.');
        }
        const res = await apiFetch<{ token: string }>('/auth/bootstrap', {
          method: 'POST',
          body: JSON.stringify({ fullName, email, password, organizationName }),
        });
        setAuthToken(res.token);
        onAuthenticated();
      } else {
        const res = await apiFetch<{ token?: string; requires2FA?: boolean }>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password, totpCode: requires2FA ? totpCode : undefined }),
        });
        if (res.requires2FA) {
          setRequires2FA(true);
          setLoading(false);
          return;
        }
        if (res.token) {
          setAuthToken(res.token);
          onAuthenticated();
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Left Architectural Brand Panel */}
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between p-12 overflow-hidden bg-[#0F2942]">
        <img
          src={heroAtriumImg}
          alt="REZA MANAGEMENT SYSTEM Headquarters Atrium"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = 'none';
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-[#0F2942]/70 to-[#0F5132]/40" />

        <div className="relative z-10 flex items-center gap-3.5">
          <RmsLogo
            logoDataUrl={branding.logo_data_url}
            primaryColor={branding.primary_color}
            accentColor={branding.accent_color}
            size={44}
          />
          <div>
            <div className="text-lg font-display font-bold tracking-tight text-white">
              {branding.app_name || 'REZA MANAGEMENT SYSTEM'}
            </div>
            <div className="text-xs text-emerald-200/90">
              {branding.hr_department_name || 'REZA HR DEPARTMENT'}
            </div>
          </div>
        </div>

        <div className="relative z-10 max-w-xl space-y-6">
          <h1 className="text-4xl xl:text-5xl font-display font-bold leading-tight text-white">
            Unified Enterprise Operations, HR & Organizational Governance
          </h1>
          <p className="text-base text-slate-200/90 leading-relaxed">
            Centralized management from headquarters to local units — combining Reza HR Department,
            digital attendance, payroll, organizational hierarchy, operational activities, Qafila,
            Ijtima, and verified AI analytics.
          </p>
          <div className="pt-4 border-t border-white/15 grid grid-cols-3 gap-6 text-white/90 text-sm">
            <div>
              <div className="font-semibold text-white">Role-Based Isolation</div>
              <div className="text-xs text-slate-300 mt-0.5">11 default roles + custom RBAC</div>
            </div>
            <div>
              <div className="font-semibold text-white">Encrypted Records</div>
              <div className="text-xs text-slate-300 mt-0.5">AES-256-GCM & TOTP 2FA</div>
            </div>
            <div>
              <div className="font-semibold text-white">Trilingual Ready</div>
              <div className="text-xs text-slate-300 mt-0.5">English · বাংলা · اردو</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-300/80 flex items-center justify-between">
          <span>{branding.organization_name || 'Reza Management'}</span>
          <span>Independent Enterprise Platform</span>
        </div>
      </div>

      {/* Right Authentication Form Panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-between p-6 sm:p-10 lg:p-12 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 lg:hidden">
            <RmsLogo
              logoDataUrl={branding.logo_data_url}
              primaryColor={branding.primary_color}
              accentColor={branding.accent_color}
              size={34}
            />
            <span className="font-display font-bold text-sm text-slate-900 dark:text-white">
              {branding.short_name || 'RMS'}
            </span>
          </div>
          <div className="flex items-center gap-2 ms-auto">
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
              <Globe className="w-3.5 h-3.5 text-slate-500 ms-1.5" />
              {LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => onLanguageChange(l.code)}
                  className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    language === l.code
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {l.native}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="w-full max-w-md mx-auto my-auto py-8">
          <div className="mb-8">
            <p className="text-xs font-medium text-[#0F5132] dark:text-emerald-400 mb-2">
              {branding.app_name || 'REZA MANAGEMENT SYSTEM'} · {branding.hr_department_name || 'REZA HR DEPARTMENT'}
            </p>
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white">
              {needsSetup === null
                ? 'Checking system status...'
                : needsSetup
                  ? 'Initialize Super Admin'
                  : requires2FA
                    ? 'Two-Factor Verification'
                    : 'Sign in to RMS'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
              {needsSetup
                ? 'First-run setup: create your primary Super Admin account to claim system ownership and configure your organization.'
                : requires2FA
                  ? 'Enter the 6-digit verification code from your authenticator app.'
                  : branding.login_subtitle || 'Enterprise Integrated Management Platform'}
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-sm">
              {error}
            </div>
          )}

          {needsSetup !== null && (
            <form onSubmit={handleSubmit} className="space-y-4">
              {needsSetup && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Organization Display Name
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                      <input
                        type="text"
                        required
                        value={organizationName}
                        onChange={(e) => setOrganizationName(e.target.value)}
                        placeholder="Reza Management"
                        className="w-full ps-9 pe-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F5132]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Super Admin Full Name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Enter administrator full name"
                        className="w-full ps-9 pe-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F5132]"
                      />
                    </div>
                  </div>
                </>
              )}

              {!requires2FA ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@organization.org"
                        className="w-full ps-9 pe-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F5132]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete={needsSetup ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={needsSetup ? 'Minimum 8 characters' : 'Enter your password'}
                        className="w-full ps-9 pe-10 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F5132]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute end-2.5 top-2.5 p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        aria-label="Toggle password visibility"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {needsSetup && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Confirm Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter password"
                          className="w-full ps-9 pe-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F5132]"
                        />
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    6-Digit Authenticator Code
                  </label>
                  <div className="relative">
                    <ShieldCheck className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                    <input
                      type="text"
                      required
                      maxLength={6}
                      pattern="\d{6}"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                      placeholder="000000"
                      className="w-full ps-9 pe-3 py-2.5 text-sm font-mono-num tracking-widest rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F5132]"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                style={{ backgroundColor: branding.primary_color || '#0F5132' }}
                className="w-full py-2.5 px-4 rounded-lg text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
              >
                {loading
                  ? 'Please wait...'
                  : needsSetup
                    ? 'Create Super Admin & Launch RMS'
                    : requires2FA
                      ? 'Verify & Sign In'
                      : 'Sign In'}
              </button>

              {requires2FA && (
                <button
                  type="button"
                  onClick={() => {
                    setRequires2FA(false);
                    setTotpCode('');
                  }}
                  className="w-full py-2 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  Back to password sign in
                </button>
              )}
            </form>
          )}
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800 pt-4 flex items-center justify-between">
          <span>REZA MANAGEMENT SYSTEM (RMS)</span>
          <span>Secured with scrypt & RBAC</span>
        </div>
      </div>
    </div>
  );
};

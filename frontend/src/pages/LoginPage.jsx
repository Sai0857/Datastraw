import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ShieldCheck, Lock, Mail, ArrowRight, KeyRound, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { authService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import Modal from '../components/common/Modal';

const loginSchema = z.object({
  email: z.string().email('Enter a valid work email'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

const DEMO_ACCOUNTS = [
  { role: 'Super Admin', email: 'admin@datastraw.com', pass: 'Admin@123' },
  { role: 'Operations Manager', email: 'ops.manager@datastraw.com', pass: 'Manager@123' },
  { role: 'Pod Lead (Alpha)', email: 'pod.alpha@datastraw.com', pass: 'PodLead@123' },
  { role: 'Team Leader', email: 'team.lead@datastraw.com', pass: 'TeamLead@123' },
  { role: 'Employee (EMP005)', email: 'employee@datastraw.com', pass: 'Employee@123' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);

  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetStep, setResetStep] = useState('request');

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: 'ops.manager@datastraw.com', password: '' },
  });

  const onSubmit = async (values) => {
    setSubmitting(true);
    try {
      const loggedUser = await login(values.email, values.password);
      toast.success(`Welcome back, ${loggedUser.fullName}`);
      navigate('/');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Login failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestReset = async () => {
    try {
      const res = await authService.forgotPassword(resetEmail);
      if (res.data?.devResetToken) {
        setResetToken(res.data.devResetToken);
        toast.info('Dev reset token generated and auto-filled below.');
      } else {
        toast.success(res.message);
      }
      setResetStep('confirm');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleConfirmReset = async () => {
    try {
      await authService.resetPassword({ token: resetToken, newPassword: resetPassword });
      toast.success('Password reset complete. You may sign in now.');
      setResetModalOpen(false);
      setResetStep('request');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F8FAFC] dark:bg-[#0B1120]">
      {/* Left Enterprise Brand Panel */}
      <div className="lg:w-[46%] bg-gradient-to-br from-[#101828] via-[#172554] to-[#0B1120] text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="inline-flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#06B6D4] flex items-center justify-center font-bold text-lg shadow-lg">
              DS
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">DataStraw Workforce</h1>
              <p className="text-xs text-[#06B6D4] font-medium">Smart Roster Management System</p>
            </div>
          </div>

          <h2 className="mt-12 text-3xl lg:text-4xl font-bold leading-tight">
            Deterministic Workforce Scheduling &amp; Coverage Intelligence.
          </h2>
          <p className="mt-4 text-slate-300 text-sm lg:text-base leading-relaxed max-w-lg">
            Orchestrate multi-brand pods, distinct process calendars, leave impact gates, conflict resolution,
            versioned approvals, and Gemini-assisted operational insights from one platform.
          </p>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg">
            {[
              { title: 'Zero Silent Gaps', desc: 'Hard constraint gates verify every brand, process, and holiday rule.' },
              { title: 'Live Revalidation', desc: 'Instant backup scoring when dedicated specialists become unavailable.' },
              { title: 'Multi-Stage Governance', desc: 'Pod Lead review, Ops Manager sign-off, and full audit history.' },
              { title: 'Verified AI Insights', desc: 'Grounded Gemini explanations anchored in PostgreSQL schedule data.' },
            ].map((item) => (
              <div key={item.title} className="p-4 rounded-2xl bg-white/5 border border-white/10">
                <p className="text-sm font-semibold text-white">{item.title}</p>
                <p className="text-xs text-slate-300 mt-1">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="mt-10 text-xs text-slate-400">
          DataStraw Operations Platform &bull; Role-Based Access &amp; PostgreSQL Persistence
        </p>
      </div>

      {/* Right Login Card */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="max-w-md w-full space-y-6">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-elevated p-7">
            <div className="flex items-center gap-2 text-[#2563EB] text-xs font-semibold uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" /> Secure Enterprise Access
            </div>
            <h3 className="mt-2 text-2xl font-bold text-[#101828] dark:text-white">Sign in to Workspace</h3>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1">
              Enter your DataStraw credentials or select a demo role below.
            </p>

            <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Work Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    {...register('email')}
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                    placeholder="name@datastraw.com"
                  />
                </div>
                {errors.email && <p className="text-xs text-[#DC2626] mt-1">{errors.email.message}</p>}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Password</label>
                  <button
                    type="button"
                    onClick={() => setResetModalOpen(true)}
                    className="text-xs font-medium text-[#2563EB] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    {...register('password')}
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                    placeholder="Enter password"
                  />
                </div>
                {errors.password && <p className="text-xs text-[#DC2626] mt-1">{errors.password.message}</p>}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition disabled:opacity-50"
              >
                {submitting ? 'Authenticating...' : 'Sign In'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* Quick Role Demo Access */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#101828] dark:text-white mb-3">
              <Sparkles className="w-4 h-4 text-[#06B6D4]" /> Quick Demo Credentials (Click to Autofill)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setValue('email', acc.email);
                    setValue('password', acc.pass);
                  }}
                  className="text-left p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-[#2563EB] hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition"
                >
                  <p className="text-xs font-semibold text-[#101828] dark:text-white">{acc.role}</p>
                  <p className="text-[11px] text-[#64748B] truncate">{acc.email}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Password Reset Modal */}
      <Modal
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        title="Reset Account Password"
        maxWidth="max-w-md"
      >
        {resetStep === 'request' ? (
          <div className="space-y-4">
            <p className="text-sm text-[#64748B]">
              Enter your registered work email to generate a secure password reset token.
            </p>
            <input
              type="email"
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              placeholder="name@datastraw.com"
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
            />
            <button
              onClick={handleRequestReset}
              className="w-full py-2 rounded-xl bg-[#2563EB] text-white text-sm font-semibold"
            >
              Send Reset Token
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs text-[#2563EB] font-medium">
              <KeyRound className="w-4 h-4" /> Enter Reset Token &amp; New Password
            </div>
            <input
              type="text"
              value={resetToken}
              onChange={(e) => setResetToken(e.target.value)}
              placeholder="Reset token"
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 font-mono"
            />
            <input
              type="password"
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="New password (min 8 chars)"
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
            />
            <button
              onClick={handleConfirmReset}
              className="w-full py-2 rounded-xl bg-[#16A34A] text-white text-sm font-semibold"
            >
              Reset Password
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}

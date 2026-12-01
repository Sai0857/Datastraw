import { useEffect, useState } from 'react';
import { ShieldCheck, Key, Users, Clock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { authService, dashboardService, organizationService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';

export default function SettingsPage() {
  const { user, hasRole, refreshMe } = useAuth();
  const toast = useToast();
  const isSuperAdmin = hasRole('SUPER_ADMIN');

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });
  const [health, setHealth] = useState(null);
  const [shifts, setShifts] = useState([]);
  const [users, setUsers] = useState([]);

  useEffect(() => {
    dashboardService.getHealth().then((res) => setHealth(res)).catch(() => {});
    organizationService.listShifts().then((res) => setShifts(res.data || [])).catch(() => {});
    if (isSuperAdmin) {
      authService.listUsers().then((res) => setUsers(res.data || [])).catch(() => {});
    }
  }, [isSuperAdmin]);

  const handleProfileSave = async (e) => {
    e.preventDefault();
    try {
      await authService.updateProfile({ fullName });
      await refreshMe();
      toast.success('Profile updated');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    try {
      await authService.changePassword(passwords);
      setPasswords({ currentPassword: '', newPassword: '' });
      toast.success('Password updated');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const updateUserRoleOrStatus = async (uId, patch) => {
    try {
      await authService.updateUserAccess(uId, patch);
      toast.success('User access updated');
      const res = await authService.listUsers();
      setUsers(res.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings & Access Control"
        description="Manage personal profile, password security, shift templates, and system role permissions."
        breadcrumbs={[{ label: 'Settings' }]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Profile */}
        <form onSubmit={handleProfileSave} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5 space-y-4">
          <h3 className="text-base font-semibold">My Profile</h3>
          <div>
            <label className="block text-xs font-semibold mb-1">Full Name</label>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
          </div>
          <div className="text-xs text-[#64748B]">
            Email: <strong>{user?.email}</strong> · Role: <strong>{user?.role}</strong>
          </div>
          <button type="submit" className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white">Save Profile</button>
        </form>

        {/* Password Change */}
        <form onSubmit={handlePasswordChange} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5 space-y-4">
          <h3 className="text-base font-semibold flex items-center gap-2"><Key className="w-4 h-4 text-[#2563EB]" /> Change Password</h3>
          <input type="password" required value={passwords.currentPassword} onChange={(e) => setPasswords((p) => ({ ...p, currentPassword: e.target.value }))} placeholder="Current password" className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
          <input type="password" required value={passwords.newPassword} onChange={(e) => setPasswords((p) => ({ ...p, newPassword: e.target.value }))} placeholder="New password (min 8 chars)" className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
          <button type="submit" className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#101828] dark:bg-[#2563EB] text-white">Update Password</button>
        </form>
      </div>

      {/* System Diagnostics & Shift Definitions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5 space-y-3">
          <h3 className="text-base font-semibold flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[#16A34A]" /> Platform Integration Status</h3>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60">
              <span>PostgreSQL Database</span>
              <StatusBadge status={health?.database?.ok ? 'ACTIVE' : 'CRITICAL'} label={health?.database?.status || 'checking'} />
            </div>
            <div className="flex justify-between p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60">
              <span>Gemini AI API Key</span>
              <StatusBadge status={health?.features?.aiConfigured ? 'ACTIVE' : 'PROBATION'} label={health?.features?.aiConfigured ? 'Configured' : 'Local Deterministic Fallback'} />
            </div>
            <div className="flex justify-between p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60">
              <span>SMTP Email Integration</span>
              <StatusBadge status={health?.features?.smtpConfigured ? 'ACTIVE' : 'PROBATION'} label={health?.features?.smtpConfigured ? 'SMTP Live' : 'In-App + Console Fallback'} />
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5 space-y-3">
          <h3 className="text-base font-semibold flex items-center gap-2"><Clock className="w-4 h-4 text-[#06B6D4]" /> Configured Shifts</h3>
          <div className="space-y-2">
            {shifts.map((s) => (
              <div key={s.id} className="p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold">{s.code}</span> · {s.name}
                </div>
                <span className="font-mono">{s.startTime} – {s.endTime} ({s.durationHours}h)</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Super Admin User Access Management */}
      {isSuperAdmin && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5">
          <h3 className="text-base font-semibold flex items-center gap-2 mb-3"><Users className="w-4 h-4 text-[#2563EB]" /> User Access &amp; Role Governance ({users.length})</h3>
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2">User</th>
                  <th className="py-2">Email</th>
                  <th className="py-2">Role</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2 font-semibold">{u.fullName}</td>
                    <td className="py-2">{u.email}</td>
                    <td className="py-2">
                      <select
                        value={u.role}
                        onChange={(e) => updateUserRoleOrStatus(u.id, { role: e.target.value })}
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        {['SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD', 'TEAM_LEADER', 'EMPLOYEE'].map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2">
                      <select
                        value={u.status}
                        onChange={(e) => updateUserRoleOrStatus(u.id, { status: e.target.value })}
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        {['ACTIVE', 'INACTIVE', 'SUSPENDED'].map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

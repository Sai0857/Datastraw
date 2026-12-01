import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Mail, Phone, Building2, Calendar, Upload } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { employeeService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import { SkeletonGrid } from '../components/common/LoadingState';

export default function EmployeeDetailPage() {
  const { id } = useParams();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [emp, setEmp] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await employeeService.getById(id);
      setEmp(res.data);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await employeeService.uploadPhoto(id, file);
      toast.success('Profile image uploaded');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  if (loading || !emp) {
    return <SkeletonGrid rows={5} cols={3} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${emp.employeeCode} — ${emp.fullName}`}
        description={`${emp.designation} · ${emp.department}`}
        breadcrumbs={[{ label: 'Employees', to: '/employees' }, { label: emp.employeeCode }]}
        actions={
          <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50">
            <Upload className="w-4 h-4" /> Upload Photo
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handlePhotoUpload} />
          </label>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5 space-y-4">
          <div className="flex items-center gap-4">
            {emp.profileImage ? (
              <img
                src={emp.profileImage}
                alt={emp.fullName}
                className="w-16 h-16 rounded-2xl object-cover border border-slate-200"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-[#172554] text-white font-bold text-xl flex items-center justify-center">
                {emp.fullName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex gap-1.5 flex-wrap">
                <StatusBadge status={emp.employmentStatus} />
                <StatusBadge status={emp.availabilityStatus} />
              </div>
              <p className="text-xs text-[#64748B] mt-1.5">Pod: {emp.pod?.name || 'None'}</p>
            </div>
          </div>

          <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="flex items-center gap-2"><Mail className="w-4 h-4 text-[#64748B]" /> {emp.email}</p>
            <p className="flex items-center gap-2"><Phone className="w-4 h-4 text-[#64748B]" /> {emp.phone || 'Not listed'}</p>
            <p className="flex items-center gap-2"><Building2 className="w-4 h-4 text-[#64748B]" /> Pod Lead: {emp.podLead?.fullName || 'N/A'}</p>
            <p className="flex items-center gap-2"><Calendar className="w-4 h-4 text-[#64748B]" /> Pattern: {emp.weeklyOffPattern} · {emp.calendarRuleType}</p>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs font-semibold mb-2">Skills &amp; Certified Processes</p>
            <div className="flex flex-wrap gap-1.5">
              {emp.qualifiedProcesses?.map((qp) => (
                <span key={qp.id} className="px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] text-xs font-semibold">
                  {qp.process?.code}
                </span>
              ))}
              {emp.skills?.map((s) => (
                <span key={s.id} className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
                  {s.skill?.name}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          {/* Workload & Leave Balance Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-[#64748B]">Active Allocation</p>
              <p className="text-xl font-bold mt-1">{emp.workloadSummary?.totalAllocationPercent || 0}%</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-[#64748B]">Recent Work Shifts</p>
              <p className="text-xl font-bold mt-1 text-[#16A34A]">{emp.workloadSummary?.recentWorkingDays || 0}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-[#64748B]">Annual Balance</p>
              <p className="text-xl font-bold mt-1">{emp.leaveBalanceAnnual} d</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-[#64748B]">Sick / Comp-Off</p>
              <p className="text-xl font-bold mt-1">{emp.leaveBalanceSick} / {emp.leaveBalanceCompOff} d</p>
            </div>
          </div>

          {/* Active Brand/Process Assignments */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5">
            <h3 className="text-sm font-semibold mb-3">Brand &amp; Process Assignments</h3>
            <div className="space-y-2">
              {emp.assignments?.map((a) => (
                <div key={a.id} className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold">{a.brand?.name}</span> · {a.process?.name}
                    <span className="text-[#64748B] ml-2">({a.shift?.name || 'Default Shift'})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold">{a.allocationPercent}%</span>
                    <StatusBadge status={a.isPrimary ? 'ACTIVE' : 'DRAFT'} label={a.isPrimary ? 'Primary' : 'Backup'} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Roster History */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5">
            <h3 className="text-sm font-semibold mb-3">Recent Roster History</h3>
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2">Date</th>
                    <th className="py-2">Brand</th>
                    <th className="py-2">Process</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(emp.rosterAssignments || []).slice(0, 31).map((ra) => (
                    <tr key={ra.id}>
                      <td className="py-2 font-mono">{ra.date.slice(0, 10)}</td>
                      <td className="py-2">{ra.brand?.name || '-'}</td>
                      <td className="py-2">{ra.process?.code || '-'}</td>
                      <td className="py-2"><StatusBadge status={ra.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

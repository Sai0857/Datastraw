import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { organizationService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import { CALENDAR_RULE_LABELS, WEEKDAYS } from '../utils/constants';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import { SkeletonGrid } from '../components/common/LoadingState';

export default function BrandDetailPage() {
  const { id } = useParams();
  const { hasRole } = useAuth();
  const toast = useToast();
  const canEdit = hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER');

  const [loading, setLoading] = useState(true);
  const [brand, setBrand] = useState(null);
  const [shifts, setShifts] = useState([]);
  const [processConfigs, setProcessConfigs] = useState([]);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [bRes, sRes] = await Promise.all([
        organizationService.getBrand(id),
        organizationService.listShifts(),
      ]);
      setBrand(bRes.data);
      setShifts(sRes.data || []);
      setProcessConfigs(
        (bRes.data?.brandProcesses || []).map((bp) => ({
          processId: bp.processId,
          processCode: bp.process?.code,
          processName: bp.process?.name,
          calendarRuleType: bp.calendarRuleType,
          operatingDays: bp.operatingDays || [1, 2, 3, 4, 5, 6],
          minStaffing: bp.minStaffing,
          shiftId: bp.shiftId || '',
          respectPublicHolidays: bp.respectPublicHolidays,
          isActive: bp.isActive,
        }))
      );
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  const saveProcessCalendars = async () => {
    setSaving(true);
    try {
      await organizationService.updateBrandProcesses(
        id,
        processConfigs.map((pc) => ({
          processId: pc.processId,
          calendarRuleType: pc.calendarRuleType,
          operatingDays: pc.operatingDays,
          minStaffing: Number(pc.minStaffing),
          shiftId: pc.shiftId || null,
          respectPublicHolidays: pc.respectPublicHolidays,
          isActive: pc.isActive,
        }))
      );
      toast.success('Per-process operating calendars saved');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading || !brand) return <SkeletonGrid rows={5} cols={3} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${brand.brandCode} — ${brand.name}`}
        description={brand.description || brand.rulesSummary}
        breadcrumbs={[{ label: 'Brands', to: '/brands' }, { label: brand.name }]}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge status={brand.priority} />
            <StatusBadge status={brand.operationalStatus} />
          </div>
        }
      />

      {/* Per-process calendar configuration */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold">Process-Specific Working Calendars &amp; Staffing Rules</h3>
            <p className="text-xs text-[#64748B]">
              Each process under {brand.name} may follow its own operating calendar and holiday behavior.
            </p>
          </div>
          {canEdit && (
            <button
              onClick={saveProcessCalendars}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#2563EB] text-white hover:bg-blue-700"
            >
              <Save className="w-3.5 h-3.5" /> Save Process Rules
            </button>
          )}
        </div>

        <div className="space-y-3">
          {processConfigs.map((pc, idx) => (
            <div key={pc.processId} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-800/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold">{pc.processCode} — {pc.processName}</span>
                <label className="text-xs flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={pc.respectPublicHolidays}
                    onChange={(e) => {
                      const next = [...processConfigs];
                      next[idx].respectPublicHolidays = e.target.checked;
                      setProcessConfigs(next);
                    }}
                  />
                  Respect Public Holidays
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  disabled={!canEdit}
                  value={pc.calendarRuleType}
                  onChange={(e) => {
                    const next = [...processConfigs];
                    next[idx].calendarRuleType = e.target.value;
                    setProcessConfigs(next);
                  }}
                  className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {Object.keys(CALENDAR_RULE_LABELS).map((k) => (
                    <option key={k} value={k}>{CALENDAR_RULE_LABELS[k]}</option>
                  ))}
                </select>
                <select
                  disabled={!canEdit}
                  value={pc.shiftId}
                  onChange={(e) => {
                    const next = [...processConfigs];
                    next[idx].shiftId = e.target.value;
                    setProcessConfigs(next);
                  }}
                  className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="">Default Process Shift</option>
                  {shifts.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={25}
                  disabled={!canEdit}
                  value={pc.minStaffing}
                  onChange={(e) => {
                    const next = [...processConfigs];
                    next[idx].minStaffing = e.target.value;
                    setProcessConfigs(next);
                  }}
                  className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((wd) => {
                  const active = pc.operatingDays.includes(wd.value);
                  return (
                    <button
                      type="button"
                      disabled={!canEdit}
                      key={wd.value}
                      onClick={() => {
                        const next = [...processConfigs];
                        next[idx].operatingDays = active
                          ? pc.operatingDays.filter((d) => d !== wd.value)
                          : [...pc.operatingDays, wd.value].sort();
                        setProcessConfigs(next);
                      }}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                        active ? 'bg-[#16A34A] text-white border-[#16A34A]' : 'border-slate-200 dark:border-slate-700 text-slate-400'
                      }`}
                    >
                      {wd.short}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Assigned Employees & Brand Roster */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5">
          <h3 className="text-sm font-semibold mb-3">Assigned Employees ({brand.assignments?.length || 0})</h3>
          <div className="space-y-2">
            {brand.assignments?.map((a) => (
              <div key={a.id} className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 flex items-center justify-between text-xs">
                <div>
                  <p className="font-semibold">{a.employee?.employeeCode} · {a.employee?.fullName}</p>
                  <p className="text-[#64748B]">{a.process?.name} · {a.shift?.name || 'Standard'}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold">{a.allocationPercent}%</span>
                  <StatusBadge status={a.isPrimary ? 'ACTIVE' : 'DRAFT'} label={a.isPrimary ? 'Primary' : 'Backup'} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5">
          <h3 className="text-sm font-semibold mb-3">Recent Brand Roster Shifts</h3>
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2">Date</th>
                  <th className="py-2">Employee</th>
                  <th className="py-2">Process</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(brand.rosterAssignments || []).slice(0, 40).map((ra) => (
                  <tr key={ra.id}>
                    <td className="py-1.5 font-mono">{ra.date.slice(0, 10)}</td>
                    <td className="py-1.5">{ra.employee?.employeeCode} · {ra.employee?.fullName}</td>
                    <td className="py-1.5 font-semibold">{ra.process?.code}</td>
                    <td className="py-1.5"><StatusBadge status={ra.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

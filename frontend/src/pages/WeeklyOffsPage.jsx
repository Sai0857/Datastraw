import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { calendarService, employeeService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import { WEEKDAYS, WEEKLY_OFF_PATTERNS } from '../utils/constants';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import Modal from '../components/common/Modal';
import { SkeletonGrid } from '../components/common/LoadingState';

export default function WeeklyOffsPage() {
  const { hasRole } = useAuth();
  const toast = useToast();
  const canEdit = hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD');

  const [loading, setLoading] = useState(true);
  const [rules, setRules] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    employeeId: '',
    ruleName: '',
    patternType: 'ROTATIONAL',
    offDays: [0],
    maxConsecutiveWorkDays: 6,
    minWeeklyOffsPerMonth: 4,
  });

  const load = async () => {
    setLoading(true);
    try {
      const [rRes, eRes] = await Promise.all([
        calendarService.listWeeklyOffs(),
        employeeService.list({ limit: 100 }),
      ]);
      setRules(rRes.data || []);
      setEmployees(eRes.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await calendarService.createWeeklyOff({
        ...form,
        employeeId: form.employeeId || null,
        maxConsecutiveWorkDays: Number(form.maxConsecutiveWorkDays),
        minWeeklyOffsPerMonth: Number(form.minWeeklyOffsPerMonth),
      });
      toast.success('Weekly-off policy saved');
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Weekly Off Management"
        description="Configure Sunday-off, rotational weekday-off, and maximum consecutive work-day constraints."
        breadcrumbs={[{ label: 'Weekly Off Management' }]}
        actions={
          canEdit && (
            <button
              onClick={() => {
                setForm({
                  employeeId: employees[0]?.id || '',
                  ruleName: 'Custom Rotational Rule',
                  patternType: 'ROTATIONAL',
                  offDays: [2],
                  maxConsecutiveWorkDays: 6,
                  minWeeklyOffsPerMonth: 4,
                });
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white"
            >
              <Plus className="w-4 h-4" /> Configure Rule
            </button>
          )
        }
      />

      {loading ? (
        <SkeletonGrid rows={6} cols={3} />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4 font-semibold">Employee / Scope</th>
                <th className="py-3 px-4 font-semibold">Rule Name</th>
                <th className="py-3 px-4 font-semibold">Pattern</th>
                <th className="py-3 px-4 font-semibold">Off Days</th>
                <th className="py-3 px-4 font-semibold">Max Consecutive</th>
                <th className="py-3 px-4 font-semibold">Min Monthly Offs</th>
                <th className="py-3 px-4 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rules.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 px-4 font-semibold">
                    {r.employee ? `${r.employee.employeeCode} · ${r.employee.fullName}` : r.pod?.name || 'Global'}
                  </td>
                  <td className="py-2.5 px-4">{r.ruleName}</td>
                  <td className="py-2.5 px-4">{WEEKLY_OFF_PATTERNS[r.patternType] || r.patternType}</td>
                  <td className="py-2.5 px-4 font-medium">
                    {(r.offDays || []).map((d) => WEEKDAYS.find((w) => w.value === d)?.short).join(', ')}
                  </td>
                  <td className="py-2.5 px-4 font-mono">{r.maxConsecutiveWorkDays} d</td>
                  <td className="py-2.5 px-4 font-mono">{r.minWeeklyOffsPerMonth} / mo</td>
                  <td className="py-2.5 px-4"><StatusBadge status={r.isActive ? 'ACTIVE' : 'INACTIVE'} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Configure Employee Weekly-Off Rule">
        <form onSubmit={handleCreate} className="space-y-4">
          <select value={form.employeeId} onChange={(e) => setForm((f) => ({ ...f, employeeId: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
            {employees.map((e) => (
              <option key={e.id} value={e.id}>{e.employeeCode} — {e.fullName}</option>
            ))}
          </select>
          <input required value={form.ruleName} onChange={(e) => setForm((f) => ({ ...f, ruleName: e.target.value }))} placeholder="Rule Name" className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
          <select value={form.patternType} onChange={(e) => setForm((f) => ({ ...f, patternType: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
            {Object.keys(WEEKLY_OFF_PATTERNS).map((k) => (
              <option key={k} value={k}>{WEEKLY_OFF_PATTERNS[k]}</option>
            ))}
          </select>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS.map((wd) => {
              const active = form.offDays.includes(wd.value);
              return (
                <button
                  type="button"
                  key={wd.value}
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      offDays: active ? f.offDays.filter((x) => x !== wd.value) : [...f.offDays, wd.value],
                    }))
                  }
                  className={`px-2.5 py-1 rounded-lg text-xs border ${
                    active ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {wd.short}
                </button>
              );
            })}
          </div>
          <button type="submit" className="w-full py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white">Save Rule</button>
        </form>
      </Modal>
    </div>
  );
}

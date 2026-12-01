import { useEffect, useState } from 'react';
import { Plus, Edit3 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { organizationService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import { CALENDAR_RULE_LABELS, WEEKDAYS } from '../utils/constants';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import Modal from '../components/common/Modal';
import { SkeletonGrid } from '../components/common/LoadingState';

export default function ProcessesPage() {
  const { hasRole } = useAuth();
  const toast = useToast();
  const canEdit = hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER');

  const [loading, setLoading] = useState(true);
  const [processes, setProcesses] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [skills, setSkills] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    code: '',
    name: '',
    description: '',
    operationalRules: '',
    defaultCalendarType: 'DAILY_EXCEPT_HOLIDAYS',
    defaultMinStaffing: 1,
    operatingDays: [1, 2, 3, 4, 5, 6],
    defaultShiftId: '',
    requiredSkillIds: [],
  });

  const load = async () => {
    setLoading(true);
    try {
      const [p, s, sk] = await Promise.all([
        organizationService.listProcesses(),
        organizationService.listShifts(),
        organizationService.listSkills(),
      ]);
      setProcesses(p.data || []);
      setShifts(s.data || []);
      setSkills(sk.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openModal = (proc = null) => {
    setEditing(proc);
    setForm(
      proc
        ? {
            code: proc.code,
            name: proc.name,
            description: proc.description || '',
            operationalRules: proc.operationalRules || '',
            defaultCalendarType: proc.defaultCalendarType,
            defaultMinStaffing: proc.defaultMinStaffing,
            operatingDays: proc.operatingDays || [1, 2, 3, 4, 5, 6],
            defaultShiftId: proc.defaultShiftId || '',
            requiredSkillIds: proc.requiredSkills?.map((rs) => rs.skillId) || [],
          }
        : {
            code: '',
            name: '',
            description: '',
            operationalRules: '',
            defaultCalendarType: 'DAILY_EXCEPT_HOLIDAYS',
            defaultMinStaffing: 1,
            operatingDays: [1, 2, 3, 4, 5, 6],
            defaultShiftId: shifts[0]?.id || '',
            requiredSkillIds: [],
          }
    );
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...form, defaultMinStaffing: Number(form.defaultMinStaffing) };
      if (editing) {
        await organizationService.updateProcess(editing.id, payload);
        toast.success('Process updated');
      } else {
        await organizationService.createProcess(payload);
        toast.success('Process created');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Operational Processes"
        description="Configure process rules, default calendars, shift templates, and required skill certifications."
        breadcrumbs={[{ label: 'Processes' }]}
        actions={
          canEdit && (
            <button
              onClick={() => openModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white hover:bg-blue-700"
            >
              <Plus className="w-4 h-4" /> Add Process
            </button>
          )
        }
      />

      {loading ? (
        <SkeletonGrid rows={4} cols={3} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {processes.map((proc) => (
            <div
              key={proc.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-mono font-bold text-[#2563EB]">{proc.code}</span>
                  <h3 className="text-base font-bold text-[#101828] dark:text-white">{proc.name}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={proc.isActive ? 'ACTIVE' : 'INACTIVE'} />
                  {canEdit && (
                    <button onClick={() => openModal(proc)} className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <p className="text-xs text-[#64748B]">{proc.description}</p>
              {proc.operationalRules && (
                <p className="text-xs p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800">
                  {proc.operationalRules}
                </p>
              )}
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] font-medium">
                  {CALENDAR_RULE_LABELS[proc.defaultCalendarType]}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                  Brands: <strong>{proc.brandProcesses?.length || 0}</strong>
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                  Certified Staff: <strong>{proc.qualifiedEmployees?.length || 0}</strong>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit ${editing.code}` : 'New Operational Process'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Process Code</label>
              <input required value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Process Name</label>
              <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Default Calendar</label>
              <select value={form.defaultCalendarType} onChange={(e) => setForm((f) => ({ ...f, defaultCalendarType: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
                {['OPERATE_365', 'DAILY_EXCEPT_HOLIDAYS', 'SUNDAYS_AND_HOLIDAYS_OFF', 'CUSTOM_DAYS'].map((c) => (
                  <option key={c} value={c}>{CALENDAR_RULE_LABELS[c]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Default Shift</label>
              <select value={form.defaultShiftId} onChange={(e) => setForm((f) => ({ ...f, defaultShiftId: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Operating Days</label>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((wd) => {
                const active = form.operatingDays.includes(wd.value);
                return (
                  <button
                    type="button"
                    key={wd.value}
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        operatingDays: active ? f.operatingDays.filter((d) => d !== wd.value) : [...f.operatingDays, wd.value].sort(),
                      }))
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                      active ? 'bg-[#16A34A] text-white border-[#16A34A]' : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {wd.short}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Required Skills</label>
            <div className="flex flex-wrap gap-1.5">
              {skills.map((sk) => {
                const active = form.requiredSkillIds.includes(sk.id);
                return (
                  <button
                    type="button"
                    key={sk.id}
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        requiredSkillIds: active ? f.requiredSkillIds.filter((x) => x !== sk.id) : [...f.requiredSkillIds, sk.id],
                      }))
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                      active ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {sk.name}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white">Save Process</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

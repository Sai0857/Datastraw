import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Eye, Edit3, PowerOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { organizationService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import { CALENDAR_RULE_LABELS } from '../utils/constants';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import Modal from '../components/common/Modal';
import { SkeletonGrid } from '../components/common/LoadingState';

export default function BrandsPage() {
  const { hasRole } = useAuth();
  const toast = useToast();
  const canEdit = hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER');

  const [loading, setLoading] = useState(true);
  const [brands, setBrands] = useState([]);
  const [pods, setPods] = useState([]);
  const [processes, setProcesses] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    clientContactName: '',
    clientContactEmail: '',
    podId: '',
    calendarRuleType: 'OPERATE_365',
    priority: 'MEDIUM',
    minStaffingTotal: 1,
    isSingleResource: true,
    rulesSummary: '',
    selectedProcessIds: [],
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [b, p, pr] = await Promise.all([
        organizationService.listBrands({ limit: 50 }),
        organizationService.listPods(),
        organizationService.listProcesses(),
      ]);
      setBrands(b.data || []);
      setPods(p.data || []);
      setProcesses(pr.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: '',
      description: '',
      clientContactName: '',
      clientContactEmail: '',
      podId: pods[0]?.id || '',
      calendarRuleType: 'OPERATE_365',
      priority: 'MEDIUM',
      minStaffingTotal: 1,
      isSingleResource: true,
      rulesSummary: '',
      selectedProcessIds: processes[0] ? [processes[0].id] : [],
    });
    setModalOpen(true);
  };

  const openEdit = (b) => {
    setEditing(b);
    setForm({
      name: b.name,
      description: b.description || '',
      clientContactName: b.clientContactName || '',
      clientContactEmail: b.clientContactEmail || '',
      podId: b.podId || '',
      calendarRuleType: b.calendarRuleType,
      priority: b.priority,
      minStaffingTotal: b.minStaffingTotal,
      isSingleResource: b.isSingleResource,
      rulesSummary: b.rulesSummary || '',
      selectedProcessIds: b.brandProcesses?.map((bp) => bp.processId) || [],
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        name: form.name,
        description: form.description,
        clientContactName: form.clientContactName,
        clientContactEmail: form.clientContactEmail,
        podId: form.podId || null,
        calendarRuleType: form.calendarRuleType,
        operatingDays:
          form.calendarRuleType === 'SUNDAYS_AND_HOLIDAYS_OFF'
            ? [1, 2, 3, 4, 5, 6]
            : [0, 1, 2, 3, 4, 5, 6],
        priority: form.priority,
        minStaffingTotal: Number(form.minStaffingTotal),
        isSingleResource: form.isSingleResource,
        rulesSummary: form.rulesSummary,
        processes: form.selectedProcessIds.map((pid) => ({
          processId: pid,
          calendarRuleType: form.calendarRuleType,
          operatingDays: form.calendarRuleType === 'SUNDAYS_AND_HOLIDAYS_OFF' ? [1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4, 5, 6],
          minStaffing: 1,
          respectPublicHolidays: form.calendarRuleType !== 'OPERATE_365',
        })),
      };
      if (editing) {
        await organizationService.updateBrand(editing.id, payload);
        toast.success('Brand updated');
      } else {
        await organizationService.createBrand(payload);
        toast.success('Brand created');
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleDeactivate = async (brand) => {
    try {
      await organizationService.deactivateBrand(brand.id);
      toast.success(`${brand.name} deactivated`);
      loadData();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Brand Portfolio"
        description="Configure single-resource (80%) and multi-resource (20%) client brands, operating calendars, and required processes."
        breadcrumbs={[{ label: 'Brands' }]}
        actions={
          canEdit && (
            <button
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white hover:bg-blue-700"
            >
              <Plus className="w-4 h-4" /> Add Brand
            </button>
          )
        }
      />

      {loading ? (
        <SkeletonGrid rows={4} cols={3} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {brands.map((b) => (
            <div
              key={b.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-mono font-semibold text-[#64748B]">{b.brandCode}</span>
                    <Link to={`/brands/${b.id}`} className="block text-base font-bold text-[#101828] dark:text-white hover:text-[#2563EB]">
                      {b.name}
                    </Link>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge status={b.priority} />
                    <StatusBadge status={b.operationalStatus} />
                  </div>
                </div>

                <p className="text-xs text-[#64748B] line-clamp-2">{b.description || b.rulesSummary}</p>

                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-medium">
                    {b.pod?.name || 'No Pod'}
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] font-medium">
                    {CALENDAR_RULE_LABELS[b.calendarRuleType] || b.calendarRuleType}
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-300 font-medium">
                    {b.isSingleResource ? 'Single-Resource' : 'Multi-Resource'}
                  </span>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <p className="text-[#64748B] mb-1">
                    Processes ({b.brandProcesses?.length || 0}) · Assigned Staff: <strong>{b.assignedEmployeeCount}</strong>
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {b.brandProcesses?.map((bp) => (
                      <span key={bp.id} className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold">
                        {bp.process?.code} (min {bp.minStaffing})
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <Link to={`/brands/${b.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline">
                  <Eye className="w-3.5 h-3.5" /> View Details &amp; Calendar
                </Link>
                {canEdit && (
                  <div className="flex gap-1.5">
                    <button onClick={() => openEdit(b)} className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50">
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {b.operationalStatus === 'ACTIVE' && (
                      <button onClick={() => handleDeactivate(b)} className="p-1.5 rounded-lg border border-red-200 text-[#DC2626] hover:bg-red-50">
                        <PowerOff className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit ${editing.name}` : 'Add Brand'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Brand Name</label>
              <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Assigned Pod</label>
              <select value={form.podId} onChange={(e) => setForm((f) => ({ ...f, podId: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
                {pods.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Operating Calendar Rule</label>
              <select value={form.calendarRuleType} onChange={(e) => setForm((f) => ({ ...f, calendarRuleType: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
                {['OPERATE_365', 'DAILY_EXCEPT_HOLIDAYS', 'SUNDAYS_AND_HOLIDAYS_OFF', 'CUSTOM_DAYS'].map((c) => (
                  <option key={c} value={c}>{CALENDAR_RULE_LABELS[c]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Priority</label>
              <select value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
                {['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((pr) => (
                  <option key={pr} value={pr}>{pr}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Minimum Staffing Total</label>
              <input type="number" min={1} max={20} value={form.minStaffingTotal} onChange={(e) => setForm((f) => ({ ...f, minStaffingTotal: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
            </div>
            <div className="flex items-center gap-2 pt-5">
              <input type="checkbox" checked={form.isSingleResource} onChange={(e) => setForm((f) => ({ ...f, isSingleResource: e.target.checked }))} />
              <span className="text-xs font-semibold">Single-Resource Dedicated Brand</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Enabled Processes</label>
            <div className="flex flex-wrap gap-2">
              {processes.map((pr) => {
                const active = form.selectedProcessIds.includes(pr.id);
                return (
                  <button
                    type="button"
                    key={pr.id}
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        selectedProcessIds: active
                          ? f.selectedProcessIds.filter((x) => x !== pr.id)
                          : [...f.selectedProcessIds, pr.id],
                      }))
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                      active ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {pr.code}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white">Save Brand</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

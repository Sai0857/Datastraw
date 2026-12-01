import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMonth } from '../context/MonthContext';
import { useToast } from '../context/ToastContext';
import { calendarService, organizationService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import Modal from '../components/common/Modal';
import { SkeletonGrid } from '../components/common/LoadingState';

export default function CoverageManagementPage() {
  const { hasRole } = useAuth();
  const { year, month, monthLabel } = useMonth();
  const toast = useToast();
  const canEdit = hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER');

  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState(null);
  const [rules, setRules] = useState([]);
  const [brands, setBrands] = useState([]);
  const [processes, setProcesses] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    brandId: '',
    processId: '',
    ruleName: '',
    effectiveDate: `${year}-${String(month).padStart(2, '0')}-24`,
    minStaffing: 2,
    isEmergencyWorkingDay: false,
    isSpecialOperatingDay: true,
    notes: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const [prevRes, ruleRes, bRes, pRes] = await Promise.all([
        calendarService.getCoveragePreview({ year, month }),
        calendarService.listCoverageRules(),
        organizationService.listBrands({ limit: 50 }),
        organizationService.listProcesses(),
      ]);
      setPreview(prevRes.data);
      setRules(ruleRes.data || []);
      setBrands(bRes.data || []);
      setProcesses(pRes.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [year, month]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await calendarService.createCoverageRule({
        ...form,
        processId: form.processId || null,
        minStaffing: Number(form.minStaffing),
      });
      toast.success('Coverage rule / special date override added');
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleDelete = async (id) => {
    try {
      await calendarService.deleteCoverageRule(id);
      toast.success('Coverage rule removed');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  if (loading && !preview) return <SkeletonGrid rows={6} cols={3} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Coverage Rules & Calendar Matrix"
        description={`Configure emergency working days, special date staffing overrides, and inspect brand-process operating calendars for ${monthLabel}`}
        breadcrumbs={[{ label: 'Coverage Management' }]}
        actions={
          canEdit && (
            <button
              onClick={() => {
                setForm((f) => ({
                  ...f,
                  brandId: brands[0]?.id || '',
                  processId: '',
                }));
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white"
            >
              <Plus className="w-4 h-4" /> Add Coverage Override
            </button>
          )
        }
      />

      {/* Special Overrides Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5">
        <h3 className="text-sm font-semibold mb-3">Active Date Overrides &amp; Surge Staffing Rules ({rules.length})</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2">Rule Name</th>
                <th className="py-2">Brand</th>
                <th className="py-2">Process</th>
                <th className="py-2">Effective Date</th>
                <th className="py-2">Min Staffing</th>
                <th className="py-2">Flags</th>
                {canEdit && <th className="py-2 text-right">Remove</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rules.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 font-semibold">{r.ruleName}</td>
                  <td className="py-2.5">{r.brand?.name}</td>
                  <td className="py-2.5">{r.process?.code || 'All'}</td>
                  <td className="py-2.5 font-mono">{r.effectiveDate ? r.effectiveDate.slice(0, 10) : `Weekday ${r.dayOfWeek}`}</td>
                  <td className="py-2.5 font-bold">{r.minStaffing}</td>
                  <td className="py-2.5 space-x-1">
                    {r.isEmergencyWorkingDay && <StatusBadge status="CRITICAL" label="Emergency Working" />}
                    {r.isSpecialOperatingDay && <StatusBadge status="ACTIVE" label="Special Operating" />}
                  </td>
                  {canEdit && (
                    <td className="py-2.5 text-right">
                      <button onClick={() => handleDelete(r.id)} className="p-1 text-[#DC2626]">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Per-Process Operating Calendar Matrix */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-5 overflow-x-auto">
        <h3 className="text-sm font-semibold mb-3">Brand x Process Operating Calendar ({monthLabel})</h3>
        <table className="w-full text-[11px] border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800">
              <th className="py-2 px-2 text-left sticky left-0 bg-white dark:bg-slate-900 min-w-[200px]">
                Brand · Process
              </th>
              <th className="py-2 px-2 text-center">Pool</th>
              {(preview?.dates || []).map((d) => (
                <th key={d} className="py-2 px-1 text-center font-mono">{d.slice(-2)}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(preview?.brands || []).flatMap((b) =>
              b.processes.map((proc) => (
                <tr key={`${b.brandId}-${proc.processId}`}>
                  <td className="py-1.5 px-2 sticky left-0 bg-white dark:bg-slate-900 font-medium whitespace-nowrap">
                    {b.brandName} · <span className="font-bold text-[#2563EB]">{proc.processCode}</span>
                  </td>
                  <td className="py-1.5 px-2 text-center font-mono">{proc.assignedEmployeesCount}</td>
                  {proc.days.map((d) => (
                    <td key={d.date} className="p-0.5 text-center">
                      <div
                        title={`${b.brandName} ${proc.processCode} on ${d.date}: ${d.reason} (min ${d.minStaffing})`}
                        className={`w-6 h-6 mx-auto rounded flex items-center justify-center text-[10px] font-bold ${
                          d.operates
                            ? d.isSpecialOverride
                              ? 'bg-[#06B6D4] text-white'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : d.isHoliday
                            ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/50'
                            : 'bg-slate-100 text-slate-400 dark:bg-slate-800'
                        }`}
                      >
                        {d.operates ? d.minStaffing : '·'}
                      </div>
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Coverage Rule / Date Override">
        <form onSubmit={handleSave} className="space-y-4">
          <input required value={form.ruleName} onChange={(e) => setForm((f) => ({ ...f, ruleName: e.target.value }))} placeholder="Rule Name (e.g. Holiday Surge Staffing)" className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
          <div className="grid grid-cols-2 gap-3">
            <select value={form.brandId} onChange={(e) => setForm((f) => ({ ...f, brandId: e.target.value }))} className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
              {brands.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
            <select value={form.processId} onChange={(e) => setForm((f) => ({ ...f, processId: e.target.value }))} className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
              <option value="">All Brand Processes</option>
              {processes.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <input type="date" value={form.effectiveDate} onChange={(e) => setForm((f) => ({ ...f, effectiveDate: e.target.value }))} className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
            <input type="number" min={0} max={25} value={form.minStaffing} onChange={(e) => setForm((f) => ({ ...f, minStaffing: e.target.value }))} className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
          </div>
          <div className="flex gap-4 text-xs">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={form.isSpecialOperatingDay} onChange={(e) => setForm((f) => ({ ...f, isSpecialOperatingDay: e.target.checked }))} />
              Special Operating Day
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={form.isEmergencyWorkingDay} onChange={(e) => setForm((f) => ({ ...f, isEmergencyWorkingDay: e.target.checked }))} />
              Emergency Working Day
            </label>
          </div>
          <button type="submit" className="w-full py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white">Save Override</button>
        </form>
      </Modal>
    </div>
  );
}

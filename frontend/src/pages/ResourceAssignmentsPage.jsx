import { useEffect, useState } from 'react';
import { Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { employeeService, organizationService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import Modal from '../components/common/Modal';
import { SkeletonGrid } from '../components/common/LoadingState';

export default function ResourceAssignmentsPage() {
  const { hasRole } = useAuth();
  const toast = useToast();
  const canEdit = hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD');

  const [loading, setLoading] = useState(true);
  const [assignments, setAssignments] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [brands, setBrands] = useState([]);
  const [processes, setProcesses] = useState([]);
  const [shifts, setShifts] = useState([]);

  const [filterBrand, setFilterBrand] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    employeeId: '',
    brandId: '',
    processId: '',
    shiftId: '',
    allocationPercent: 50,
    isPrimary: true,
    notes: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const [a, e, b, p, s] = await Promise.all([
        organizationService.listAssignments({ ...(filterBrand ? { brandId: filterBrand } : {}) }),
        employeeService.list({ limit: 100 }),
        organizationService.listBrands({ limit: 50 }),
        organizationService.listProcesses(),
        organizationService.listShifts(),
      ]);
      setAssignments(a.data || []);
      setEmployees(e.data || []);
      setBrands(b.data || []);
      setProcesses(p.data || []);
      setShifts(s.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [filterBrand]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await organizationService.createAssignment({
        ...form,
        allocationPercent: Number(form.allocationPercent),
        shiftId: form.shiftId || null,
      });
      toast.success('Resource assignment added');
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const toggleActive = async (item) => {
    try {
      await organizationService.updateAssignment(item.id, { isActive: !item.isActive });
      toast.info(`Assignment ${item.isActive ? 'paused' : 'activated'}`);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const removeAssignment = async (id) => {
    try {
      await organizationService.deleteAssignment(id);
      toast.success('Assignment removed');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Resource Allocation Matrix"
        description="Configure Employee x Brand x Process allocations with skill eligibility and shift overlap validation."
        breadcrumbs={[{ label: 'Resource Assignments' }]}
        actions={
          <>
            <select
              value={filterBrand}
              onChange={(e) => setFilterBrand(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="">All Brands</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
            {canEdit && (
              <button
                onClick={() => {
                  setForm({
                    employeeId: employees[0]?.id || '',
                    brandId: brands[0]?.id || '',
                    processId: processes[0]?.id || '',
                    shiftId: shifts[0]?.id || '',
                    allocationPercent: 50,
                    isPrimary: true,
                    notes: '',
                  });
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white"
              >
                <Plus className="w-4 h-4" /> Assign Resource
              </button>
            )}
          </>
        }
      />

      {loading ? (
        <SkeletonGrid rows={6} cols={3} />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4 font-semibold">Employee</th>
                <th className="py-3 px-4 font-semibold">Pod</th>
                <th className="py-3 px-4 font-semibold">Brand</th>
                <th className="py-3 px-4 font-semibold">Process</th>
                <th className="py-3 px-4 font-semibold">Shift</th>
                <th className="py-3 px-4 font-semibold">Allocation %</th>
                <th className="py-3 px-4 font-semibold">Role</th>
                <th className="py-3 px-4 font-semibold">Skill Eligible</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                {canEdit && <th className="py-3 px-4 font-semibold text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {assignments.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-semibold">
                    {a.employee?.employeeCode} · {a.employee?.fullName}
                  </td>
                  <td className="py-2.5 px-4">{a.employee?.pod?.name || '-'}</td>
                  <td className="py-2.5 px-4">{a.brand?.name}</td>
                  <td className="py-2.5 px-4 font-semibold">{a.process?.code}</td>
                  <td className="py-2.5 px-4">{a.shift?.name || 'Default'}</td>
                  <td className="py-2.5 px-4 font-mono font-bold">{a.allocationPercent}%</td>
                  <td className="py-2.5 px-4">
                    <StatusBadge status={a.isPrimary ? 'ACTIVE' : 'DRAFT'} label={a.isPrimary ? 'Primary' : 'Backup'} />
                  </td>
                  <td className="py-2.5 px-4">
                    <span className="inline-flex items-center gap-1 text-[#16A34A] font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" /> {a.skillEligible ? 'Verified' : 'Check'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4">
                    <StatusBadge status={a.isActive ? 'ACTIVE' : 'INACTIVE'} />
                  </td>
                  {canEdit && (
                    <td className="py-2.5 px-4 text-right space-x-1.5">
                      <button
                        onClick={() => toggleActive(a)}
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px]"
                      >
                        {a.isActive ? 'Disable' : 'Enable'}
                      </button>
                      {hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER') && (
                        <button
                          onClick={() => removeAssignment(a.id)}
                          className="p-1 rounded border border-red-200 text-[#DC2626]"
                          title="Delete assignment"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Assign Employee to Brand & Process">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Employee</label>
              <select value={form.employeeId} onChange={(e) => setForm((f) => ({ ...f, employeeId: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.employeeCode} — {e.fullName}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Brand</label>
              <select value={form.brandId} onChange={(e) => setForm((f) => ({ ...f, brandId: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Process</label>
              <select value={form.processId} onChange={(e) => setForm((f) => ({ ...f, processId: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
                {processes.map((p) => (
                  <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Shift</label>
              <select value={form.shiftId} onChange={(e) => setForm((f) => ({ ...f, shiftId: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.startTime}-{s.endTime})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Allocation %</label>
              <input type="number" min={5} max={100} value={form.allocationPercent} onChange={(e) => setForm((f) => ({ ...f, allocationPercent: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
            </div>
            <div className="flex items-center gap-2 pt-5">
              <input type="checkbox" checked={form.isPrimary} onChange={(e) => setForm((f) => ({ ...f, isPrimary: e.target.checked }))} />
              <span className="text-xs font-semibold">Primary Assignment (Uncheck for Backup Pool)</span>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white">Create Assignment</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, UserX, Eye, Edit3 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { employeeService, organizationService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import Modal from '../components/common/Modal';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { EmptyState, SkeletonGrid } from '../components/common/LoadingState';

export default function EmployeesPage() {
  const { hasRole } = useAuth();
  const toast = useToast();
  const canEdit = hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER');

  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState([]);
  const [pods, setPods] = useState([]);
  const [brands, setBrands] = useState([]);
  const [processes, setProcesses] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [skills, setSkills] = useState([]);

  const [filters, setFilters] = useState({ search: '', podId: '', brandId: '', processId: '', employmentStatus: '' });
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    designation: 'Operations Specialist',
    department: 'Client Operations',
    podId: '',
    shiftPreferenceId: '',
    weeklyOffPattern: 'SUNDAY_ONLY',
    calendarRuleType: 'SUNDAYS_AND_HOLIDAYS_OFF',
    employmentStatus: 'ACTIVE',
    availabilityStatus: 'AVAILABLE',
    qualifiedProcessIds: [],
    skillIds: [],
    preferredOffDays: [0],
  });

  useEffect(() => {
    Promise.all([
      organizationService.listPods(),
      organizationService.listBrands({ limit: 50 }),
      organizationService.listProcesses(),
      organizationService.listShifts(),
      organizationService.listSkills(),
    ])
      .then(([p, b, pr, sh, sk]) => {
        setPods(p.data || []);
        setBrands(b.data || []);
        setProcesses(pr.data || []);
        setShifts(sh.data || []);
        setSkills(sk.data || []);
      })
      .catch(() => {});
  }, []);

  const loadEmployees = async () => {
    setLoading(true);
    try {
      const res = await employeeService.list({
        limit: 100,
        ...(filters.search ? { search: filters.search } : {}),
        ...(filters.podId ? { podId: filters.podId } : {}),
        ...(filters.brandId ? { brandId: filters.brandId } : {}),
        ...(filters.processId ? { processId: filters.processId } : {}),
        ...(filters.employmentStatus ? { employmentStatus: filters.employmentStatus } : {}),
      });
      setEmployees(res.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(loadEmployees, 180);
    return () => clearTimeout(timer);
  }, [filters.search, filters.podId, filters.brandId, filters.processId, filters.employmentStatus]);

  const openAdd = () => {
    setEditingEmployee(null);
    setForm({
      fullName: '',
      email: '',
      phone: '',
      designation: 'Operations Specialist',
      department: 'Client Operations',
      podId: pods[0]?.id || '',
      shiftPreferenceId: shifts[0]?.id || '',
      weeklyOffPattern: 'SUNDAY_ONLY',
      calendarRuleType: 'SUNDAYS_AND_HOLIDAYS_OFF',
      employmentStatus: 'ACTIVE',
      availabilityStatus: 'AVAILABLE',
      qualifiedProcessIds: processes[0] ? [processes[0].id] : [],
      skillIds: skills[0] ? [skills[0].id] : [],
      preferredOffDays: [0],
    });
    setModalOpen(true);
  };

  const openEdit = (emp) => {
    setEditingEmployee(emp);
    setForm({
      fullName: emp.fullName,
      email: emp.email,
      phone: emp.phone || '',
      designation: emp.designation,
      department: emp.department,
      podId: emp.podId || '',
      shiftPreferenceId: emp.shiftPreferenceId || '',
      weeklyOffPattern: emp.weeklyOffPattern,
      calendarRuleType: emp.calendarRuleType,
      employmentStatus: emp.employmentStatus,
      availabilityStatus: emp.availabilityStatus,
      qualifiedProcessIds: emp.qualifiedProcesses?.map((qp) => qp.processId) || [],
      skillIds: emp.skills?.map((s) => s.skillId) || [],
      preferredOffDays: emp.preference?.preferredOffDays || [0],
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingEmployee) {
        await employeeService.update(editingEmployee.id, form);
        toast.success('Employee updated');
      } else {
        await employeeService.create(form);
        toast.success('Employee created');
      }
      setModalOpen(false);
      loadEmployees();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async () => {
    if (!deactivateTarget) return;
    setSaving(true);
    try {
      await employeeService.deactivate(deactivateTarget.id);
      toast.success(`${deactivateTarget.fullName} deactivated safely (roster history preserved)`);
      setDeactivateTarget(null);
      loadEmployees();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleIdInArray = (field, id) => {
    setForm((f) => ({
      ...f,
      [field]: f[field].includes(id) ? f[field].filter((x) => x !== id) : [...f[field], id],
    }));
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Employees Directory"
        description="Manage 36+ operations specialists, pod assignments, qualified processes, and shift preferences."
        breadcrumbs={[{ label: 'Employees' }]}
        actions={
          canEdit && (
            <button
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white hover:bg-blue-700"
            >
              <Plus className="w-4 h-4" /> Add Employee
            </button>
          )
        }
      />

      {/* Search & Filters */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            placeholder="Search name, code, email..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
          />
        </div>
        <select
          value={filters.podId}
          onChange={(e) => setFilters((f) => ({ ...f, podId: e.target.value }))}
          className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
        >
          <option value="">All Pods</option>
          {pods.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select
          value={filters.brandId}
          onChange={(e) => setFilters((f) => ({ ...f, brandId: e.target.value }))}
          className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
        >
          <option value="">All Brands</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
        <select
          value={filters.processId}
          onChange={(e) => setFilters((f) => ({ ...f, processId: e.target.value }))}
          className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
        >
          <option value="">All Processes</option>
          {processes.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select
          value={filters.employmentStatus}
          onChange={(e) => setFilters((f) => ({ ...f, employmentStatus: e.target.value }))}
          className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
        >
          <option value="">All Statuses</option>
          {['ACTIVE', 'PROBATION', 'ON_LEAVE', 'INACTIVE'].map((st) => (
            <option key={st} value={st}>{st}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <SkeletonGrid rows={6} cols={4} />
      ) : employees.length === 0 ? (
        <EmptyState title="No employees match filters" />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4 font-semibold">Employee</th>
                <th className="py-3 px-4 font-semibold">Pod &amp; Role</th>
                <th className="py-3 px-4 font-semibold">Qualified Processes</th>
                <th className="py-3 px-4 font-semibold">Assigned Brands</th>
                <th className="py-3 px-4 font-semibold">Allocation</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {employees.map((emp) => (
                <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <Link to={`/employees/${emp.id}`} className="font-semibold text-[#2563EB] hover:underline">
                      {emp.employeeCode} · {emp.fullName}
                    </Link>
                    <p className="text-[11px] text-[#64748B]">{emp.email}</p>
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-medium">{emp.pod?.name || 'Unassigned'}</p>
                    <p className="text-[11px] text-[#64748B]">{emp.designation}</p>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap gap-1">
                      {(emp.qualifiedProcesses || []).map((qp) => (
                        <span
                          key={qp.id}
                          className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold"
                        >
                          {qp.process?.code}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap gap-1">
                      {(emp.assignedBrands || []).map((b) => (
                        <span
                          key={b.id}
                          className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] dark:text-blue-300 text-[10px] font-medium"
                        >
                          {b.name}
                        </span>
                      ))}
                      {(!emp.assignedBrands || emp.assignedBrands.length === 0) && (
                        <span className="text-[11px] text-[#64748B]">Bench / Float</span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono font-semibold">{emp.totalAllocationPercent || 0}%</td>
                  <td className="py-3 px-4">
                    <div className="flex flex-col gap-1">
                      <StatusBadge status={emp.employmentStatus} />
                      <StatusBadge status={emp.availabilityStatus} />
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Link
                        to={`/employees/${emp.id}`}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="View profile"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </Link>
                      {canEdit && (
                        <>
                          <button
                            onClick={() => openEdit(emp)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Edit employee"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {emp.employmentStatus !== 'INACTIVE' && (
                            <button
                              onClick={() => setDeactivateTarget(emp)}
                              className="p-1.5 rounded-lg border border-red-200 text-[#DC2626] hover:bg-red-50"
                              title="Deactivate employee"
                            >
                              <UserX className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add/Edit Employee Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingEmployee ? `Edit ${editingEmployee.employeeCode}` : 'Add New Employee'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Full Name</label>
              <input
                required
                value={form.fullName}
                onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Email</label>
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Designation</label>
              <input
                value={form.designation}
                onChange={(e) => setForm((f) => ({ ...f, designation: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Operational Pod</label>
              <select
                value={form.podId}
                onChange={(e) => setForm((f) => ({ ...f, podId: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
              >
                <option value="">Unassigned</option>
                {pods.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Preferred Shift</label>
              <select
                value={form.shiftPreferenceId}
                onChange={(e) => setForm((f) => ({ ...f, shiftPreferenceId: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
              >
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.startTime}-{s.endTime})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Weekly Off Pattern</label>
              <select
                value={form.weeklyOffPattern}
                onChange={(e) => setForm((f) => ({ ...f, weeklyOffPattern: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
              >
                {['SUNDAY_ONLY', 'SATURDAY_SUNDAY', 'ROTATIONAL', 'FRIDAY_SATURDAY', 'CUSTOM'].map((p) => (
                  <option key={p} value={p}>{p.replace(/_/g, ' ')}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Qualified Processes</label>
            <div className="flex flex-wrap gap-2">
              {processes.map((pr) => (
                <button
                  type="button"
                  key={pr.id}
                  onClick={() => toggleIdInArray('qualifiedProcessIds', pr.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                    form.qualifiedProcessIds.includes(pr.id)
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {pr.code} — {pr.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Skills</label>
            <div className="flex flex-wrap gap-2">
              {skills.map((sk) => (
                <button
                  type="button"
                  key={sk.id}
                  onClick={() => toggleIdInArray('skillIds', sk.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                    form.skillIds.includes(sk.id)
                      ? 'bg-[#06B6D4] text-white border-[#06B6D4]'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {sk.name}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white">
              {saving ? 'Saving...' : 'Save Employee'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={handleDeactivate}
        danger
        loading={saving}
        title="Deactivate Employee"
        message={`Deactivate ${deactivateTarget?.fullName} (${deactivateTarget?.employeeCode})? Historical roster records are preserved and active assignments will be closed.`}
        confirmLabel="Deactivate"
      />
    </div>
  );
}

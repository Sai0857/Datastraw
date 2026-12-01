import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, UserPlus, Wrench } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { organizationService, rosterService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import Modal from '../components/common/Modal';
import { EmptyState, SkeletonGrid } from '../components/common/LoadingState';

export default function ConflictCenterPage() {
  const { hasRole } = useAuth();
  const toast = useToast();
  const canResolve = hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD');

  const [loading, setLoading] = useState(true);
  const [conflicts, setConflicts] = useState([]);
  const [brands, setBrands] = useState([]);
  const [processes, setProcesses] = useState([]);
  const [filters, setFilters] = useState({ status: 'OPEN', severity: '', conflictType: '' });

  const [resolveModal, setResolveModal] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [resolveForm, setResolveForm] = useState({
    action: 'ASSIGN_BACKUP',
    backupEmployeeId: '',
    targetBrandId: '',
    targetProcessId: '',
    newOffDate: '',
    reason: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [cRes, bRes, pRes] = await Promise.all([
        rosterService.listConflicts({
          ...(filters.status ? { status: filters.status } : {}),
          ...(filters.severity ? { severity: filters.severity } : {}),
          ...(filters.conflictType ? { conflictType: filters.conflictType } : {}),
        }),
        organizationService.listBrands({ limit: 50 }),
        organizationService.listProcesses(),
      ]);
      setConflicts(cRes.data || []);
      setBrands(bRes.data || []);
      setProcesses(pRes.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [filters.status, filters.severity, filters.conflictType]);

  const openResolveDialog = async (conflict) => {
    setResolveModal(conflict);
    setSuggestions([]);
    setResolveForm({
      action: conflict.conflictType === 'WEEKLY_OFF_VIOLATION' ? 'CHANGE_WEEKLY_OFF' : 'ASSIGN_BACKUP',
      backupEmployeeId: '',
      targetBrandId: conflict.brandId || brands[0]?.id || '',
      targetProcessId: conflict.processId || processes[0]?.id || '',
      newOffDate: conflict.date ? conflict.date.slice(0, 10) : '',
      reason: '',
    });

    try {
      const res = await rosterService.getConflictSuggestions(conflict.id);
      const recs = res.data?.recommendations || [];
      setSuggestions(recs);
      if (recs[0]) {
        setResolveForm((f) => ({ ...f, backupEmployeeId: recs[0].employeeId }));
      }
    } catch {
      // ignore if slot-less conflict
    }
  };

  const submitResolution = async () => {
    if (!resolveModal) return;
    setSubmitting(true);
    try {
      const res = await rosterService.resolveConflict(resolveModal.id, resolveForm);
      toast.success(
        `Conflict action applied & schedule revalidated. Remaining hard conflicts: ${
          res.data?.validation?.hardConflictCount ?? 0
        }`
      );
      setResolveModal(null);
      loadData();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Conflict Center"
        description="Inspect hard and soft scheduling conflicts, assign validated backups, and trigger live revalidation."
        breadcrumbs={[{ label: 'Conflict Center' }]}
      />

      {/* Filter Bar */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-4 flex flex-wrap items-center gap-3">
        <select
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
          className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
        >
          <option value="">All Statuses</option>
          <option value="OPEN">Open</option>
          <option value="IN_REVIEW">In Review</option>
          <option value="RESOLVED">Resolved</option>
          <option value="IGNORED">Ignored</option>
        </select>

        <select
          value={filters.severity}
          onChange={(e) => setFilters((f) => ({ ...f, severity: e.target.value }))}
          className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
        >
          <option value="">All Severities</option>
          <option value="CRITICAL">Critical</option>
          <option value="HIGH">High</option>
          <option value="MEDIUM">Medium</option>
          <option value="LOW">Low</option>
        </select>

        <div className="ml-auto text-xs font-semibold text-[#64748B]">
          Showing {conflicts.length} conflict record(s)
        </div>
      </div>

      {loading ? (
        <SkeletonGrid rows={6} cols={3} />
      ) : conflicts.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="Zero conflicts matching these filters"
          description="All scheduling constraints for the active filter criteria are satisfied."
        />
      ) : (
        <div className="space-y-3">
          {conflicts.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#101828] dark:text-white">
                    {c.conflictCode}
                  </span>
                  <StatusBadge status={c.severity} />
                  <StatusBadge status={c.status} />
                  <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-medium">
                    {c.conflictType.replace(/_/g, ' ')}
                  </span>
                  {c.isHardConstraint && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#DC2626]">
                      <ShieldAlert className="w-3.5 h-3.5" /> Hard Constraint
                    </span>
                  )}
                </div>
                <p className="text-sm text-[#101828] dark:text-slate-100 font-medium">{c.description}</p>
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#64748B] dark:text-slate-400">
                  {c.date && <span>Date: <strong>{c.date.slice(0, 10)}</strong></span>}
                  {c.brand && <span>Brand: <strong>{c.brand.name}</strong></span>}
                  {c.process && <span>Process: <strong>{c.process.code}</strong></span>}
                  {c.employee && <span>Employee: <strong>{c.employee.employeeCode} ({c.employee.fullName})</strong></span>}
                </div>
                {c.suggestedResolution && (
                  <p className="text-xs text-[#2563EB] dark:text-blue-400">
                    Suggested: {c.suggestedResolution}
                  </p>
                )}
              </div>

              {canResolve && ['OPEN', 'IN_REVIEW'].includes(c.status) && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => openResolveDialog(c)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#2563EB] text-white hover:bg-blue-700"
                  >
                    <Wrench className="w-3.5 h-3.5" /> Resolve Conflict
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Resolve Conflict Modal */}
      <Modal
        open={Boolean(resolveModal)}
        onClose={() => setResolveModal(null)}
        title={`Resolve ${resolveModal?.conflictCode} — ${resolveModal?.conflictType?.replace(/_/g, ' ')}`}
        subtitle={resolveModal?.description}
      >
        {resolveModal && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Resolution Strategy</label>
              <select
                value={resolveForm.action}
                onChange={(e) => setResolveForm((f) => ({ ...f, action: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
              >
                <option value="ASSIGN_BACKUP">Assign Eligible Backup Employee</option>
                <option value="REASSIGN_EMPLOYEE">Reassign / Clear Affected Employee Shift</option>
                <option value="CHANGE_WEEKLY_OFF">Swap Weekly Off Day</option>
                <option value="REQUEST_MANAGER_REVIEW">Escalate for Operations Manager Review</option>
                {!resolveModal.isHardConstraint && (
                  <option value="IGNORE">Ignore Non-Mandatory Soft Warning (With Reason)</option>
                )}
              </select>
            </div>

            {resolveForm.action === 'ASSIGN_BACKUP' && (
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  Scored Eligible Backups ({suggestions.length} found)
                </label>
                {suggestions.length === 0 ? (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    No unconstrained backup found for this slot; consider changing weekly off or escalating.
                  </div>
                ) : (
                  <select
                    value={resolveForm.backupEmployeeId}
                    onChange={(e) => setResolveForm((f) => ({ ...f, backupEmployeeId: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
                  >
                    {suggestions.map((s) => (
                      <option key={s.employeeId} value={s.employeeId}>
                        {s.employeeCode} — {s.fullName} (Score {s.suitabilityScore}/100 · {s.reasons[0]})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {resolveForm.action === 'CHANGE_WEEKLY_OFF' && (
              <div>
                <label className="block text-xs font-semibold mb-1.5">Move Weekly Off To Date</label>
                <input
                  type="date"
                  value={resolveForm.newOffDate}
                  onChange={(e) => setResolveForm((f) => ({ ...f, newOffDate: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1.5">Resolution Note / Reason</label>
              <textarea
                rows={3}
                value={resolveForm.reason}
                onChange={(e) => setResolveForm((f) => ({ ...f, reason: e.target.value }))}
                placeholder="Document operational rationale for audit trail..."
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setResolveModal(null)}
                className="px-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={submitResolution}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#16A34A] text-white hover:bg-emerald-700"
              >
                <UserPlus className="w-4 h-4" />
                {submitting ? 'Applying...' : 'Apply & Revalidate'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

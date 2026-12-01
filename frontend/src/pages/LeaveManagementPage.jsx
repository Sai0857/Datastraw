import { useEffect, useState } from 'react';
import { Plus, AlertTriangle, Check, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMonth } from '../context/MonthContext';
import { useToast } from '../context/ToastContext';
import { calendarService, employeeService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import Modal from '../components/common/Modal';
import { SkeletonGrid } from '../components/common/LoadingState';

export default function LeaveManagementPage() {
  const { user, hasRole } = useAuth();
  const { year, month } = useMonth();
  const toast = useToast();
  const canReview = hasRole('SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD');

  const [loading, setLoading] = useState(true);
  const [leaves, setLeaves] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');

  const [submitOpen, setSubmitOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    employeeId: '',
    leaveType: 'ANNUAL',
    startDate: `${year}-${String(month).padStart(2, '0')}-18`,
    endDate: `${year}-${String(month).padStart(2, '0')}-19`,
    reason: '',
  });
  const [impactPreview, setImpactPreview] = useState(null);

  const [reviewModal, setReviewModal] = useState(null);
  const [reviewComment, setReviewComment] = useState('');
  const [confirmImpactOverride, setConfirmImpactOverride] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [lRes, eRes] = await Promise.all([
        calendarService.listLeaves(statusFilter ? { status: statusFilter } : {}),
        hasRole('EMPLOYEE') ? Promise.resolve({ data: [] }) : employeeService.list({ limit: 100 }),
      ]);
      setLeaves(lRes.data || []);
      setEmployees(eRes.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [statusFilter]);

  const checkImpact = async () => {
    const empId = leaveForm.employeeId || user?.employeeId;
    if (!empId) return;
    try {
      const res = await calendarService.previewLeaveImpact({
        employeeId: empId,
        startDate: leaveForm.startDate,
        endDate: leaveForm.endDate,
      });
      setImpactPreview(res.data);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleSubmitLeave = async (e) => {
    e.preventDefault();
    try {
      const res = await calendarService.submitLeave({
        ...leaveForm,
        employeeId: leaveForm.employeeId || user?.employeeId,
      });
      toast.success(
        res.data.impactWarning
          ? 'Leave submitted — coverage impact warning flagged for manager review'
          : 'Leave request submitted'
      );
      setSubmitOpen(false);
      setImpactPreview(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleDecision = async (decision) => {
    if (!reviewModal) return;
    try {
      await calendarService.decideLeave(reviewModal.id, {
        decision,
        reviewerComment: reviewComment,
        confirmImpactOverride,
      });
      toast.success(`Leave request ${decision.toLowerCase()}`);
      setReviewModal(null);
      setReviewComment('');
      setConfirmImpactOverride(false);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Leave & Comp-Off Management"
        description="Coverage-aware leave workflow: prevents silent operational gaps by evaluating brand impact before approval."
        breadcrumbs={[{ label: 'Leave Management' }]}
        actions={
          <>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="">All Requests</option>
              {['PENDING', 'APPROVED', 'REJECTED'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <button
              onClick={() => {
                setLeaveForm((f) => ({
                  ...f,
                  employeeId: user?.employeeId || employees[0]?.id || '',
                }));
                setImpactPreview(null);
                setSubmitOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white"
            >
              <Plus className="w-4 h-4" /> Request Leave / Comp-Off
            </button>
          </>
        }
      />

      {loading ? (
        <SkeletonGrid rows={5} cols={3} />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4 font-semibold">Employee</th>
                <th className="py-3 px-4 font-semibold">Type</th>
                <th className="py-3 px-4 font-semibold">Dates</th>
                <th className="py-3 px-4 font-semibold">Days</th>
                <th className="py-3 px-4 font-semibold">Reason</th>
                <th className="py-3 px-4 font-semibold">Coverage Impact</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                {canReview && <th className="py-3 px-4 font-semibold text-right">Review</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {leaves.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-3 px-4">
                    <p className="font-semibold">{l.employee?.employeeCode} · {l.employee?.fullName}</p>
                    <p className="text-[11px] text-[#64748B]">{l.employee?.pod?.name || '-'}</p>
                  </td>
                  <td className="py-3 px-4 font-semibold">{l.leaveType}</td>
                  <td className="py-3 px-4 font-mono">{l.startDate.slice(0, 10)} → {l.endDate.slice(0, 10)}</td>
                  <td className="py-3 px-4 font-bold">{l.totalDays}</td>
                  <td className="py-3 px-4 max-w-[200px] truncate">{l.reason}</td>
                  <td className="py-3 px-4">
                    {l.impactWarning ? (
                      <span className="inline-flex items-center gap-1 text-[#DC2626] font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5" /> Gap Risk Flagged
                      </span>
                    ) : (
                      <span className="text-[#16A34A] font-medium">Covered</span>
                    )}
                  </td>
                  <td className="py-3 px-4"><StatusBadge status={l.status} /></td>
                  {canReview && (
                    <td className="py-3 px-4 text-right">
                      {l.status === 'PENDING' ? (
                        <button
                          onClick={() => {
                            setReviewModal(l);
                            setReviewComment('');
                            setConfirmImpactOverride(false);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#101828] dark:bg-[#2563EB] text-white text-xs font-semibold"
                        >
                          Review
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#64748B]">{l.reviewer?.fullName || '-'}</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Submit Leave Modal */}
      <Modal open={submitOpen} onClose={() => setSubmitOpen(false)} title="Submit Leave / Comp-Off Request">
        <form onSubmit={handleSubmitLeave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {!hasRole('EMPLOYEE') && (
              <div>
                <label className="block text-xs font-semibold mb-1">Employee</label>
                <select value={leaveForm.employeeId} onChange={(e) => setLeaveForm((f) => ({ ...f, employeeId: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>{e.employeeCode} — {e.fullName}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold mb-1">Leave Type</label>
              <select value={leaveForm.leaveType} onChange={(e) => setLeaveForm((f) => ({ ...f, leaveType: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800">
                {['ANNUAL', 'SICK', 'CASUAL', 'COMP_OFF', 'EMERGENCY', 'UNPAID'].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Start Date</label>
              <input type="date" value={leaveForm.startDate} onChange={(e) => setLeaveForm((f) => ({ ...f, startDate: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">End Date</label>
              <input type="date" value={leaveForm.endDate} onChange={(e) => setLeaveForm((f) => ({ ...f, endDate: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Reason</label>
            <textarea required rows={2} value={leaveForm.reason} onChange={(e) => setLeaveForm((f) => ({ ...f, reason: e.target.value }))} className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={checkImpact} className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700">
              Preview Coverage Impact
            </button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#2563EB] text-white">
              Submit Request
            </button>
          </div>
          {impactPreview && (
            <div className={`p-3 rounded-xl text-xs ${impactPreview.impactWarning ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'}`}>
              <p className="font-semibold">{impactPreview.message}</p>
            </div>
          )}
        </form>
      </Modal>

      {/* Review Decision Modal */}
      <Modal
        open={Boolean(reviewModal)}
        onClose={() => setReviewModal(null)}
        title={`Review Leave — ${reviewModal?.employee?.employeeCode} (${reviewModal?.employee?.fullName})`}
      >
        {reviewModal && (
          <div className="space-y-4">
            <div className="text-xs space-y-1">
              <p><strong>Dates:</strong> {reviewModal.startDate.slice(0, 10)} to {reviewModal.endDate.slice(0, 10)} ({reviewModal.totalDays} days)</p>
              <p><strong>Type:</strong> {reviewModal.leaveType} — {reviewModal.reason}</p>
            </div>

            {reviewModal.impactWarning && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-[#DC2626] dark:text-red-300 space-y-2">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" /> Operational Coverage Gap Detected
                </p>
                <p>{reviewModal.impactDetails?.message || 'Approving leaves affected brand/process slots uncovered.'}</p>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmImpactOverride}
                    onChange={(e) => setConfirmImpactOverride(e.target.checked)}
                  />
                  Acknowledge gap and confirm override approval (will flag active rosters)
                </label>
              </div>
            )}

            <textarea
              rows={3}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Reviewer comment..."
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
            />

            <div className="flex justify-end gap-2">
              <button
                onClick={() => handleDecision('REJECTED')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#DC2626] text-white"
              >
                <X className="w-4 h-4" /> Reject
              </button>
              <button
                onClick={() => handleDecision('APPROVED')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-[#16A34A] text-white"
              >
                <Check className="w-4 h-4" /> Approve
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
